-- PAXI production hardening: reward-only boosters remain active so trusted
-- reward flows can grant them, but cannot be purchased through the wallet.
-- The migration changes neither booster pricing nor Spin reward eligibility.

create or replace function public.purchase_booster(
  p_user_id uuid,
  p_booster_id uuid,
  p_idempotency_key text
)
returns public.user_boosters
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_claim_id uuid;
  v_existing jsonb;
  v_booster public.boosters;
  v_expires_at timestamptz;
  v_result public.user_boosters;
begin
  v_claim_id := public.claim_idempotency_key('booster_purchase', p_idempotency_key, p_user_id);
  if v_claim_id is null then
    v_existing := public.get_idempotent_result('booster_purchase', p_idempotency_key);
    if v_existing is null then
      raise exception 'Booster purchase % is already being processed', p_idempotency_key;
    end if;
    select * into v_result from public.user_boosters where id = (v_existing ->> 'id')::uuid;
    return v_result;
  end if;

  select * into v_booster
  from public.boosters
  where id = p_booster_id and is_active = true
  for update;

  if not found then
    raise exception 'Booster % not found or inactive.', p_booster_id;
  end if;

  if coalesce(v_booster.price_amount, 0) <= 0 then
    raise exception 'This booster is awarded by gameplay and cannot be purchased.';
  end if;

  perform public.wallet_adjust_balance(
    p_user_id,
    v_booster.price_currency,
    'debit',
    v_booster.price_amount,
    'booster_purchase',
    v_claim_id,
    'Booster purchase: ' || v_booster.name,
    p_idempotency_key || ':wallet_debit'
  );

  v_expires_at := case when v_booster.duration_minutes is null then null
                        else now() + make_interval(mins => v_booster.duration_minutes) end;

  insert into public.user_boosters (
    id, user_id, booster_id, activated_at, expires_at, is_active,
    payment_reference_type, payment_reference_id
  ) values (
    v_claim_id, p_user_id, p_booster_id, now(), v_expires_at, true,
    'booster_purchase', v_claim_id
  )
  returning * into v_result;

  if v_booster.effect_type = 'lucky_draw_ticket' then
    insert into public.lucky_draw_ticket_credits (user_id, quantity, source_type, source_id)
    values (p_user_id, greatest(1, round(v_booster.effect_value)::int), 'booster_purchase', v_claim_id);
  end if;

  update public.idempotency_keys
  set result = jsonb_build_object('id', v_result.id)
  where id = v_claim_id;

  return v_result;
end;
$$;

revoke execute on function public.purchase_booster(uuid, uuid, text) from public;
grant execute on function public.purchase_booster(uuid, uuid, text) to service_role;
