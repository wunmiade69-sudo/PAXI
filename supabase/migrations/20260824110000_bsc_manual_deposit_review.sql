-- BSC-only USDT deposits: verified transfers remain pending until independent
-- administrator approval. No caller may credit a deposit directly.

alter table public.deposits
  add column if not exists review_status text not null default 'pending'
    check (review_status in ('pending', 'awaiting_confirmations', 'approved', 'rejected', 'duplicate')),
  add column if not exists reviewed_at timestamptz,
  add column if not exists reviewed_by uuid references public.users(id),
  add column if not exists rejection_reason text,
  add column if not exists chain_id bigint,
  add column if not exists token_contract text,
  add column if not exists transfer_log_index integer,
  add column if not exists receipt_status text,
  add column if not exists block_number bigint,
  add column if not exists verification_metadata jsonb not null default '{}'::jsonb;

-- Preserve historic records without crediting, modifying balances, or creating
-- a new settlement. Existing confirmed records merely receive their truthful
-- reviewed state for administration and history reads.
update public.deposits
set review_status = case status
  when 'confirmed' then 'approved'
  when 'failed' then 'rejected'
  else 'pending'
end
where review_status = 'pending';

alter table public.deposits
  drop constraint if exists deposits_network_bsc_only;
alter table public.deposits
  add constraint deposits_network_bsc_only
  check (upper(network) in ('BSC', 'BEP20')) not valid;
alter table public.deposits
  validate constraint deposits_network_bsc_only;

create index if not exists idx_deposits_review_status_detected
  on public.deposits(review_status, detected_at desc);
create unique index if not exists idx_deposits_bsc_tx_log
  on public.deposits(lower(tx_hash), coalesce(transfer_log_index, -1));

-- The append-only wallet ledger records a verified transfer awaiting review
-- without mutating the wallet balance. Approved credits are recorded by the
-- existing wallet_adjust_balance routine as separate immutable ledger rows.
alter table public.wallet_transactions
  add column if not exists status text not null default 'approved'
    check (status in ('pending', 'approved', 'rejected'));

create index if not exists idx_wallet_transactions_status_created
  on public.wallet_transactions(status, created_at desc);

