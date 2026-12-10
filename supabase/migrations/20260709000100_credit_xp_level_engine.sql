-- ============================================================================
-- PAXI Sprint 6 - XP, Levels & Achievement Engine
-- Part B: Level Engine (credit_xp extended) + item supply cap
--
-- credit_xp() is the single choke point every XP source already goes
-- through (Sprint 3) - putting level-up detection here means ANY
-- current or future caller (check-ins, tasks, mining, and anything
-- later) gets correct, automatic leveling for free, with zero extra
-- wiring at the call site. XP is credit-only (enforced since Sprint 3)
-- and current_level only ever increases here - neither ever resets.
-- ============================================================================

create or replace function public.credit_xp(
  p_user_id uuid,
  p_amount numeric,
  p_reference_type text,
  p_reference_id uuid,
  p_idempotency_key text
)
returns public.user_xp_transactions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_claim_id uuid;
  v_existing jsonb;
  v_row public.user_xp;
  v_new_xp numeric(20, 4);
  v_tx public.user_xp_transactions;
  v_level public.levels_config;
  v_previous_level int;
  v_final_level int;
begin
  if p_amount <= 0 then
    raise exception 'xp amount must be positive';
  end if;

  v_claim_id := public.claim_idempotency_key('xp_transaction', p_idempotency_key, p_user_id);
  if v_claim_id is null then
    v_existing := public.get_idempotent_result('xp_transaction', p_idempotency_key);
    if v_existing is null then
      raise exception 'XP operation % is already being processed', p_idempotency_key;
    end if;
    select * into v_tx from public.user_xp_transactions where id = (v_existing ->> 'id')::uuid;
    return v_tx;
  end if;

  select * into v_row from public.user_xp where user_id = p_user_id for update;
  if not found then
    raise exception 'user_xp not found for user %', p_user_id;
  end if;

  v_new_xp := v_row.current_xp + p_amount;
  v_previous_level := v_row.current_level;
  v_final_level := v_previous_level;

  perform set_config('paxi.allow_xp_update', 'on', true);
  update public.user_xp set current_xp = v_new_xp where id = v_row.id;
  perform set_config('paxi.allow_xp_update', 'off', true);

  insert into public.user_xp_transactions (
    user_id, direction, amount, balance_after, reference_type, reference_id
  ) values (
    p_user_id, 'credit', p_amount, v_new_xp, p_reference_type, p_reference_id
  )
  returning * into v_tx;

  -- Level Engine: every threshold crossed by this one credit, driven
  -- entirely by levels_config (no hardcoded thresholds). A single large
  -- XP grant can cross multiple levels at once - each crossed level
  -- that has its own reward is granted individually, with its own
  -- idempotency sub-key so a retry of this same credit never re-grants.
  for v_level in
    select * from public.levels_config
    where is_active = true
      and level_number > v_previous_level
      and xp_required <= v_new_xp
    order by level_number asc
  loop
    v_final_level := v_level.level_number;

    if v_level.reward_config_id is not null then
      perform public.grant_reward(
        p_user_id,
        v_level.reward_config_id,
        v_level.reward_pool_id,
        'level_up',
        v_level.id,
        p_idempotency_key || ':level:' || v_level.level_number
      );
    end if;
  end loop;

  if v_final_level <> v_previous_level then
    perform set_config('paxi.allow_xp_update', 'on', true);
    update public.user_xp set current_level = v_final_level where id = v_row.id;
    perform set_config('paxi.allow_xp_update', 'off', true);

    insert into public.user_level_ups (user_id, previous_level, new_level, xp_at_levelup)
    values (p_user_id, v_previous_level, v_final_level, v_new_xp);

    -- Decoupled integration points: a "reach level 100" achievement
    -- (set_max, so it survives correctly even though level never
    -- decreases anyway) and a "leveled up" daily task both become
    -- possible with zero knowledge of this function's internals.
    perform public.report_achievement_event(p_user_id, 'reach_level', v_final_level, 'set_max');
    perform public.report_task_event(p_user_id, 'level_up', 1);
  end if;

  update public.idempotency_keys
  set result = jsonb_build_object('id', v_tx.id)
  where id = v_claim_id;

  return v_tx;
