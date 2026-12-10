-- Restore the non-economic analytics helper required by existing server-side
-- Lucky Draw and jackpot routines. This migration does not create entries,
-- debit wallets, credit rewards, select winners, or settle a draw.

create or replace function public.log_analytics_event(
  p_event_name text,
  p_user_id uuid,
  p_properties jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if nullif(btrim(p_event_name), '') is null then
    raise exception 'Analytics event name is required';
  end if;

  insert into public.analytics_events (user_id, event_name, properties)
  values (
    p_user_id,
    btrim(p_event_name),
    coalesce(p_properties, '{}'::jsonb)
  );
end;
$$;

revoke execute on function public.log_analytics_event(text, uuid, jsonb) from public;
revoke execute on function public.log_analytics_event(text, uuid, jsonb) from anon, authenticated;
grant execute on function public.log_analytics_event(text, uuid, jsonb) to service_role;

-- Owner-approved commercial configuration: the single currently live USDT
-- draw charges 0.10 USDT per direct entry. The temporal predicate prevents a
-- stale `active` row from being changed. Ticket bundles retain their separate,
-- already-configured credit prices and remain a distinct flow.
do $$
declare
  v_live_usdt_draw_count integer;
begin
  select count(*)
  into v_live_usdt_draw_count
  from public.lucky_draw_events
  where status = 'active'
    and entry_currency = 'usdt'
    and starts_at <= now()
    and ends_at > now();

  if v_live_usdt_draw_count <> 1 then
    raise exception 'Expected exactly one currently live USDT Lucky Draw, found %; price was not changed', v_live_usdt_draw_count;
  end if;

  update public.lucky_draw_events
  set entry_cost_amount = 0.10
  where status = 'active'
    and entry_currency = 'usdt'
    and starts_at <= now()
    and ends_at > now();
end;
$$;
