-- ============================================================================
-- PAXI Database Foundation
-- Migration: Global Config, Reward Config, Feature Flags
--
-- No numeric values are inserted here - these are empty, admin-editable
-- catalogs. Every feature-specific migration that needs a configurable
-- number/reward references one of these tables instead of a hardcoded
-- constant.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- global_config
-- Generic app-wide key/value settings (e.g. maintenance_mode, min_app_
-- version, support_url). Value is jsonb so any shape can be stored
-- without a migration. Admin-managed only.
-- ----------------------------------------------------------------------------
create table public.global_config (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  value jsonb not null,
  description text,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.users (id)
);

create trigger trg_global_config_updated_at
  before update on public.global_config
  for each row execute function public.set_updated_at();

alter table public.global_config enable row level security;
-- No SELECT/INSERT/UPDATE policy for `authenticated` -> only the service
-- role (used by trusted server-side code) can read/write this table.

-- ----------------------------------------------------------------------------
-- reward_config
-- Polymorphic reward definition, referenced by tasks, checkins,
-- achievements, spin_rewards, mystery_box_rewards, lucky_draw_prizes,
-- vip_tiers perks, and referral rewards. One place to define "what does
-- this reward actually give the user."
--
--   type = 'currency' -> currency_type + amount are used
--   type = 'item'      -> item_id + item_quantity are used
--   type = 'xp'        -> xp_amount is used
--
-- The CHECK constraint ensures only the fields relevant to `type` are
-- populated, preventing inconsistent partial rows.
-- ----------------------------------------------------------------------------
create table public.reward_config (
  id uuid primary key default gen_random_uuid(),
  code text unique,
  label text not null,
  type public.reward_type not null,

  currency_type public.currency_type,
  amount numeric(30, 8),

  item_id uuid, -- FK added in the items migration (items table doesn't exist yet)
  item_quantity numeric(20, 4),

  xp_amount numeric(20, 4),

  description text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint reward_config_fields_match_type check (
    (type = 'currency' and currency_type is not null and amount is not null
      and item_id is null and item_quantity is null and xp_amount is null)
    or
    (type = 'item' and item_id is not null and item_quantity is not null
      and currency_type is null and amount is null and xp_amount is null)
    or
    (type = 'xp' and xp_amount is not null
      and currency_type is null and amount is null
      and item_id is null and item_quantity is null)
  )
);

create trigger trg_reward_config_updated_at
  before update on public.reward_config
  for each row execute function public.set_updated_at();

alter table public.reward_config enable row level security;

create policy "active reward config is readable by authenticated users"
  on public.reward_config for select
  to authenticated
  using (is_active = true);

-- ----------------------------------------------------------------------------
-- feature_flags
-- Lets the admin dashboard toggle features/rollouts without a deploy.
-- is_public controls whether the flag's state is exposed to the client
-- at all (internal ops flags should stay is_public = false).
-- ----------------------------------------------------------------------------
create table public.feature_flags (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  name text not null,
  description text,
  is_enabled boolean not null default false,
  is_public boolean not null default false,
  rollout_percentage numeric(5, 2) not null default 0
    check (rollout_percentage >= 0 and rollout_percentage <= 100),
  metadata jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.users (id)
);

create trigger trg_feature_flags_updated_at
  before update on public.feature_flags
  for each row execute function public.set_updated_at();

alter table public.feature_flags enable row level security;

create policy "public feature flags are readable by authenticated users"
  on public.feature_flags for select
  to authenticated
  using (is_public = true);
