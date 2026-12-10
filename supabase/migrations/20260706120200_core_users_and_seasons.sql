-- ============================================================================
-- PAXI Database Foundation
-- Migration: Seasons & Core Users
-- ============================================================================

-- ----------------------------------------------------------------------------
-- seasons
-- Scopes time-limited content (reward pools, lucky draw events, jackpots,
-- seasonal tasks/items) to a specific season for Season 0 and beyond.
-- ----------------------------------------------------------------------------
create table public.seasons (
  id uuid primary key default gen_random_uuid(),
  season_number int not null unique,
  name text not null,
  starts_at timestamptz not null,
  ends_at timestamptz,
  status public.season_status not null default 'upcoming',
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_seasons_updated_at
  before update on public.seasons
  for each row execute function public.set_updated_at();

-- Only one season should be "active" at a time in practice; enforced at
-- the application layer (server-side) rather than a DB constraint, since
-- the exact season-transition rule is a business decision for the
-- Architect, not a schema-level guess.

alter table public.seasons enable row level security;

create policy "seasons are readable by authenticated users"
  on public.seasons for select
  to authenticated
  using (true);

-- ----------------------------------------------------------------------------
-- users
-- Application-level user profile, one row per Telegram user. Linked to
-- Supabase auth via auth_user_id (populated during the Sprint 4
-- authentication flow, which verifies Telegram initData server-side and
-- provisions a Supabase auth user + this row together).
-- ----------------------------------------------------------------------------
create table public.users (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique references auth.users (id) on delete set null,

  telegram_id bigint not null unique,
  telegram_username text,
  first_name text,
  last_name text,
  photo_url text,
  language_code text,

  is_banned boolean not null default false,
  banned_reason text,
  banned_at timestamptz,

  last_login_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_users_telegram_id on public.users (telegram_id);
create index idx_users_auth_user_id on public.users (auth_user_id);

create trigger trg_users_updated_at
  before update on public.users
  for each row execute function public.set_updated_at();

alter table public.users enable row level security;

create policy "users can view their own profile"
  on public.users for select
  to authenticated
  using (auth_user_id = auth.uid());

create policy "users can update limited profile fields"
  on public.users for update
  to authenticated
  using (auth_user_id = auth.uid())
  with check (auth_user_id = auth.uid());

-- Column-level privilege: even though the row-level policy above allows
-- an UPDATE statement to reach the row, Postgres column grants restrict
-- *which* columns that statement may actually change. Sensitive columns
-- (telegram_id, is_banned, auth_user_id, etc.) are intentionally excluded.
revoke update on public.users from authenticated;
grant update (telegram_username, first_name, last_name, photo_url, language_code)
  on public.users to authenticated;

-- ----------------------------------------------------------------------------
-- current_user_id()
-- Defined after public.users exists because later RLS policies use this helper
-- to resolve the authenticated Supabase user to the PAXI profile row.
-- ----------------------------------------------------------------------------
create or replace function public.current_user_id()
returns uuid
language sql
security definer
set search_path = public
stable
as $$
  select id from public.users where auth_user_id = auth.uid();
$$;
