-- ============================================================================
-- PAXI Database Foundation
-- Migration: Sprint 12 Default Admin Permissions
-- ============================================================================

-- Explicit role/action permissions complement the JSON permissions column on
-- admin_roles and are used by the PAXI Shield seed below.
create table if not exists public.admin_permissions (
  id uuid primary key default gen_random_uuid(),
  role_id uuid not null references public.admin_roles (id) on delete cascade,
  section text not null,
  action text not null,
  is_allowed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (role_id, section, action)
);

create index if not exists idx_admin_permissions_role_id
  on public.admin_permissions (role_id);

create trigger trg_admin_permissions_updated_at
  before update on public.admin_permissions
  for each row execute function public.set_updated_at();

alter table public.admin_permissions enable row level security;

-- Insert default permissions for PAXI Shield
insert into public.admin_permissions (role_id, section, action, is_allowed) 
select id, 'paxi_shield', 'view', true from public.admin_roles where name = 'Super Admin'
on conflict do nothing;

insert into public.admin_permissions (role_id, section, action, is_allowed) 
select id, 'paxi_shield', 'edit', true from public.admin_roles where name = 'Super Admin'
on conflict do nothing;

insert into public.admin_permissions (role_id, section, action, is_allowed) 
select id, 'paxi_shield', 'view', true from public.admin_roles where name = 'Admin'
on conflict do nothing;

-- Insert default permissions for Emergency Controls (Settings Edit)
insert into public.admin_permissions (role_id, section, action, is_allowed) 
select id, 'settings', 'edit', true from public.admin_roles where name = 'Super Admin'
on conflict do nothing;

-- Insert default permissions for Notifications
insert into public.admin_permissions (role_id, section, action, is_allowed) 
select id, 'notifications', 'view', true from public.admin_roles where name = 'Super Admin'
on conflict do nothing;

insert into public.admin_permissions (role_id, section, action, is_allowed) 
select id, 'notifications', 'send', true from public.admin_roles where name = 'Super Admin'
on conflict do nothing;

insert into public.admin_permissions (role_id, section, action, is_allowed) 
select id, 'notifications', 'send', true from public.admin_roles where name = 'Marketing Manager'
on conflict do nothing;

-- Insert default permissions for Ads
insert into public.admin_permissions (role_id, section, action, is_allowed) 
select id, 'ads', 'view', true from public.admin_roles where name = 'Super Admin'
on conflict do nothing;

insert into public.admin_permissions (role_id, section, action, is_allowed) 
select id, 'ads', 'edit', true from public.admin_roles where name = 'Super Admin'
on conflict do nothing;
