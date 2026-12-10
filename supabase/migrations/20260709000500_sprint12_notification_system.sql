-- ============================================================================
-- PAXI Database Foundation
-- Migration: Sprint 12 Notification System
-- ============================================================================

-- Notification Types (e.g., system, mining_completed, vip_expiry, etc.)
create table public.notification_types (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  description text,
  default_enabled boolean not null default true,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_notification_types_updated_at
  before update on public.notification_types
  for each row execute function public.set_updated_at();

alter table public.notification_types enable row level security;

-- User Notifications
create table public.user_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  notification_type_id uuid references public.notification_types (id),
  title text not null,
  body text not null,
  is_read boolean not null default false,
  metadata jsonb,

  created_at timestamptz not null default now()
);

create index idx_user_notifications_user_id on public.user_notifications (user_id);
create index idx_user_notifications_created_at on public.user_notifications (created_at desc);

alter table public.user_notifications enable row level security;
create policy "Users can view their own notifications" on public.user_notifications
  for select to authenticated using (user_id = public.current_user_id());
create policy "Users can update their own notification read status" on public.user_notifications
  for update to authenticated using (user_id = public.current_user_id()) with check (user_id = public.current_user_id());

-- User Notification Settings
-- PostgreSQL defaults cannot contain subqueries, so expose the same behavior
-- through a small stable helper function.
create or replace function public.default_notification_settings()
returns jsonb
language sql
stable
set search_path = public
as $$
  select coalesce(jsonb_object_agg(nt.name, true), '{}'::jsonb)
  from public.notification_types nt;
$$;

create table public.user_notification_settings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.users (id) on delete cascade,
  settings jsonb not null default public.default_notification_settings(),

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_user_notification_settings_updated_at
  before update on public.user_notification_settings
  for each row execute function public.set_updated_at();

alter table public.user_notification_settings enable row level security;
create policy "Users can view their own notification settings" on public.user_notification_settings
  for select to authenticated using (user_id = public.current_user_id());
create policy "Users can update their own notification settings" on public.user_notification_settings
  for update to authenticated using (user_id = public.current_user_id()) with check (user_id = public.current_user_id());

-- Admin Broadcasts
create table public.admin_broadcasts (
  id uuid primary key default gen_random_uuid(),
  admin_user_id uuid references public.admin_users (id) on delete set null,
  audience text not null default 'all', -- 'all', 'vip_only', 'event_specific'
  title text not null,
  body text not null,
  scheduled_at timestamptz,
  sent_at timestamptz,
  status text not null default 'draft', -- 'draft', 'scheduled', 'sent', 'failed'
  metadata jsonb,

  created_at timestamptz not null default now()
);

create index idx_admin_broadcasts_scheduled_at on public.admin_broadcasts (scheduled_at);
create index idx_admin_broadcasts_status on public.admin_broadcasts (status);

alter table public.admin_broadcasts enable row level security;
-- Admin-only access for broadcasts, managed via backend functions
