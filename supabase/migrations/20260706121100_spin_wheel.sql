-- ============================================================================
-- PAXI Database Foundation
-- Migration: Spin Wheel
--
-- Spin tickets are modeled as an `items` row (category = 'ticket'),
-- owned via user_inventory, consumed on spin. No probabilities are
-- seeded - the Architect sets probability_weight per segment.
-- ============================================================================

create table public.spin_rewards (
  id uuid primary key default gen_random_uuid(),
  label text not null,
  reward_config_id uuid not null references public.reward_config (id),

  probability_weight numeric(10, 4) not null check (probability_weight >= 0),
  color text,
  icon text,
  sort_order int not null default 0,

  is_active boolean not null default true,
  season_id uuid references public.seasons (id),

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_spin_rewards_active on public.spin_rewards (is_active);

create trigger trg_spin_rewards_updated_at
  before update on public.spin_rewards
  for each row execute function public.set_updated_at();

alter table public.spin_rewards enable row level security;

create policy "active spin rewards are readable by authenticated users"
  on public.spin_rewards for select
  to authenticated
  using (is_active = true);

-- ----------------------------------------------------------------------------
-- spin_history
-- One row per spin performed. ticket_item_id records which ticket type
-- was consumed (nullable if a spin was free/promotional). The actual
-- random selection and reward granting is server-side logic (later
-- sprint) - this table only stores the outcome.
-- ----------------------------------------------------------------------------
create table public.spin_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  spin_reward_id uuid not null references public.spin_rewards (id),
  ticket_item_id uuid references public.items (id),

  created_at timestamptz not null default now()
);

create index idx_spin_history_user_id on public.spin_history (user_id, created_at desc);

alter table public.spin_history enable row level security;

create policy "users can view their own spin history"
  on public.spin_history for select
  to authenticated
  using (user_id = public.current_user_id());
