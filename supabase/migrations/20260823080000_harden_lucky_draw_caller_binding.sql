-- PAXI production hardening: Lucky Draw/Guild caller binding.
--
-- This migration is intentionally non-economic: it neither creates entries nor
-- changes balances, pool allocation, winners, prizes, wallet ledgers, Guild
-- membership, or settlement outcomes. It removes implicit PUBLIC execution for
-- two authenticated-player routines and binds the ticket-balance read to the
-- canonical authenticated PAXI profile.

begin;

-- Canonical auth-user -> PAXI-profile resolver used by the player-bound RPC.
alter function public.current_user_id()
  set search_path = pg_catalog, public;

create or replace function public.get_lucky_draw_ticket_balance(p_user_id uuid)
returns integer
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  v_current_user_id uuid := public.current_user_id();
begin
  if v_current_user_id is null then
    raise exception 'Authenticated PAXI user is required';
  end if;

  if p_user_id is distinct from v_current_user_id then
    raise exception 'Lucky Draw ticket balance is limited to the authenticated user';
  end if;

  return coalesce((
    select sum(quantity)::integer
    from public.lucky_draw_ticket_credits
    where user_id = v_current_user_id
  ), 0);
end;
$$;

revoke all on function public.get_lucky_draw_ticket_balance(uuid)
  from public, anon, service_role;
grant execute on function public.get_lucky_draw_ticket_balance(uuid)
  to authenticated;

revoke all on function public.leave_guild(uuid)
  from public, anon;
grant execute on function public.leave_guild(uuid)
  to authenticated;

commit;
