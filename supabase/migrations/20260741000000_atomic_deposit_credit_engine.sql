-- PAXI Production Deposit Engine
-- Atomically records a verified BEP-20 deposit and credits the user's USDT wallet.
-- ============================================================================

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
set search_path = public
as $$
declare
  v_deposit public.deposits;
  v_wallet_tx public.wallet_transactions;
begin
  if p_user_id is null then
    raise exception 'user_id is required';
  end if;
  if p_currency <> 'usdt' then
    raise exception 'Only USDT deposits are supported by this verifier';
  end if;
  if p_amount <= 0 then
    raise exception 'deposit amount must be positive';
  end if;
  if p_tx_hash is null or length(trim(p_tx_hash)) = 0 then
    raise exception 'transaction hash is required';
  end if;
  if p_to_address is null or length(trim(p_to_address)) = 0 then
    raise exception 'deposit address is required';
  end if;

  select * into v_deposit
  from public.deposits
  where tx_hash = lower(trim(p_tx_hash))
  for update;

  if found then
    if v_deposit.user_id <> p_user_id then
      raise exception 'transaction hash is already associated with another account';
    end if;

    if v_deposit.status = 'confirmed' then
      return v_deposit;
    end if;
  else
    insert into public.deposits (
      user_id, currency, amount, tx_hash, from_address, to_address,
      network, confirmations, status
    ) values (
      p_user_id, p_currency, p_amount, lower(trim(p_tx_hash)),
      nullif(lower(trim(p_from_address)), ''), lower(trim(p_to_address)),
      coalesce(nullif(trim(p_network), ''), 'BEP20'), greatest(coalesce(p_confirmations, 0), 0),
      'pending'
    )
    returning * into v_deposit;
  end if;

  -- The idempotency key prevents a retry from creating a second wallet credit.
  v_wallet_tx := public.wallet_adjust_balance(
    p_user_id,
    p_currency,
    'credit',
    p_amount,
    'deposit',
    v_deposit.id,
    'Verified BEP-20 USDT deposit ' || lower(trim(p_tx_hash)),
    'deposit:' || lower(trim(p_tx_hash))
  );

  update public.deposits
  set amount = p_amount,
      from_address = nullif(lower(trim(p_from_address)), ''),
      to_address = lower(trim(p_to_address)),
      network = coalesce(nullif(trim(p_network), ''), 'BEP20'),
      confirmations = greatest(coalesce(p_confirmations, 0), 0),
      status = 'confirmed',
      confirmed_at = coalesce(confirmed_at, now())
  where id = v_deposit.id
  returning * into v_deposit;

  return v_deposit;
end;
$$;

revoke execute on function public.confirm_deposit_and_credit(
  uuid, public.currency_type, numeric, text, text, text, text, int
) from public;
grant execute on function public.confirm_deposit_and_credit(
  uuid, public.currency_type, numeric, text, text, text, text, int
) to service_role;