create table if not exists public.deposit_review_events (
  id uuid primary key default gen_random_uuid(),
  deposit_id uuid not null references public.deposits(id) on delete cascade,
  event_type text not null check (event_type in ('verified_pending', 'awaiting_confirmations', 'approved', 'rejected', 'duplicate')),
  actor_user_id uuid references public.users(id),
  reason text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_deposit_review_events_deposit_created
  on public.deposit_review_events(deposit_id, created_at desc);

alter table public.deposit_review_events enable row level security;

drop policy if exists "users can view their own deposit review events" on public.deposit_review_events;
create policy "users can view their own deposit review events"
  on public.deposit_review_events for select to authenticated
  using (
    exists (
      select 1
      from public.deposits d
      where d.id = deposit_review_events.deposit_id
        and d.user_id = public.current_user_id()
    )
  );

drop trigger if exists trg_deposit_review_events_immutable_update on public.deposit_review_events;
create trigger trg_deposit_review_events_immutable_update
  before update on public.deposit_review_events
  for each row execute function public.prevent_mutation();

drop trigger if exists trg_deposit_review_events_immutable_delete on public.deposit_review_events;
create trigger trg_deposit_review_events_immutable_delete
  before delete on public.deposit_review_events
  for each row execute function public.prevent_mutation();

-- Prevent any legacy caller from creating an automatic balance credit. The
-- replacement verifier records only verified BSC deposits pending review.
create or replace function public.confirm_deposit_and_credit(
  p_user_id uuid,
  p_currency public.currency_type,
  p_amount numeric,
  p_tx_hash text,
  p_from_address text,
  p_to_address text,
  p_network text,
  p_confirmations int
)
returns public.deposits
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  raise exception 'automatic deposit credit is disabled; use verified BSC manual review';
end;
$$;

revoke all on function public.confirm_deposit_and_credit(
  uuid, public.currency_type, numeric, text, text, text, text, int
) from public, anon, authenticated;
grant execute on function public.confirm_deposit_and_credit(
  uuid, public.currency_type, numeric, text, text, text, text, int
) to service_role;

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
  if p_token_contract is null or lower(trim(p_token_contract)) !~ '^0x[0-9a-f]{40}$' then
    raise exception 'invalid BSC USDT contract';
  end if;
  if p_to_address is null or lower(trim(p_to_address)) !~ '^0x[0-9a-f]{40}$' then
    raise exception 'invalid BSC recipient';
  end if;

  select * into v_deposit
  from public.deposits
  where tx_hash = v_tx_hash
  for update;

  if found then
    if v_deposit.user_id <> p_user_id then
      raise exception 'this BSC transaction hash has already been submitted';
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
    'pending', 'pending', p_chain_id, lower(trim(p_token_contract)),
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

  -- A pending review record is auditable but does not affect balance_usdt.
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
    v_deposit.id, 'verified_pending', p_user_id,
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

create or replace function public.admin_review_bsc_deposit(
  p_admin_user_id uuid,
  p_deposit_id uuid,
  p_action text,
  p_rejection_reason text default null
)
returns public.deposits
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_deposit public.deposits;
  v_wallet_tx public.wallet_transactions;
begin
  if p_admin_user_id is null then
    raise exception 'administrator identity is required';
  end if;
  if p_action not in ('approve', 'reject') then
    raise exception 'invalid deposit review action';
  end if;

  select * into v_deposit
  from public.deposits
  where id = p_deposit_id
  for update;

  if not found then
    raise exception 'deposit was not found';
  end if;
  if v_deposit.user_id = p_admin_user_id then
    raise exception 'a different authorized administrator must review this deposit';
  end if;
  if v_deposit.network <> 'BSC' or v_deposit.currency <> 'usdt' or v_deposit.chain_id <> 56 then
    raise exception 'only verified BSC USDT deposits may be reviewed';
  end if;
  if v_deposit.review_status = 'approved' then
    return v_deposit;
  end if;
  if v_deposit.review_status = 'rejected' then
    raise exception 'rejected deposits cannot be approved';
  end if;
  if v_deposit.review_status <> 'pending' then
    raise exception 'deposit is not ready for manual review';
  end if;

  if p_action = 'reject' then
    update public.deposits
    set status = 'failed',
        review_status = 'rejected',
        reviewed_by = p_admin_user_id,
        reviewed_at = now(),
        rejection_reason = nullif(trim(p_rejection_reason), '')
    where id = v_deposit.id
    returning * into v_deposit;

    insert into public.deposit_review_events (
      deposit_id, event_type, actor_user_id, reason
    ) values (
      v_deposit.id, 'rejected', p_admin_user_id, nullif(trim(p_rejection_reason), '')
    );

    return v_deposit;
  end if;

  -- wallet_adjust_balance and this status transition are executed in the same
  -- transaction. Its immutable idempotency key prevents a second credit even
  -- if a privileged request is retried after a timeout.
  v_wallet_tx := public.wallet_adjust_balance(
    v_deposit.user_id,
    'usdt',
    'credit',
    v_deposit.amount,
    'deposit',
    v_deposit.id,
    'Approved BSC USDT deposit ' || v_deposit.tx_hash,
    'bsc-deposit:' || v_deposit.tx_hash
  );

  update public.deposits
  set status = 'confirmed',
      review_status = 'approved',
      reviewed_by = p_admin_user_id,
      reviewed_at = now(),
      confirmed_at = coalesce(confirmed_at, now())
  where id = v_deposit.id
  returning * into v_deposit;

  insert into public.deposit_review_events (
    deposit_id, event_type, actor_user_id, metadata
  ) values (
    v_deposit.id, 'approved', p_admin_user_id,
    jsonb_build_object('wallet_transaction_id', v_wallet_tx.id)
  );

  return v_deposit;
end;
$$;

revoke all on function public.admin_review_bsc_deposit(uuid, uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.admin_review_bsc_deposit(uuid, uuid, text, text)
  to service_role;
