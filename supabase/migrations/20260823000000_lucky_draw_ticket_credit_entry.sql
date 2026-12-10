-- PAXI Production Readiness: redeem pre-purchased Lucky Draw ticket credits.
-- Credits and paid entries are intentionally distinct: this operation never
-- debits a wallet, and it records only a negative ticket-credit ledger row
-- plus the canonical lucky_draw_entries upsert in one transaction.

create or replace function public.enter_lucky_draw_with_ticket_credits(
  p_user_id uuid,
  p_event_id uuid,
  p_quantity int,
  p_idempotency_key text
)
returns public.lucky_draw_entries
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_claim_id uuid;
  v_existing jsonb;
  v_event public.lucky_draw_events;
  v_entry public.lucky_draw_entries;
  v_ticket_balance int;
begin
  if p_quantity <= 0 then
    raise exception 'Entry quantity must be positive.';
  end if;

  v_claim_id := public.claim_idempotency_key(
    'lucky_draw_ticket_credit_entry',
    p_idempotency_key,
    p_user_id
  );
  if v_claim_id is null then
    v_existing := public.get_idempotent_result(
      'lucky_draw_ticket_credit_entry',
      p_idempotency_key
    );
    if v_existing is null then
      raise exception 'Lucky draw ticket-credit entry % is already being processed', p_idempotency_key;
    end if;

    select * into v_entry
    from public.lucky_draw_entries
    where id = (v_existing ->> 'id')::uuid;
    return v_entry;
  end if;

  select * into v_event
  from public.lucky_draw_events
  where id = p_event_id
    and status = 'active'
  for update;

  if not found then
    raise exception 'Lucky draw event % not found or not active.', p_event_id;
  end if;
  if now() < v_event.starts_at then
    raise exception 'Lucky draw event % has not started yet.', p_event_id;
  end if;
  if now() > v_event.ends_at then
    raise exception 'Lucky draw event % has already ended.', p_event_id;
  end if;

  -- Lock the participant row while the event lock serializes all entries for
  -- this draw, preserving the maximum-entry rule across paid and credit paths.
  select * into v_entry
  from public.lucky_draw_entries
  where event_id = p_event_id
    and user_id = p_user_id
  for update;

  if v_event.max_entries_per_user is not null
     and coalesce(v_entry.entry_count, 0) + p_quantity > v_event.max_entries_per_user then
    raise exception 'User has exceeded max entries for lucky draw event %.', p_event_id;
  end if;

  -- Lock all current credit rows before deriving the spendable balance. A
  -- negative ledger row is inserted only after this verified balance check.
  perform 1
  from public.lucky_draw_ticket_credits
  where user_id = p_user_id
  for update;

  select coalesce(sum(quantity), 0)::int
    into v_ticket_balance
  from public.lucky_draw_ticket_credits
  where user_id = p_user_id;

  if v_ticket_balance < p_quantity then
    raise exception 'You need % ticket credits, but only % are available.', p_quantity, v_ticket_balance;
  end if;

  insert into public.lucky_draw_ticket_credits (id, user_id, quantity, source_type, source_id)
  values (v_claim_id, p_user_id, -p_quantity, 'lucky_draw_entry', p_event_id);

  -- total_paid reflects wallet spend only. Ticket credits were paid for when
  -- acquired and therefore add entries without fabricating a second payment.
  insert into public.lucky_draw_entries (event_id, user_id, entry_count, total_paid, currency)
  values (p_event_id, p_user_id, p_quantity, 0, v_event.entry_currency)
  on conflict (event_id, user_id) do update
  set entry_count = lucky_draw_entries.entry_count + excluded.entry_count,
      total_paid = lucky_draw_entries.total_paid + excluded.total_paid,
      updated_at = now()
  returning * into v_entry;

  perform public.log_analytics_event(
    'lucky_draw_ticket_credit_entry',
    p_user_id,
    jsonb_build_object(
      'event_id', p_event_id,
      'quantity', p_quantity,
      'payment_source', 'ticket_credits'
    )
  );

  update public.idempotency_keys
  set result = jsonb_build_object('id', v_entry.id)
  where id = v_claim_id;

  return v_entry;
end;
$$;

revoke execute on function public.enter_lucky_draw_with_ticket_credits(uuid, uuid, int, text) from public;
grant execute on function public.enter_lucky_draw_with_ticket_credits(uuid, uuid, int, text) to service_role;
