-- Exact-amount markers are not sufficient by themselves: a historic transfer
-- could happen to match a future marker.  Bind new claim matches to the
-- canonical BSC block timestamp obtained by the verifier.

drop function if exists public.record_verified_bsc_deposit_claim(
  uuid, uuid, text, numeric, text, text, integer, bigint, text, integer,
  bigint, text, text, text, integer, jsonb
);

create function public.record_verified_bsc_deposit_claim(
  p_user_id uuid,
  p_claim_id uuid,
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
  p_block_timestamp timestamptz,
  p_verification_metadata jsonb default '{}'::jsonb
)
returns public.deposits
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_claim public.bsc_deposit_claims;
  v_deposit public.deposits;
  v_tx_hash text := lower(trim(p_tx_hash));
begin
  if p_user_id is null then raise exception 'authenticated user is required'; end if;
  if p_claim_id is null then raise exception 'BSC deposit claim is required'; end if;
  if v_tx_hash !~ '^0x[0-9a-f]{64}$' then raise exception 'invalid BSC transaction hash'; end if;
  if p_block_timestamp is null then raise exception 'BSC transaction block time is required'; end if;

  select * into v_claim
  from public.bsc_deposit_claims
  where id = p_claim_id
  for update;

  if not found or v_claim.user_id <> p_user_id then
    raise exception 'BSC deposit claim was not found';
  end if;
  if v_claim.status = 'open' and v_claim.expires_at <= now() then
    update public.bsc_deposit_claims set status = 'expired' where id = v_claim.id;
    raise exception 'BSC deposit claim has expired';
  end if;
  if v_claim.status = 'expired' or v_claim.status = 'cancelled' then
    raise exception 'BSC deposit claim is no longer active';
  end if;
  if v_claim.status = 'matched' and v_claim.matched_tx_hash <> v_tx_hash then
    raise exception 'BSC deposit claim is already bound to a different transaction';
  end if;
  if p_amount is null or p_amount <> v_claim.expected_amount then
    raise exception 'verified BSC USDT amount does not match the server-issued exact amount';
  end if;
  if p_block_timestamp < v_claim.issued_at then
    raise exception 'BSC transaction predates this exact deposit claim';
  end if;

  select * into v_deposit
  from public.deposits
  where tx_hash = v_tx_hash
  for update;

  if found and v_deposit.user_id <> p_user_id then
    raise exception 'this BSC transaction hash has already been submitted';
  end if;

  v_deposit := public.record_verified_bsc_deposit(
    p_user_id, v_tx_hash, p_amount, p_from_address, p_to_address,
    p_confirmations, p_chain_id, p_token_contract, p_transfer_log_index,
    p_block_number, p_receipt_status, p_expected_usdt_contract,
    p_expected_deposit_address, p_confirmations_required,
    coalesce(p_verification_metadata, '{}'::jsonb) || jsonb_build_object(
      'deposit_claim_id', p_claim_id,
      'requested_amount', v_claim.requested_amount,
      'expected_amount', v_claim.expected_amount,
      'claim_issued_at', v_claim.issued_at,
      'claim_expires_at', v_claim.expires_at,
      'verified_block_timestamp', p_block_timestamp
    )
  );

  if v_claim.status = 'open' then
    update public.bsc_deposit_claims
    set status = 'matched', matched_tx_hash = v_tx_hash, matched_at = now(), deposit_id = v_deposit.id
    where id = v_claim.id;
  end if;

  return v_deposit;
end;
$$;

revoke all on function public.record_verified_bsc_deposit_claim(
  uuid, uuid, text, numeric, text, text, integer, bigint, text, integer,
  bigint, text, text, text, integer, timestamptz, jsonb
) from public, anon, authenticated;
grant execute on function public.record_verified_bsc_deposit_claim(
  uuid, uuid, text, numeric, text, text, integer, bigint, text, integer,
  bigint, text, text, text, integer, timestamptz, jsonb
) to service_role;
