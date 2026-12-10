-- ============================================================================
-- PAXI Database Foundation
-- Migration: Sprint 12 PAXI Shield
-- ============================================================================

-- Security Flags for user accounts
create table public.security_flags (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  flag_type text not null, -- e.g., 'suspicious_activity', 'rapid_action', 'multiple_devices', 'referral_abuse', 'failed_admin_login'
  severity text not null default 'medium', -- 'low', 'medium', 'high', 'critical'
  description text,
  is_active boolean not null default true,
  triggered_by text, -- e.g., 'system', 'admin'
  triggered_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references public.admin_users (id) on delete set null,
  metadata jsonb,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_security_flags_user_id on public.security_flags (user_id);
create index idx_security_flags_flag_type on public.security_flags (flag_type);
create index idx_security_flags_is_active on public.security_flags (is_active);

create trigger trg_security_flags_updated_at
  before update on public.security_flags
  for each row execute function public.set_updated_at();

alter table public.security_flags enable row level security;
-- Admin-only access for security flags, managed via backend functions

-- Manual Review Queue for flagged accounts
create table public.manual_review_queue (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.users (id) on delete cascade,
  reason text not null,
  status text not null default 'pending', -- 'pending', 'in_review', 'resolved'
  assigned_to uuid references public.admin_users (id) on delete set null,
  notes text,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_manual_review_queue_user_id on public.manual_review_queue (user_id);
create index idx_manual_review_queue_status on public.manual_review_queue (status);

create trigger trg_manual_review_queue_updated_at
  before update on public.manual_review_queue
  for each row execute function public.set_updated_at();

alter table public.manual_review_queue enable row level security;
-- Admin-only access for review queue, managed via backend functions
