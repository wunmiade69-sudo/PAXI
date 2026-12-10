-- ============================================================================
-- PAXI Database Foundation
-- Migration: Notifications
-- ============================================================================

create table public.notification_templates (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  title_template text not null,
  body_template text not null,
  type public.notification_type not null,
  is_active boolean not null default true,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_notification_templates_updated_at
  before update on public.notification_templates
  for each row execute function public.set_updated_at();

alter table public.notification_templates enable row level security;
-- Internal only - the client receives rendered notifications, not
-- templates, so no SELECT policy is granted to authenticated.

-- ----------------------------------------------------------------------------
-- notifications
-- Rendered, per-user notifications. template_id is nullable since
-- ad-hoc/admin-authored notifications don't require a template.
-- ----------------------------------------------------------------------------
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  template_id uuid references public.notification_templates (id),

  title text not null,
  body text not null,
  type public.notification_type not null,

  is_read boolean not null default false,
  metadata jsonb not null default '{}'::jsonb,

  created_at timestamptz not null default now(),
  read_at timestamptz
);

create index idx_notifications_user_id on public.notifications (user_id, created_at desc);
create index idx_notifications_unread on public.notifications (user_id, is_read);

alter table public.notifications enable row level security;

create policy "users can view their own notifications"
  on public.notifications for select
  to authenticated
  using (user_id = public.current_user_id());

create policy "users can mark their own notifications as read"
  on public.notifications for update
  to authenticated
  using (user_id = public.current_user_id())
  with check (user_id = public.current_user_id());

-- Column-level grant: users may only toggle is_read/read_at, nothing else.
revoke update on public.notifications from authenticated;
grant update (is_read, read_at) on public.notifications to authenticated;
