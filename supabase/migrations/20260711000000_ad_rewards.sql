-- SUPERSEDED: this migration built a standalone ad-reward system
-- (user_ad_rewards / reward_pools+reward_config / claim_ad_reward)
-- without realizing the project already had a more complete one
-- (ad_providers / ad_configs / user_ad_events / report-ad-event).
-- See 20260712000000_fix_ad_reward_system.sql, which fixes and uses
-- the original system instead. This file is left in place for anyone
-- who already applied it, but the app no longer calls claim_ad_reward
-- or the ad-reward-claim Edge Function (removed). Skip this file if
-- you have NOT applied migrations yet.
--
-- PAXI - Ad rewards (Monetag/AdsGram rewarded ads).
--
-- Mirrors perform_checkin()'s shape: idempotent, security definer,
-- callable only by service_role (never directly by a client - see
-- ad-reward-claim Edge Function, which is the only caller). The client
-- reports "the ad finished" but never decides the reward itself; this
-- function is the only place points actually get credited.
--
-- Rate limiting matters more here than for check-ins: a rewarded-ad
-- callback resolving is trusted client input (Monetag has no
-- server-to-server postback wired up here), so this is a soft
-- anti-abuse measure, not a guarantee - it stops naive repeat-calling
-- of the Edge Function, not a determined replay of a real ad view.

create table public.user_ad_rewards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id),
  claimed_at timestamptz not null default now()
);

create index idx_user_ad_rewards_user_time on public.user_ad_rewards (user_id, claimed_at desc);

alter table public.user_ad_rewards enable row level security;

create policy "users can view their own ad reward history"
  on public.user_ad_rewards for select
  to authenticated
  using (user_id = public.current_user_id());

-- Budget/config: matches the pattern of reward_pools + reward_config
-- used everywhere else (checkins, mining, tasks). Admins can retune the
-- payout amount or top up the pool later from the Admin > Reward Pools
-- section without touching this function.
insert into public.reward_pools (name, category, currency, total_allocated)
values ('ad_watch_points_pool', 'ad', 'points', 10000000);

insert into public.reward_config (code, label, type, currency_type, amount, description)
values (
  'ad_watch_reward',
  'Ad Watch Reward',
  'currency',
  'points',
  20,
  'PAXI Points awarded for completing a rewarded ad view.'
);

create or replace function public.claim_ad_reward(
  p_user_id uuid,
  p_idempotency_key text
)
returns public.user_ad_rewards
language plpgsql
security definer
set search_path = public
as $$
declare
  v_claim_id uuid;
  v_existing jsonb;
  v_reward public.user_ad_rewards;
  v_pool_id uuid;
  v_config_id uuid;
  v_recent_count int;
  v_last_claimed_at timestamptz;
begin
  v_claim_id := public.claim_idempotency_key('ad_reward_claim', p_idempotency_key, p_user_id);
  if v_claim_id is null then
    v_existing := public.get_idempotent_result('ad_reward_claim', p_idempotency_key);
    if v_existing is null then
      raise exception 'Ad reward claim % is already being processed', p_idempotency_key;
    end if;
    select * into v_reward from public.user_ad_rewards where id = (v_existing ->> 'id')::uuid;
    return v_reward;
  end if;

  select claimed_at into v_last_claimed_at
  from public.user_ad_rewards
  where user_id = p_user_id
  order by claimed_at desc
  limit 1;

  if v_last_claimed_at is not null and v_last_claimed_at > now() - interval '20 seconds' then
    raise exception 'Please wait before claiming another ad reward';
  end if;

  select count(*) into v_recent_count
  from public.user_ad_rewards
  where user_id = p_user_id and claimed_at > now() - interval '24 hours';

  if v_recent_count >= 15 then
    raise exception 'Daily ad reward limit reached';
  end if;

  select id into v_pool_id from public.reward_pools where name = 'ad_watch_points_pool';
  select id into v_config_id from public.reward_config where code = 'ad_watch_reward';
  if v_pool_id is null or v_config_id is null then
    raise exception 'ad reward is not configured';
  end if;

  insert into public.user_ad_rewards (user_id)
  values (p_user_id)
  returning * into v_reward;

  perform public.grant_reward(
    p_user_id,
    v_config_id,
    v_pool_id,
    'ad_watch',
    v_reward.id,
    p_idempotency_key || ':reward'
  );

  -- Lets an "watch N ads" daily/weekly task exist without the ad system
  -- knowing or caring whether one is configured - same integration
  -- pattern used by perform_checkin/mining_claim.
  perform public.report_task_event(p_user_id, 'ad_watch', 1);

  return v_reward;
end;
$$;

revoke execute on function public.claim_ad_reward(uuid, text) from public;
grant execute on function public.claim_ad_reward(uuid, text) to service_role;
