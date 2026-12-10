-- Task engagement analytics. This records operational funnel events without
-- storing IP addresses, Telegram initData, device fingerprints, or screenshot contents.
-- Client-originated events are written only through a JWT-authenticated Edge Function;
-- outcome events are written by database triggers from authoritative state changes.

create table if not exists public.task_engagement_events (
  id bigint generated always as identity primary key,
  event_key text not null unique
    check (char_length(event_key) between 16 and 160),
  task_id uuid not null references public.tasks(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  event_type text not null check (event_type in (
    'viewed',
    'started',
    'evidence_submitted',
    'evidence_approved',
    'evidence_rejected',
    'completed',
    'reward_claimed'
  )),
  source text not null check (source in (
    'task_card',
    'task_link',
    'task_verify',
    'task_action',
    'evidence_upload',
    'evidence_review',
    'system'
  )),
  provider text null check (provider is null or char_length(provider) <= 40),
  occurred_at timestamptz not null default statement_timestamp()
);

create index if not exists task_engagement_events_task_time_idx
  on public.task_engagement_events (task_id, occurred_at desc);
create index if not exists task_engagement_events_user_task_time_idx
  on public.task_engagement_events (user_id, task_id, occurred_at desc);
create index if not exists task_engagement_events_type_time_idx
  on public.task_engagement_events (event_type, occurred_at desc);

alter table public.task_engagement_events enable row level security;
revoke all on table public.task_engagement_events from public, anon, authenticated;

-- Service-role-only writer. user_id is resolved by the JWT-gated Edge Function;
-- event keys make network retries idempotent. Repeated views are deduped for 12h,
-- and rapid/repeated start spam is throttled without affecting reward eligibility.
create or replace function public.track_task_engagement(
  p_task_id uuid,
  p_user_id uuid,
  p_event_type text,
  p_event_key text,
  p_source text
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_provider text;
  v_rows integer := 0;
  v_recent_starts integer := 0;
begin
  if p_task_id is null or p_user_id is null then
    raise exception 'Task and authenticated user are required';
  end if;
  if p_event_type is null or p_event_type not in ('viewed', 'started') then
    raise exception 'Unsupported client engagement event';
  end if;
  if p_source is null or p_source not in ('task_card', 'task_link', 'task_verify', 'task_action') then
    raise exception 'Unsupported engagement source';
  end if;
  if p_event_key is null or char_length(p_event_key) not between 16 and 160 then
    raise exception 'A valid idempotency key is required';
  end if;

  select coalesce(m.provider, case when t.requirement_type = 'telegram_membership' then 'telegram' else 'app' end)
    into v_provider
  from public.tasks t
  left join public.manual_social_task_targets m on m.task_id = t.id
  where t.id = p_task_id and t.is_active = true;
  if not found then
    raise exception 'Task is unavailable';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text || ':' || p_task_id::text || ':' || p_event_type, 0));

  if p_event_type = 'viewed' and exists (
    select 1 from public.task_engagement_events e
    where e.user_id = p_user_id and e.task_id = p_task_id
      and e.event_type = 'viewed' and e.occurred_at > now() - interval '12 hours'
  ) then
    return false;
  end if;

  if p_event_type = 'started' then
    if exists (
      select 1 from public.task_engagement_events e
      where e.user_id = p_user_id and e.task_id = p_task_id
        and e.event_type = 'started' and e.occurred_at > now() - interval '30 seconds'
    ) then
      return false;
    end if;
    select count(*) into v_recent_starts
    from public.task_engagement_events e
    where e.user_id = p_user_id and e.task_id = p_task_id
      and e.event_type = 'started' and e.occurred_at > now() - interval '24 hours';
    if v_recent_starts >= 25 then
      return false;
    end if;
  end if;

  insert into public.task_engagement_events(event_key, task_id, user_id, event_type, source, provider)
  values (p_event_key, p_task_id, p_user_id, p_event_type, p_source, v_provider)
  on conflict (event_key) do nothing;
  get diagnostics v_rows = row_count;
  return v_rows = 1;
end;
$$;

