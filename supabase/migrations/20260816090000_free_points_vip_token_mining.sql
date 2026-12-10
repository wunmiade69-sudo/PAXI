-- PAXI Season 0: Free Points / VIP Token Mining Repair
--
-- Free users earn Points at 300 points per hour. VIP users continue to
-- earn tokens at the configured tier rate. Claim amounts are computed from
-- server time and the session's snapshotted rate, capped to the session
-- duration, then credited through the existing pool and wallet ledgers.

insert into public.reward_pools (
  season_id, name, category, currency, total_allocated, total_distributed, is_active
)
values (
  (select id from public.seasons where season_number = 0 limit 1),
  'Mining Pool (Free Points)',
  'mining',
  'points',
  10000000,
  0,
  true
)
on conflict (name) do update set
  currency = 'points',
  category = 'mining',
  total_allocated = greatest(public.reward_pools.total_allocated, excluded.total_allocated),
  is_active = true;

insert into public.reward_config (
  code, label, type, currency_type, amount, description, is_active
)
values (
  'mining_free_points_dynamic',
  'Free Mining Points (elapsed-time reward)',
  'currency',
  'points',
  1,
  'The amount is calculated from the Free tier rate and server-verified elapsed seconds.',
  true
)
on conflict (code) do update set
  label = excluded.label,
  type = excluded.type,
  currency_type = excluded.currency_type,
  amount = excluded.amount,
  description = excluded.description,
  is_active = true;

update public.mining_config as mc
set
  base_rate_per_hour = 300,
  reward_currency = 'points',
  reward_config_id = dynamic_reward.id,
  reward_pool_id = points_pool.id,
  updated_at = now()
from public.reward_config as dynamic_reward
cross join public.reward_pools as points_pool
where mc.tier_code = 'free'
  and mc.vip_tier_id is null
  and dynamic_reward.code = 'mining_free_points_dynamic'
  and points_pool.name = 'Mining Pool (Free Points)';

-- Convert any in-progress Free session created under the incorrect legacy
-- token configuration so the current user can complete it as Points too.
-- Historical claimed sessions remain unchanged and retain their original
-- currency snapshots for ledger/reporting accuracy.
update public.mining_sessions
set rate_snapshot = 300,
    currency_snapshot = 'points'
where status = 'active'
  and lower(tier_code_snapshot) = 'free'
  and currency_snapshot = 'tokens';

create or replace function public.claim_mining_session(
  p_user_id uuid,
  p_session_id uuid,
  p_idempotency_key text
)
returns public.mining_sessions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_claim_id uuid;
  v_existing jsonb;
  v_session public.mining_sessions;
  v_config public.mining_config;
  v_dynamic_reward_config public.reward_config;
  v_elapsed_seconds numeric;
  v_session_seconds numeric;
  v_billable_seconds numeric;
  v_base_amount numeric;
  v_bonus_amount numeric;
  v_mining_multiplier numeric;
  v_xp_multiplier numeric;
  v_bonus_xp numeric;
  v_reward_config_id uuid;
