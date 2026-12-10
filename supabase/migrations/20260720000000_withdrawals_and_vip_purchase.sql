-- ============================================================================
-- PAXI - Withdrawals (manual admin review) & VIP Tier Purchase
--
-- Two real-money flows:
--   1. request_withdrawal / admin_review_withdrawal
--      User requests a withdrawal -> funds are held (debited) immediately
--      so the same balance can't be spent twice -> request sits in
--      withdrawal_requests as 'pending' -> admin reviews in the Admin
--      Panel and either rejects (refund) or marks completed once they've
--      manually sent the funds on-chain (tx_hash required).
--   2. purchase_vip_tier
--      Debits vip_tiers.price_usdt from the user's USDT balance and
--      grants/extends a vip_memberships row.
--
-- Both follow the existing idempotency + wallet_adjust_balance pattern
-- used by buy_marketplace_item (Sprint 9) and are service_role only -
-- they must only ever be called from an Edge Function that has already
-- verified the caller's identity (user session or admin session).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- request_withdrawal
-- ----------------------------------------------------------------------------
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
      raise exception 'This request would exceed your 24h withdrawal limit of % %.', v_config.daily_limit, p_currency;
    end if;
  end if;

  v_fee := round(p_amount * (v_config.fee_percentage / 100) + v_config.fee_flat, 8);
  v_net := p_amount - v_fee;
  if v_net <= 0 then
    raise exception 'Amount is too small to cover withdrawal fees.';
  end if;

  -- Hold the full requested amount now, so it can't be double-spent while
  -- the request is pending admin review.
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

-- ----------------------------------------------------------------------------
-- admin_review_withdrawal
-- p_action: 'approve' | 'reject' | 'complete'
--   approve  - admin acknowledges the request, no fund movement
--   reject   - refunds the held amount back to the user's wallet
--   complete - admin has manually sent the funds on-chain; requires tx_hash
-- ----------------------------------------------------------------------------
create or replace function public.admin_review_withdrawal(
  p_admin_user_id uuid,
  p_withdrawal_id uuid,
  p_action text,
  p_tx_hash text default null,
  p_rejection_reason text default null
)
returns public.withdrawal_requests
language plpgsql
security definer
set search_path = public
as $$
declare
  v_request public.withdrawal_requests;
begin
  if p_action not in ('approve', 'reject', 'complete') then
    raise exception 'Unknown withdrawal review action %.', p_action;
  end if;

  select * into v_request
  from public.withdrawal_requests
  where id = p_withdrawal_id
  for update;

  if not found then
    raise exception 'Withdrawal request % not found.', p_withdrawal_id;
  end if;

  if p_action = 'approve' then
    if v_request.status <> 'pending' then
      raise exception 'Only pending requests can be approved (current status: %).', v_request.status;
    end if;
    update public.withdrawal_requests
    set status = 'approved', reviewed_at = now(), reviewed_by = p_admin_user_id
    where id = p_withdrawal_id
    returning * into v_request;

  elsif p_action = 'reject' then
    if v_request.status not in ('pending', 'approved') then
      raise exception 'Only pending/approved requests can be rejected (current status: %).', v_request.status;
    end if;

    perform public.wallet_adjust_balance(
      v_request.user_id,
      v_request.currency,
      'credit',
      v_request.amount,
      'withdrawal_rejected',
      v_request.id,
      coalesce('Withdrawal rejected: ' || p_rejection_reason, 'Withdrawal rejected'),
      v_request.id::text || ':withdrawal_refund'
    );

    update public.withdrawal_requests
    set status = 'rejected',
        reviewed_at = now(),
        reviewed_by = p_admin_user_id,
        rejection_reason = coalesce(p_rejection_reason, 'Rejected by admin')
    where id = p_withdrawal_id
    returning * into v_request;

  else -- complete
    if v_request.status not in ('pending', 'approved', 'processing') then
      raise exception 'Only pending/approved/processing requests can be completed (current status: %).', v_request.status;
    end if;
    if p_tx_hash is null or length(trim(p_tx_hash)) = 0 then
      raise exception 'A transaction hash is required to mark a withdrawal as sent.';
    end if;

    update public.withdrawal_requests
    set status = 'completed',
        tx_hash = trim(p_tx_hash),
        reviewed_at = coalesce(reviewed_at, now()),
        reviewed_by = coalesce(reviewed_by, p_admin_user_id),
        completed_at = now()
    where id = p_withdrawal_id
    returning * into v_request;
  end if;

  return v_request;
