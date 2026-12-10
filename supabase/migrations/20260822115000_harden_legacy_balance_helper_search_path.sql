-- PAXI Production Security Hardening
--
-- These legacy helpers are service-role-only and are no longer used by
-- canonical wallet economics. Pin their name resolution anyway so that a
-- future trusted caller cannot inherit a caller-controlled search_path.

alter function public.add_balance(uuid, numeric, text)
  set search_path = pg_catalog, public;

alter function public.deduct_balance(uuid, numeric, text)
  set search_path = pg_catalog, public;
