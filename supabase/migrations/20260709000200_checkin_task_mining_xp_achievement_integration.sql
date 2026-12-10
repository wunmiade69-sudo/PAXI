-- ============================================================================
-- PAXI Sprint 6 - XP, Levels & Achievement Engine
-- Part C: Integration - XP awards + achievement events wired into
-- check-ins, tasks/challenges, and mining claims.
--
-- Every function below is reproduced in full (CREATE OR REPLACE
-- requires the complete body) from its current definition, with only
-- the additive lines called out in comments. No existing validation,
-- error, or return behavior changes.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- perform_checkin: + bonus XP (if checkin_config.xp_amount is set)
--                   + 'checkin_streak' achievement progress (set_max,
--                     so a later missed day resetting the streak never
--                     undoes an already-earned streak milestone)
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

  -- NEW in Sprint 6: bonus XP for checking in, if this day is configured
  -- to award any (independent of - in addition to - the main reward).
  if v_config.xp_amount is not null then
    perform public.credit_xp(
      p_user_id, v_config.xp_amount, 'checkin', v_checkin.id, p_idempotency_key || ':xp'
    );
  end if;

  -- Integration point: lets a "check in today" daily task exist without
  -- the checkin engine knowing or caring whether one is configured.
  perform public.report_task_event(p_user_id, 'daily_checkin', 1);

  -- NEW in Sprint 6: streak achievements (e.g. "reach a 7-day streak").
  -- set_max means a later missed day resetting v_streak to 1 never
  -- un-earns a milestone already reached.
  perform public.report_achievement_event(p_user_id, 'checkin_streak', v_streak, 'set_max');

  update public.idempotency_keys
  set result = jsonb_build_object('id', v_checkin.id)
  where id = v_claim_id;

  return v_checkin;
end;
$$;

revoke execute on function public.perform_checkin(uuid, text) from public;
grant execute on function public.perform_checkin(uuid, text) to service_role;

-- ----------------------------------------------------------------------------
-- claim_task_reward: + bonus XP (if tasks.xp_amount is set)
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

  -- NEW in Sprint 6: bonus XP for completing this task/challenge, if
  -- configured (independent of the main reward).
  if v_task.xp_amount is not null then
    perform public.credit_xp(
      p_user_id, v_task.xp_amount, 'task', v_progress.id, p_idempotency_key || ':xp'
    );
  end if;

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
-- report_task_event: + 'tasks_completed_count' achievement progress,
-- reported alongside the existing 'tasks_completed' meta-task
-- recursion, at the exact same completion-detection point.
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

    if v_period_start is null then
      continue;
    end if;

    select * into v_progress from public.user_task_progress
    where user_id = p_user_id and task_id = v_task.id and period_start = v_period_start
    for update;

    if not found then
      insert into public.user_task_progress (user_id, task_id, period_start, period_end, progress)
      values (p_user_id, v_task.id, v_period_start, v_period_end, 0)
      returning * into v_progress;
    end if;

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

    if v_newly_completed then
      -- NEW in Sprint 6: task/challenge completion milestone tracking
      -- (e.g. "complete 20 tasks total"), independent of the recursive
      -- meta-task below.
      perform public.report_achievement_event(p_user_id, 'tasks_completed_count', 1, 'increment');

      if p_requirement_type <> 'tasks_completed' then
        perform public.report_task_event(p_user_id, 'tasks_completed', 1);
      end if;
    end if;
  end loop;
end;
$$;

revoke execute on function public.report_task_event(uuid, text, numeric) from public;
grant execute on function public.report_task_event(uuid, text, numeric) to service_role;

-- ----------------------------------------------------------------------------
-- claim_mining_session: + bonus XP (if mining_config.xp_amount is set)
--                        + 'mining_claims_count' achievement progress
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

  -- NEW in Sprint 6: bonus XP for this mining claim, if configured.
  if v_config.xp_amount is not null then
    perform public.credit_xp(
      p_user_id, v_config.xp_amount, 'mining_session', v_session.id, p_idempotency_key || ':xp'
    );
  end if;

  perform set_config('paxi.allow_mining_session_update', 'on', true);
  update public.mining_sessions
  set status = 'claimed',
      claimed_at = now(),
      tokens_earned = (select amount from public.reward_config where id = v_config.reward_config_id)
  where id = v_session.id
  returning * into v_session;
  perform set_config('paxi.allow_mining_session_update', 'off', true);

  perform public.report_task_event(p_user_id, 'mining_claim', 1);

  -- NEW in Sprint 6: mining milestone tracking (e.g. "complete 50
  -- mining sessions").
  perform public.report_achievement_event(p_user_id, 'mining_claims_count', 1, 'increment');

  update public.idempotency_keys
  set result = jsonb_build_object('id', v_session.id)
  where id = v_claim_id;

  return v_session;
end;
$$;

revoke execute on function public.claim_mining_session(uuid, uuid, text) from public;
grant execute on function public.claim_mining_session(uuid, uuid, text) to service_role;
