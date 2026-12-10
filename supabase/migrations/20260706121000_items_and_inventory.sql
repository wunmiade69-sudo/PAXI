-- ============================================================================
-- PAXI Database Foundation
-- Migration: Item Catalog & Inventory
--
-- Tickets, Keys, Cosmetics, and Mystery Box "shells" are all modeled as
-- `items` distinguished by category, owned via a single `user_inventory`
-- table, with every change logged in `inventory_transactions`. This
-- avoids duplicating near-identical ownership tables per item type and
-- gives Marketplace/Inventory a single shared source of truth.
-- ============================================================================

create table public.items (
  id uuid primary key default gen_random_uuid(),
  category public.item_category not null,
  code text not null unique,
  name text not null,
  description text,
  rarity text,

  is_tradeable boolean not null default false,
  is_active boolean not null default true,
  metadata jsonb not null default '{}'::jsonb,

  season_id uuid references public.seasons (id),

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_items_category on public.items (category, is_active);

create trigger trg_items_updated_at
  before update on public.items
  for each row execute function public.set_updated_at();

alter table public.items enable row level security;

create policy "active items are readable by authenticated users"
  on public.items for select
  to authenticated
  using (is_active = true);

-- Now that items exists, wire up the deferred FK from reward_config.
alter table public.reward_config
  add constraint reward_config_item_id_fkey
  foreign key (item_id) references public.items (id);

-- ----------------------------------------------------------------------------
-- user_inventory
-- Current quantity owned per (user, item). Source of truth for "what do
-- they currently have" - inventory_transactions is the source of truth
-- for "how did they get/spend it."
-- ----------------------------------------------------------------------------
create table public.user_inventory (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  item_id uuid not null references public.items (id),
  quantity numeric(20, 4) not null default 0 check (quantity >= 0),
  updated_at timestamptz not null default now(),

  unique (user_id, item_id)
);

create index idx_user_inventory_user_id on public.user_inventory (user_id);

create trigger trg_user_inventory_updated_at
  before update on public.user_inventory
  for each row execute function public.set_updated_at();

alter table public.user_inventory enable row level security;

create policy "users can view their own inventory"
  on public.user_inventory for select
  to authenticated
  using (user_id = public.current_user_id());

-- ----------------------------------------------------------------------------
-- inventory_transactions
-- Append-only ledger for every inventory quantity change.
-- ----------------------------------------------------------------------------
create table public.inventory_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  item_id uuid not null references public.items (id),

  direction public.ledger_direction not null,
  quantity numeric(20, 4) not null check (quantity > 0),

  reference_type text not null,
  reference_id uuid,
  description text,

  created_at timestamptz not null default now(),
  created_by uuid references public.users (id)
);

create index idx_inventory_tx_user_id on public.inventory_transactions (user_id, created_at desc);
create index idx_inventory_tx_reference on public.inventory_transactions (reference_type, reference_id);

alter table public.inventory_transactions enable row level security;

create policy "users can view their own inventory transactions"
  on public.inventory_transactions for select
  to authenticated
  using (user_id = public.current_user_id());

create trigger trg_inventory_tx_immutable_update
  before update on public.inventory_transactions
  for each row execute function public.prevent_mutation();

create trigger trg_inventory_tx_immutable_delete
  before delete on public.inventory_transactions
  for each row execute function public.prevent_mutation();

-- ----------------------------------------------------------------------------
-- user_equipped_cosmetics
-- Which cosmetic item is currently equipped in each slot. Unrelated to
-- ownership (user_inventory) - a user must own the item to equip it,
-- enforced by server-side logic in a later sprint.
-- ----------------------------------------------------------------------------
create table public.user_equipped_cosmetics (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  slot public.cosmetic_slot not null,
  item_id uuid not null references public.items (id),
  equipped_at timestamptz not null default now(),

  unique (user_id, slot)
);

create index idx_user_equipped_cosmetics_user_id on public.user_equipped_cosmetics (user_id);

alter table public.user_equipped_cosmetics enable row level security;

-- Equipped cosmetics are intentionally readable for ANY user (not just
-- the owner), since they're meant to be displayed on profiles and
-- leaderboards.
create policy "equipped cosmetics are publicly readable"
  on public.user_equipped_cosmetics for select
  to authenticated
  using (true);
