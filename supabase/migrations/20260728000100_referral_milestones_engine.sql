-- ============================================================================
-- PAXI - Real Referral Milestones (5/10/25/50/100) + VIP Trials + Titles
--
-- Found while wiring milestones 50/100: validate_referral_and_grant_reward
-- only ever looked up referral_milestone_config WHERE milestone_count = 1 -
-- there was no code path that checked a referrer's *total* validated
-- referral count against 5/10/25/50/100 at all. The rows seeded for
-- 5/10/25 in the previous migration were unreachable. This migration
-- fixes that for real, then adds the two milestones that need new
-- mechanics.
--
-- New pieces:
--   - referral_milestone_claims: one row per (referrer, milestone) ever
--     granted, so crossing a threshold pays out exactly once.
--   - referral_milestone_config gets vip_trial_tier_id/vip_trial_days,
--     for milestones (like 50) that grant free VIP instead of an item/
--     currency reward\; reward_config_id is now nullable to allow that.
--   - grant_vip_trial(): a free VIP grant (no wallet debit), reusable
--     anywhere else a promo VIP grant is needed later.
--   - validate_referral_and_grant_reward is redefined to, after its
--     existing "reward for referral #1" logic, count the referrer's
--     total validated referrals and grant every not-yet-claimed
--     milestone at or below that count.
-- ============================================================================

alter table public.referral_milestone_config
  alter column reward_config_id drop not null,
  add column vip_trial_tier_id uuid references public.vip_tiers (id),
  add column vip_trial_days int,
  add constraint referral_milestone_config_has_a_reward check (
    reward_config_id is not null or vip_trial_tier_id is not null
  );

create table public.referral_milestone_claims (
  id uuid primary key default gen_random_uuid(),
  referrer_id uuid not null references public.users (id) on delete cascade,
  milestone_count int not null,
  claimed_at timestamptz not null default now(),
  unique (referrer_id, milestone_count)
);

create index idx_referral_milestone_claims_referrer on public.referral_milestone_claims (referrer_id);

alter table public.referral_milestone_claims enable row level security;

create policy "users can view their own referral milestone claims"
  on public.referral_milestone_claims for select
  to authenticated
  using (referrer_id = public.current_user_id());

-- ----------------------------------------------------------------------------
-- grant_vip_trial - a free VIP grant, no wallet involvement. Extends an
-- existing active membership on the same tier the same way
-- purchase_vip_tier does, so a trial stacks cleanly with a paid one.
-- ----------------------------------------------------------------------------
create or replace function public.grant_vip_trial(
  p_user_id uuid,
  p_vip_tier_id uuid,
  p_days int,
  p_reference_type text,
  p_reference_id uuid
)
returns public.vip_memberships
language plpgsql
security definer
set search_path = public
as $$
declare
  v_current public.vip_memberships;
  v_membership public.vip_memberships;
  v_starts_from timestamptz;
begin
  update public.vip_memberships
  set is_active = false
  where user_id = p_user_id and is_active = true and vip_tier_id <> p_vip_tier_id;

  select * into v_current
  from public.vip_memberships
  where user_id = p_user_id
    and vip_tier_id = p_vip_tier_id
    and is_active = true
    and (expires_at is null or expires_at > now())
  order by started_at desc
  limit 1;

  v_starts_from := greatest(now(), coalesce(v_current.expires_at, now()));

  insert into public.vip_memberships (
    user_id, vip_tier_id, started_at, expires_at, is_active,
    payment_reference_type, payment_reference_id
  ) values (
    p_user_id, p_vip_tier_id, now(), v_starts_from + make_interval(days => p_days),
    true, p_reference_type, p_reference_id
  )
  returning * into v_membership;

  if v_current.id is not null and v_current.id <> v_membership.id then
    update public.vip_memberships set is_active = false where id = v_current.id;
  end if;

  return v_membership;
end;
$$;

revoke execute on function public.grant_vip_trial(uuid, uuid, int, text, uuid) from public;
grant execute on function public.grant_vip_trial(uuid, uuid, int, text, uuid) to service_role;

-- ----------------------------------------------------------------------------
-- validate_referral_and_grant_reward - adds the cumulative milestone
-- check. Everything above the new block is unchanged from sprint10.
-- ----------------------------------------------------------------------------
create or replace function public.validate_referral_and_grant_reward(
  p_referee_id uuid
)
returns public.referral_relationships
language plpgsql
security definer
set search_path = public
as $$
declare
  v_referral public.referral_relationships;
  v_required_tasks_count int;
  v_completed_tasks_count int;
  v_referrer_reward_config_id uuid;
  v_referrer_reward_pool_id uuid;
  v_total_referrals int;
  v_milestone record;
