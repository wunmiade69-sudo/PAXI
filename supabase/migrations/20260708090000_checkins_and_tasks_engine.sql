-- ============================================================================
-- PAXI Sprint 5 - Daily Check-ins, Daily Tasks & Weekly Challenges Engine
--
-- Part 1: engine linkage columns (mirrors the pattern mining_engine.sql
--         established in Sprint 4 - the base schema tables were created
--         before the Universal Reward Engine existed, so the reward-pool
--         link is added here, now that grant_reward() can be wired in).
-- Part 2: resolve_task_period() - shared period-window resolver used by
--         both report_task_event() and claim_task_reward(), so "what is
--         the current window for this task" is defined exactly once.
-- Part 3: report_task_event() - the generic, reusable task-completion
--         integration point. Any server-side caller (mining-claim today;
--         future ads/spin/referral edge functions later) reports an
--         event type and an increment; this function fans it out to
--         every active task configured for that event, server-side only.
-- Part 4: claim_task_reward() - explicit, idempotent reward claim for a
--         completed task/challenge period.
-- Part 5: perform_checkin() - the Daily Check-in engine.
-- Part 6: minimal, additive hook into claim_mining_session() (Sprint 4)
--         so "Complete mining claim" can function as a daily task without
--         mining and tasks being tightly coupled.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Part 1: engine linkage columns
-- ----------------------------------------------------------------------------
alter table public.checkin_config
  add column reward_pool_id uuid references public.reward_pools (id);

alter table public.tasks
  add column reward_pool_id uuid references public.reward_pools (id);

-- ----------------------------------------------------------------------------
-- Part 2: resolve_task_period
-- daily  -> today (UTC) only
-- weekly -> the current ISO week (Monday..Sunday, UTC)
-- one_time -> a single fixed window equal to the task's own lifetime
-- seasonal -> the currently active season's window; null/null if none
--             is active (callers must treat that as "not applicable now")
-- ----------------------------------------------------------------------------
create or replace function public.resolve_task_period(
  p_frequency public.task_frequency,
  p_task_created_at timestamptz,
  out period_start date,
  out period_end date
)
language plpgsql
stable
as $$
declare
  v_season public.seasons;
begin
  if p_frequency = 'daily' then
    period_start := (now() at time zone 'utc')::date;
    period_end := period_start;

  elsif p_frequency = 'weekly' then
    period_start := date_trunc('week', (now() at time zone 'utc'))::date;
    period_end := period_start + 6;

  elsif p_frequency = 'one_time' then
    period_start := p_task_created_at::date;
    period_end := date '9999-12-31';

  elsif p_frequency = 'seasonal' then
    select * into v_season from public.seasons
    where is_active = true
    order by starts_at desc
    limit 1;

    if v_season.id is null then
      period_start := null;
      period_end := null;
    else
      period_start := v_season.starts_at::date;
      period_end := coalesce(v_season.ends_at::date, date '9999-12-31');
    end if;

  else
    raise exception 'unhandled task_frequency: %', p_frequency;
  end if;
end;
$$;

