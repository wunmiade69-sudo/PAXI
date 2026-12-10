-- ============================================================================
-- PAXI Database Foundation
-- Migration: Marketplace
-- ============================================================================

create table public.marketplace_items (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null unique references public.items (id),

  price_amount numeric(30, 8) not null check (price_amount >= 0),
  price_currency public.currency_type not null,

  stock_quantity int, -- null = unlimited
  purchase_limit_per_user int,

  is_active boolean not null default true,
  available_from timestamptz,
  available_until timestamptz,
  season_id uuid references public.seasons (id),

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_marketplace_items_active on public.marketplace_items (is_active);

create trigger trg_marketplace_items_updated_at
  before update on public.marketplace_items
  for each row execute function public.set_updated_at();

alter table public.marketplace_items enable row level security;

create policy "active marketplace items are readable by authenticated users"
  on public.marketplace_items for select
  to authenticated
  using (is_active = true);

-- ----------------------------------------------------------------------------
-- marketplace_purchases
-- Purchase history. unit_price/total_price/currency are snapshotted at
-- purchase time so later price changes never rewrite history.
-- ----------------------------------------------------------------------------
create table public.marketplace_purchases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  marketplace_item_id uuid not null references public.marketplace_items (id),

  quantity int not null check (quantity > 0),
  unit_price numeric(30, 8) not null,
  total_price numeric(30, 8) not null,
  currency public.currency_type not null,

  purchased_at timestamptz not null default now()
);

create index idx_marketplace_purchases_user_id on public.marketplace_purchases (user_id, purchased_at desc);

alter table public.marketplace_purchases enable row level security;

create policy "users can view their own marketplace purchases"
  on public.marketplace_purchases for select
  to authenticated
  using (user_id = public.current_user_id());
