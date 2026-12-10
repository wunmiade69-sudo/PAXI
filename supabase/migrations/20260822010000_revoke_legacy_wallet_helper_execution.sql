-- PAXI production hardening: legacy helper routines below are internal
-- primitives. They do not validate auth.uid() and must never be callable via
-- PostgREST RPC by anon/authenticated clients. Canonical game flows call them
-- only from trusted server-side SQL or service-role Edge Functions.

revoke execute on function public.add_balance(uuid, numeric, text) from public, anon, authenticated;
grant execute on function public.add_balance(uuid, numeric, text) to service_role;

revoke execute on function public.deduct_balance(uuid, numeric, text) from public, anon, authenticated;
grant execute on function public.deduct_balance(uuid, numeric, text) to service_role;

revoke execute on function public.apply_reward_rate_bonus(uuid, uuid, text, uuid, text) from public, anon, authenticated;
grant execute on function public.apply_reward_rate_bonus(uuid, uuid, text, uuid, text) to service_role;

revoke execute on function public.award_airdrop_points(uuid, numeric, text, uuid) from public, anon, authenticated;
grant execute on function public.award_airdrop_points(uuid, numeric, text, uuid) to service_role;

revoke execute on function public.create_notification(uuid, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.create_notification(uuid, text, text, text, jsonb) to service_role;
