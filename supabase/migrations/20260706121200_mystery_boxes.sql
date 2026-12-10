-- ============================================================================
-- PAXI Database Foundation
-- Migration: Mystery Boxes
--
-- Box "shells" and Keys are `items` (category = 'mystery_box' / 'key')
-- owned via user_inventory. This table only defines what a given box
-- item can award and with what weight.
-- ============================================================================

create table public.mystery_box_rewards (
  id uuid primary key default gen_random_uuid(),
  box_item_id uuid not null references public.items (id),
  reward_config_id uuid not null references public.reward_config (id),

  probability_weight numeric(10, 4) not null check (probability_weight >= 0),
  is_active boolean not null default true,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_mystery_box_rewards_box_item on public.mystery_box_rewards (box_item_id, is_active);

create trigger trg_mystery_box_rewards_updated_at
  before update on public.mystery_box_rewards
  for each row execute function public.set_updated_at();

alter table public.mystery_box_rewards enable row level security;

create policy "active mystery box rewards are readable by authenticated users"
  on public.mystery_box_rewards for select
  to authenticated
  using (is_active = true);

-- ----------------------------------------------------------------------------
-- mystery_box_openings
-- One row per box opened. key_item_id records which key (if any) was
-- required/consumed. Actual reward selection is server-side logic
-- (later sprint).
-- ----------------------------------------------------------------------------
create table public.mystery_box_openings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  box_item_id uuid not null references public.items (id),
  key_item_id uuid references public.items (id),
  mystery_box_reward_id uuid not null references public.mystery_box_rewards (id),

  opened_at timestamptz not null default now()
);

create index idx_mystery_box_openings_user_id on public.mystery_box_openings (user_id, opened_at desc);

alter table public.mystery_box_openings enable row level security;

create policy "users can view their own box openings"
  on public.mystery_box_openings for select
  to authenticated
  using (user_id = public.current_user_id());
