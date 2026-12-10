-- ============================================================================
-- PAXI Database Foundation
-- Migration: Daily Tasks & Weekly Challenges
--
-- Modeled as a single `tasks` table distinguished by `frequency`, since
-- daily tasks and weekly challenges share identical structure (a
-- requirement to hit and a reward for hitting it) and only differ in
-- how often their progress window resets.
-- ============================================================================

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  title text not null,
  description text,

  frequency public.task_frequency not null,
  requirement_type text not null,
  requirement_value numeric(20, 4) not null check (requirement_value > 0),

  reward_config_id uuid not null references public.reward_config (id),
  season_id uuid references public.seasons (id),

  is_active boolean not null default true,
  sort_order int not null default 0,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_tasks_frequency on public.tasks (frequency, is_active);

create trigger trg_tasks_updated_at
  before update on public.tasks
  for each row execute function public.set_updated_at();

alter table public.tasks enable row level security;

create policy "active tasks are readable by authenticated users"
  on public.tasks for select
  to authenticated
  using (is_active = true);

-- ----------------------------------------------------------------------------
-- user_task_progress
-- One row per user per task per period (period_start/period_end define
-- the current daily/weekly/seasonal window; one_time tasks use a fixed
-- period equal to the task's own lifetime). Resetting periods and
-- computing progress is server-side business logic (later sprint).
-- ----------------------------------------------------------------------------
create table public.user_task_progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  task_id uuid not null references public.tasks (id),

  period_start date not null,
  period_end date not null,

  progress numeric(20, 4) not null default 0,
  completed_at timestamptz,
  claimed_at timestamptz,

  created_at timestamptz not null default now(),

  unique (user_id, task_id, period_start)
);

create index idx_user_task_progress_user_id on public.user_task_progress (user_id);
create index idx_user_task_progress_task_id on public.user_task_progress (task_id);

alter table public.user_task_progress enable row level security;

create policy "users can view their own task progress"
  on public.user_task_progress for select
  to authenticated
  using (user_id = public.current_user_id());
