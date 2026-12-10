-- ============================================================================
-- PAXI Database Foundation
-- Migration: Session Activity System
--
-- One row per login (not per user) - a user opening PAXI on both phone
-- and desktop gets two rows, which is what makes "Logged in from
-- Android" and per-device Last Active meaningful. ip_hash is an HMAC of
-- the request IP (computed server-side in the auth Edge Function with a
-- secret pepper) - the raw IP is never written to the database.
-- ============================================================================

create type public.session_status as enum ('active', 'ended');

create table public.user_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,

  status public.session_status not null default 'active',

  login_at timestamptz not null default now(),
  logout_at timestamptz,
  last_seen_at timestamptz not null default now(),

  device text,
  platform text,
  telegram_version text,
  ip_hash text,
  country text,

  created_at timestamptz not null default now()
);

create index idx_user_sessions_user_login on public.user_sessions (user_id, login_at desc);
create index idx_user_sessions_last_seen on public.user_sessions (user_id, last_seen_at desc);
create index idx_user_sessions_status on public.user_sessions (user_id, status);

alter table public.user_sessions enable row level security;

create policy "users can view their own sessions"
  on public.user_sessions for select
  to authenticated
  using (user_id = public.current_user_id());

-- Column-level grant: the client may only update heartbeat/lifecycle
-- fields on its own session rows (to support a lightweight last_seen
-- ping and an explicit logout, without a server round trip for either).
-- It can never touch login_at, device/platform/telegram_version, or
-- ip_hash after the row is created by the trusted auth Edge Function.
create policy "users can update heartbeat fields on their own sessions"
  on public.user_sessions for update
  to authenticated
  using (user_id = public.current_user_id())
  with check (user_id = public.current_user_id());

revoke update on public.user_sessions from authenticated;
grant update (last_seen_at, logout_at, status) on public.user_sessions to authenticated;
