-- ============================================================================
-- PAXI Database Foundation
-- Migration: XP & Levels
-- ============================================================================

-- ----------------------------------------------------------------------------
-- levels_config
-- Admin-editable XP thresholds per level. No values are seeded here -
-- the Architect provides xp_required and any per-level reward.
-- ----------------------------------------------------------------------------
create table public.levels_config (
  id uuid primary key default gen_random_uuid(),
  level_number int not null unique check (level_number > 0),
  xp_required numeric(20, 4) not null check (xp_required >= 0),
  title text,
  reward_config_id uuid references public.reward_config (id),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_levels_config_level_number on public.levels_config (level_number);

create trigger trg_levels_config_updated_at
  before update on public.levels_config
  for each row execute function public.set_updated_at();

alter table public.levels_config enable row level security;

create policy "active level config is readable by authenticated users"
  on public.levels_config for select
  to authenticated
  using (is_active = true);

-- ----------------------------------------------------------------------------
-- user_xp
-- One row per user tracking current XP/level. Level-up logic (crossing
-- a levels_config threshold) is server-side business logic, built in a
-- later sprint.
-- ----------------------------------------------------------------------------
create table public.user_xp (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.users (id) on delete cascade,
  current_xp numeric(20, 4) not null default 0 check (current_xp >= 0),
  current_level int not null default 1,
  updated_at timestamptz not null default now()
);

create index idx_user_xp_user_id on public.user_xp (user_id);

create trigger trg_user_xp_updated_at
  before update on public.user_xp
  for each row execute function public.set_updated_at();

alter table public.user_xp enable row level security;

create policy "users can view their own xp"
  on public.user_xp for select
  to authenticated
  using (user_id = public.current_user_id());
