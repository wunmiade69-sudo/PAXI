-- PAXI Season 0 - audited administrator streak restoration
-- Restores continuity for the next legitimate check-in without inserting a
-- rewarded user_checkins row or changing a wallet balance.

create table if not exists public.admin_streak_restores (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  restored_streak_count int not null check (restored_streak_count > 0 and restored_streak_count <= 100000),
  effective_date date not null,
  reason text not null check (char_length(btrim(reason)) between 3 and 500),
  created_by uuid not null references public.admin_users(id),
  created_at timestamptz not null default now(),
  unique (user_id, effective_date)
);

create index if not exists idx_admin_streak_restores_user_date
  on public.admin_streak_restores(user_id, effective_date desc);

alter table public.admin_streak_restores enable row level security;

create or replace function public.admin_restore_user_streak(
  p_actor_admin_user_id uuid,
  p_user_id uuid,
  p_streak_count int,
  p_reason text
)
returns public.admin_streak_restores
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin_id uuid;
  v_permissions jsonb;
  v_restore public.admin_streak_restores;
  v_effective_date date := ((now() at time zone 'utc')::date - 1);
begin
  select au.id, ar.permissions
    into v_admin_id, v_permissions
  from public.admin_users au
  join public.admin_roles ar on ar.id = au.role_id
  where au.id = p_actor_admin_user_id
    and au.is_active = true;

  if v_admin_id is null or coalesce((v_permissions -> 'streaks' ->> 'restore')::boolean, false) is not true then
    raise exception 'streak restore permission is required';
  end if;
  if not exists (select 1 from public.users where id = p_user_id) then
    raise exception 'user was not found';
  end if;
  if p_streak_count is null or p_streak_count < 1 or p_streak_count > 100000 then
    raise exception 'restored streak must be between 1 and 100000';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) < 3 or char_length(p_reason) > 500 then
    raise exception 'a reason between 3 and 500 characters is required';
  end if;
  if exists (
    select 1 from public.user_checkins
    where user_id = p_user_id and checkin_date = v_effective_date
  ) then
    raise exception 'the previous UTC day already has a check-in; no restore is needed';
  end if;
  insert into public.admin_streak_restores (user_id, restored_streak_count, effective_date, reason, created_by)
  values (p_user_id, p_streak_count, v_effective_date, btrim(p_reason), p_actor_admin_user_id)
  returning * into v_restore;

  insert into public.audit_logs (actor_type, actor_id, action, entity_type, entity_id, after_data)
  values (
    'admin', p_actor_admin_user_id, 'checkins.streak_restore', 'admin_streak_restores', v_restore.id,
    jsonb_build_object(
      'user_id', p_user_id,
      'restored_streak_count', p_streak_count,
      'effective_date', v_effective_date,
      'reason', btrim(p_reason)
    )
  );
  return v_restore;
end;
$$;

revoke all on function public.admin_restore_user_streak(uuid, uuid, int, text) from public;
grant execute on function public.admin_restore_user_streak(uuid, uuid, int, text) to service_role;

update public.admin_roles
set permissions = coalesce(permissions, '{}'::jsonb)
  || jsonb_build_object('streaks', jsonb_build_object('view', true, 'restore', true))
where name = 'Super Admin';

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
  v_restore public.admin_streak_restores;
  v_streak int;
  v_max_day int;
  v_cycle_day int;
  v_config public.checkin_config;
  v_dynamic_reward public.reward_config;
  v_points_pool public.reward_pools;
  v_reward_amount numeric(30, 8);
  v_reward_rate_multiplier numeric(20, 8);
  v_bonus_amount numeric(30, 8);
