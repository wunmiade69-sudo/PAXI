-- ============================================================================
-- PAXI Database Foundation
-- Migration: Lucky Draw
-- ============================================================================

create table public.lucky_draw_events (
  id uuid primary key default gen_random_uuid(),
  season_id uuid references public.seasons (id),
  name text not null,

  entry_cost_amount numeric(30, 8) not null check (entry_cost_amount >= 0),
  entry_currency public.currency_type not null,
  max_entries_per_user int,

  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status public.draw_event_status not null default 'upcoming',

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_lucky_draw_events_status on public.lucky_draw_events (status);

create trigger trg_lucky_draw_events_updated_at
  before update on public.lucky_draw_events
  for each row execute function public.set_updated_at();

alter table public.lucky_draw_events enable row level security;

create policy "lucky draw events are readable by authenticated users"
  on public.lucky_draw_events for select
  to authenticated
  using (true);

-- ----------------------------------------------------------------------------
-- lucky_draw_prizes
-- Configurable prize tiers per event (e.g. rank 1 = grand prize).
-- ----------------------------------------------------------------------------
create table public.lucky_draw_prizes (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.lucky_draw_events (id) on delete cascade,
  rank int not null check (rank > 0),
  reward_config_id uuid not null references public.reward_config (id),
  quantity_available int not null check (quantity_available > 0),
  is_active boolean not null default true,

  unique (event_id, rank)
);

create index idx_lucky_draw_prizes_event_id on public.lucky_draw_prizes (event_id);

alter table public.lucky_draw_prizes enable row level security;

create policy "lucky draw prizes are readable by authenticated users"
  on public.lucky_draw_prizes for select
  to authenticated
  using (is_active = true);

-- ----------------------------------------------------------------------------
-- lucky_draw_entries
-- One row per user per event (entry_count accumulates repeat buys).
-- ----------------------------------------------------------------------------
create table public.lucky_draw_entries (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.lucky_draw_events (id) on delete cascade,
  user_id uuid not null references public.users (id) on delete cascade,

  entry_count int not null default 0 check (entry_count >= 0),
  total_paid numeric(30, 8) not null default 0,
  currency public.currency_type not null,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  unique (event_id, user_id)
);

create index idx_lucky_draw_entries_event_id on public.lucky_draw_entries (event_id);
create index idx_lucky_draw_entries_user_id on public.lucky_draw_entries (user_id);

create trigger trg_lucky_draw_entries_updated_at
  before update on public.lucky_draw_entries
  for each row execute function public.set_updated_at();

alter table public.lucky_draw_entries enable row level security;

create policy "users can view their own lucky draw entries"
  on public.lucky_draw_entries for select
  to authenticated
  using (user_id = public.current_user_id());

-- ----------------------------------------------------------------------------
-- lucky_draw_winners
-- Result of a draw. Publicly readable so winners can be announced/
-- displayed in-app.
-- ----------------------------------------------------------------------------
create table public.lucky_draw_winners (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.lucky_draw_events (id) on delete cascade,
  prize_id uuid not null references public.lucky_draw_prizes (id),
  user_id uuid not null references public.users (id),
  entry_id uuid references public.lucky_draw_entries (id),

  drawn_at timestamptz not null default now()
);

create index idx_lucky_draw_winners_event_id on public.lucky_draw_winners (event_id);

alter table public.lucky_draw_winners enable row level security;

create policy "lucky draw winners are publicly readable"
  on public.lucky_draw_winners for select
  to authenticated
  using (true);
