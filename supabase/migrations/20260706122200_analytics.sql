-- ============================================================================
-- PAXI Database Foundation
-- Migration: Analytics
--
-- NOTE for the Architect: this table is expected to be the highest-
-- volume table in the schema. The schema below is production-correct
-- for Season 0 launch scale. As volume grows across future seasons,
-- I'd recommend revisiting this table for time-based partitioning
-- (e.g. partition by month on created_at) - flagging now as a forward-
-- looking scalability note, not implementing it preemptively since it
-- adds operational complexity (partition maintenance) not yet justified.
-- ============================================================================

create table public.analytics_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.users (id) on delete set null,

  event_name text not null,
  properties jsonb not null default '{}'::jsonb,

  session_id text,
  platform text,

  created_at timestamptz not null default now()
);

create index idx_analytics_events_name_created on public.analytics_events (event_name, created_at desc);
create index idx_analytics_events_user_id on public.analytics_events (user_id, created_at desc);

alter table public.analytics_events enable row level security;
-- No client SELECT policy: analytics are write-heavy and read by
-- internal tooling/admin dashboard only, not queried directly by users.
