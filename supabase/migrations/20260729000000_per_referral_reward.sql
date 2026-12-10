-- ============================================================================
-- PAXI - Per-Referral Reward: 300 Points + 1 Spin Ticket
--
-- Found two more bugs while wiring this:
--   1. No reward_pools row with category = 'referral' was ever seeded, so
--      the existing lookup for it always returned null.
--   2. That lookup also hard-filtered `currency = 'usdt'`, which was
--      wrong for a points reward even if the pool had existed.
-- Net effect: the "reward for referral #1" path has never actually fired
-- for any referral. Fixed here, plus support for a *second* simultaneous
-- reward (needed because 300 points + 1 ticket is a currency reward AND
-- an item reward, and reward_config only holds one type per row).
-- ============================================================================

alter table public.referral_milestone_config
  add column bonus_reward_config_id uuid references public.reward_config (id);

insert into public.reward_pools (name, category, currency, total_allocated, total_distributed, is_active)
values ('Referral Rewards Pool', 'referral', 'points', 500000, 0, true)
on conflict (name) do nothing;

insert into public.reward_config (code, label, type, currency_type, amount)
values ('referral_per_referral_points', 'Per-Referral Reward: Points', 'currency', 'points', 300)
on conflict (code) do update set amount = excluded.amount, currency_type = excluded.currency_type;

insert into public.reward_config (code, label, type, item_id, item_quantity)
select 'referral_per_referral_ticket', 'Per-Referral Reward: Spin Ticket', 'item', i.id, 1
from public.items i where i.code = 'spin_ticket_normal'
on conflict (code) do update set item_quantity = excluded.item_quantity;

insert into public.referral_milestone_config (milestone_count, reward_config_id, bonus_reward_config_id, is_active)
select 1, points.id, ticket.id, true
from public.reward_config points, public.reward_config ticket
where points.code = 'referral_per_referral_points' and ticket.code = 'referral_per_referral_ticket'
on conflict (milestone_count) do update set
  reward_config_id = excluded.reward_config_id,
  bonus_reward_config_id = excluded.bonus_reward_config_id;

-- ----------------------------------------------------------------------------
-- validate_referral_and_grant_reward - fixes the pool/currency lookup and
-- grants the bonus (item) reward alongside the primary one for milestone 1.
-- The cumulative-milestone loop below is unchanged from the previous
-- migration.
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
  v_referrer_milestone public.referral_milestone_config;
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

  select * into v_referrer_milestone
  from public.referral_milestone_config where milestone_count = 1 and is_active = true;

  if v_referrer_milestone.id is not null then
    if v_referrer_milestone.reward_config_id is not null then
      select id into v_referrer_reward_pool_id
      from public.reward_pools where category = 'referral' and is_active = true limit 1;

      perform public.grant_reward(
        v_referral.referrer_id, v_referrer_milestone.reward_config_id, v_referrer_reward_pool_id,
        'referral_direct', v_referral.id, 'referral_direct_reward:' || v_referral.id
      );
    end if;

    if v_referrer_milestone.bonus_reward_config_id is not null then
      perform public.grant_reward(
        v_referral.referrer_id, v_referrer_milestone.bonus_reward_config_id, null,
        'referral_direct_bonus', v_referral.id, 'referral_direct_bonus_reward:' || v_referral.id
      );
    end if;
  end if;

  perform public.report_achievement_event(v_referral.referrer_id, 'referral_milestone_count', 1, 'increment');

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

    if v_milestone.bonus_reward_config_id is not null then
      perform public.grant_reward(
        v_referral.referrer_id, v_milestone.bonus_reward_config_id, null,
        'referral_milestone_bonus', v_referral.id,
        'referral_milestone_bonus:' || v_referral.referrer_id || ':' || v_milestone.milestone_count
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
