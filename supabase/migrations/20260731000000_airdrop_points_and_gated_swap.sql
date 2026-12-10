-- ============================================================================
-- PAXI - Airdrop Points + Season-End-Gated Conversion
--
-- Two things, tied together per your clarification:
--   1. airdrop_points_ledger tracks activity (spins, check-ins, ads,
--      tasks, referrals, VIP mining) all season, separate from the
--      spendable Points wallet balance. Uses small AFTER triggers on the
--      tables that already record each event, instead of re-editing the
--      five already-patched claim functions again.
--   2. The Points -> PAXI conversion built last round is now LOCKED
--      (points_conversion_config.is_unlocked = false by default). It
--      cannot be used at all until finalize_season_airdrop() runs, which
--      credits every user's accumulated airdrop points into their
--      spendable Points balance in one pass and flips the unlock - so
--      "the system gives them a total, then they can swap" is exactly:
--      airdrop points -> Points balance (finalize) -> Points -> PAXI
--      (now-unlocked swap), same conversion rate throughout.
-- ============================================================================

create table public.airdrop_points_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  season_id uuid not null references public.seasons (id),
  points numeric(20, 4) not null,
  source_type text not null, -- 'spin' | 'checkin' | 'ad' | 'task' | 'referral' | 'vip_mining'
  source_id uuid,
  created_at timestamptz not null default now()
);

create index idx_airdrop_points_ledger_user_season on public.airdrop_points_ledger (user_id, season_id);

alter table public.airdrop_points_ledger enable row level security;

create policy "users can view their own airdrop points"
  on public.airdrop_points_ledger for select
  to authenticated
  using (user_id = public.current_user_id());

create or replace function public.get_active_season_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select id from public.seasons where status = 'active' order by starts_at desc limit 1;
$$;

