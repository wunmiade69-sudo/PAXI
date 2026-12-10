-- PAXI production repair: prevent a new ticket-bundle debit while no Lucky
-- Draw is live. Existing credits and an idempotent replay of a completed
-- purchase remain available exactly as before.

create or replace function public.purchase_ticket_bundle(
  p_user_id uuid,
  p_bundle_id uuid,
  p_idempotency_key text
)
returns public.lucky_draw_ticket_credits
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_claim_id uuid;
  v_existing jsonb;
  v_bundle public.lucky_draw_ticket_bundles;
  v_credit public.lucky_draw_ticket_credits;
begin
  v_claim_id := public.claim_idempotency_key('ticket_bundle_purchase', p_idempotency_key, p_user_id);
  if v_claim_id is null then
    v_existing := public.get_idempotent_result('ticket_bundle_purchase', p_idempotency_key);
    if v_existing is null then
      raise exception 'Ticket bundle purchase % is already being processed', p_idempotency_key;
    end if;
    select * into v_credit
    from public.lucky_draw_ticket_credits
    where id = (v_existing ->> 'id')::uuid;
    return v_credit;
  end if;

  if not exists (
    select 1
    from public.lucky_draw_events
    where status = 'active'
      and starts_at <= now()
      and ends_at >= now()
    limit 1
  ) then
    raise exception 'No active Lucky Draw is currently available. Ticket bundles cannot be purchased until a draw begins.';
  end if;

  select * into v_bundle
  from public.lucky_draw_ticket_bundles
  where id = p_bundle_id and is_active = true
  for update;

  if not found then
    raise exception 'Ticket bundle % not found or inactive.', p_bundle_id;
  end if;

  perform public.wallet_adjust_balance(
    p_user_id,
    v_bundle.price_currency,
    'debit',
    v_bundle.price_amount,
    'ticket_bundle_purchase',
    v_claim_id,
    v_bundle.quantity || ' Lucky Draw Tickets',
    p_idempotency_key || ':wallet_debit'
  );

  insert into public.lucky_draw_ticket_credits (id, user_id, quantity, source_type, source_id)
  values (v_claim_id, p_user_id, v_bundle.quantity, 'ticket_bundle_purchase', v_claim_id)
  returning * into v_credit;

  update public.idempotency_keys
  set result = jsonb_build_object('id', v_credit.id)
  where id = v_claim_id;

  return v_credit;
end;
$$;

revoke execute on function public.purchase_ticket_bundle(uuid, uuid, text) from public;
grant execute on function public.purchase_ticket_bundle(uuid, uuid, text) to service_role;
