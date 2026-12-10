-- ============================================================================
-- PAXI Database Foundation
-- Migration: Admin & Audit Logs
-- ============================================================================

create table public.admin_roles (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  description text,
  permissions jsonb not null default '{}'::jsonb,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_admin_roles_updated_at
  before update on public.admin_roles
  for each row execute function public.set_updated_at();

alter table public.admin_roles enable row level security;
-- No client SELECT policy: role/permission definitions are internal.

create table public.admin_users (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.users (id) on delete cascade,
  role_id uuid not null references public.admin_roles (id),
  is_active boolean not null default true,

  created_at timestamptz not null default now(),
  created_by uuid references public.users (id)
);

create index idx_admin_users_user_id on public.admin_users (user_id);

alter table public.admin_users enable row level security;
-- No client SELECT policy: whether someone is an admin is resolved
-- server-side via is_admin() below, never fetched directly by the client.

-- Now that admin_users exists, upgrade is_admin() from its Sprint-1
-- placeholder (which always returned false) to a real check.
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

-- ----------------------------------------------------------------------------
-- audit_logs
-- Generic, append-only audit trail for administrative and security-
-- relevant actions across the whole system (separate from the
-- domain-specific ledgers like wallet_transactions, which cover routine
-- balance changes). before_data/after_data capture row state as jsonb
-- so any entity type can be audited without a schema change.
-- ----------------------------------------------------------------------------
create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_type public.audit_actor_type not null,
  actor_id uuid,

  action text not null,
  entity_type text not null,
  entity_id uuid,

  before_data jsonb,
  after_data jsonb,

  ip_address inet,
  user_agent text,

  created_at timestamptz not null default now()
);

create index idx_audit_logs_entity on public.audit_logs (entity_type, entity_id);
create index idx_audit_logs_actor on public.audit_logs (actor_type, actor_id);
create index idx_audit_logs_created_at on public.audit_logs (created_at desc);

alter table public.audit_logs enable row level security;
-- No client SELECT policy: audit trail is admin/ops-only, read via
-- service role or a future secured admin API.

create trigger trg_audit_logs_immutable_update
  before update on public.audit_logs
  for each row execute function public.prevent_mutation();

create trigger trg_audit_logs_immutable_delete
  before delete on public.audit_logs
  for each row execute function public.prevent_mutation();
