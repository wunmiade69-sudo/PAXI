-- ============================================================================
-- PAXI - Spin Prize Variety (USDT, Tickets, Points, Boosters) + Admin Weights
--
-- Adds a bonus_booster_id to spin_rewards so a segment can grant a free
-- booster activation (e.g. "2x Mining Booster, 1 hour") on top of its
-- normal currency/item reward - same "primary + bonus" pattern already
-- used for referral milestones (bonus_reward_config_id) and mystery
-- box/spin ticket drops. spin_wheel_spin is redefined once more to grant
-- it; nothing else in the function changes from the ticket-drop version.
-- ============================================================================

alter table public.spin_rewards
  add column bonus_booster_id uuid references public.boosters (id),
  add column bonus_booster_duration_minutes int;

-- PostgreSQL cannot change a function's RETURNS TABLE shape with CREATE OR
-- REPLACE. Replace only this exact signature to add the booster result column.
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
  bonus_lucky_draw_tickets int,
  bonus_booster_name text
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
  v_booster_name text := null;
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
      coalesce((v_existing ->> 'bonus_lucky_draw_tickets')::int, 0),
      (v_existing ->> 'bonus_booster_name')::text;
    return;
  end if;

  select * into v_wheel_config
  from public.spin_wheel_config
  where wheel_type = p_wheel_type and is_active = true
  for update;

  if not found then
    raise exception 'Spin wheel config for type % not found or inactive', p_wheel_type;
  end if;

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

  if v_wheel_config.ticket_drop_chance > 0 and random() < v_wheel_config.ticket_drop_chance then
    v_bonus_tickets := v_wheel_config.ticket_drop_quantity;
    insert into public.lucky_draw_ticket_credits (user_id, quantity, source_type, source_id)
    values (p_user_id, v_bonus_tickets, 'spin', v_claim_id);
  end if;

  -- Bonus booster grant: free activation, no wallet debit, mirrors
  -- purchase_booster's expiry-stacking behaviour.
  if v_spin_reward.bonus_booster_id is not null then
    declare
      v_booster public.boosters;
      v_current_ub public.user_boosters;
      v_starts_from timestamptz;
      v_duration int;
    begin
      select * into v_booster from public.boosters where id = v_spin_reward.bonus_booster_id and is_active = true;
      if v_booster.id is not null then
        v_duration := coalesce(v_spin_reward.bonus_booster_duration_minutes, v_booster.duration_minutes, 60);
        select * into v_current_ub from public.user_boosters
        where user_id = p_user_id and booster_id = v_booster.id and is_active = true
          and (expires_at is null or expires_at > now())
        order by activated_at desc limit 1;
        v_starts_from := greatest(now(), coalesce(v_current_ub.expires_at, now()));
        insert into public.user_boosters (user_id, booster_id, activated_at, expires_at, is_active, payment_reference_type, payment_reference_id)
        values (p_user_id, v_booster.id, now(), v_starts_from + make_interval(mins => v_duration), true, 'spin_wheel_spin', v_claim_id);
        v_booster_name := v_booster.name;
      end if;
    end;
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
    'bonus_lucky_draw_tickets', v_bonus_tickets,
    'bonus_booster_name', v_booster_name
  )
  where id = v_claim_id;

  return query select
    v_spin_history.id, v_spin_reward.reward_config_id, v_reward_config.label, v_reward_config.type,
    v_reward_config.currency_type, v_reward_config.amount, v_reward_config.item_id,
    v_reward_config.item_quantity, v_reward_config.xp_amount, v_spin_reward.color,
    v_spin_reward.icon, v_bonus_tickets, v_booster_name;
end;
$$;

revoke execute on function public.spin_wheel_spin(uuid, public.spin_wheel_type, text) from public;
grant execute on function public.spin_wheel_spin(uuid, public.spin_wheel_type, text) to service_role;

-- ----------------------------------------------------------------------------
-- Add USDT, extra Ticket odds, and a Booster prize to round out variety
-- ----------------------------------------------------------------------------
do $$
declare
  v_pool_id uuid;
  v_usdt_pool_id uuid;
  v_rc uuid;
  v_booster_id uuid;
begin
  select id into v_pool_id from public.reward_pools where name = 'Spin Wheel Points Pool';
  select id into v_usdt_pool_id from public.reward_pools where name = 'Spin Wheel USDT Pool';

  -- Normal wheel: small USDT slot
  insert into public.reward_config (code, label, type, currency_type, amount)
  values ('spin_normal_usdt_small', 'Spin: $0.05 USDT', 'currency', 'usdt', 0.05)
  on conflict (code) do nothing;
  select id into v_rc from public.reward_config where code = 'spin_normal_usdt_small';
  insert into public.spin_rewards (wheel_type, label, reward_config_id, reward_pool_id, probability_weight, color, icon, sort_order, is_active)
  values ('normal', (select label from public.reward_config where id = v_rc), v_rc, v_usdt_pool_id, 4, '#22C55E', '💵', 9, true)
  on conflict do nothing;

  -- Normal + VIP wheel: Mining Booster (2x, 1 hour) prize
  select id into v_booster_id from public.boosters where code = 'mining_booster_spin_prize';
  if v_booster_id is null then
    insert into public.boosters (code, name, description, effect_type, effect_value, duration_minutes, price_amount, price_currency, is_active, is_featured)
    values ('mining_booster_spin_prize', 'Mining Booster', '+100% mining rewards for 1 hour', 'mining_rate', 2, 60, 0, 'points', true, false)
    returning id into v_booster_id;
  end if;

  insert into public.reward_config (code, label, type, currency_type, amount)
  values ('spin_normal_booster_mining', 'Spin: Mining Booster (2x, 1h)', 'currency', 'points', 10)
  on conflict (code) do nothing;
  select id into v_rc from public.reward_config where code = 'spin_normal_booster_mining';
  insert into public.spin_rewards (wheel_type, label, reward_config_id, reward_pool_id, probability_weight, color, icon, sort_order, is_active, bonus_booster_id, bonus_booster_duration_minutes)
  values ('normal', (select label from public.reward_config where id = v_rc), v_rc, v_pool_id, 8, '#F97316', '⛏️', 10, true, v_booster_id, 60)
  on conflict do nothing;

  insert into public.reward_config (code, label, type, currency_type, amount)
  values ('spin_vip_booster_mining', 'VIP Spin: Mining Booster (2x, 2h)', 'currency', 'points', 20)
  on conflict (code) do nothing;
  select id into v_rc from public.reward_config where code = 'spin_vip_booster_mining';
  insert into public.spin_rewards (wheel_type, label, reward_config_id, reward_pool_id, probability_weight, color, icon, sort_order, is_active, bonus_booster_id, bonus_booster_duration_minutes)
  values ('vip', (select label from public.reward_config where id = v_rc), v_rc, v_pool_id, 10, '#F97316', '⛏️', 6, true, v_booster_id, 120)
  on conflict do nothing;

  -- VIP wheel: extra bonus ticket slot (on top of the existing normal one)
  select id into v_rc from public.reward_config where code = 'spin_normal_ticket';
  if v_rc is not null then
    insert into public.spin_rewards (wheel_type, label, reward_config_id, reward_pool_id, probability_weight, color, icon, sort_order, is_active)
    values ('vip', (select label from public.reward_config where id = v_rc), v_rc, null, 22, '#8B5CF6', '🎟️', 7, true)
    on conflict do nothing;
  end if;
end $$;