create or replace function public.award_airdrop_points(
  p_user_id uuid,
  p_points numeric,
  p_source_type text,
  p_source_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_season_id uuid;
begin
  v_season_id := public.get_active_season_id();
  if v_season_id is null or p_points <= 0 then
    return; -- no active season (or nothing to award) - silently skip, never blocks the caller
  end if;
  insert into public.airdrop_points_ledger (user_id, season_id, points, source_type, source_id)
  values (p_user_id, v_season_id, p_points, p_source_type, p_source_id);
end;
$$;

grant execute on function public.award_airdrop_points(uuid, numeric, text, uuid) to service_role;

-- ----------------------------------------------------------------------------
-- Triggers: +1 spin, +1 checkin, +1 ad, +3 task, +10 referral, +2 VIP mining
-- ----------------------------------------------------------------------------
create or replace function public.trg_award_airdrop_spin() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.award_airdrop_points(new.user_id, 1, 'spin', new.id);
  return new;
end; $$;
create trigger trg_spin_history_airdrop after insert on public.spin_history
  for each row execute function public.trg_award_airdrop_spin();

create or replace function public.trg_award_airdrop_checkin() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.award_airdrop_points(new.user_id, 1, 'checkin', new.id);
  return new;
end; $$;
create trigger trg_user_checkins_airdrop after insert on public.user_checkins
  for each row execute function public.trg_award_airdrop_checkin();

create or replace function public.trg_award_airdrop_ad() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.event_type = 'rewarded' then
    perform public.award_airdrop_points(new.user_id, 1, 'ad', new.id);
  end if;
  return new;
end; $$;
create trigger trg_user_ad_events_airdrop after insert on public.user_ad_events
  for each row execute function public.trg_award_airdrop_ad();

create or replace function public.trg_award_airdrop_task() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.claimed_at is not null and old.claimed_at is null then
    perform public.award_airdrop_points(new.user_id, 3, 'task', new.id);
  end if;
  return new;
end; $$;
create trigger trg_user_task_progress_airdrop after update on public.user_task_progress
  for each row execute function public.trg_award_airdrop_task();

create or replace function public.trg_award_airdrop_referral() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.is_validated = true and old.is_validated = false then
    perform public.award_airdrop_points(new.referrer_id, 10, 'referral', new.id);
  end if;
  return new;
end; $$;
create trigger trg_referral_relationships_airdrop after update on public.referral_relationships
  for each row execute function public.trg_award_airdrop_referral();

create or replace function public.trg_award_airdrop_vip_mining() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.claimed_at is not null and old.claimed_at is null and new.tier_code_snapshot like 'vip%' then
    perform public.award_airdrop_points(new.user_id, 2, 'vip_mining', new.id);
  end if;
  return new;
end; $$;
create trigger trg_mining_sessions_airdrop after update on public.mining_sessions
  for each row execute function public.trg_award_airdrop_vip_mining();

-- ----------------------------------------------------------------------------
-- Lock the swap until Season 0 is finalized
-- ----------------------------------------------------------------------------
alter table public.points_conversion_config
  add column is_unlocked boolean not null default false;

update public.points_conversion_config set is_unlocked = false;

alter table public.seasons
  add column airdrop_finalized_at timestamptz;

create or replace function public.convert_points_to_paxi(
  p_user_id uuid,
  p_points_amount numeric,
  p_idempotency_key text
)
returns table (points_converted numeric, paxi_credited numeric, rate_used numeric)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_claim_id uuid;
  v_existing jsonb;
  v_config public.points_conversion_config;
  v_paxi_amount numeric;
begin
  if p_points_amount <= 0 then
    raise exception 'Amount must be positive.';
  end if;

  v_claim_id := public.claim_idempotency_key('points_conversion', p_idempotency_key, p_user_id);
  if v_claim_id is null then
    v_existing := public.get_idempotent_result('points_conversion', p_idempotency_key);
    if v_existing is null then
      raise exception 'Conversion % is already being processed', p_idempotency_key;
    end if;
    return query select
      (v_existing ->> 'points_converted')::numeric,
      (v_existing ->> 'paxi_credited')::numeric,
      (v_existing ->> 'rate_used')::numeric;
    return;
  end if;

  select * into v_config
  from public.points_conversion_config
  where is_active = true
  order by created_at desc
  limit 1
  for update;

  if not found then
    raise exception 'Points conversion is not currently available.';
  end if;
  if v_config.is_unlocked is not true then
    raise exception 'Conversion is locked until Season 0 ends and results are finalized.';
  end if;
  if p_points_amount < v_config.min_points_per_conversion then
    raise exception 'Minimum conversion is % points.', v_config.min_points_per_conversion;
  end if;

  v_paxi_amount := round(p_points_amount / v_config.rate_points_per_paxi, 8);
  if v_paxi_amount <= 0 then
    raise exception 'Amount too small to convert to any PAXI.';
  end if;

  perform public.wallet_adjust_balance(
    p_user_id, 'points', 'debit', p_points_amount,
    'points_conversion', v_claim_id, 'Converted to PAXI', p_idempotency_key || ':points_debit'
  );
  perform public.wallet_adjust_balance(
    p_user_id, 'tokens', 'credit', v_paxi_amount,
    'points_conversion', v_claim_id, 'Converted from Points', p_idempotency_key || ':tokens_credit'
  );

  update public.idempotency_keys
  set result = jsonb_build_object(
    'points_converted', p_points_amount,
    'paxi_credited', v_paxi_amount,
    'rate_used', v_config.rate_points_per_paxi
  )
  where id = v_claim_id;

  return query select p_points_amount, v_paxi_amount, v_config.rate_points_per_paxi;
end;
$$;

revoke execute on function public.convert_points_to_paxi(uuid, numeric, text) from public;
grant execute on function public.convert_points_to_paxi(uuid, numeric, text) to service_role;

-- ----------------------------------------------------------------------------
-- finalize_season_airdrop
-- One-time (per season), admin-triggered: sums every user's airdrop
-- points for the season, credits that amount straight into their
-- spendable Points wallet balance, marks the season completed +
-- finalized, and unlocks the swap globally. Guarded against double-run.
-- ----------------------------------------------------------------------------
create or replace function public.finalize_season_airdrop(
  p_season_id uuid,
  p_admin_user_id uuid
)
returns table (users_credited int, total_points_credited numeric)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_season public.seasons;
  v_user record;
  v_count int := 0;
  v_total numeric := 0;
begin
  select * into v_season from public.seasons where id = p_season_id for update;
  if not found then
    raise exception 'Season % not found.', p_season_id;
  end if;
  if v_season.airdrop_finalized_at is not null then
    raise exception 'Season % airdrop was already finalized at %.', v_season.name, v_season.airdrop_finalized_at;
  end if;

  for v_user in
    select user_id, sum(points) as total_points
    from public.airdrop_points_ledger
    where season_id = p_season_id
    group by user_id
    having sum(points) > 0
  loop
    perform public.wallet_adjust_balance(
      v_user.user_id, 'points', 'credit', v_user.total_points,
      'airdrop_finalization', p_season_id,
      'Season 0 airdrop points finalized',
      'airdrop_finalization:' || p_season_id || ':' || v_user.user_id
    );
    v_count := v_count + 1;
    v_total := v_total + v_user.total_points;
  end loop;

  update public.seasons
  set status = 'completed', airdrop_finalized_at = now(), is_active = false
  where id = p_season_id;

  update public.points_conversion_config set is_unlocked = true where is_active = true;

  insert into public.audit_logs (actor_type, actor_id, action, entity_type, entity_id, after_data)
  values (
    'admin', p_admin_user_id, 'season.finalize_airdrop', 'seasons', p_season_id,
    jsonb_build_object('users_credited', v_count, 'total_points_credited', v_total)
  );

  return query select v_count, v_total;
end;
$$;

revoke execute on function public.finalize_season_airdrop(uuid, uuid) from public;
grant execute on function public.finalize_season_airdrop(uuid, uuid) to service_role;