end;
$$;

revoke execute on function public.admin_review_withdrawal(uuid, uuid, text, text, text) from public;
grant execute on function public.admin_review_withdrawal(uuid, uuid, text, text, text) to service_role;

-- ----------------------------------------------------------------------------
-- purchase_vip_tier
-- Debits price_usdt from the user's wallet and grants/extends VIP.
-- If the user already holds an active membership for this tier, the new
-- duration stacks on top of the remaining time instead of being wasted.
-- ----------------------------------------------------------------------------
create or replace function public.purchase_vip_tier(
  p_user_id uuid,
  p_vip_tier_id uuid,
  p_idempotency_key text
)
returns public.vip_memberships
language plpgsql
security definer
set search_path = public
as $$
declare
  v_claim_id uuid;
  v_existing jsonb;
  v_tier public.vip_tiers;
  v_current public.vip_memberships;
  v_membership public.vip_memberships;
  v_starts_from timestamptz;
begin
  v_claim_id := public.claim_idempotency_key('vip_purchase', p_idempotency_key, p_user_id);
  if v_claim_id is null then
    v_existing := public.get_idempotent_result('vip_purchase', p_idempotency_key);
    if v_existing is null then
      raise exception 'VIP purchase % is already being processed', p_idempotency_key;
    end if;
    select * into v_membership from public.vip_memberships where id = (v_existing ->> 'id')::uuid;
    return v_membership;
  end if;

  select * into v_tier
  from public.vip_tiers
  where id = p_vip_tier_id and is_active = true
  for update;

  if not found then
    raise exception 'VIP tier % not found or inactive.', p_vip_tier_id;
  end if;
  if v_tier.price_usdt is null or v_tier.price_usdt <= 0 then
    raise exception 'VIP tier % does not have a price configured yet.', v_tier.code;
  end if;

  perform public.wallet_adjust_balance(
    p_user_id,
    'usdt',
    'debit',
    v_tier.price_usdt,
    'vip_purchase',
    v_claim_id,
    'VIP purchase: ' || v_tier.name,
    p_idempotency_key || ':wallet_debit'
  );

  -- Deactivate any other currently-active membership (single active tier).
  update public.vip_memberships
  set is_active = false
  where user_id = p_user_id and is_active = true and vip_tier_id <> p_vip_tier_id;

  -- If the user already has time left on this exact tier, extend it;
  -- otherwise start fresh from now.
  select * into v_current
  from public.vip_memberships
  where user_id = p_user_id
    and vip_tier_id = p_vip_tier_id
    and is_active = true
    and (expires_at is null or expires_at > now())
  order by started_at desc
  limit 1;

  v_starts_from := greatest(now(), coalesce(v_current.expires_at, now()));

  insert into public.vip_memberships (
    id, user_id, vip_tier_id, started_at, expires_at, is_active,
    payment_reference_type, payment_reference_id
  ) values (
    v_claim_id, p_user_id, p_vip_tier_id, now(),
    case when v_tier.duration_days is null then null
         else v_starts_from + make_interval(days => v_tier.duration_days) end,
    true, 'vip_purchase', v_claim_id
  )
  returning * into v_membership;

  if v_current.id is not null and v_current.id <> v_membership.id then
    update public.vip_memberships set is_active = false where id = v_current.id;
  end if;

  update public.idempotency_keys
  set result = jsonb_build_object('id', v_membership.id)
  where id = v_claim_id;

  return v_membership;
end;
$$;

revoke execute on function public.purchase_vip_tier(uuid, uuid, text) from public;
grant execute on function public.purchase_vip_tier(uuid, uuid, text) to service_role;
