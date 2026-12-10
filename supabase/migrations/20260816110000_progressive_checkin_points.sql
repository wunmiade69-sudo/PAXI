-- PAXI Season 0 - Progressive Daily Check-in Points
-- Day 1 = 200 Points; each consecutive day adds 200 Points.
-- Mystery Box prices, pools, and reward logic are intentionally untouched.

insert into public.reward_pools (
  season_id,
  name,
  category,
  currency,
  total_allocated,
  total_distributed,
  is_active
)
values (
  (select id from public.seasons where season_number = 0 limit 1),
  'Daily Check-in Points Pool',
  'daily_checkin',
  'points',
  10000000,
  0,
  true
)
on conflict (name) do update set
  currency = 'points',
  category = 'daily_checkin',
  total_allocated = greatest(public.reward_pools.total_allocated, excluded.total_allocated),
  is_active = true;

insert into public.reward_config (
  code,
  label,
  type,
  currency_type,
  amount,
  description,
  is_active
)
values
  (
    'checkin_progressive_points_dynamic',
    'Daily Check-in Points',
    'currency',
    'points',
    200,
    'Server-authoritative progressive reward: 200 Points multiplied by the consecutive streak day.',
    true
  ),
  ('checkin_progressive_points_day_1', 'Daily Check-in: Day 1', 'currency', 'points', 200, 'Daily check-in Points reward for the first consecutive day.', true),
  ('checkin_progressive_points_day_2', 'Daily Check-in: Day 2', 'currency', 'points', 400, 'Daily check-in Points reward for the second consecutive day.', true),
  ('checkin_progressive_points_day_3', 'Daily Check-in: Day 3', 'currency', 'points', 600, 'Daily check-in Points reward for the third consecutive day.', true),
  ('checkin_progressive_points_day_4', 'Daily Check-in: Day 4', 'currency', 'points', 800, 'Daily check-in Points reward for the fourth consecutive day.', true),
  ('checkin_progressive_points_day_5', 'Daily Check-in: Day 5', 'currency', 'points', 1000, 'Daily check-in Points reward for the fifth consecutive day.', true),
  ('checkin_progressive_points_day_6', 'Daily Check-in: Day 6', 'currency', 'points', 1200, 'Daily check-in Points reward for the sixth consecutive day.', true),
  ('checkin_progressive_points_day_7', 'Daily Check-in: Day 7', 'currency', 'points', 1400, 'Daily check-in Points reward for the seventh consecutive day.', true)
on conflict (code) do update set
  label = excluded.label,
  type = excluded.type,
  currency_type = excluded.currency_type,
  amount = excluded.amount,
  description = excluded.description,
  is_active = true;

update public.checkin_config as config
set
  reward_config_id = reward.id,
  reward_pool_id = pool.id,
  is_active = true,
  updated_at = now()
from (
  values
    (1, 'checkin_progressive_points_day_1'),
    (2, 'checkin_progressive_points_day_2'),
    (3, 'checkin_progressive_points_day_3'),
    (4, 'checkin_progressive_points_day_4'),
    (5, 'checkin_progressive_points_day_5'),
    (6, 'checkin_progressive_points_day_6'),
    (7, 'checkin_progressive_points_day_7')
) as expected(day_number, reward_code)
join public.reward_config as reward on reward.code = expected.reward_code
join public.reward_pools as pool on pool.name = 'Daily Check-in Points Pool'
where config.day_number = expected.day_number;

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

  v_streak := case
    when v_last.id is not null then v_last.streak_count + 1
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
