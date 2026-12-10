-- PAXI Admin repair: make the existing Super Admin role see all implemented dashboard sections.
-- Additive only; no user rows or wallet balances are changed.
update public.admin_roles
set permissions = coalesce(permissions, '{}'::jsonb) || jsonb_build_object(
  'dashboard', jsonb_build_object('view', true),
  'users', jsonb_build_object('view', true, 'edit', true, 'ban', true),
  'treasury', jsonb_build_object('view', true, 'manage_pools', true, 'approve_withdrawals', true),
  'reward_pools', jsonb_build_object('view', true, 'edit', true),
  'mining', jsonb_build_object('view', true, 'configure', true),
  'spins', jsonb_build_object('view', true, 'manage', true),
  'inventory', jsonb_build_object('view', true, 'manage', true),
  'marketplace', jsonb_build_object('view', true, 'edit', true),
  'referrals', jsonb_build_object('view', true, 'manage', true),
  'lucky_draw', jsonb_build_object('view', true, 'manage', true),
  'jackpot', jsonb_build_object('view', true, 'manage', true),
  'settings', jsonb_build_object('view', true, 'edit', true),
  'boosters', jsonb_build_object('view', true, 'manage', true),
  'secret_codes', jsonb_build_object('view', true, 'manage', true),
  'airdrop', jsonb_build_object('view', true, 'manage', true),
  'notifications', jsonb_build_object('view', true, 'manage', true),
  'events', jsonb_build_object('view', true, 'manage', true),
  'team_management', jsonb_build_object('view', true, 'add_members', true, 'assign_roles', true, 'remove_members', true),
  'audit_logs', jsonb_build_object('view', true),
  'paxi_shield', jsonb_build_object('view', true, 'manage', true),
  'emergency_controls', jsonb_build_object('view', true, 'edit', true)
)
where name = 'Super Admin';

-- Fail visibly if the expected role is missing instead of silently reporting success.
do $$
begin
  if not exists (select 1 from public.admin_roles where name = 'Super Admin' limit 1) then
    raise exception 'Expected Super Admin role was not found';
  end if;
end $$;
