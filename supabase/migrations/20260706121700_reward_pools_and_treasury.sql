-- ============================================================================
-- PAXI Database Foundation
-- Migration: Reward Pools & Treasury
--
-- These are internal, admin/finance-facing tables tracking how much of
-- each reward category has been allocated vs. distributed, and the
-- underlying treasury accounts that fund payouts. Not exposed to
-- regular authenticated users.
-- ============================================================================

create table public.reward_pools (
  id uuid primary key default gen_random_uuid(),
  season_id uuid references public.seasons (id),
  name text not null unique,
  category text not null, -- e.g. 'mining', 'spin', 'jackpot', 'referral', 'task'
  currency public.currency_type not null,

  total_allocated numeric(30, 8) not null default 0 check (total_allocated >= 0),
  total_distributed numeric(30, 8) not null default 0 check (total_distributed >= 0),

  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint reward_pools_distributed_within_allocated check (total_distributed <= total_allocated)
);

create trigger trg_reward_pools_updated_at
  before update on public.reward_pools
  for each row execute function public.set_updated_at();

alter table public.reward_pools enable row level security;
-- No client-facing SELECT policy: reward pool balances are an internal/
-- admin concern, not something the client app queries directly.

create table public.reward_pool_transactions (
  id uuid primary key default gen_random_uuid(),
  pool_id uuid not null references public.reward_pools (id) on delete cascade,
  direction public.ledger_direction not null,
  amount numeric(30, 8) not null check (amount > 0),

  reference_type text not null,
  reference_id uuid,

  created_at timestamptz not null default now(),
  created_by uuid references public.users (id)
);

create index idx_reward_pool_tx_pool_id on public.reward_pool_transactions (pool_id, created_at desc);

alter table public.reward_pool_transactions enable row level security;

create trigger trg_reward_pool_tx_immutable_update
  before update on public.reward_pool_transactions
  for each row execute function public.prevent_mutation();

create trigger trg_reward_pool_tx_immutable_delete
  before delete on public.reward_pool_transactions
  for each row execute function public.prevent_mutation();

-- ----------------------------------------------------------------------------
-- treasury_accounts / treasury_transactions
-- Backing accounts (e.g. main treasury, liquidity, marketing) that fund
-- reward pools and withdrawals. Admin/finance only.
-- ----------------------------------------------------------------------------
create table public.treasury_accounts (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  currency public.currency_type not null,
  balance numeric(30, 8) not null default 0,
  description text,
  is_active boolean not null default true,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_treasury_accounts_updated_at
  before update on public.treasury_accounts
  for each row execute function public.set_updated_at();

alter table public.treasury_accounts enable row level security;

create table public.treasury_transactions (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.treasury_accounts (id) on delete cascade,
  direction public.ledger_direction not null,
  amount numeric(30, 8) not null check (amount > 0),

  reference_type text not null,
  reference_id uuid,

  created_at timestamptz not null default now(),
  created_by uuid references public.users (id)
);

create index idx_treasury_tx_account_id on public.treasury_transactions (account_id, created_at desc);

alter table public.treasury_transactions enable row level security;

create trigger trg_treasury_tx_immutable_update
  before update on public.treasury_transactions
  for each row execute function public.prevent_mutation();

create trigger trg_treasury_tx_immutable_delete
  before delete on public.treasury_transactions
  for each row execute function public.prevent_mutation();
