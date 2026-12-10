-- ============================================================================
-- PAXI Database Foundation
-- Migration: Wallets & Ledger
--
-- NUMERIC(30,8) is a technical default for currency precision, not a
-- business decision - flagged for Architect confirmation once BEP-20
-- token decimals are finalized.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- wallets
-- One row per user. Balances are denormalized here for fast reads; the
-- source of truth for how a balance was reached is wallet_transactions.
-- Balances must only ever be changed by server-side logic that also
-- writes the corresponding ledger row (enforced in a later sprint via a
-- SECURITY DEFINER function, not directly by client writes).
-- ----------------------------------------------------------------------------
create table public.wallets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.users (id) on delete cascade,

  balance_points numeric(30, 8) not null default 0 check (balance_points >= 0),
  balance_tokens numeric(30, 8) not null default 0 check (balance_tokens >= 0),
  balance_usdt numeric(30, 8) not null default 0 check (balance_usdt >= 0),

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_wallets_user_id on public.wallets (user_id);

create trigger trg_wallets_updated_at
  before update on public.wallets
  for each row execute function public.set_updated_at();

alter table public.wallets enable row level security;

create policy "users can view their own wallet"
  on public.wallets for select
  to authenticated
  using (user_id = public.current_user_id());

-- ----------------------------------------------------------------------------
-- wallet_transactions
-- Append-only ledger. Every credit/debit to a wallet, of any kind
-- (mining, spins, tasks, withdrawals, deposits, marketplace, etc.),
-- must insert a row here. reference_type/reference_id point back to
-- the originating record (e.g. 'mining_session', <uuid>) without a
-- hard FK, since the referenced table varies by transaction type.
-- ----------------------------------------------------------------------------
create table public.wallet_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  wallet_id uuid not null references public.wallets (id) on delete cascade,

  currency public.currency_type not null,
  direction public.ledger_direction not null,
  amount numeric(30, 8) not null check (amount > 0),
  balance_after numeric(30, 8) not null,

  reference_type text not null,
  reference_id uuid,
  description text,

  created_at timestamptz not null default now(),
  created_by uuid references public.users (id)
);

create index idx_wallet_tx_user_id_created_at on public.wallet_transactions (user_id, created_at desc);
create index idx_wallet_tx_reference on public.wallet_transactions (reference_type, reference_id);
create index idx_wallet_tx_currency on public.wallet_transactions (currency);

alter table public.wallet_transactions enable row level security;

create policy "users can view their own wallet transactions"
  on public.wallet_transactions for select
  to authenticated
  using (user_id = public.current_user_id());

create trigger trg_wallet_tx_immutable_update
  before update on public.wallet_transactions
  for each row execute function public.prevent_mutation();

create trigger trg_wallet_tx_immutable_delete
  before delete on public.wallet_transactions
  for each row execute function public.prevent_mutation();