begin
  select * into v_referral from public.referral_relationships
  where referee_id = p_referee_id and is_validated = false
  for update;

  if not found then
    return null;
  end if;

  select count(*) into v_required_tasks_count from public.referral_onboarding_tasks_config where is_active = true;
  select count(*) into v_completed_tasks_count from public.referee_onboarding_progress where referee_id = p_referee_id;

  if v_completed_tasks_count < 2 or v_completed_tasks_count < v_required_tasks_count then
    return null;
  end if;

  update public.referral_relationships
  set is_validated = true, validated_at = now()
  where id = v_referral.id
  returning * into v_referral;

  select reward_config_id into v_referrer_reward_config_id
  from public.referral_milestone_config where milestone_count = 1 and is_active = true;
  v_referrer_reward_pool_id := (select id from public.reward_pools where category = 'referral' and currency = 'usdt' limit 1);

  if v_referrer_reward_config_id is not null and v_referrer_reward_pool_id is not null then
    perform public.grant_reward(
      v_referral.referrer_id, v_referrer_reward_config_id, v_referrer_reward_pool_id,
      'referral_direct', v_referral.id, 'referral_direct_reward:' || v_referral.id
    );
  end if;

  perform public.report_achievement_event(v_referral.referrer_id, 'referral_milestone_count', 1, 'increment');

  -- Cumulative milestones (5/10/25/50/100...): grant every configured
  -- milestone the referrer has now reached and hasn't already claimed.
  select count(*) into v_total_referrals
  from public.referral_relationships
  where referrer_id = v_referral.referrer_id and is_validated = true;

  for v_milestone in
    select * from public.referral_milestone_config
    where is_active = true
      and milestone_count > 1
      and milestone_count <= v_total_referrals
      and milestone_count not in (
        select milestone_count from public.referral_milestone_claims where referrer_id = v_referral.referrer_id
      )
    order by milestone_count asc
  loop
    if v_milestone.reward_config_id is not null then
      perform public.grant_reward(
        v_referral.referrer_id, v_milestone.reward_config_id, null,
        'referral_milestone', v_referral.id,
        'referral_milestone:' || v_referral.referrer_id || ':' || v_milestone.milestone_count
      );
    end if;

    if v_milestone.vip_trial_tier_id is not null then
      perform public.grant_vip_trial(
        v_referral.referrer_id, v_milestone.vip_trial_tier_id, coalesce(v_milestone.vip_trial_days, 7),
        'referral_milestone', v_referral.id
      );
    end if;

    insert into public.referral_milestone_claims (referrer_id, milestone_count)
    values (v_referral.referrer_id, v_milestone.milestone_count);
  end loop;

  perform public.log_analytics_event(
    'referral_validated', p_referee_id,
    jsonb_build_object('referrer_id', v_referral.referrer_id, 'referral_id', v_referral.id)
  );

  return v_referral;
end;
$$;

revoke execute on function public.validate_referral_and_grant_reward(uuid) from public;
grant execute on function public.validate_referral_and_grant_reward(uuid) to service_role;

-- ----------------------------------------------------------------------------
-- Seed: OG Referrer title (100 referrals) + VIP 1 trial (50 referrals)
-- ----------------------------------------------------------------------------
insert into public.items (category, code, name, description, rarity, is_active, metadata)
values ('cosmetic', 'og_referrer_title', 'OG Referrer', 'Awarded for reaching 100 successful referrals.', 'legendary', true, jsonb_build_object('cosmetic_slot', 'title'))
on conflict (code) do nothing;

insert into public.reward_config (code, label, type, item_id, item_quantity)
select 'referral_milestone_100', '100 Referrals: OG Referrer Title', 'item', i.id, 1
from public.items i where i.code = 'og_referrer_title'
on conflict (code) do update set item_quantity = excluded.item_quantity;

insert into public.referral_milestone_config (milestone_count, reward_config_id, is_active)
select 100, id, true from public.reward_config where code = 'referral_milestone_100'
on conflict (milestone_count) do update set reward_config_id = excluded.reward_config_id;

insert into public.referral_milestone_config (milestone_count, vip_trial_tier_id, vip_trial_days, is_active)
select 50, vt.id, 7, true from public.vip_tiers vt where vt.code = 'vip1'
on conflict (milestone_count) do update set
  vip_trial_tier_id = excluded.vip_trial_tier_id,
  vip_trial_days = excluded.vip_trial_days;
