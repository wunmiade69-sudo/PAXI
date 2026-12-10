-- ============================================================================
-- PAXI Database Foundation
-- Migration: Sprint 11 Admin Enhancements
-- ============================================================================

-- Add admin_password_hash and last_login_at to admin_users table
alter table public.admin_users
add column admin_password_hash text,
add column last_login_at timestamptz,
add column password_reset_required boolean not null default false;

-- Create admin_sessions table for tracking active admin sessions
create table public.admin_sessions (
  id uuid primary key default gen_random_uuid(),
  admin_user_id uuid not null references public.admin_users (id) on delete cascade,
  session_token text not null unique,
  expires_at timestamptz not null,
  ip_address inet,
  user_agent text,

  created_at timestamptz not null default now()
);

create index idx_admin_sessions_admin_user_id on public.admin_sessions (admin_user_id);
create index idx_admin_sessions_session_token on public.admin_sessions (session_token);
create index idx_admin_sessions_expires_at on public.admin_sessions (expires_at);

alter table public.admin_sessions enable row level security;
-- No client SELECT policy: admin sessions are managed server-side.

-- Update the is_admin function to check for active admin status
create or replace function public.is_admin()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1
    from public.admin_users au
    where au.user_id = public.current_user_id()
      and au.is_active = true
  );
$$;

-- Update the admin_roles table to include a default set of permissions for new roles
-- This is a conceptual change; the 'permissions' column is already jsonb.
-- No direct SQL change needed for the structure, but documentation will reflect expected JSON schema.

-- Example of how permissions might be structured (for documentation purposes):
-- {
--   "dashboard": {"view": true},
--   "users": {"view": true, "edit": true, "ban": true},
--   "treasury": {"view": true, "manage_pools": true, "approve_withdrawals": true},
--   "reward_pools": {"view": true, "edit": true},
--   "mining": {"view": true, "configure": true},
--   "spins": {"view": true, "manage": true},
--   "inventory": {"view": true, "manage": true},
--   "marketplace": {"view": true, "edit": true},
--   "referrals": {"view": true, "manage": true},
--   "lucky_draw": {"view": true, "manage": true},
--   "jackpot": {"view": true, "manage": true},
--   "settings": {"view": true, "edit": true},
--   "team_management": {"view": true, "add_members": true, "assign_roles": true, "remove_members": true},
--   "audit_logs": {"view": true}
-- }
