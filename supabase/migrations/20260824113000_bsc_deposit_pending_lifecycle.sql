-- BSC-only deposit verification refinement. A verified receipt creates or
-- refreshes a review record; only admin_review_bsc_deposit may credit USDT.

create or replace function public.record_verified_bsc_deposit(
  p_user_id uuid,
  p_tx_hash text,
  p_amount numeric,
  p_from_address text,
  p_to_address text,
  p_confirmations integer,
  p_chain_id bigint,
  p_token_contract text,
  p_transfer_log_index integer,
  p_block_number bigint,
  p_receipt_status text,
  p_verification_metadata jsonb default '{}'::jsonb
)
returns public.deposits
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_deposit public.deposits;
  v_wallet public.wallets;
  v_tx_hash text := lower(trim(p_tx_hash));
  v_review_status text;
  v_previous_review_status text;
begin
  if p_user_id is null then
    raise exception 'authenticated user is required';
  end if;
  if v_tx_hash !~ '^0x[0-9a-f]{64}$' then
    raise exception 'invalid BSC transaction hash';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'verified BSC USDT amount must be positive';
  end if;
  if p_chain_id <> 56 then
    raise exception 'only BSC chain id 56 is permitted';
  end if;
  if lower(trim(p_token_contract)) <> '0x55d398326f99059ff775485246999027b3197955' then
    raise exception 'only the configured BSC USDT contract is permitted';
  end if;
  if p_to_address is null or lower(trim(p_to_address)) !~ '^0x[0-9a-f]{40}$' then
    raise exception 'invalid BSC recipient';
  end if;
  if lower(coalesce(p_receipt_status, '')) <> '0x1' then
    raise exception 'BSC receipt did not succeed';
  end if;

  v_review_status := case
    when greatest(coalesce(p_confirmations, 0), 0) >= 12 then 'pending'
    else 'awaiting_confirmations'
  end;

  select * into v_deposit
  from public.deposits
  where tx_hash = v_tx_hash
  for update;

  if found then
    if v_deposit.user_id <> p_user_id then
      raise exception 'this BSC transaction hash has already been submitted';
    end if;

    if v_deposit.review_status in ('approved', 'rejected') then
      return v_deposit;
    end if;

    if v_deposit.amount <> p_amount
       or lower(v_deposit.from_address) <> lower(trim(p_from_address))
       or lower(v_deposit.to_address) <> lower(trim(p_to_address))
       or lower(coalesce(v_deposit.token_contract, '')) <> lower(trim(p_token_contract))
       or coalesce(v_deposit.transfer_log_index, -1) <> coalesce(p_transfer_log_index, -1) then
      raise exception 'BSC verification details conflict with the existing deposit record';
    end if;

    v_previous_review_status := v_deposit.review_status;

    update public.deposits
    set confirmations = greatest(coalesce(v_deposit.confirmations, 0), greatest(coalesce(p_confirmations, 0), 0)),
        review_status = v_review_status,
        block_number = coalesce(v_deposit.block_number, p_block_number),
        receipt_status = p_receipt_status,
        verification_metadata = coalesce(v_deposit.verification_metadata, '{}'::jsonb)
          || coalesce(p_verification_metadata, '{}'::jsonb)
    where id = v_deposit.id
    returning * into v_deposit;

    if v_deposit.review_status = 'pending' and v_previous_review_status <> 'pending' then
      insert into public.deposit_review_events (deposit_id, event_type, actor_user_id, metadata)
      values (
        v_deposit.id,
        'verified_pending',
        p_user_id,
        jsonb_build_object('chain_id', p_chain_id, 'tx_hash', v_tx_hash, 'block_number', p_block_number)
      );
    end if;

    return v_deposit;
  end if;

  select * into v_wallet
  from public.wallets
  where user_id = p_user_id
  for update;

  if not found then
    raise exception 'wallet is not available';
  end if;

  insert into public.deposits (
    user_id, currency, amount, tx_hash, from_address, to_address, network,
    confirmations, status, review_status, chain_id, token_contract,
    transfer_log_index, block_number, receipt_status, verification_metadata
  ) values (
    p_user_id, 'usdt', p_amount, v_tx_hash, lower(trim(p_from_address)),
    lower(trim(p_to_address)), 'BSC', greatest(coalesce(p_confirmations, 0), 0),
    'pending', v_review_status, p_chain_id, lower(trim(p_token_contract)),
    p_transfer_log_index, p_block_number, p_receipt_status,
    coalesce(p_verification_metadata, '{}'::jsonb)
  ) on conflict (tx_hash) do nothing
  returning * into v_deposit;

  if not found then
    select * into v_deposit
    from public.deposits
    where tx_hash = v_tx_hash
    for update;

    if v_deposit.user_id <> p_user_id then
      raise exception 'this BSC transaction hash has already been submitted';
    end if;
    return v_deposit;
  end if;

  -- Immutable audit row only; balance_after is the unchanged current balance.
  insert into public.wallet_transactions (
    user_id, wallet_id, currency, direction, amount, balance_after,
    reference_type, reference_id, description, status
  ) values (
    p_user_id, v_wallet.id, 'usdt', 'credit', p_amount, v_wallet.balance_usdt,
    'deposit_review', v_deposit.id,
    'Verified BSC USDT deposit awaiting administrator approval', 'pending'
  );

  insert into public.deposit_review_events (
    deposit_id, event_type, actor_user_id, metadata
  ) values (
    v_deposit.id,
    case when v_review_status = 'pending' then 'verified_pending' else 'awaiting_confirmations' end,
    p_user_id,
    jsonb_build_object('chain_id', p_chain_id, 'tx_hash', v_tx_hash, 'block_number', p_block_number)
  );

  return v_deposit;
end;
$$;

revoke all on function public.record_verified_bsc_deposit(
  uuid, text, numeric, text, text, integer, bigint, text, integer, bigint, text, jsonb
) from public, anon, authenticated;
grant execute on function public.record_verified_bsc_deposit(
  uuid, text, numeric, text, text, integer, bigint, text, integer, bigint, text, jsonb
) to service_role;
