-- ============================================================================
-- PAXI Sprint 4 - Mining Engine
-- ============================================================================

-- ----------------------------------------------------------------------------
-- mining_config gets two new links: which reward_config a completed
-- session of this tier grants, and which reward_pool funds it. This
-- lets the Universal Reward Engine (grant_reward, built in Sprint 3)
-- handle mining payouts unmodified, since a given tier's per-session
-- payout is a fixed amount, not something computed at claim time.
-- base_rate_per_hour / reward_currency remain as informational/display
-- fields - the admin keeps them in sync with the linked reward_config.
-- ----------------------------------------------------------------------------
alter table public.mining_config
  add column reward_config_id uuid references public.reward_config (id),
  add column reward_pool_id uuid references public.reward_pools (id);

-- ----------------------------------------------------------------------------
-- Guard trigger: mining session state (status/claimed_at/tokens_earned)
-- can only change through claim_mining_session() below. This is a
-- second, DB-level line of defense for "prevent duplicate claims" -
-- independent of the idempotency-key check inside the function.
-- ----------------------------------------------------------------------------
create or replace function public.guard_mining_sessions_update()
returns trigger
language plpgsql
as $$
begin
  if current_setting('paxi.allow_mining_session_update', true) is distinct from 'on' then
    if new.status is distinct from old.status
      or new.claimed_at is distinct from old.claimed_at
      or new.tokens_earned is distinct from old.tokens_earned then
      raise exception 'Direct mining session state changes are not allowed - use public.claim_mining_session()';
    end if;
  end if;
  return new;
end;
$$;

create trigger trg_mining_sessions_guard_update
  before update on public.mining_sessions
  for each row execute function public.guard_mining_sessions_update();

