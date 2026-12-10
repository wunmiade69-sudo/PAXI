-- ============================================================================
-- PAXI Database Foundation
-- Migration: Achievements
-- ============================================================================

create table public.achievements (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  description text,
  category text,

  requirement_type text not null,
  requirement_value numeric(20, 4) not null check (requirement_value > 0),
  reward_config_id uuid references public.reward_config (id),

  is_active boolean not null default true,
  sort_order int not null default 0,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_achievements_updated_at
  before update on public.achievements
  for each row execute function public.set_updated_at();

alter table public.achievements enable row level security;

create policy "active achievements are readable by authenticated users"
  on public.achievements for select
  to authenticated
  using (is_active = true);

create table public.user_achievements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  achievement_id uuid not null references public.achievements (id),

  progress numeric(20, 4) not null default 0,
  unlocked_at timestamptz,
  claimed_at timestamptz,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  unique (user_id, achievement_id)
);

create index idx_user_achievements_user_id on public.user_achievements (user_id);

create trigger trg_user_achievements_updated_at
  before update on public.user_achievements
  for each row execute function public.set_updated_at();

alter table public.user_achievements enable row level security;

create policy "users can view their own achievement progress"
  on public.user_achievements for select
  to authenticated
  using (user_id = public.current_user_id());
