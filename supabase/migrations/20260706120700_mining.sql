-- ============================================================================
-- PAXI Database Foundation
-- Migration: Mining Engine (Free & VIP)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- mining_config
-- One row per mining tier (e.g. 'free', or a vip_tiers.code). Rates and
-- durations are admin-editable, never hardcoded in application code.
-- ----------------------------------------------------------------------------
create table public.mining_config (
  id uuid primary key default gen_random_uuid(),
  tier_code text not null unique,
  vip_tier_id uuid references public.vip_tiers (id),

  base_rate_per_hour numeric(30, 8) not null check (base_rate_per_hour >= 0),
  reward_currency public.currency_type not null,
  session_duration_minutes int not null check (session_duration_minutes > 0),
  cooldown_minutes int not null default 0 check (cooldown_minutes >= 0),
  max_daily_sessions int,

  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_mining_config_updated_at
  before update on public.mining_config
  for each row execute function public.set_updated_at();

alter table public.mining_config enable row level security;

create policy "active mining config is readable by authenticated users"
  on public.mining_config for select
  to authenticated
  using (is_active = true);

-- ----------------------------------------------------------------------------
-- mining_sessions
-- One row per mining session a user starts. rate_snapshot and
-- currency_snapshot freeze the config values used at start time, so a
-- later admin change to mining_config never retroactively alters a
-- session already in progress or already claimed.
-- ----------------------------------------------------------------------------
create table public.mining_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  mining_config_id uuid not null references public.mining_config (id),

  tier_code_snapshot text not null,
  rate_snapshot numeric(30, 8) not null,
  currency_snapshot public.currency_type not null,

  started_at timestamptz not null default now(),
  ends_at timestamptz not null,
  claimed_at timestamptz,
  tokens_earned numeric(30, 8),

  status public.mining_session_status not null default 'active',

  created_at timestamptz not null default now()
);

create index idx_mining_sessions_user_id on public.mining_sessions (user_id);
create index idx_mining_sessions_status on public.mining_sessions (user_id, status);

alter table public.mining_sessions enable row level security;

create policy "users can view their own mining sessions"
  on public.mining_sessions for select
  to authenticated
  using (user_id = public.current_user_id());