begin
  v_claim_id := public.claim_idempotency_key('mining_session_claim', p_idempotency_key, p_user_id);
  if v_claim_id is null then
    v_existing := public.get_idempotent_result('mining_session_claim', p_idempotency_key);
    if v_existing is null then
      raise exception 'Mining session claim % is already being processed', p_idempotency_key;
    end if;
    select * into v_session
    from public.mining_sessions
    where id = (v_existing ->> 'id')::uuid;
    return v_session;
  end if;

  select * into v_session
  from public.mining_sessions
  where id = p_session_id and user_id = p_user_id
  for update;

  if not found then
    raise exception 'Mining session was not found for this account.';
  end if;

  if v_session.status <> 'active' then
    raise exception 'This mining session has already been claimed or closed.';
  end if;

  if now() < v_session.ends_at then
    raise exception 'Mining is still in progress. Please wait until the countdown reaches zero.';
  end if;

  select * into v_config
  from public.mining_config
  where id = v_session.mining_config_id;

  if not found or v_config.reward_pool_id is null then
    raise exception 'This mining tier is not configured for rewards.';
  end if;

  if v_session.currency_snapshot not in ('points', 'tokens', 'usdt') then
    raise exception 'This mining session has an unsupported reward currency.';
  end if;

  if exists (
    select 1
    from public.reward_pools
    where id = v_config.reward_pool_id
      and currency <> v_session.currency_snapshot
  ) then
    raise exception 'The mining reward pool is temporarily unavailable.';
  end if;

  -- Use server time, never client time. The cap prevents a delayed claim
  -- from paying beyond the configured session duration.
  v_session_seconds := greatest(1, extract(epoch from (v_session.ends_at - v_session.started_at)));
  v_elapsed_seconds := extract(epoch from (least(now(), v_session.ends_at) - v_session.started_at));
  v_billable_seconds := greatest(1, least(v_elapsed_seconds, v_session_seconds));
  v_base_amount := round((v_session.rate_snapshot * v_billable_seconds) / 3600, 8);

  if v_base_amount <= 0 then
    raise exception 'No mining reward has accrued yet.';
  end if;

  -- The Free tier uses a dynamic Points reward definition so the actual
  -- elapsed-time amount is represented in the wallet and pool ledgers.
  -- VIP tiers continue to use their configured token reward definition as
  -- the audit link, while the credited amount remains rate x elapsed time.
  if lower(v_session.tier_code_snapshot) = 'free' and v_session.currency_snapshot = 'points' then
    select * into v_dynamic_reward_config
    from public.reward_config
    where code = 'mining_free_points_dynamic'
      and is_active = true;

    if not found then
      raise exception 'The Free mining Points reward is not configured.';
    end if;
    v_reward_config_id := v_dynamic_reward_config.id;
  else
    v_reward_config_id := v_config.reward_config_id;
    if v_reward_config_id is null then
      raise exception 'This VIP mining tier is missing its reward definition.';
    end if;
  end if;

  perform public.reward_pool_deduct(
    v_config.reward_pool_id,
    v_base_amount,
    'mining_session',
    v_session.id,
    null,
    p_idempotency_key || ':base_pool'
  );

  perform public.wallet_adjust_balance(
    p_user_id,
    v_session.currency_snapshot,
    'credit',
    v_base_amount,
    'mining_session',
    v_session.id,
    case when v_session.currency_snapshot = 'points'
      then 'Free mining Points reward'
      else 'VIP mining token reward'
    end,
    p_idempotency_key || ':base_wallet'
  );

  insert into public.reward_claims (
    user_id, reward_config_id, reward_pool_id, reference_type, reference_id, idempotency_key
  ) values (
    p_user_id,
    v_reward_config_id,
    v_config.reward_pool_id,
    'mining_session',
    v_session.id,
    p_idempotency_key || ':reward_claim'
  );

  -- Preserve the existing booster behavior, but apply it to the actual
  -- elapsed-time base amount and the same currency/pool.
  v_mining_multiplier := public.get_active_booster_multiplier(p_user_id, 'mining_rate');
  if v_mining_multiplier > 1 then
    v_bonus_amount := round(v_base_amount * (v_mining_multiplier - 1), 8);
    if v_bonus_amount > 0 then
      perform public.reward_pool_deduct(
        v_config.reward_pool_id,
        v_bonus_amount,
        'mining_session_booster',
        v_session.id,
        null,
        p_idempotency_key || ':booster_pool'
      );
      perform public.wallet_adjust_balance(
        p_user_id,
        v_session.currency_snapshot,
        'credit',
        v_bonus_amount,
        'mining_session_booster',
        v_session.id,
        'Mining rate booster bonus',
        p_idempotency_key || ':booster_wallet'
      );
    end if;
  end if;

  if v_config.xp_amount is not null then
    perform public.credit_xp(
      p_user_id,
      v_config.xp_amount,
      'mining_session',
      v_session.id,
      p_idempotency_key || ':xp'
    );

    v_xp_multiplier := public.get_active_booster_multiplier(p_user_id, 'xp_rate');
    if v_xp_multiplier > 1 then
      v_bonus_xp := round(v_config.xp_amount * (v_xp_multiplier - 1), 8);
      if v_bonus_xp > 0 then
        perform public.credit_xp(
          p_user_id,
          v_bonus_xp,
          'mining_session_booster',
          v_session.id,
          p_idempotency_key || ':xp_booster'
        );
      end if;
    end if;
  end if;

  perform set_config('paxi.allow_mining_session_update', 'on', true);
  update public.mining_sessions
  set status = 'claimed',
      claimed_at = now(),
      tokens_earned = v_base_amount + coalesce(v_bonus_amount, 0)
  where id = v_session.id
  returning * into v_session;
  perform set_config('paxi.allow_mining_session_update', 'off', true);

  perform public.report_task_event(p_user_id, 'mining_claim', 1);
  perform public.report_achievement_event(p_user_id, 'mining_claims_count', 1, 'increment');

  update public.idempotency_keys
  set result = jsonb_build_object('id', v_session.id)
  where id = v_claim_id;

  return v_session;
end;
$$;

revoke execute on function public.claim_mining_session(uuid, uuid, text) from public;
grant execute on function public.claim_mining_session(uuid, uuid, text) to service_role;
