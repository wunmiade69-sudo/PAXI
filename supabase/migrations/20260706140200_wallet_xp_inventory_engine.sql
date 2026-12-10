-- ============================================================================
-- PAXI Sprint 3 - Wallet / Reward / Treasury / Reward Pool Engines
-- Part 3a: Wallet Engine + XP credit + Inventory adjustment primitives
-- ============================================================================

-- ----------------------------------------------------------------------------
-- wallet_adjust_balance
-- The ONLY sanctioned way to change wallets.balance_points/tokens/usdt.
-- Locks the wallet row (FOR UPDATE) to serialize concurrent changes to
-- the same wallet, rejects the operation if it would go negative, and
-- writes the wallet_transactions ledger row atomically with the
-- balance change - both succeed or both roll back together.
-- ----------------------------------------------------------------------------
create or replace function public.wallet_adjust_balance(
  p_user_id uuid,
  p_currency public.currency_type,
  p_direction public.ledger_direction,
  p_amount numeric,
  p_reference_type text,
  p_reference_id uuid,
  p_description text,
  p_idempotency_key text
)
returns public.wallet_transactions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_claim_id uuid;
  v_existing jsonb;
  v_wallet public.wallets;
  v_new_balance numeric(30, 8);
  v_tx public.wallet_transactions;
begin
  if p_amount <= 0 then
    raise exception 'amount must be positive';
  end if;

  v_claim_id := public.claim_idempotency_key('wallet_transaction', p_idempotency_key, p_user_id);
  if v_claim_id is null then
    v_existing := public.get_idempotent_result('wallet_transaction', p_idempotency_key);
    if v_existing is null then
      raise exception 'Wallet operation % is already being processed', p_idempotency_key;
    end if;
    select * into v_tx from public.wallet_transactions where id = (v_existing ->> 'id')::uuid;
    return v_tx;
  end if;

  select * into v_wallet from public.wallets where user_id = p_user_id for update;
  if not found then
    raise exception 'wallet not found for user %', p_user_id;
  end if;

  if p_currency = 'points' then
    v_new_balance := v_wallet.balance_points
      + (case when p_direction = 'credit' then p_amount else -p_amount end);
  elsif p_currency = 'tokens' then
    v_new_balance := v_wallet.balance_tokens
      + (case when p_direction = 'credit' then p_amount else -p_amount end);
  else
    v_new_balance := v_wallet.balance_usdt
      + (case when p_direction = 'credit' then p_amount else -p_amount end);
  end if;

  if v_new_balance < 0 then
    raise exception 'insufficient % balance for user %', p_currency, p_user_id;
  end if;

  perform set_config('paxi.allow_balance_update', 'on', true);

  if p_currency = 'points' then
    update public.wallets set balance_points = v_new_balance where id = v_wallet.id;
  elsif p_currency = 'tokens' then
    update public.wallets set balance_tokens = v_new_balance where id = v_wallet.id;
  else
    update public.wallets set balance_usdt = v_new_balance where id = v_wallet.id;
  end if;

  perform set_config('paxi.allow_balance_update', 'off', true);

  insert into public.wallet_transactions (
    user_id, wallet_id, currency, direction, amount, balance_after,
    reference_type, reference_id, description
  ) values (
    p_user_id, v_wallet.id, p_currency, p_direction, p_amount, v_new_balance,
    p_reference_type, p_reference_id, p_description
  )
  returning * into v_tx;

  update public.idempotency_keys
  set result = jsonb_build_object('id', v_tx.id)
  where id = v_claim_id;

  return v_tx;
end;
$$;

revoke execute on function public.wallet_adjust_balance(
  uuid, public.currency_type, public.ledger_direction, numeric, text, uuid, text, text
) from public;
grant execute on function public.wallet_adjust_balance(
  uuid, public.currency_type, public.ledger_direction, numeric, text, uuid, text, text
) to service_role;

-- ----------------------------------------------------------------------------
-- credit_xp
-- The ONLY sanctioned way to change user_xp.current_xp. Deliberately
-- credit-only (no debit direction) - XP is not currently spendable.
-- Does not compute level-ups; that belongs to the future XP & Level
-- Engine sprint.
-- ----------------------------------------------------------------------------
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

  perform set_config('paxi.allow_xp_update', 'on', true);
  update public.user_xp set current_xp = v_new_xp where id = v_row.id;
  perform set_config('paxi.allow_xp_update', 'off', true);

  insert into public.user_xp_transactions (
    user_id, direction, amount, balance_after, reference_type, reference_id
  ) values (
    p_user_id, 'credit', p_amount, v_new_xp, p_reference_type, p_reference_id
  )
  returning * into v_tx;

  update public.idempotency_keys
  set result = jsonb_build_object('id', v_tx.id)
  where id = v_claim_id;

  return v_tx;
end;
$$;

revoke execute on function public.credit_xp(uuid, numeric, text, uuid, text) from public;
grant execute on function public.credit_xp(uuid, numeric, text, uuid, text) to service_role;

-- ----------------------------------------------------------------------------
-- inventory_adjust_quantity
-- The ONLY sanctioned way to change user_inventory.quantity. Creates
-- the ownership row on first grant (on conflict do nothing) so callers
-- don't need to pre-provision inventory rows per item.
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
  v_row public.user_inventory;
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

  insert into public.user_inventory (user_id, item_id, quantity)
  values (p_user_id, p_item_id, 0)
  on conflict (user_id, item_id) do nothing;

  select * into v_row from public.user_inventory
  where user_id = p_user_id and item_id = p_item_id
  for update;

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
