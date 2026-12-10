-- ============================================================================
-- PAXI - reward_rate boosters/events now apply to Check-in and Task claims
--
-- apply_reward_rate_bonus() is a small, isolated helper: given a
-- reward_config that was just granted, it checks whether the user has
-- an active reward_rate multiplier (from a booster or event) and, if
-- the reward was currency-type, credits the extra amount directly.
-- perform_checkin and claim_task_reward each get exactly one new line
-- calling it, right after their existing grant_reward() call - everything
-- else in both functions is untouched from the previous migration.
-- ============================================================================

create or replace function public.apply_reward_rate_bonus(
  p_user_id uuid,
  p_reward_config_id uuid,
  p_reference_type text,
  p_reference_id uuid,
  p_idempotency_key text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_reward public.reward_config;
  v_multiplier numeric;
  v_bonus numeric;
begin
  select * into v_reward from public.reward_config where id = p_reward_config_id;
  if v_reward.id is null or v_reward.type <> 'currency' then
    return; -- only currency rewards scale; item/xp rewards are untouched
  end if;

  v_multiplier := public.get_active_booster_multiplier(p_user_id, 'reward_rate');
  if v_multiplier <= 1 then
    return;
  end if;

  v_bonus := round(v_reward.amount * (v_multiplier - 1), 8);
  if v_bonus <= 0 then
    return;
  end if;

  perform public.wallet_adjust_balance(
    p_user_id, v_reward.currency_type, 'credit', v_bonus,
    p_reference_type || '_reward_rate_bonus', p_reference_id,
    'Reward rate bonus (' || v_multiplier || 'x)',
    p_idempotency_key || ':reward_rate_bonus'
  );
end;
$$;

grant execute on function public.apply_reward_rate_bonus(uuid, uuid, text, uuid, text) to service_role;

-- ----------------------------------------------------------------------------
-- perform_checkin - adds the one new line; everything else unchanged.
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

  perform public.apply_reward_rate_bonus(
    p_user_id, v_config.reward_config_id, 'checkin', v_checkin.id, p_idempotency_key
  );

  if v_config.xp_amount is not null then
    perform public.credit_xp(
      p_user_id, v_config.xp_amount, 'checkin', v_checkin.id, p_idempotency_key || ':xp'
    );
  end if;

  perform public.report_task_event(p_user_id, 'daily_checkin', 1);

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
-- claim_task_reward - same treatment, one new line.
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

  perform public.apply_reward_rate_bonus(
    p_user_id, v_task.reward_config_id, 'task', v_progress.id, p_idempotency_key
  );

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
