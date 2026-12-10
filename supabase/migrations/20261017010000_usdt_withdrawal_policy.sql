-- PAXI Season 0: USDT withdrawal policy update.
-- Keep the existing wallet, admin-review, and ledger model intact.
-- Add a request-count limit separately from the existing amount cap.

alter table public.withdrawal_config
  add column if not exists request_limit integer
  check (request_limit is null or request_limit > 0);

update public.withdrawal_config
set min_amount = 2.00,
    fee_percentage = 0.150,
    fee_flat = 0.00,
    request_limit = 3,
    cooldown_minutes = 0,
    requires_admin_approval = true,
    is_active = true,
    updated_at = now()
where currency = 'usdt';

create or replace function public.request_withdrawal(
  p_user_id uuid,
  p_currency public.currency_type,
  p_amount numeric,
  p_destination_address text,
  p_network text,
  p_idempotency_key text
)
returns public.withdrawal_requests
language plpgsql
security definer
set search_path = public
as $$
declare
  v_claim_id uuid;
  v_existing jsonb;
  v_config public.withdrawal_config;
  v_fee numeric;
  v_net numeric;
  v_request public.withdrawal_requests;
  v_recent_total numeric;
  v_recent_count integer;
  v_last_request_at timestamptz;
begin
  if p_amount <= 0 then
    raise exception 'Withdrawal amount must be positive.';
  end if;
  if p_destination_address is null or length(trim(p_destination_address)) = 0 then
    raise exception 'Destination address is required.';
  end if;

  v_claim_id := public.claim_idempotency_key('withdrawal_request', p_idempotency_key, p_user_id);
  if v_claim_id is null then
    v_existing := public.get_idempotent_result('withdrawal_request', p_idempotency_key);
    if v_existing is null then
      raise exception 'Withdrawal request % is already being processed', p_idempotency_key;
    end if;
    select * into v_request from public.withdrawal_requests where id = (v_existing ->> 'id')::uuid;
    return v_request;
  end if;

  select * into v_config
  from public.withdrawal_config
  where currency = p_currency and is_active = true
  for update;

  if not found then
    raise exception 'Withdrawals for currency % are not currently available.', p_currency;
  end if;

  if p_amount < v_config.min_amount then
    raise exception 'Minimum withdrawal for % is %.', p_currency, v_config.min_amount;
  end if;
  if v_config.max_amount is not null and p_amount > v_config.max_amount then
    raise exception 'Maximum withdrawal for % is %.', p_currency, v_config.max_amount;
  end if;

  if v_config.cooldown_minutes > 0 then
    select max(requested_at) into v_last_request_at
    from public.withdrawal_requests
    where user_id = p_user_id and currency = p_currency;

    if v_last_request_at is not null
       and v_last_request_at > now() - make_interval(mins => v_config.cooldown_minutes) then
      raise exception 'Please wait before requesting another % withdrawal.', p_currency;
    end if;
  end if;

  if v_config.daily_limit is not null then
    select coalesce(sum(amount), 0) into v_recent_total
    from public.withdrawal_requests
    where user_id = p_user_id
      and currency = p_currency
      and requested_at > now() - interval '24 hours'
      and status not in ('rejected', 'cancelled');

    if v_recent_total + p_amount > v_config.daily_limit then
      raise exception 'This request would exceed your 24h withdrawal amount limit of % %.', v_config.daily_limit, p_currency;
    end if;
  end if;

  if v_config.request_limit is not null then
    select count(*) into v_recent_count
    from public.withdrawal_requests
    where user_id = p_user_id
      and currency = p_currency
      and (requested_at at time zone 'utc')::date = (now() at time zone 'utc')::date
      and status not in ('rejected', 'cancelled');

    if v_recent_count >= v_config.request_limit then
      raise exception 'You have reached the daily withdrawal request limit of %.', v_config.request_limit;
    end if;
  end if;

  v_fee := round(p_amount * (v_config.fee_percentage / 100) + v_config.fee_flat, 8);
  v_net := p_amount - v_fee;
  if v_net <= 0 then
    raise exception 'Amount is too small to cover withdrawal fees.';
  end if;

  perform public.wallet_adjust_balance(
    p_user_id,
    p_currency,
    'debit',
    p_amount,
    'withdrawal_request',
    v_claim_id,
    'Withdrawal request (' || p_currency || ')',
    p_idempotency_key || ':wallet_debit'
  );

  insert into public.withdrawal_requests (
    id, user_id, currency, amount, fee_amount, net_amount,
    destination_address, network, status
  ) values (
    v_claim_id, p_user_id, p_currency, p_amount, v_fee, v_net,
    trim(p_destination_address), coalesce(p_network, 'BEP20'),
    case when v_config.requires_admin_approval then 'pending' else 'approved' end
  )
  returning * into v_request;

  update public.idempotency_keys
  set result = jsonb_build_object('id', v_request.id)
  where id = v_claim_id;

  return v_request;
end;
$$;

revoke execute on function public.request_withdrawal(uuid, public.currency_type, numeric, text, text, text) from public;
grant execute on function public.request_withdrawal(uuid, public.currency_type, numeric, text, text, text) to service_role;
