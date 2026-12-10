-- BSC/BEP-20 USDT fixed-address claim hardening.
-- A claim binds one authenticated PAXI user to a short-lived, server-issued
-- exact amount before the receipt verifier can record a new manual-review deposit.
-- It does not credit a wallet, settle a deposit, or replace independent review.

create table if not exists public.bsc_deposit_claims (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete restrict,
  requested_amount numeric(36, 18) not null check (requested_amount > 0),
  expected_amount numeric(36, 18) not null check (expected_amount > 0),
  status text not null default 'open' check (status in ('open', 'matched', 'expired', 'cancelled')),
  issued_at timestamptz not null default now(),
  expires_at timestamptz not null,
  matched_at timestamptz,
  matched_tx_hash text,
  deposit_id uuid references public.deposits(id) on delete restrict,
  metadata jsonb not null default '{}'::jsonb,
  check (expires_at > issued_at),
  check ((status = 'matched') = (matched_tx_hash is not null and deposit_id is not null and matched_at is not null))
);

create unique index if not exists bsc_deposit_claims_one_open_claim_per_user_idx
  on public.bsc_deposit_claims(user_id)
  where status = 'open';

create unique index if not exists bsc_deposit_claims_open_expected_amount_idx
  on public.bsc_deposit_claims(expected_amount)
  where status = 'open';

create unique index if not exists bsc_deposit_claims_matched_tx_hash_idx
  on public.bsc_deposit_claims(matched_tx_hash)
  where matched_tx_hash is not null;

alter table public.bsc_deposit_claims enable row level security;

revoke all on table public.bsc_deposit_claims from public, anon, authenticated;

create or replace function public.create_bsc_deposit_claim(
  p_user_id uuid,
  p_requested_amount numeric,
  p_expected_amount numeric,
  p_expires_at timestamptz
)
returns public.bsc_deposit_claims
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_claim public.bsc_deposit_claims;
begin
  if p_user_id is null then raise exception 'authenticated user is required'; end if;
  if p_requested_amount is null or p_requested_amount <= 0 or p_requested_amount > 1000000 then
    raise exception 'requested USDT amount is outside the permitted range';
  end if;
  if p_expected_amount is null or p_expected_amount < p_requested_amount or p_expected_amount > p_requested_amount + 0.01 then
    raise exception 'invalid exact BSC USDT claim amount';
  end if;
  if p_expires_at is null or p_expires_at <= now() or p_expires_at > now() + interval '1 hour' then
    raise exception 'invalid BSC deposit claim expiry';
  end if;

  update public.bsc_deposit_claims
  set status = 'expired'
  where user_id = p_user_id and status = 'open' and expires_at <= now();

  select * into v_claim
  from public.bsc_deposit_claims
  where user_id = p_user_id and status = 'open' and expires_at > now()
  for update;

  if found then return v_claim; end if;

  insert into public.bsc_deposit_claims (
    user_id, requested_amount, expected_amount, status, expires_at,
    metadata
  ) values (
    p_user_id, p_requested_amount, p_expected_amount, 'open', p_expires_at,
    jsonb_build_object('claim_policy', 'BSC fixed-address exact-amount manual review')
  ) returning * into v_claim;

  return v_claim;
end;
$$;

revoke all on function public.create_bsc_deposit_claim(uuid, numeric, numeric, timestamptz)
  from public, anon, authenticated;
grant execute on function public.create_bsc_deposit_claim(uuid, numeric, numeric, timestamptz)
  to service_role;

create or replace function public.record_verified_bsc_deposit_claim(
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
      'claim_expires_at', v_claim.expires_at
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
  uuid, uuid, text, numeric, text, text, integer, bigint, text, integer, bigint, text, text, text, integer, jsonb
) from public, anon, authenticated;
grant execute on function public.record_verified_bsc_deposit_claim(
  uuid, uuid, text, numeric, text, text, integer, bigint, text, integer, bigint, text, text, text, integer, jsonb
) to service_role;