begin
  v_claim_id := public.claim_idempotency_key('checkin_claim', p_idempotency_key, p_user_id);
  if v_claim_id is null then
    v_existing := public.get_idempotent_result('checkin_claim', p_idempotency_key);
    if v_existing is null then
      raise exception 'Check-in % is already being processed', p_idempotency_key;
    end if;
    select * into v_checkin
    from public.user_checkins
    where id = (v_existing ->> 'id')::uuid;
    return v_checkin;
  end if;

  if exists (
    select 1
    from public.user_checkins
    where user_id = p_user_id
      and checkin_date = v_today
  ) then
    raise exception 'user % has already checked in today', p_user_id;
  end if;

  select * into v_last
  from public.user_checkins
  where user_id = p_user_id
    and checkin_date = v_yesterday;

  if v_last.id is null then
    select * into v_restore
    from public.admin_streak_restores
    where user_id = p_user_id
      and effective_date = v_yesterday
    order by created_at desc
    limit 1;
  end if;
  v_streak := case
    when v_last.id is not null then v_last.streak_count + 1
    when v_restore.id is not null then v_restore.restored_streak_count + 1
    else 1
  end;

  select max(day_number)
    into v_max_day
  from public.checkin_config
  where is_active = true;

  if v_max_day is null then
    raise exception 'daily check-in is not configured';
  end if;

  -- Preserve the existing configured cycle for optional XP rewards and other
  -- admin-managed check-in metadata. The currency reward itself is now
  -- progressive and does not reset after day 7.
  v_cycle_day := ((v_streak - 1) % v_max_day) + 1;

  select * into v_config
  from public.checkin_config
  where day_number = v_cycle_day
    and is_active = true;

  if v_config.id is null then
    raise exception 'no active check-in configuration for cycle day %', v_cycle_day;
  end if;

  select * into v_dynamic_reward
  from public.reward_config
  where code = 'checkin_progressive_points_dynamic'
    and is_active = true;

  if v_dynamic_reward.id is null then
    raise exception 'progressive daily check-in reward is not configured';
  end if;

  select * into v_points_pool
  from public.reward_pools
  where name = 'Daily Check-in Points Pool'
    and currency = 'points'
    and is_active = true
  for update;

  if v_points_pool.id is null then
    raise exception 'progressive daily check-in Points pool is not available';
  end if;

  v_reward_amount := round(v_dynamic_reward.amount * v_streak, 8);
  if v_reward_amount <= 0 then
    raise exception 'daily check-in reward must be positive';
  end if;

  insert into public.user_checkins (
    user_id,
    checkin_date,
    streak_count,
    reward_config_id
  ) values (
    p_user_id,
    v_today,
    v_streak,
    v_dynamic_reward.id
  )
  returning * into v_checkin;

  -- Reward pool and wallet are both updated in this transaction. The dynamic
  -- config remains the audit identity while the ledger records the streak-
  -- specific amount actually credited.
  perform public.reward_pool_deduct(
    v_points_pool.id,
    v_reward_amount,
    'checkin',
    v_checkin.id,
    null,
    p_idempotency_key || ':base_pool'
  );

  perform public.wallet_adjust_balance(
    p_user_id,
    'points',
    'credit',
    v_reward_amount,
    'checkin',
    v_checkin.id,
    'Daily check-in Points reward (streak day ' || v_streak || ')',
    p_idempotency_key || ':base_wallet'
  );

  insert into public.reward_claims (
    user_id,
    reward_config_id,
    reward_pool_id,
    reference_type,
    reference_id,
    idempotency_key
  ) values (
    p_user_id,
    v_dynamic_reward.id,
    v_points_pool.id,
    'checkin',
    v_checkin.id,
    p_idempotency_key || ':reward_claim'
  );

  v_reward_rate_multiplier := public.get_active_booster_multiplier(p_user_id, 'reward_rate');
  if v_reward_rate_multiplier > 1 then
    v_bonus_amount := round(v_reward_amount * (v_reward_rate_multiplier - 1), 8);
    if v_bonus_amount > 0 then
      perform public.reward_pool_deduct(
        v_points_pool.id,
        v_bonus_amount,
        'checkin_reward_rate_bonus',
        v_checkin.id,
        null,
        p_idempotency_key || ':reward_rate_pool'
      );

      perform public.wallet_adjust_balance(
        p_user_id,
        'points',
        'credit',
        v_bonus_amount,
        'checkin_reward_rate_bonus',
        v_checkin.id,
        'Check-in reward rate bonus (' || v_reward_rate_multiplier || 'x)',
        p_idempotency_key || ':reward_rate_wallet'
      );
    end if;
  end if;

  if v_config.xp_amount is not null then
    perform public.credit_xp(
      p_user_id,
      v_config.xp_amount,
      'checkin',
      v_checkin.id,
      p_idempotency_key || ':xp'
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
