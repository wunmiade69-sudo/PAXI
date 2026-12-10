-- Guild Board data is rendered only after app authentication; keep every Board RPC off anon/PUBLIC roles.
revoke all on function public.get_guild_wars(uuid, integer), public.get_my_guild(uuid) from public, anon;
grant execute on function public.get_guild_wars(uuid, integer), public.get_my_guild(uuid) to authenticated;