-- ----------------------------------------------------------------------------
-- Part 3: report_task_event
--
-- This is the "integration point" Sprint 5 asks for: it is the ONLY way
-- task progress ever moves. It is service_role-only (never callable by a
-- client directly), so a future Ads/Spin/Referral edge function reports
-- progress the same way claim_mining_session does below - by calling
-- this function server-side after ITS OWN validation has already decided
-- the event genuinely happened. No feature ever writes to
-- user_task_progress directly, and no client ever supplies the increment
-- for a task it didn't earn.
--
-- Completion is detected automatically (progress crosses
-- requirement_value): completed_at is set here. Claiming the reward is a
-- separate, explicit step (claim_task_reward), so the UI always has a
-- distinct "done" vs "claimed" state to show, exactly like mining's
-- claim step.
--
-- Meta-task fan-out: a task whose completion is newly detected (other
-- than a 'tasks_completed' task itself, to avoid unbounded recursion)
-- also reports a 'tasks_completed' event, so a "complete N tasks today"
-- challenge tracks itself without any caller needing to know it exists.
-- ----------------------------------------------------------------------------
create or replace function public.report_task_event(
  p_user_id uuid,
  p_requirement_type text,
  p_increment numeric default 1
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_task public.tasks;
  v_period_start date;
  v_period_end date;
  v_progress public.user_task_progress;
  v_newly_completed boolean;
begin
  if p_increment is null or p_increment <= 0 then
    raise exception 'p_increment must be a positive number';
  end if;

  for v_task in
    select * from public.tasks
    where requirement_type = p_requirement_type
      and is_active = true
  loop
    select r.period_start, r.period_end
      into v_period_start, v_period_end
      from public.resolve_task_period(v_task.frequency, v_task.created_at) r;

    -- Seasonal task with no active season right now: nothing to report.
    if v_period_start is null then
      continue;
    end if;

    select * into v_progress from public.user_task_progress
    where user_id = p_user_id and task_id = v_task.id and period_start = v_period_start
    for update;

    if not found then
      -- No guard trigger fires on INSERT (only UPDATE is restricted;
      -- there is no INSERT policy for `authenticated` on this table at
      -- all), so this needs no set_config wrapping.
      insert into public.user_task_progress (user_id, task_id, period_start, period_end, progress)
      values (p_user_id, v_task.id, v_period_start, v_period_end, 0)
      returning * into v_progress;
    end if;

    -- Already completed this period: further events for this task this
    -- period are a no-op (progress is capped, not accumulated further).
    if v_progress.completed_at is not null then
      continue;
    end if;

    v_newly_completed := (v_progress.progress + p_increment) >= v_task.requirement_value;

    perform set_config('paxi.allow_task_progress_update', 'on', true);
    update public.user_task_progress
    set progress = least(v_task.requirement_value, progress + p_increment),
        completed_at = case when v_newly_completed then now() else completed_at end
    where id = v_progress.id;
    perform set_config('paxi.allow_task_progress_update', 'off', true);

    if v_newly_completed and p_requirement_type <> 'tasks_completed' then
      perform public.report_task_event(p_user_id, 'tasks_completed', 1);
    end if;
  end loop;
end;
$$;

revoke execute on function public.report_task_event(uuid, text, numeric) from public;
grant execute on function public.report_task_event(uuid, text, numeric) to service_role;

-- ----------------------------------------------------------------------------
-- Guard trigger: user_task_progress can only change through
-- report_task_event()/claim_task_reward() (both toggle the session flag
-- above around their writes) - the same defense-in-depth pattern used
-- for mining_sessions in Sprint 4. There is no INSERT/UPDATE policy for
-- `authenticated` on this table at all, so this is a second, independent
-- line of defense, not the only one.
-- ----------------------------------------------------------------------------
create or replace function public.guard_user_task_progress_update()
returns trigger
language plpgsql
as $$
begin
  if current_setting('paxi.allow_task_progress_update', true) is distinct from 'on' then
    raise exception
      'Direct task progress changes are not allowed - use public.report_task_event() or public.claim_task_reward()';
  end if;
  return new;
end;
$$;

create trigger trg_user_task_progress_guard_update
  before update on public.user_task_progress
  for each row execute function public.guard_user_task_progress_update();

-- ----------------------------------------------------------------------------
-- Part 4: claim_task_reward
--
-- Resolves the task's CURRENT period itself (rather than trusting a
-- period supplied by the client, and rather than picking "the most
-- recent progress row"), so only the currently-active window's
-- completion is ever claimable. A completed-but-unclaimed task from a
-- past, already-rolled-over period cannot be claimed late.
-- ----------------------------------------------------------------------------
create or replace function public.claim_task_reward(
  p_user_id uuid,
  p_task_id uuid,
  p_idempotency_key text
)
returns public.user_task_progress
language plpgsql
security definer
set search_path = public
as $$
declare
  v_claim_id uuid;
  v_existing jsonb;
  v_task public.tasks;
  v_period_start date;
  v_period_end date;
  v_progress public.user_task_progress;
begin
  v_claim_id := public.claim_idempotency_key('task_claim', p_idempotency_key, p_user_id);
  if v_claim_id is null then
    v_existing := public.get_idempotent_result('task_claim', p_idempotency_key);
    if v_existing is null then
      raise exception 'Task claim % is already being processed', p_idempotency_key;
    end if;
    select * into v_progress from public.user_task_progress where id = (v_existing ->> 'id')::uuid;
    return v_progress;
  end if;

  select * into v_task from public.tasks where id = p_task_id and is_active = true;
  if not found then
    raise exception 'task % not found or inactive', p_task_id;
  end if;

  select r.period_start, r.period_end
    into v_period_start, v_period_end
    from public.resolve_task_period(v_task.frequency, v_task.created_at) r;

  if v_period_start is null then
    raise exception 'task % has no active period right now', p_task_id;
  end if;

  select * into v_progress from public.user_task_progress
  where user_id = p_user_id and task_id = p_task_id and period_start = v_period_start
  for update;

  if not found then
    raise exception 'no progress recorded for task % this period', p_task_id;
  end if;

  -- Independent of the idempotency key: reject a retry-with-a-different-
  -- key double claim just like grant_reward's own idempotency does for
  -- the underlying wallet/item/xp credit.
  if v_progress.completed_at is null then
    raise exception 'task % is not yet completed for user %', p_task_id, p_user_id;
  end if;

  if v_progress.claimed_at is not null then
    raise exception 'task % reward already claimed for this period', p_task_id;
  end if;

  perform public.grant_reward(
    p_user_id,
    v_task.reward_config_id,
    v_task.reward_pool_id,
    'task',
    v_progress.id,
    p_idempotency_key || ':reward'
  );

  perform set_config('paxi.allow_task_progress_update', 'on', true);
  update public.user_task_progress
  set claimed_at = now()
  where id = v_progress.id
  returning * into v_progress;
  perform set_config('paxi.allow_task_progress_update', 'off', true);

  update public.idempotency_keys
  set result = jsonb_build_object('id', v_progress.id)
  where id = v_claim_id;

  return v_progress;
end;
$$;

revoke execute on function public.claim_task_reward(uuid, uuid, text) from public;
grant execute on function public.claim_task_reward(uuid, uuid, text) to service_role;

-- ----------------------------------------------------------------------------
-- Part 5: perform_checkin
--
-- "One claim every 24 hours" is enforced as one claim per UTC calendar
-- day, matching the `checkin_date date` column the Sprint 1 schema
-- already chose (not a rolling 24h window) - the unique
-- (user_id, checkin_date) constraint on user_checkins is the hard
-- backstop, independent of the idempotency key check below.
--
-- streak_count always increases by 1 on a consecutive UTC day and resets
-- to 1 on any gap; it grows without bound. The reward shown for a given
-- streak day cycles through the Architect's configured checkin_config
-- table (max day_number) rather than requiring one row per possible
-- streak length forever.
-- ----------------------------------------------------------------------------
create or replace function public.perform_checkin(
  p_user_id uuid,
  p_idempotency_key text
)
returns public.user_checkins
language plpgsql
security definer
set search_path = public
as $$
declare
  v_claim_id uuid;
  v_existing jsonb;
  v_checkin public.user_checkins;
  v_today date := (now() at time zone 'utc')::date;
  v_yesterday date := v_today - 1;
  v_last public.user_checkins;
  v_streak int;
  v_max_day int;
  v_cycle_day int;
  v_config public.checkin_config;
begin
  v_claim_id := public.claim_idempotency_key('checkin_claim', p_idempotency_key, p_user_id);
  if v_claim_id is null then
    v_existing := public.get_idempotent_result('checkin_claim', p_idempotency_key);
    if v_existing is null then
      raise exception 'Check-in % is already being processed', p_idempotency_key;
    end if;
    select * into v_checkin from public.user_checkins where id = (v_existing ->> 'id')::uuid;
    return v_checkin;
  end if;

  if exists (
    select 1 from public.user_checkins where user_id = p_user_id and checkin_date = v_today
  ) then
    raise exception 'user % has already checked in today', p_user_id;
  end if;

  select * into v_last from public.user_checkins
  where user_id = p_user_id and checkin_date = v_yesterday;

  v_streak := case when v_last.id is not null then v_last.streak_count + 1 else 1 end;

  select max(day_number) into v_max_day from public.checkin_config where is_active = true;
  if v_max_day is null then
    raise exception 'daily check-in is not configured';
  end if;

  v_cycle_day := ((v_streak - 1) % v_max_day) + 1;

  select * into v_config from public.checkin_config
  where day_number = v_cycle_day and is_active = true;

  if v_config.id is null then
    raise exception 'no active check-in reward configured for day %', v_cycle_day;
  end if;

  insert into public.user_checkins (user_id, checkin_date, streak_count, reward_config_id)
  values (p_user_id, v_today, v_streak, v_config.reward_config_id)
  returning * into v_checkin;

  perform public.grant_reward(
    p_user_id,
    v_config.reward_config_id,
    v_config.reward_pool_id,
    'checkin',
    v_checkin.id,
    p_idempotency_key || ':reward'
  );

  -- Integration point: lets a "check in today" daily task exist without
  -- the checkin engine knowing or caring whether one is configured.
  perform public.report_task_event(p_user_id, 'daily_checkin', 1);

  update public.idempotency_keys
  set result = jsonb_build_object('id', v_checkin.id)
  where id = v_claim_id;

  return v_checkin;
end;
$$;

revoke execute on function public.perform_checkin(uuid, text) from public;
grant execute on function public.perform_checkin(uuid, text) to service_role;

-- Check-in rows are immutable once inserted (perform_checkin never
-- updates one) - same append-only guarantee as reward_claims.
create trigger trg_user_checkins_immutable_update
  before update on public.user_checkins
  for each row execute function public.prevent_mutation();
create trigger trg_user_checkins_immutable_delete
  before delete on public.user_checkins
  for each row execute function public.prevent_mutation();

-- ----------------------------------------------------------------------------
-- Part 6: claim_mining_session integration hook (Sprint 4, additive only)
--
-- Identical to the Sprint 4 version in every other respect - this
-- CREATE OR REPLACE adds exactly one line (the report_task_event call)
-- so "Complete mining claim" can work as a daily task type today,
-- without Mining and Tasks importing anything from each other. No
-- existing validation, error, or return behavior changes.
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

  if v_session.status <> 'active' then
    raise exception 'mining session % is not active (status: %)', p_session_id, v_session.status;
  end if;

  if now() < v_session.ends_at then
    raise exception 'mining session % has not finished yet (% remaining)',
      p_session_id, (v_session.ends_at - now());
  end if;

  select * into v_config from public.mining_config where id = v_session.mining_config_id;
  if v_config.reward_config_id is null or v_config.reward_pool_id is null then
    raise exception 'mining tier % is missing reward configuration', v_session.tier_code_snapshot;
  end if;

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

  -- New in Sprint 5: report the event so a "Complete mining claim" daily
  -- task (if the Architect has configured one) tracks progress.
  perform public.report_task_event(p_user_id, 'mining_claim', 1);

  update public.idempotency_keys
  set result = jsonb_build_object('id', v_session.id)
  where id = v_claim_id;

  return v_session;
end;
$$;

revoke execute on function public.claim_mining_session(uuid, uuid, text) from public;
grant execute on function public.claim_mining_session(uuid, uuid, text) to service_role;
