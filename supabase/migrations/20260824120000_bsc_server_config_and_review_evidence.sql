-- Fixed-address BSC deposit hardening: values passed to these service-only
-- routines come exclusively from Edge Function server secrets. Browser/global
-- config values are deliberately not part of the authorization boundary.

alter table public.deposits
  add column if not exists review_evidence_reference text;

drop function if exists public.record_verified_bsc_deposit(
  uuid, text, numeric, text, text, integer, bigint, text, integer, bigint, text, jsonb
);

create function public.record_verified_bsc_deposit(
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
  p_expected_usdt_contract text,
  p_expected_deposit_address text,
  p_confirmations_required integer,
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
  v_token_contract text := lower(trim(p_token_contract));
  v_to_address text := lower(trim(p_to_address));
  v_from_address text := lower(trim(p_from_address));
  v_expected_usdt_contract text := lower(trim(p_expected_usdt_contract));
  v_expected_deposit_address text := lower(trim(p_expected_deposit_address));
  v_review_status text;
  v_previous_review_status text;
begin
  if p_user_id is null then raise exception 'authenticated user is required'; end if;
  if v_tx_hash !~ '^0x[0-9a-f]{64}$' then raise exception 'invalid BSC transaction hash'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'verified BSC USDT amount must be positive'; end if;
  if p_chain_id <> 56 then raise exception 'only BSC chain id 56 is permitted'; end if;
  if v_token_contract !~ '^0x[0-9a-f]{40}$' or v_expected_usdt_contract !~ '^0x[0-9a-f]{40}$' then
    raise exception 'invalid configured BSC USDT contract';
  end if;
  if v_to_address !~ '^0x[0-9a-f]{40}$' or v_expected_deposit_address !~ '^0x[0-9a-f]{40}$' then
    raise exception 'invalid configured BSC recipient';
  end if;
  if v_from_address !~ '^0x[0-9a-f]{40}$' then raise exception 'invalid BSC sender'; end if;
  if v_token_contract <> v_expected_usdt_contract then raise exception 'BSC USDT contract does not match server configuration'; end if;
  if v_to_address <> v_expected_deposit_address then raise exception 'BSC recipient does not match server configuration'; end if;
  if p_confirmations_required is null or p_confirmations_required < 1 or p_confirmations_required > 250 then
    raise exception 'invalid BSC confirmation policy';
  end if;
  if lower(coalesce(p_receipt_status, '')) <> '0x1' then raise exception 'BSC receipt did not succeed'; end if;

  v_review_status := case
    when greatest(coalesce(p_confirmations, 0), 0) >= p_confirmations_required then 'pending'
    else 'awaiting_confirmations'
  end;

  select * into v_deposit from public.deposits where tx_hash = v_tx_hash for update;
  if found then
    if v_deposit.user_id <> p_user_id then raise exception 'this BSC transaction hash has already been submitted'; end if;
    if v_deposit.review_status in ('approved', 'rejected') then return v_deposit; end if;
    if v_deposit.amount <> p_amount
       or lower(v_deposit.from_address) <> v_from_address
       or lower(v_deposit.to_address) <> v_to_address
       or lower(coalesce(v_deposit.token_contract, '')) <> v_token_contract
       or coalesce(v_deposit.transfer_log_index, -1) <> coalesce(p_transfer_log_index, -1) then
      raise exception 'BSC verification details conflict with the existing deposit record';
    end if;

    v_previous_review_status := v_deposit.review_status;
    update public.deposits
    set confirmations = greatest(coalesce(v_deposit.confirmations, 0), greatest(coalesce(p_confirmations, 0), 0)),
        review_status = v_review_status,
        block_number = coalesce(v_deposit.block_number, p_block_number),
        receipt_status = p_receipt_status,
        verification_metadata = coalesce(v_deposit.verification_metadata, '{}'::jsonb) || coalesce(p_verification_metadata, '{}'::jsonb)
    where id = v_deposit.id
    returning * into v_deposit;

    if v_deposit.review_status = 'pending' and v_previous_review_status <> 'pending' then
      insert into public.deposit_review_events (deposit_id, event_type, actor_user_id, metadata)
      values (v_deposit.id, 'verified_pending', p_user_id,
        jsonb_build_object('chain_id', p_chain_id, 'tx_hash', v_tx_hash, 'block_number', p_block_number, 'confirmations_required', p_confirmations_required));
    end if;
    return v_deposit;
  end if;

  select * into v_wallet from public.wallets where user_id = p_user_id for update;
  if not found then raise exception 'wallet is not available'; end if;

  insert into public.deposits (
    user_id, currency, amount, tx_hash, from_address, to_address, network,
    confirmations, status, review_status, chain_id, token_contract,
    transfer_log_index, block_number, receipt_status, verification_metadata
  ) values (
    p_user_id, 'usdt', p_amount, v_tx_hash, v_from_address, v_to_address, 'BSC',
    greatest(coalesce(p_confirmations, 0), 0), 'pending', v_review_status, p_chain_id, v_token_contract,
    p_transfer_log_index, p_block_number, p_receipt_status, coalesce(p_verification_metadata, '{}'::jsonb)
  ) on conflict (tx_hash) do nothing returning * into v_deposit;

  if not found then
    select * into v_deposit from public.deposits where tx_hash = v_tx_hash for update;
    if v_deposit.user_id <> p_user_id then raise exception 'this BSC transaction hash has already been submitted'; end if;
    return v_deposit;
  end if;

  -- Audit intent only: this immutable pending row never changes balance_after.
  insert into public.wallet_transactions (
    user_id, wallet_id, currency, direction, amount, balance_after,
    reference_type, reference_id, description, status
  ) values (
    p_user_id, v_wallet.id, 'usdt', 'credit', p_amount, v_wallet.balance_usdt,
    'deposit_review', v_deposit.id,
    'Verified BSC USDT deposit awaiting administrator approval', 'pending'
  );

  insert into public.deposit_review_events (deposit_id, event_type, actor_user_id, metadata)
  values (
    v_deposit.id,
    case when v_review_status = 'pending' then 'verified_pending' else 'awaiting_confirmations' end,
    p_user_id,
    jsonb_build_object('chain_id', p_chain_id, 'tx_hash', v_tx_hash, 'block_number', p_block_number, 'confirmations_required', p_confirmations_required)
  );

  return v_deposit;
end;
$$;

revoke all on function public.record_verified_bsc_deposit(
  uuid, text, numeric, text, text, integer, bigint, text, integer, bigint, text, text, text, integer, jsonb
) from public, anon, authenticated;
grant execute on function public.record_verified_bsc_deposit(
  uuid, text, numeric, text, text, integer, bigint, text, integer, bigint, text, text, text, integer, jsonb
) to service_role;

drop function if exists public.admin_review_bsc_deposit(uuid, uuid, text, text);

create function public.admin_review_bsc_deposit(
  p_admin_user_id uuid,
  p_deposit_id uuid,
  p_action text,
  p_rejection_reason text default null,
  p_approval_evidence_reference text default null
)
returns public.deposits
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_deposit public.deposits;
  v_wallet_tx public.wallet_transactions;
  v_evidence_reference text := nullif(trim(p_approval_evidence_reference), '');
begin
  if p_admin_user_id is null then raise exception 'administrator identity is required'; end if;
  if p_action not in ('approve', 'reject') then raise exception 'invalid deposit review action'; end if;
  if p_action = 'approve' and (v_evidence_reference is null or length(v_evidence_reference) < 24 or length(v_evidence_reference) > 500) then
    raise exception 'approval requires a 24-500 character independent ownership-evidence reference';
  end if;

  select * into v_deposit from public.deposits where id = p_deposit_id for update;
  if not found then raise exception 'deposit was not found'; end if;
  if v_deposit.user_id = p_admin_user_id then raise exception 'a different authorized administrator must review this deposit'; end if;
  if v_deposit.network <> 'BSC' or v_deposit.currency <> 'usdt' or v_deposit.chain_id <> 56 then
    raise exception 'only verified BSC USDT deposits may be reviewed';
  end if;
  if v_deposit.review_status = 'approved' then return v_deposit; end if;
  if v_deposit.review_status = 'rejected' then raise exception 'rejected deposits cannot be approved'; end if;
  if v_deposit.review_status <> 'pending' then raise exception 'deposit is not ready for manual review'; end if;

  if p_action = 'reject' then
    update public.deposits
    set status = 'failed', review_status = 'rejected', reviewed_by = p_admin_user_id,
        reviewed_at = now(), rejection_reason = nullif(trim(p_rejection_reason), '')
    where id = v_deposit.id returning * into v_deposit;

    insert into public.wallet_transactions (
      user_id, wallet_id, currency, direction, amount, balance_after,
      reference_type, reference_id, description, status
    )
    select v_deposit.user_id, w.id, 'usdt', 'credit', v_deposit.amount, w.balance_usdt,
      'deposit_review_outcome', v_deposit.id,
      'Verified BSC USDT deposit rejected by administrator; no balance change', 'rejected'
    from public.wallets w where w.user_id = v_deposit.user_id;

    insert into public.deposit_review_events (deposit_id, event_type, actor_user_id, reason)
    values (v_deposit.id, 'rejected', p_admin_user_id, nullif(trim(p_rejection_reason), ''));
    return v_deposit;
  end if;

  v_wallet_tx := public.wallet_adjust_balance(
    v_deposit.user_id, 'usdt', 'credit', v_deposit.amount, 'deposit', v_deposit.id,
    'Approved BSC USDT deposit ' || v_deposit.tx_hash, 'bsc-deposit:' || v_deposit.tx_hash
  );

  update public.deposits
  set status = 'confirmed', review_status = 'approved', reviewed_by = p_admin_user_id,
      reviewed_at = now(), confirmed_at = coalesce(confirmed_at, now()),
      review_evidence_reference = v_evidence_reference
  where id = v_deposit.id returning * into v_deposit;

  insert into public.deposit_review_events (deposit_id, event_type, actor_user_id, metadata)
  values (v_deposit.id, 'approved', p_admin_user_id,
    jsonb_build_object('wallet_transaction_id', v_wallet_tx.id, 'approval_evidence_reference', v_evidence_reference));
  return v_deposit;
end;
$$;

revoke all on function public.admin_review_bsc_deposit(uuid, uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.admin_review_bsc_deposit(uuid, uuid, text, text, text) to service_role;
