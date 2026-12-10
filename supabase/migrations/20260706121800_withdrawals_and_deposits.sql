-- ============================================================================
-- PAXI Database Foundation
-- Migration: Withdrawals & Deposits
-- ============================================================================

-- ----------------------------------------------------------------------------
-- withdrawal_config
-- One row per currency. No min/max/fee values are seeded - the
-- Architect supplies real limits via the admin dashboard.
-- ----------------------------------------------------------------------------
create table public.withdrawal_config (
  id uuid primary key default gen_random_uuid(),
  currency public.currency_type not null unique,

  min_amount numeric(30, 8) not null check (min_amount >= 0),
  max_amount numeric(30, 8) check (max_amount is null or max_amount >= min_amount),
  daily_limit numeric(30, 8),

  fee_percentage numeric(6, 3) not null default 0 check (fee_percentage >= 0),
  fee_flat numeric(30, 8) not null default 0 check (fee_flat >= 0),

  cooldown_minutes int not null default 0 check (cooldown_minutes >= 0),
  requires_admin_approval boolean not null default true,
  is_active boolean not null default true,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_withdrawal_config_updated_at
  before update on public.withdrawal_config
  for each row execute function public.set_updated_at();

alter table public.withdrawal_config enable row level security;

create policy "active withdrawal config is readable by authenticated users"
  on public.withdrawal_config for select
  to authenticated
  using (is_active = true);

-- ----------------------------------------------------------------------------
-- withdrawal_requests
-- fee_amount/net_amount are computed server-side at request time from
-- withdrawal_config and snapshotted here so later config changes never
-- alter a pending/completed request.
-- ----------------------------------------------------------------------------
create table public.withdrawal_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,

  currency public.currency_type not null,
  amount numeric(30, 8) not null check (amount > 0),
  fee_amount numeric(30, 8) not null default 0,
  net_amount numeric(30, 8) not null,

  destination_address text not null,
  network text not null default 'BEP20',

  status public.withdrawal_status not null default 'pending',
  tx_hash text unique,

  requested_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references public.users (id),
  rejection_reason text,
  completed_at timestamptz
);

create index idx_withdrawal_requests_user_id on public.withdrawal_requests (user_id, requested_at desc);
create index idx_withdrawal_requests_status on public.withdrawal_requests (status);

alter table public.withdrawal_requests enable row level security;

create policy "users can view their own withdrawal requests"
  on public.withdrawal_requests for select
  to authenticated
  using (user_id = public.current_user_id());

-- ----------------------------------------------------------------------------
-- deposits
-- Recorded once detected on-chain by server-side monitoring (later
-- sprint). tx_hash is unique to prevent double-crediting.
-- ----------------------------------------------------------------------------
create table public.deposits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,

  currency public.currency_type not null,
  amount numeric(30, 8) not null check (amount > 0),

  tx_hash text not null unique,
  from_address text,
  to_address text not null,
  network text not null default 'BEP20',
  confirmations int not null default 0,

  status public.deposit_status not null default 'pending',

  detected_at timestamptz not null default now(),
  confirmed_at timestamptz
);

create index idx_deposits_user_id on public.deposits (user_id, detected_at desc);
create index idx_deposits_status on public.deposits (status);

alter table public.deposits enable row level security;

create policy "users can view their own deposits"
  on public.deposits for select
  to authenticated
  using (user_id = public.current_user_id());
