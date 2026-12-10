-- ============================================================================
-- PAXI Database Foundation
-- Migration: Sprint 11 Default Admin Roles
-- ============================================================================

-- Insert default admin roles and their permissions
insert into public.admin_roles (name, description, permissions) values
(
  'Super Admin',
  'Full administrative access to all features and settings.',
  '{
    "dashboard": {"view": true},
    "users": {"view": true, "edit": true, "ban": true},
    "treasury": {"view": true, "manage_pools": true, "approve_withdrawals": true},
    "reward_pools": {"view": true, "edit": true},
    "mining": {"view": true, "configure": true},
    "spins": {"view": true, "manage": true},
    "inventory": {"view": true, "manage": true},
    "marketplace": {"view": true, "edit": true},
    "referrals": {"view": true, "manage": true},
    "lucky_draw": {"view": true, "manage": true},
    "jackpot": {"view": true, "manage": true},
    "settings": {"view": true, "edit": true},
    "tasks": {"view": true, "edit": true},
    "team_management": {"view": true, "add_members": true, "assign_roles": true, "remove_members": true},
    "audit_logs": {"view": true}
  }'::jsonb
),
(
  'Admin',
  'General administrative access with some restrictions.',
  '{
    "dashboard": {"view": true},
    "users": {"view": true, "edit": true, "ban": false},
    "treasury": {"view": true, "manage_pools": false, "approve_withdrawals": false},
    "reward_pools": {"view": true, "edit": false},
    "mining": {"view": true, "configure": false},
    "spins": {"view": true, "manage": false},
    "inventory": {"view": true, "manage": false},
    "marketplace": {"view": true, "edit": false},
    "referrals": {"view": true, "manage": false},
    "lucky_draw": {"view": true, "manage": false},
    "jackpot": {"view": true, "manage": false},
    "settings": {"view": false, "edit": false},
    "tasks": {"view": true, "edit": false},
    "team_management": {"view": true, "add_members": false, "assign_roles": false, "remove_members": false},
    "audit_logs": {"view": true}
  }'::jsonb
),
(
  'Treasury Manager',
  'Manages reward pools and approves withdrawals.',
  '{
    "dashboard": {"view": true},
    "treasury": {"view": true, "manage_pools": true, "approve_withdrawals": true},
    "reward_pools": {"view": true, "edit": true},
    "tasks": {"view": true, "edit": false}
  }'::jsonb
),
(
  'Support',
  'Views user information and can freeze accounts.',
  '{
    "dashboard": {"view": true},
    "users": {"view": true, "edit": false, "ban": true}
  }'::jsonb
),
(
  'Marketing Manager',
  'Manages events and lucky draws.',
  '{
    "dashboard": {"view": true},
    "lucky_draw": {"view": true, "manage": true},
    "referrals": {"view": true, "manage": true}
  }'::jsonb
),
(
  'Moderator',
  'Monitors user activity and content.',
  '{
    "dashboard": {"view": true},
    "users": {"view": true, "edit": true, "ban": true}
  }'::jsonb
);
