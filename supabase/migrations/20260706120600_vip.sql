-- ============================================================================
-- PAXI Database Foundation
-- Migration: VIP System
-- ============================================================================

-- ----------------------------------------------------------------------------
-- vip_tiers
-- Fully configurable VIP tier catalog. No prices/multipliers are seeded -
-- the Architect supplies real values via the admin dashboard later.
-- ----------------------------------------------------------------------------
create table public.vip_tiers (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  sort_order int not null default 0,

  price_usdt numeric(30, 8),
  duration_days int,

  mining_multiplier numeric(10, 4),
  xp_multiplier numeric(10, 4),

  perks jsonb not null default '{}'::jsonb,

  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_vip_tiers_updated_at
  before update on public.vip_tiers
  for each row execute function public.set_updated_at();

alter table public.vip_tiers enable row level security;

create policy "active vip tiers are readable by authenticated users"
  on public.vip_tiers for select
  to authenticated
  using (is_active = true);

-- ----------------------------------------------------------------------------
-- vip_memberships
-- History of VIP purchases/renewals per user. is_active + expires_at
-- determine current standing; server-side logic (later sprint) is
-- responsible for expiring memberships and applying multipliers.
-- ----------------------------------------------------------------------------
create table public.vip_memberships (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  vip_tier_id uuid not null references public.vip_tiers (id),

  started_at timestamptz not null default now(),
  expires_at timestamptz,
  is_active boolean not null default true,
  auto_renew boolean not null default false,

  payment_reference_type text,
  payment_reference_id uuid,

  created_at timestamptz not null default now()
);

create index idx_vip_memberships_user_id on public.vip_memberships (user_id);
create index idx_vip_memberships_active on public.vip_memberships (user_id, is_active);

alter table public.vip_memberships enable row level security;

create policy "users can view their own vip memberships"
  on public.vip_memberships for select
  to authenticated
  using (user_id = public.current_user_id());
