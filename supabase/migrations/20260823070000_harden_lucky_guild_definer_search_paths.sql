-- PAXI: Configuration-only hardening for elevated Lucky Draw and Guild routines.
-- Preserve all function bodies, grants, settlement logic, eligibility rules, and data.

alter function public.enter_lucky_draw(uuid, uuid, integer, text)
  set search_path = pg_catalog, public;
alter function public.get_guild_wars(uuid, integer)
  set search_path = pg_catalog, public;
alter function public.get_lucky_draw_ticket_balance(uuid)
  set search_path = pg_catalog, public;
alter function public.get_my_guild(uuid)
  set search_path = pg_catalog, public;
alter function public.leave_guild(uuid)
  set search_path = pg_catalog, public;
alter function public.record_guild_contribution(uuid, bigint, uuid, text, uuid)
  set search_path = pg_catalog, public;
alter function public.select_lucky_draw_winners(uuid, text)
  set search_path = pg_catalog, public;
alter function public.settle_due_guild_wars()
  set search_path = pg_catalog, public;
alter function public.settle_guild_war_prizes(uuid)
  set search_path = pg_catalog, public;
alter function public.sync_guild_contribution_from_wallet_tx()
  set search_path = pg_catalog, public;
