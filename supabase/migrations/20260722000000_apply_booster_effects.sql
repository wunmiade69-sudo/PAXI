-- ============================================================================
-- PAXI - Apply Booster Effects
--
-- Redefines claim_mining_session() and spin_wheel_spin() to actually use
-- public.get_active_booster_multiplier() (added in the boosters
-- migration) instead of just storing "this user owns a booster."
--
-- mining_rate  -> bonus PAXI/points credited on top of the normal mining
--                 reward, drawn from the same reward pool.
-- xp_rate      -> bonus XP credited on top of the normal mining XP.
-- spin_luck    -> re-weights spin reward selection toward
--                 above-average-value rewards, proportional to the
--                 booster's effect_value (e.g. 1.5 = 50% more pull
--                 toward better-than-average rewards).
-- ============================================================================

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
  v_reward public.reward_config;
  v_mining_multiplier numeric;
  v_xp_multiplier numeric;
  v_bonus_amount numeric;
  v_bonus_xp numeric;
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

  -- Booster: mining_rate. Credits the *extra* portion on top of the base
  -- reward already granted above, drawn from the same pool so treasury
  -- accounting stays consistent.
  v_mining_multiplier := public.get_active_booster_multiplier(p_user_id, 'mining_rate');
  if v_mining_multiplier > 1 then
    select * into v_reward from public.reward_config where id = v_config.reward_config_id;
    if v_reward.type = 'currency' then
      v_bonus_amount := round(v_reward.amount * (v_mining_multiplier - 1), 8);
      if v_bonus_amount > 0 then
        perform public.reward_pool_deduct(
          v_config.reward_pool_id, v_bonus_amount, 'mining_session_booster', v_session.id,
          null, p_idempotency_key || ':booster_pool'
        );
        perform public.wallet_adjust_balance(
          p_user_id, v_reward.currency_type, 'credit', v_bonus_amount,
          'mining_session_booster', v_session.id,
          'Mining Booster bonus (' || v_mining_multiplier || 'x)',
          p_idempotency_key || ':booster_wallet'
        );
      end if;
    end if;
  end if;

  -- NEW in Sprint 6: bonus XP for this mining claim, if configured.
  if v_config.xp_amount is not null then
    perform public.credit_xp(
      p_user_id, v_config.xp_amount, 'mining_session', v_session.id, p_idempotency_key || ':xp'
    );

    -- Booster: xp_rate.
    v_xp_multiplier := public.get_active_booster_multiplier(p_user_id, 'xp_rate');
    if v_xp_multiplier > 1 then
      v_bonus_xp := round(v_config.xp_amount * (v_xp_multiplier - 1), 8);
      if v_bonus_xp > 0 then
        perform public.credit_xp(
          p_user_id, v_bonus_xp, 'mining_session_booster', v_session.id, p_idempotency_key || ':xp_booster'
        );
      end if;
    end if;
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

-- ----------------------------------------------------------------------------
-- spin_wheel_spin - re-weight reward selection using an active spin_luck
-- booster. Rewards priced above the average currency amount for this
-- wheel get their weight multiplied by the booster's effect_value;
-- rewards at/below average get divided by it. Total probability mass
-- is preserved (just redistributed), so a multiplier of 1 (no booster)
-- reproduces the exact original odds.
-- ----------------------------------------------------------------------------
create or replace function public.spin_wheel_spin(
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
  winning_slot_icon text
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_claim_id uuid;
  v_existing jsonb;
  v_wheel_config public.spin_wheel_config;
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
begin
  v_claim_id := public.claim_idempotency_key(
    'spin_wheel_spin',
    p_idempotency_key,
    p_user_id
  );
  if v_claim_id is null then
    v_existing := public.get_idempotent_result(
      'spin_wheel_spin',
      p_idempotency_key
    );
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
      (v_existing ->> 'winning_slot_icon')::text;
    return;
  end if;

  select * into v_wheel_config
  from public.spin_wheel_config
  where wheel_type = p_wheel_type and is_active = true
  for update;

  if not found then
    raise exception 'Spin wheel config for type % not found or inactive', p_wheel_type;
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
      p_user_id,
      v_wheel_config.ticket_item_id,
      'debit',
      1,
      'spin_wheel_spin',
      v_claim_id,
      p_idempotency_key || ':ticket_debit'
    );
  end if;

  -- Booster: spin_luck. Compute the average currency reward amount for
  -- this wheel so we know which rewards count as "above average".
  v_luck_multiplier := public.get_active_booster_multiplier(p_user_id, 'spin_luck');
  if v_luck_multiplier > 1 then
    select avg(rc.amount) into v_avg_amount
    from public.spin_rewards sr
    join public.reward_config rc on rc.id = sr.reward_config_id
    where sr.wheel_type = p_wheel_type and sr.is_active = true and rc.type = 'currency';
  end if;

  -- Select a reward, applying the luck re-weighting when active.
  select sum(
    case
      when v_luck_multiplier > 1 then
        sr.probability_weight * (
          case
            when rc.type = 'currency' and rc.amount > coalesce(v_avg_amount, 0) then v_luck_multiplier
            else 1 / v_luck_multiplier
          end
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
              case
                when rc2.type = 'currency' and rc2.amount > coalesce(v_avg_amount, 0) then v_luck_multiplier
                else 1 / v_luck_multiplier
              end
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
    p_user_id,
    v_spin_reward.reward_config_id,
    v_spin_reward.reward_pool_id,
    'spin_wheel_spin',
    v_claim_id,
    p_idempotency_key || ':reward_grant'
  );

  perform set_config('paxi.allow_spin_history_update', 'on', true);
  insert into public.spin_history (
    user_id, spin_reward_id, ticket_item_id
  ) values (
    p_user_id, v_spin_reward.id, v_wheel_config.ticket_item_id
  )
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
    'winning_slot_color', v_spin_reward.slot_color,
    'winning_slot_icon', v_spin_reward.slot_icon
  )
  where id = v_claim_id;

  return query select
    v_spin_history.id,
    v_spin_reward.reward_config_id,
    v_reward_config.label,
    v_reward_config.type,
    v_reward_config.currency_type,
    v_reward_config.amount,
    v_reward_config.item_id,
    v_reward_config.item_quantity,
    v_reward_config.xp_amount,
    v_spin_reward.slot_color,
    v_spin_reward.slot_icon;
end;
$$;

revoke execute on function public.spin_wheel_spin(uuid, public.spin_wheel_type, text) from public;
grant execute on function public.spin_wheel_spin(uuid, public.spin_wheel_type, text) to service_role;
