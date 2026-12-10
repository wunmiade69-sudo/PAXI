-- ============================================================================
-- PAXI Sprint 3 - Wallet / Reward / Treasury / Reward Pool Engines
-- Part 3b: Treasury Engine + Reward Pool Engine
-- ============================================================================

-- ----------------------------------------------------------------------------
-- treasury_adjust_balance
-- The ONLY sanctioned way to change treasury_accounts.balance.
-- ----------------------------------------------------------------------------
create or replace function public.treasury_adjust_balance(
  p_account_id uuid,
  p_direction public.ledger_direction,
  p_amount numeric,
  p_reference_type text,
  p_reference_id uuid,
  p_created_by uuid,
  p_idempotency_key text
)
returns public.treasury_transactions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_claim_id uuid;
  v_existing jsonb;
  v_account public.treasury_accounts;
  v_new_balance numeric(30, 8);
  v_tx public.treasury_transactions;
begin
  if p_amount <= 0 then
    raise exception 'amount must be positive';
  end if;

  v_claim_id := public.claim_idempotency_key('treasury_transaction', p_idempotency_key, null);
  if v_claim_id is null then
    v_existing := public.get_idempotent_result('treasury_transaction', p_idempotency_key);
    if v_existing is null then
      raise exception 'Treasury operation % is already being processed', p_idempotency_key;
    end if;
    select * into v_tx from public.treasury_transactions where id = (v_existing ->> 'id')::uuid;
    return v_tx;
  end if;

  select * into v_account from public.treasury_accounts
  where id = p_account_id and is_active = true
  for update;
  if not found then
    raise exception 'treasury account % not found or inactive', p_account_id;
  end if;

  v_new_balance := v_account.balance
    + (case when p_direction = 'credit' then p_amount else -p_amount end);

  if v_new_balance < 0 then
    raise exception 'insufficient treasury balance for account %', p_account_id;
  end if;

  perform set_config('paxi.allow_treasury_update', 'on', true);
  update public.treasury_accounts set balance = v_new_balance where id = v_account.id;
  perform set_config('paxi.allow_treasury_update', 'off', true);

  insert into public.treasury_transactions (
    account_id, direction, amount, reference_type, reference_id, created_by
  ) values (
    p_account_id, p_direction, p_amount, p_reference_type, p_reference_id, p_created_by
  )
  returning * into v_tx;

  update public.idempotency_keys
  set result = jsonb_build_object('id', v_tx.id)
  where id = v_claim_id;

  return v_tx;
end;
$$;

revoke execute on function public.treasury_adjust_balance(
  uuid, public.ledger_direction, numeric, text, uuid, uuid, text
) from public;
grant execute on function public.treasury_adjust_balance(
  uuid, public.ledger_direction, numeric, text, uuid, uuid, text
) to service_role;

-- ----------------------------------------------------------------------------
-- reward_pool_deduct
-- The ONLY sanctioned way to change reward_pools.total_distributed.
-- Debit-only by design: this sprint's requirement is "reward pools are
-- deducted before users are credited" - topping up total_allocated is
-- an admin/treasury concern for a later sprint, not built here.
-- ----------------------------------------------------------------------------
create or replace function public.reward_pool_deduct(
  p_pool_id uuid,
  p_amount numeric,
  p_reference_type text,
  p_reference_id uuid,
  p_created_by uuid,
  p_idempotency_key text
)
returns public.reward_pool_transactions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_claim_id uuid;
  v_existing jsonb;
  v_pool public.reward_pools;
  v_remaining numeric(30, 8);
  v_tx public.reward_pool_transactions;
begin
  if p_amount <= 0 then
    raise exception 'amount must be positive';
  end if;

  v_claim_id := public.claim_idempotency_key('reward_pool_transaction', p_idempotency_key, null);
  if v_claim_id is null then
    v_existing := public.get_idempotent_result('reward_pool_transaction', p_idempotency_key);
    if v_existing is null then
      raise exception 'Reward pool operation % is already being processed', p_idempotency_key;
    end if;
    select * into v_tx from public.reward_pool_transactions where id = (v_existing ->> 'id')::uuid;
    return v_tx;
  end if;

  select * into v_pool from public.reward_pools
  where id = p_pool_id and is_active = true
  for update;
  if not found then
    raise exception 'reward pool % not found or inactive', p_pool_id;
  end if;

  v_remaining := v_pool.total_allocated - v_pool.total_distributed;
  if p_amount > v_remaining then
    raise exception 'reward pool % exhausted: requested %, remaining %', p_pool_id, p_amount, v_remaining;
  end if;

  perform set_config('paxi.allow_pool_update', 'on', true);
  update public.reward_pools
  set total_distributed = total_distributed + p_amount
  where id = v_pool.id;
  perform set_config('paxi.allow_pool_update', 'off', true);

  insert into public.reward_pool_transactions (
    pool_id, direction, amount, reference_type, reference_id, created_by
  ) values (
    p_pool_id, 'debit', p_amount, p_reference_type, p_reference_id, p_created_by
  )
  returning * into v_tx;

  update public.idempotency_keys
  set result = jsonb_build_object('id', v_tx.id)
  where id = v_claim_id;

  return v_tx;
end;
$$;

revoke execute on function public.reward_pool_deduct(
  uuid, numeric, text, uuid, uuid, text
) from public;
grant execute on function public.reward_pool_deduct(
  uuid, numeric, text, uuid, uuid, text
) to service_role;
