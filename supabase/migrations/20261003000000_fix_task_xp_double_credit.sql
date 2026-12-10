-- PAXI Season 0: one authoritative XP path for task rewards.
--
-- reward_configs is authoritative. grant_reward() credits XP for XP reward
-- configurations. The legacy tasks.xp_amount column is informational only and
-- must not be credited a second time by claim_task_reward().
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
    select * into v_progress
    from public.user_task_progress
    where id = (v_existing ->> 'id')::uuid;
    return v_progress;
  end if;

  select * into v_task
  from public.tasks
  where id = p_task_id and is_active = true;
  if not found then
    raise exception 'task % not found or inactive', p_task_id;
  end if;

  select r.period_start, r.period_end
    into v_period_start, v_period_end
    from public.resolve_task_period(v_task.frequency, v_task.created_at) r;

  if v_period_start is null then
    raise exception 'task % has no active period right now', p_task_id;
  end if;

  select * into v_progress
  from public.user_task_progress
  where user_id = p_user_id
    and task_id = p_task_id
    and period_start = v_period_start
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

  -- Sole reward path. For an XP reward, grant_reward() calls credit_xp()
  -- exactly once using reward_config.xp_amount. Do not read or credit the
  -- legacy tasks.xp_amount field here.
  perform public.grant_reward(
    p_user_id,
    v_task.reward_config_id,
    v_task.reward_pool_id,
    'task',
    v_progress.id,
    p_idempotency_key || ':reward'
  );

  perform public.apply_reward_rate_bonus(
    p_user_id,
    v_task.reward_config_id,
    'task',
    v_progress.id,
    p_idempotency_key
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
