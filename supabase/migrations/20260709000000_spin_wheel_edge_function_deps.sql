-- ============================================================================
-- PAXI Database Foundation
-- Migration: Spin Wheel Edge Function Dependencies
-- ============================================================================

-- user_daily_spins table (if not already created)
create table if not exists public.user_daily_spins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  spin_date date not null,
  spins_used int not null default 0,
  last_spin_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  unique (user_id, spin_date)
);

create index idx_user_daily_spins_user_date on public.user_daily_spins (user_id, spin_date);

alter table public.user_daily_spins enable row level security;

create policy "users can view their own daily spins"
  on public.user_daily_spins for select
  to authenticated
  using (user_id = public.current_user_id());

-- spin_wheel_openings table
create table if not exists public.spin_wheel_openings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  segment_index int not null,
  reward_value numeric(30, 8) not null,
  idempotency_key text unique,
  created_at timestamptz not null default now()
);

create index idx_spin_wheel_openings_user_id on public.spin_wheel_openings (user_id);
create index idx_spin_wheel_openings_idempotency on public.spin_wheel_openings (idempotency_key);

alter table public.spin_wheel_openings enable row level security;

create policy "users can view their own spin openings"
  on public.spin_wheel_openings for select
  to authenticated
  using (user_id = public.current_user_id());

-- spin_wheel_segments table (seed data for wheel segments)
create table if not exists public.spin_wheel_segments (
  id uuid primary key default gen_random_uuid(),
  label text not null,
  reward_value numeric(30, 8) not null,
  color text not null default '#3B82F6',
  probability_weight int not null default 10,
  sort_order int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.spin_wheel_segments enable row level security;

create policy "spin wheel segments are readable by authenticated users"
  on public.spin_wheel_segments for select
  to authenticated
  using (is_active = true);

-- Seed default segments
insert into public.spin_wheel_segments (label, reward_value, color, probability_weight, sort_order)
values
  ('100 PTS', 100, '#3B82F6', 30, 0),
  ('250 PTS', 250, '#8B5CF6', 20, 1),
  ('50 PTS', 50, '#EC4899', 35, 2),
  ('500 PTS', 500, '#F59E0B', 10, 3),
  ('150 PTS', 150, '#10B981', 25, 4),
  ('75 PTS', 75, '#06B6D4', 30, 5),
  ('1000 PTS', 1000, '#EF4444', 5, 6),
  ('200 PTS', 200, '#6366F1', 22, 7)
on conflict do nothing;

-- Deduct balance function (if not already exists)
create or replace function public.deduct_balance(
  p_user_id uuid,
  p_amount numeric,
  p_currency text default 'points'
)
returns void
language plpgsql
security definer
as $$
begin
  if p_currency = 'points' then
    update public.users
    set balance_points = balance_points - p_amount
    where id = p_user_id and balance_points >= p_amount;
  elsif p_currency = 'usdt' then
    update public.users
    set balance_usdt = balance_usdt - p_amount
    where id = p_user_id and balance_usdt >= p_amount;
  elsif p_currency = 'paxi' then
    update public.users
    set balance_paxi = balance_paxi - p_amount
    where id = p_user_id and balance_paxi >= p_amount;
  end if;

  if not found then
    raise exception 'Insufficient balance or user not found';
  end if;
end;
$$;

-- Add balance function (if not already exists)
create or replace function public.add_balance(
  p_user_id uuid,
  p_amount numeric,
  p_currency text default 'points'
)
returns void
language plpgsql
security definer
as $$
begin
  if p_currency = 'points' then
    update public.users
    set balance_points = balance_points + p_amount
    where id = p_user_id;
  elsif p_currency = 'usdt' then
    update public.users
    set balance_usdt = balance_usdt + p_amount
    where id = p_user_id;
  elsif p_currency = 'paxi' then
    update public.users
    set balance_paxi = balance_paxi + p_amount
    where id = p_user_id;
  end if;

  if not found then
    raise exception 'User not found';
  end if;
end;
$$;
