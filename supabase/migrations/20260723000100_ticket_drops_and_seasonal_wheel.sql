-- ============================================================================
-- PAXI - Seasonal Spin Wheel + Lucky Draw Ticket Drops
--
-- 1. spin_wheel_config gets season_id (only relevant for wheel_type =
--    'seasonal' - the wheel is only spinnable while that season's
--    is_active = true and now() falls in its starts_at/ends_at window).
-- 2. spin_wheel_config and mystery_box_config both get a ticket-drop
--    chance/quantity so admin can make either occasionally award bonus
--    Lucky Draw tickets on top of the normal reward.
-- 3. spin_wheel_spin() and open_mystery_box() are redefined to enforce
--    the season gate and roll the ticket drop.
-- ============================================================================

alter table public.spin_wheel_config
  add column season_id uuid references public.seasons (id),
  add column ticket_drop_chance numeric(5, 4) not null default 0 check (ticket_drop_chance >= 0 and ticket_drop_chance <= 1),
  add column ticket_drop_quantity int not null default 1 check (ticket_drop_quantity > 0);

alter table public.mystery_box_config
  add column ticket_drop_chance numeric(5, 4) not null default 0 check (ticket_drop_chance >= 0 and ticket_drop_chance <= 1),
  add column ticket_drop_quantity int not null default 1 check (ticket_drop_quantity > 0);

-- Seed the seasonal wheel row (inactive/unspinnable until admin attaches
-- an active season and flips is_active on).
insert into public.spin_wheel_config (wheel_type, name, description, cooldown_minutes, max_daily_spins, is_active)
values ('seasonal', 'Seasonal Spin', 'Limited-time wheel, only spinnable during an active season/event.', 0, 1, false)
on conflict (wheel_type) do nothing;

-- ----------------------------------------------------------------------------
-- spin_wheel_spin - adds seasonal gating + ticket drop on top of the
-- booster-aware version from the previous migration.
--
-- PostgreSQL cannot change a function's RETURNS TABLE shape with CREATE OR
-- REPLACE. Drop only this exact signature so the expanded return contract can
-- be installed while preserving the same public function name and arguments.
-- ----------------------------------------------------------------------------
drop function if exists public.spin_wheel_spin(uuid, public.spin_wheel_type, text);

