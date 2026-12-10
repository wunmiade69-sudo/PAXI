-- Read-only Lucky Draw leaderboard projection. It does not expose wallet,
-- ticket-credit, or transaction data and cannot create entries or rewards.

create or replace function public.get_lucky_draw_top_entrants(
  p_event_id uuid,
  p_limit integer default 10
)
returns table (
  rank integer,
  user_name text,
  entry_count integer,
  is_current_user boolean
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  v_requester_id uuid;
  v_limit integer;
begin
  v_requester_id := public.current_user_id();
  if v_requester_id is null then
    raise exception 'Not authenticated';
  end if;

  v_limit := least(greatest(coalesce(p_limit, 10), 1), 10);

  if not exists (
    select 1
    from public.lucky_draw_events e
    where e.id = p_event_id
      and e.status = 'active'
      and e.starts_at <= now()
      and e.ends_at > now()
  ) then
    return;
  end if;

  return query
  select
    ranked.rank,
    ranked.user_name,
    ranked.entry_count,
    ranked.user_id = v_requester_id as is_current_user
  from (
    select
      row_number() over (order by e.entry_count desc, e.created_at asc, e.id asc)::integer as rank,
      e.user_id,
      coalesce(nullif(u.telegram_username, ''), nullif(u.first_name, ''), 'PAXI player')::text as user_name,
      e.entry_count
    from public.lucky_draw_entries e
    join public.users u on u.id = e.user_id
    where e.event_id = p_event_id
      and e.entry_count > 0
    order by e.entry_count desc, e.created_at asc, e.id asc
    limit v_limit
  ) ranked;
end;
$$;

revoke execute on function public.get_lucky_draw_top_entrants(uuid, integer) from public;
revoke execute on function public.get_lucky_draw_top_entrants(uuid, integer) from anon, service_role;
grant execute on function public.get_lucky_draw_top_entrants(uuid, integer) to authenticated;