revoke all on function public.track_task_engagement(uuid, uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.track_task_engagement(uuid, uuid, text, text, text) to service_role;

-- Evidence events are sourced from the authoritative evidence state machine.
create or replace function public.capture_social_task_engagement()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_event_type text;
  v_event_key text;
  v_source text;
  v_provider text;
begin
  if tg_op = 'INSERT' then
    if new.status = 'pending' then
      v_event_type := 'evidence_submitted';
      v_event_key := 'social-evidence:' || new.id::text || ':submitted';
      v_source := 'evidence_upload';
    end if;
  else
    if old.status is distinct from new.status and old.status <> 'pending' and new.status = 'pending' then
      v_event_type := 'evidence_submitted';
      v_event_key := 'social-evidence:' || new.id::text || ':submitted';
      v_source := 'evidence_upload';
    elsif old.status = 'pending' and new.status in ('approved', 'rejected') then
      v_event_type := case when new.status = 'approved' then 'evidence_approved' else 'evidence_rejected' end;
      v_event_key := 'social-evidence:' || new.id::text || ':' || new.status;
      v_source := 'evidence_review';
    end if;
  end if;

  if v_event_type is not null then
    select provider into v_provider
    from public.manual_social_task_targets where task_id = new.task_id;
    insert into public.task_engagement_events(event_key, task_id, user_id, event_type, source, provider)
    values (v_event_key, new.task_id, new.user_id, v_event_type, v_source, v_provider)
    on conflict (event_key) do nothing;
  end if;
  return new;
end;
$$;

create trigger trg_capture_social_task_engagement
  after insert or update of status on public.social_task_evidence
  for each row execute function public.capture_social_task_engagement();

-- Completion and reward claims are also recorded from server-owned progress rows.
create or replace function public.capture_task_progress_engagement()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_provider text;
  v_was_completed boolean := false;
  v_was_claimed boolean := false;
begin
  if tg_op = 'UPDATE' then
    v_was_completed := old.completed_at is not null;
    v_was_claimed := old.claimed_at is not null;
  end if;

  select coalesce(m.provider, case when t.requirement_type = 'telegram_membership' then 'telegram' else 'app' end)
    into v_provider
  from public.tasks t
  left join public.manual_social_task_targets m on m.task_id = t.id
  where t.id = new.task_id;

  if new.completed_at is not null and not v_was_completed then
    insert into public.task_engagement_events(event_key, task_id, user_id, event_type, source, provider)
    values ('task-progress:' || new.id::text || ':completed', new.task_id, new.user_id, 'completed', 'system', v_provider)
    on conflict (event_key) do nothing;
  end if;
  if new.claimed_at is not null and not v_was_claimed then
    insert into public.task_engagement_events(event_key, task_id, user_id, event_type, source, provider)
    values ('task-progress:' || new.id::text || ':claimed', new.task_id, new.user_id, 'reward_claimed', 'system', v_provider)
    on conflict (event_key) do nothing;
  end if;
  return new;
end;
$$;

create trigger trg_capture_task_progress_engagement
  after insert or update of completed_at, claimed_at on public.user_task_progress
  for each row execute function public.capture_task_progress_engagement();

-- Aggregate output intentionally contains counts only, never user IDs or evidence paths.
create or replace function public.admin_task_engagement_summary(
  p_since timestamptz default (now() - interval '30 days'),
  p_until timestamptz default now()
)
returns table (
  task_id uuid,
  task_title text,
  provider text,
  views bigint,
  attempts bigint,
  evidence_submissions bigint,
  approvals bigint,
  rejections bigint,
  completions bigint,
  rewards_claimed bigint,
  unique_viewers bigint,
  unique_attempting_users bigint
)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if p_since is null or p_until is null or p_since >= p_until or p_until - p_since > interval '366 days' then
    raise exception 'Analytics window must be positive and no longer than 366 days';
  end if;

  return query
  select
    t.id,
    t.title,
    coalesce(m.provider, case when t.requirement_type = 'telegram_membership' then 'telegram' else 'app' end),
    count(e.id) filter (where e.event_type = 'viewed'),
    count(e.id) filter (where e.event_type = 'started'),
    count(e.id) filter (where e.event_type = 'evidence_submitted'),
    count(e.id) filter (where e.event_type = 'evidence_approved'),
    count(e.id) filter (where e.event_type = 'evidence_rejected'),
    count(e.id) filter (where e.event_type = 'completed'),
    count(e.id) filter (where e.event_type = 'reward_claimed'),
    count(distinct e.user_id) filter (where e.event_type = 'viewed'),
    count(distinct e.user_id) filter (where e.event_type in ('started', 'evidence_submitted'))
  from public.tasks t
  left join public.manual_social_task_targets m on m.task_id = t.id
  left join public.task_engagement_events e
    on e.task_id = t.id and e.occurred_at >= p_since and e.occurred_at < p_until
  where t.created_at < p_until
  group by t.id, t.title, t.requirement_type, m.provider
  order by count(e.id) filter (where e.event_type = 'started') desc, t.title;
end;
$$;

revoke all on function public.admin_task_engagement_summary(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.admin_task_engagement_summary(timestamptz, timestamptz) to service_role;
