-- PAXI Production Security Hardening
--
-- item_supply_status is not queried by the active browser bundle. Make it an
-- invoker-security view before any future UI consumes it, so underlying RLS
-- governs what an authenticated caller can aggregate.

alter view public.item_supply_status
  set (security_invoker = true);
