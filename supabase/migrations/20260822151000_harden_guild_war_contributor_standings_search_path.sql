-- PAXI style reminder: this is a configuration-only hardening repair for the
-- read-only Guild War contributor standings RPC. It does not alter scoring,
-- settlement, prize pools, wallets, role authority, or returned analytics.

ALTER FUNCTION public.get_my_guild_war_contributors(uuid, integer)
  SET search_path = pg_catalog, public;
