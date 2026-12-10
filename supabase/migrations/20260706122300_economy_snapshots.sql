-- ============================================================================
-- PAXI Database Foundation
-- Migration: Economy Snapshot System
--
-- Stores one row per day (per season) capturing platform-wide economy
-- metrics for historical analytics and admin dashboard graphs. Computing
-- and inserting these snapshots (a scheduled job aggregating the tables
-- built in earlier migrations) is server-side business logic for a
-- later sprint - this migration only creates the storage.
--
-- treasury_balances / reward_pool_balances are jsonb rather than single
-- numeric columns: the platform has multiple treasury_accounts and
-- reward_pools, each with its own currency, so a single aggregate number
-- would either be misleading (summing different currencies) or lossy.
-- jsonb preserves a full per-account/per-pool breakdown for that day
-- without requiring a schema change as accounts/pools are added.
-- Flagging this shape choice for Architect confirmation.
-- ============================================================================

create table public.economy_snapshots (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons (id),
  snapshot_date date not null,

  total_users int not null default 0 check (total_users >= 0),
  active_users int not null default 0 check (active_users >= 0),

  total_points numeric(30, 8) not null default 0,
  total_paxi_tokens numeric(30, 8) not null default 0,
  total_usdt_distributed numeric(30, 8) not null default 0,

  total_spins int not null default 0 check (total_spins >= 0),
  total_ads_watched int not null default 0 check (total_ads_watched >= 0),
  total_referrals int not null default 0 check (total_referrals >= 0),

  -- Per-account / per-pool breakdown for the day, e.g.:
  -- {"main_treasury": "12345.00000000", "liquidity": "500.00000000"}
  treasury_balances jsonb not null default '{}'::jsonb,
  reward_pool_balances jsonb not null default '{}'::jsonb,

  created_at timestamptz not null default now(),

  unique (season_id, snapshot_date)
);

create index idx_economy_snapshots_season_date
  on public.economy_snapshots (season_id, snapshot_date desc);

alter table public.economy_snapshots enable row level security;
-- No client SELECT policy: this is an internal admin-dashboard analytics
-- table, consistent with reward_pools/treasury/analytics_events, and is
-- read via the service role or a future secured admin API - never
-- queried directly by the end-user client.

-- Snapshots are historical facts about a point in time and should never
-- be edited or deleted once recorded - only ever inserted (a corrected
-- re-run should insert a new row or be handled at the application layer,
-- not mutate history).
create trigger trg_economy_snapshots_immutable_update
  before update on public.economy_snapshots
  for each row execute function public.prevent_mutation();

create trigger trg_economy_snapshots_immutable_delete
  before delete on public.economy_snapshots
  for each row execute function public.prevent_mutation();