-- ----------------------------------------------------------------------------
-- start_mining_session
-- Determines Free vs VIP tier server-side (never trusts the client to
-- say which tier it is), enforces: no overlapping active session,
-- cooldown since the last session for that tier, and the tier's daily
-- session cap - all using server time (now()), never client-supplied
-- timestamps.
-- ----------------------------------------------------------------------------
create or replace function public.start_mining_session(
  p_user_id uuid,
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
  v_vip_tier_id uuid;
  v_config public.mining_config;
  v_last_session public.mining_sessions;
  v_daily_count int;
  v_session public.mining_sessions;
begin
  v_claim_id := public.claim_idempotency_key('mining_session_start', p_idempotency_key, p_user_id);
  if v_claim_id is null then
    v_existing := public.get_idempotent_result('mining_session_start', p_idempotency_key);
    if v_existing is null then
      raise exception 'Mining session start % is already being processed', p_idempotency_key;
    end if;
    select * into v_session from public.mining_sessions where id = (v_existing ->> 'id')::uuid;
    return v_session;
  end if;

  if exists (
    select 1 from public.mining_sessions where user_id = p_user_id and status = 'active'
  ) then
    raise exception 'a mining session is already active for user %', p_user_id;
  end if;

  -- Tier resolution: current active VIP membership, if any, else free.
  select vip_tier_id into v_vip_tier_id
  from public.vip_memberships
  where user_id = p_user_id
    and is_active = true
    and (expires_at is null or expires_at > now())
  order by started_at desc
  limit 1;

  if v_vip_tier_id is not null then
    select * into v_config from public.mining_config
    where vip_tier_id = v_vip_tier_id and is_active = true
    limit 1;
  end if;

  if v_config.id is null then
    select * into v_config from public.mining_config
    where tier_code = 'free' and vip_tier_id is null and is_active = true
    limit 1;
  end if;

  if v_config.id is null then
    raise exception 'no active mining configuration available for user %', p_user_id;
  end if;

  if v_config.reward_config_id is null or v_config.reward_pool_id is null then
    raise exception 'mining tier % is missing reward configuration', v_config.tier_code;
  end if;

  -- Cooldown since the last non-active (claimed/expired/cancelled)
  -- session of this same tier.
  select * into v_last_session from public.mining_sessions
  where user_id = p_user_id and mining_config_id = v_config.id and status <> 'active'
  order by ends_at desc
  limit 1;

  if v_last_session.id is not null and v_config.cooldown_minutes > 0
    and now() < v_last_session.ends_at + make_interval(mins => v_config.cooldown_minutes) then
    raise exception 'mining cooldown active for user %, try again after %',
      p_user_id, (v_last_session.ends_at + make_interval(mins => v_config.cooldown_minutes));
  end if;

  -- Daily cap, based on server "today" (date_trunc uses the database's
  -- session timezone, which is UTC on Supabase by default).
  if v_config.max_daily_sessions is not null then
    select count(*) into v_daily_count
    from public.mining_sessions
    where user_id = p_user_id
      and mining_config_id = v_config.id
      and started_at >= date_trunc('day', now());

    if v_daily_count >= v_config.max_daily_sessions then
      raise exception 'daily mining session limit reached for user %', p_user_id;
    end if;
  end if;

  insert into public.mining_sessions (
    user_id, mining_config_id, tier_code_snapshot, rate_snapshot, currency_snapshot,
    started_at, ends_at, status
  ) values (
    p_user_id, v_config.id, v_config.tier_code, v_config.base_rate_per_hour, v_config.reward_currency,
    now(), now() + make_interval(mins => v_config.session_duration_minutes), 'active'
  )
  returning * into v_session;

  update public.idempotency_keys
  set result = jsonb_build_object('id', v_session.id)
  where id = v_claim_id;

  return v_session;
end;
$$;

revoke execute on function public.start_mining_session(uuid, text) from public;
grant execute on function public.start_mining_session(uuid, text) to service_role;

-- ----------------------------------------------------------------------------
-- claim_mining_session
-- now() is the ONLY time source consulted - an early claim attempt is
-- rejected purely based on server-side ends_at vs now(), regardless of
-- what the client believes the time is. Rewards are granted through
-- grant_reward(), which deducts the reward pool before crediting the
-- wallet, exactly as it does for every other reward type.
-- ----------------------------------------------------------------------------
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
begin
  v_claim_id := public.claim_idempotency_key('mining_session_claim', p_idempotency_key, p_user_id);
  if v_claim_id is null then
    v_existing := public.get_idempotent_result('mining_session_claim', p_idempotency_key);
    if v_existing is null then
      raise exception 'Mining session claim % is already being processed', p_idempotency_key;
    end if;
    select * into v_session from public.mining_sessions where id = (v_existing ->> 'id')::uuid;
    return v_session;
  end if;

  select * into v_session from public.mining_sessions
  where id = p_session_id and user_id = p_user_id
  for update;

  if not found then
    raise exception 'mining session % not found for user %', p_session_id, p_user_id;
  end if;

  -- Independent of the idempotency key: if this session was already
  -- claimed (e.g. a retry using a different key by mistake), reject.
  if v_session.status <> 'active' then
    raise exception 'mining session % is not active (status: %)', p_session_id, v_session.status;
  end if;

  -- Server time is the only trusted clock.
  if now() < v_session.ends_at then
    raise exception 'mining session % has not finished yet (% remaining)',
      p_session_id, (v_session.ends_at - now());
  end if;

  select * into v_config from public.mining_config where id = v_session.mining_config_id;
  if v_config.reward_config_id is null or v_config.reward_pool_id is null then
    raise exception 'mining tier % is missing reward configuration', v_session.tier_code_snapshot;
  end if;

  -- Reward pool is deducted before the wallet is credited (grant_reward's
  -- own guarantee, reused here rather than reimplemented).
  perform public.grant_reward(
    p_user_id,
    v_config.reward_config_id,
    v_config.reward_pool_id,
    'mining_session',
    v_session.id,
    p_idempotency_key || ':reward'
  );

  perform set_config('paxi.allow_mining_session_update', 'on', true);
  update public.mining_sessions
  set status = 'claimed',
      claimed_at = now(),
      tokens_earned = (select amount from public.reward_config where id = v_config.reward_config_id)
  where id = v_session.id
  returning * into v_session;
  perform set_config('paxi.allow_mining_session_update', 'off', true);

  update public.idempotency_keys
  set result = jsonb_build_object('id', v_session.id)
  where id = v_claim_id;

  return v_session;
end;
$$;

revoke execute on function public.claim_mining_session(uuid, uuid, text) from public;
grant execute on function public.claim_mining_session(uuid, uuid, text) to service_role;
