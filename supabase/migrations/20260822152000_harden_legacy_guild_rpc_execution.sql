-- Harden legacy Guild RPCs discovered by the production authority audit.
-- The active Guild service uses newer chat contracts, but these callable legacy
-- functions must still be authenticated-only and use a safe search path.

alter function public.create_guild(uuid, text, text, text)
  set search_path = pg_catalog, public;
alter function public.join_guild(uuid)
  set search_path = pg_catalog, public;
alter function public.get_guild_messages(uuid, integer)
  set search_path = pg_catalog, public;
alter function public.post_guild_message(uuid, text)
  set search_path = pg_catalog, public;

revoke all on function public.create_guild(uuid, text, text, text) from public, anon;
revoke all on function public.join_guild(uuid) from public, anon;
revoke all on function public.get_guild_messages(uuid, integer) from public, anon;
revoke all on function public.post_guild_message(uuid, text) from public, anon;

grant execute on function public.create_guild(uuid, text, text, text) to authenticated;
grant execute on function public.join_guild(uuid) to authenticated;
grant execute on function public.get_guild_messages(uuid, integer) to authenticated;
grant execute on function public.post_guild_message(uuid, text) to authenticated;
