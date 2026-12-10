-- ============================================================================
-- PAXI Database Foundation
-- Migration: Daily Check-in
-- ============================================================================

-- ----------------------------------------------------------------------------
-- checkin_config
-- One row per streak day (day_number), each pointing at a reward_config
-- row. The Architect decides the streak length and per-day rewards.
-- ----------------------------------------------------------------------------
create table public.checkin_config (
  id uuid primary key default gen_random_uuid(),
  day_number int not null unique check (day_number > 0),
  reward_config_id uuid not null references public.reward_config (id),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_checkin_config_updated_at
  before update on public.checkin_config
  for each row execute function public.set_updated_at();

alter table public.checkin_config enable row level security;

create policy "active checkin config is readable by authenticated users"
  on public.checkin_config for select
  to authenticated
  using (is_active = true);

-- ----------------------------------------------------------------------------
-- user_checkins
-- One row per user per calendar day they check in. streak_count and the
-- reward actually granted (reward_config_id, snapshotted) are recorded
-- so history remains accurate even if checkin_config later changes.
-- ----------------------------------------------------------------------------
create table public.user_checkins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,

  checkin_date date not null,
  streak_count int not null check (streak_count > 0),
  reward_config_id uuid references public.reward_config (id),

  claimed_at timestamptz not null default now(),

  unique (user_id, checkin_date)
);

create index idx_user_checkins_user_id on public.user_checkins (user_id, checkin_date desc);

alter table public.user_checkins enable row level security;

create policy "users can view their own checkins"
  on public.user_checkins for select
  to authenticated
  using (user_id = public.current_user_id());