create function public.spin_wheel_spin(
  p_user_id uuid,
  p_wheel_type public.spin_wheel_type,
  p_idempotency_key text
)
returns table (
  spin_history_id uuid,
  reward_config_id uuid,
  reward_label text,
  reward_type public.reward_type,
  currency_type public.currency_type,
  amount numeric,
  item_id uuid,
  item_quantity numeric,
  xp_amount numeric,
  winning_slot_color text,
  winning_slot_icon text,
  bonus_lucky_draw_tickets int
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_claim_id uuid;
  v_existing jsonb;
  v_wheel_config public.spin_wheel_config;
  v_season public.seasons;
  v_spin_reward public.spin_rewards;
  v_spin_history public.spin_history;
  v_total_weight numeric;
  v_random_value numeric;
  v_current_weight numeric := 0;
  v_reward_config public.reward_config;
  v_last_spin public.spin_history;
  v_daily_spins_count int;
  v_luck_multiplier numeric;
  v_avg_amount numeric;
  v_bonus_tickets int := 0;
begin
  v_claim_id := public.claim_idempotency_key('spin_wheel_spin', p_idempotency_key, p_user_id);
  if v_claim_id is null then
    v_existing := public.get_idempotent_result('spin_wheel_spin', p_idempotency_key);
    if v_existing is null then
      raise exception 'Spin operation % is already being processed', p_idempotency_key;
    end if;
    return query select
      (v_existing ->> 'spin_history_id')::uuid,
      (v_existing ->> 'reward_config_id')::uuid,
      (v_existing ->> 'reward_label')::text,
      (v_existing ->> 'reward_type')::public.reward_type,
      (v_existing ->> 'currency_type')::public.currency_type,
      (v_existing ->> 'amount')::numeric,
      (v_existing ->> 'item_id')::uuid,
      (v_existing ->> 'item_quantity')::numeric,
      (v_existing ->> 'xp_amount')::numeric,
      (v_existing ->> 'winning_slot_color')::text,
      (v_existing ->> 'winning_slot_icon')::text,
      coalesce((v_existing ->> 'bonus_lucky_draw_tickets')::int, 0);
    return;
  end if;

  select * into v_wheel_config
  from public.spin_wheel_config
  where wheel_type = p_wheel_type and is_active = true
  for update;

  if not found then
    raise exception 'Spin wheel config for type % not found or inactive', p_wheel_type;
  end if;

  -- Seasonal wheel is only spinnable while its attached season is
  -- actually running.
  if p_wheel_type = 'seasonal' then
    if v_wheel_config.season_id is null then
      raise exception 'Seasonal wheel has no season attached yet.';
    end if;
    select * into v_season from public.seasons where id = v_wheel_config.season_id;
    if not found or v_season.is_active is not true
       or now() < v_season.starts_at
       or (v_season.ends_at is not null and now() > v_season.ends_at) then
      raise exception 'The seasonal wheel is not currently active.';
    end if;
  end if;

  if v_wheel_config.cooldown_minutes > 0 then
    select * into v_last_spin
    from public.spin_history
    where user_id = p_user_id
      and spin_reward_id in (select id from public.spin_rewards where wheel_type = p_wheel_type)
    order by created_at desc
    limit 1;

    if v_last_spin.id is not null and now() < v_last_spin.created_at + make_interval(mins => v_wheel_config.cooldown_minutes) then
      raise exception 'Spin cooldown active for user %, try again after %',
        p_user_id, (v_last_spin.created_at + make_interval(mins => v_wheel_config.cooldown_minutes));
    end if;
  end if;

  if v_wheel_config.max_daily_spins is not null then
    select count(*) into v_daily_spins_count
    from public.spin_history
    where user_id = p_user_id
      and spin_reward_id in (select id from public.spin_rewards where wheel_type = p_wheel_type)
      and created_at >= date_trunc('day', now());

    if v_daily_spins_count >= v_wheel_config.max_daily_spins then
      raise exception 'Daily spin limit reached for user % and wheel type %', p_user_id, p_wheel_type;
    end if;
  end if;

  if v_wheel_config.ticket_item_id is not null then
    perform public.inventory_adjust_quantity(
      p_user_id, v_wheel_config.ticket_item_id, 'debit', 1,
      'spin_wheel_spin', v_claim_id, p_idempotency_key || ':ticket_debit'
    );
  end if;

  v_luck_multiplier := public.get_active_booster_multiplier(p_user_id, 'spin_luck');
  if v_luck_multiplier > 1 then
    select avg(rc.amount) into v_avg_amount
    from public.spin_rewards sr
    join public.reward_config rc on rc.id = sr.reward_config_id
    where sr.wheel_type = p_wheel_type and sr.is_active = true and rc.type = 'currency';
  end if;

  select sum(
    case
      when v_luck_multiplier > 1 then
        sr.probability_weight * (
          case when rc.type = 'currency' and rc.amount > coalesce(v_avg_amount, 0) then v_luck_multiplier
               else 1 / v_luck_multiplier end
        )
      else sr.probability_weight
    end
  ) into v_total_weight
  from public.spin_rewards sr
  join public.reward_config rc on rc.id = sr.reward_config_id
  where sr.wheel_type = p_wheel_type and sr.is_active = true;

  if v_total_weight is null or v_total_weight = 0 then
    raise exception 'No active spin rewards configured for wheel type %', p_wheel_type;
  end if;

  v_random_value := random() * v_total_weight;

  for v_spin_reward in
    select sr.* from public.spin_rewards sr
    join public.reward_config rc on rc.id = sr.reward_config_id
    where sr.wheel_type = p_wheel_type and sr.is_active = true
    order by sr.sort_order asc, sr.created_at asc
  loop
    v_current_weight := v_current_weight + (
      select
        case
          when v_luck_multiplier > 1 then
            sr2.probability_weight * (
              case when rc2.type = 'currency' and rc2.amount > coalesce(v_avg_amount, 0) then v_luck_multiplier
                   else 1 / v_luck_multiplier end
            )
          else sr2.probability_weight
        end
      from public.spin_rewards sr2
      join public.reward_config rc2 on rc2.id = sr2.reward_config_id
      where sr2.id = v_spin_reward.id
    );
    if v_random_value <= v_current_weight then
      exit;
    end if;
  end loop;

  if v_spin_reward.id is null then
    select * into v_spin_reward from public.spin_rewards
    where wheel_type = p_wheel_type and is_active = true
    order by probability_weight desc, sort_order asc, created_at asc
    limit 1;
  end if;

  if v_spin_reward.id is null then
    raise exception 'Failed to select a spin reward for wheel type %', p_wheel_type;
  end if;

  perform public.grant_reward(
    p_user_id, v_spin_reward.reward_config_id, v_spin_reward.reward_pool_id,
    'spin_wheel_spin', v_claim_id, p_idempotency_key || ':reward_grant'
  );

  -- Bonus Lucky Draw ticket drop (independent of the wheel's normal prize).
  if v_wheel_config.ticket_drop_chance > 0 and random() < v_wheel_config.ticket_drop_chance then
    v_bonus_tickets := v_wheel_config.ticket_drop_quantity;
    insert into public.lucky_draw_ticket_credits (user_id, quantity, source_type, source_id)
    values (p_user_id, v_bonus_tickets, 'spin', v_claim_id);
  end if;

  perform set_config('paxi.allow_spin_history_update', 'on', true);
  insert into public.spin_history (user_id, spin_reward_id, ticket_item_id)
  values (p_user_id, v_spin_reward.id, v_wheel_config.ticket_item_id)
  returning * into v_spin_history;
  perform set_config('paxi.allow_spin_history_update', 'off', true);

  select * into v_reward_config from public.reward_config where id = v_spin_reward.reward_config_id;

  update public.idempotency_keys
  set result = jsonb_build_object(
    'spin_history_id', v_spin_history.id,
    'reward_config_id', v_spin_reward.reward_config_id,
    'reward_label', v_reward_config.label,
    'reward_type', v_reward_config.type,
    'currency_type', v_reward_config.currency_type,
    'amount', v_reward_config.amount,
    'item_id', v_reward_config.item_id,
    'item_quantity', v_reward_config.item_quantity,
    'xp_amount', v_reward_config.xp_amount,
    'winning_slot_color', v_spin_reward.color,
    'winning_slot_icon', v_spin_reward.icon,
    'bonus_lucky_draw_tickets', v_bonus_tickets
  )
  where id = v_claim_id;

  return query select
    v_spin_history.id, v_spin_reward.reward_config_id, v_reward_config.label, v_reward_config.type,
    v_reward_config.currency_type, v_reward_config.amount, v_reward_config.item_id,
    v_reward_config.item_quantity, v_reward_config.xp_amount, v_spin_reward.color,
    v_spin_reward.icon, v_bonus_tickets;
end;
$$;

revoke execute on function public.spin_wheel_spin(uuid, public.spin_wheel_type, text) from public;
grant execute on function public.spin_wheel_spin(uuid, public.spin_wheel_type, text) to service_role;

-- ----------------------------------------------------------------------------
-- open_mystery_box - adds a ticket-drop roll on top of the normal reward.
--
-- PostgreSQL cannot change a function's RETURNS TABLE shape with CREATE OR
-- REPLACE, so replace only this exact function signature explicitly.
-- ----------------------------------------------------------------------------
drop function if exists public.open_mystery_box(uuid, uuid, text);

create function public.open_mystery_box(
  p_user_id uuid,
  p_box_item_id uuid,
  p_idempotency_key text
)
returns table (
  mystery_box_opening_id uuid,
  reward_config_id uuid,
  reward_label text,
  reward_type public.reward_type,
  currency_type public.currency_type,
  amount numeric,
  item_id uuid,
  item_quantity numeric,
  xp_amount numeric,
  bonus_lucky_draw_tickets int
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_claim_id uuid;
  v_existing jsonb;
  v_box_config public.mystery_box_config;
  v_mystery_box_reward public.mystery_box_rewards;
  v_mystery_box_opening public.mystery_box_openings;
  v_total_weight numeric;
  v_random_value numeric;
  v_current_weight numeric := 0;
  v_reward_config public.reward_config;
  v_bonus_tickets int := 0;
begin
  v_claim_id := public.claim_idempotency_key('mystery_box_open', p_idempotency_key, p_user_id);
  if v_claim_id is null then
    v_existing := public.get_idempotent_result('mystery_box_open', p_idempotency_key);
    if v_existing is null then
      raise exception 'Mystery box opening operation % is already being processed', p_idempotency_key;
    end if;
    return query select
      (v_existing ->> 'mystery_box_opening_id')::uuid,
      (v_existing ->> 'reward_config_id')::uuid,
      (v_existing ->> 'reward_label')::text,
      (v_existing ->> 'reward_type')::public.reward_type,
      (v_existing ->> 'currency_type')::public.currency_type,
      (v_existing ->> 'amount')::numeric,
      (v_existing ->> 'item_id')::uuid,
      (v_existing ->> 'item_quantity')::numeric,
      (v_existing ->> 'xp_amount')::numeric,
      coalesce((v_existing ->> 'bonus_lucky_draw_tickets')::int, 0);
    return;
  end if;

  select * into v_box_config
  from public.mystery_box_config
  where box_item_id = p_box_item_id and is_active = true
  for update;

  if not found then
    raise exception 'Mystery box config for item % not found or inactive', p_box_item_id;
  end if;

  perform public.inventory_adjust_quantity(
    p_user_id, p_box_item_id, 'debit', 1, 'mystery_box_open', v_claim_id, p_idempotency_key || ':box_debit'
  );

  if v_box_config.key_item_id is not null then
    perform public.inventory_adjust_quantity(
      p_user_id, v_box_config.key_item_id, 'debit', 1, 'mystery_box_open', v_claim_id, p_idempotency_key || ':key_debit'
    );
  end if;

  select sum(probability_weight) into v_total_weight
  from public.mystery_box_rewards
  where mystery_box_config_id = v_box_config.id and is_active = true;

  if v_total_weight is null or v_total_weight = 0 then
    raise exception 'No active mystery box rewards configured for box %', p_box_item_id;
  end if;

  v_random_value := random() * v_total_weight;

  for v_mystery_box_reward in
    select * from public.mystery_box_rewards
    where mystery_box_config_id = v_box_config.id and is_active = true
    order by probability_weight desc, created_at asc
  loop
    v_current_weight := v_current_weight + v_mystery_box_reward.probability_weight;
    if v_random_value <= v_current_weight then
      exit;
    end if;
  end loop;

  if v_mystery_box_reward.id is null then
    select * into v_mystery_box_reward from public.mystery_box_rewards
    where mystery_box_config_id = v_box_config.id and is_active = true
    order by probability_weight desc, created_at asc
    limit 1;
  end if;

  if v_mystery_box_reward.id is null then
    raise exception 'Failed to select a reward for mystery box %', p_box_item_id;
  end if;

  perform public.grant_reward(
    p_user_id, v_mystery_box_reward.reward_config_id, null,
    'mystery_box_open', v_claim_id, p_idempotency_key || ':reward_grant'
  );

  -- Bonus Lucky Draw ticket drop, independent of the box's normal prize.
  if v_box_config.ticket_drop_chance > 0 and random() < v_box_config.ticket_drop_chance then
    v_bonus_tickets := v_box_config.ticket_drop_quantity;
    insert into public.lucky_draw_ticket_credits (user_id, quantity, source_type, source_id)
    values (p_user_id, v_bonus_tickets, 'mystery_box', v_claim_id);
  end if;

  perform set_config('paxi.allow_mystery_box_openings_update', 'on', true);
  insert into public.mystery_box_openings (
    user_id, box_item_id, key_item_id, mystery_box_reward_id
  ) values (
    p_user_id, p_box_item_id, v_box_config.key_item_id, v_mystery_box_reward.id
  )
  returning * into v_mystery_box_opening;
  perform set_config('paxi.allow_mystery_box_openings_update', 'off', true);

  select * into v_reward_config from public.reward_config where id = v_mystery_box_reward.reward_config_id;

  update public.idempotency_keys
  set result = jsonb_build_object(
    'mystery_box_opening_id', v_mystery_box_opening.id,
    'reward_config_id', v_reward_config.id,
    'reward_label', v_reward_config.label,
    'reward_type', v_reward_config.type,
    'currency_type', v_reward_config.currency_type,
    'amount', v_reward_config.amount,
    'item_id', v_reward_config.item_id,
    'item_quantity', v_reward_config.item_quantity,
    'xp_amount', v_reward_config.xp_amount,
    'bonus_lucky_draw_tickets', v_bonus_tickets
  )
  where id = v_claim_id;

  return query select
    v_mystery_box_opening.id as mystery_box_opening_id,
    v_reward_config.id as reward_config_id,
    v_reward_config.label as reward_label,
    v_reward_config.type as reward_type,
    v_reward_config.currency_type as currency_type,
    v_reward_config.amount as amount,
    v_reward_config.item_id as item_id,
    v_reward_config.item_quantity as item_quantity,
    v_reward_config.xp_amount as xp_amount,
    v_bonus_tickets as bonus_lucky_draw_tickets;
end;
$$;

revoke execute on function public.open_mystery_box(uuid, uuid, text) from public;
grant execute on function public.open_mystery_box(uuid, uuid, text) to service_role;
