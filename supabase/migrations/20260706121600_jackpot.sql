-- ============================================================================
-- PAXI Database Foundation
-- Migration: Jackpot
-- ============================================================================

create table public.jackpot_pools (
  id uuid primary key default gen_random_uuid(),
  season_id uuid references public.seasons (id),
  name text not null unique,
  currency public.currency_type not null,

  current_amount numeric(30, 8) not null default 0 check (current_amount >= 0),
  seed_amount numeric(30, 8) not null default 0,

  status public.jackpot_pool_status not null default 'active',

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_jackpot_pools_updated_at
  before update on public.jackpot_pools
  for each row execute function public.set_updated_at();

alter table public.jackpot_pools enable row level security;

create policy "jackpot pools are readable by authenticated users"
  on public.jackpot_pools for select
  to authenticated
  using (true);

-- ----------------------------------------------------------------------------
-- jackpot_contributions
-- Append-only log of every amount added to a pool. user_id is nullable
-- for system-seeded contributions (e.g. treasury top-ups).
-- ----------------------------------------------------------------------------
create table public.jackpot_contributions (
  id uuid primary key default gen_random_uuid(),
  pool_id uuid not null references public.jackpot_pools (id) on delete cascade,
  user_id uuid references public.users (id),

  source_type text not null,
  source_reference_id uuid,
  amount numeric(30, 8) not null check (amount > 0),

  created_at timestamptz not null default now()
);

create index idx_jackpot_contributions_pool_id on public.jackpot_contributions (pool_id, created_at desc);
create index idx_jackpot_contributions_user_id on public.jackpot_contributions (user_id);

alter table public.jackpot_contributions enable row level security;

create policy "users can view their own jackpot contributions"
  on public.jackpot_contributions for select
  to authenticated
  using (user_id = public.current_user_id());

create trigger trg_jackpot_contributions_immutable_update
  before update on public.jackpot_contributions
  for each row execute function public.prevent_mutation();

create trigger trg_jackpot_contributions_immutable_delete
  before delete on public.jackpot_contributions
  for each row execute function public.prevent_mutation();

-- ----------------------------------------------------------------------------
-- jackpot_winners
-- Publicly readable so wins can be announced/displayed in-app.
-- ----------------------------------------------------------------------------
create table public.jackpot_winners (
  id uuid primary key default gen_random_uuid(),
  pool_id uuid not null references public.jackpot_pools (id) on delete cascade,
  user_id uuid not null references public.users (id),
  amount_won numeric(30, 8) not null check (amount_won > 0),
  draw_reference text,

  won_at timestamptz not null default now()
);

create index idx_jackpot_winners_pool_id on public.jackpot_winners (pool_id);

alter table public.jackpot_winners enable row level security;

create policy "jackpot winners are publicly readable"
  on public.jackpot_winners for select
  to authenticated
  using (true);