end;
$$;

revoke execute on function public.credit_xp(uuid, numeric, text, uuid, text) from public;
grant execute on function public.credit_xp(uuid, numeric, text, uuid, text) to service_role;

-- ----------------------------------------------------------------------------
-- inventory_adjust_quantity extended with the max_supply cap.
--
-- The cap only ever blocks a credit that would make the caller a NEW
-- owner (their balance is currently zero) of a max_supply-limited item.
-- Existing owners topping up quantity, and any debit, are never capped.
-- The item row is locked (FOR UPDATE) for the duration of the check +
-- write, so concurrent "new owner" grants for the same item are
-- serialized - this is what makes "first 200" and "3,000 owners" exact
-- guarantees rather than races that could overshoot under load.
-- ----------------------------------------------------------------------------
create or replace function public.inventory_adjust_quantity(
  p_user_id uuid,
  p_item_id uuid,
  p_direction public.ledger_direction,
  p_quantity numeric,
  p_reference_type text,
  p_reference_id uuid,
  p_idempotency_key text
)
returns public.inventory_transactions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_claim_id uuid;
  v_existing jsonb;
  v_item public.items;
  v_row public.user_inventory;
  v_owner_count int;
  v_new_qty numeric(20, 4);
  v_tx public.inventory_transactions;
begin
  if p_quantity <= 0 then
    raise exception 'quantity must be positive';
  end if;

  v_claim_id := public.claim_idempotency_key('inventory_transaction', p_idempotency_key, p_user_id);
  if v_claim_id is null then
    v_existing := public.get_idempotent_result('inventory_transaction', p_idempotency_key);
    if v_existing is null then
      raise exception 'Inventory operation % is already being processed', p_idempotency_key;
    end if;
    select * into v_tx from public.inventory_transactions where id = (v_existing ->> 'id')::uuid;
    return v_tx;
  end if;

  select * into v_item from public.items where id = p_item_id for update;
  if not found then
    raise exception 'item % not found', p_item_id;
  end if;

  insert into public.user_inventory (user_id, item_id, quantity)
  values (p_user_id, p_item_id, 0)
  on conflict (user_id, item_id) do nothing;

  select * into v_row from public.user_inventory
  where user_id = p_user_id and item_id = p_item_id
  for update;

  if p_direction = 'credit' and v_item.max_supply is not null and v_row.quantity = 0 then
    select count(*) into v_owner_count
    from public.user_inventory
    where item_id = p_item_id and quantity > 0;

    if v_owner_count >= v_item.max_supply then
      raise exception 'item % has reached its supply cap of %', p_item_id, v_item.max_supply;
    end if;
  end if;

  v_new_qty := v_row.quantity + (case when p_direction = 'credit' then p_quantity else -p_quantity end);

  if v_new_qty < 0 then
    raise exception 'insufficient item quantity for user % item %', p_user_id, p_item_id;
  end if;

  perform set_config('paxi.allow_inventory_update', 'on', true);
  update public.user_inventory set quantity = v_new_qty where id = v_row.id;
  perform set_config('paxi.allow_inventory_update', 'off', true);

  insert into public.inventory_transactions (
    user_id, item_id, direction, quantity, reference_type, reference_id
  ) values (
    p_user_id, p_item_id, p_direction, p_quantity, p_reference_type, p_reference_id
  )
  returning * into v_tx;

  update public.idempotency_keys
  set result = jsonb_build_object('id', v_tx.id)
  where id = v_claim_id;

  return v_tx;
end;
$$;

revoke execute on function public.inventory_adjust_quantity(
  uuid, uuid, public.ledger_direction, numeric, text, uuid, text
) from public;
grant execute on function public.inventory_adjust_quantity(
  uuid, uuid, public.ledger_direction, numeric, text, uuid, text
) to service_role;
