-- Manual X/Reddit task evidence is intentionally review-gated. A player can
-- submit a private screenshot, but it never advances task progress or grants a
-- reward until a different authorized administrator approves it server-side.

create table if not exists public.manual_social_task_targets (
  task_id uuid primary key references public.tasks(id) on delete cascade,
  provider text not null check (provider in ('x', 'reddit')),
  target_identifier text not null check (char_length(trim(target_identifier)) between 1 and 80),
  target_label text not null check (char_length(trim(target_label)) between 1 and 80),
  target_url text not null check (target_url ~ '^https://'),
  instructions text null check (instructions is null or char_length(instructions) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_manual_social_task_targets_updated_at
before update on public.manual_social_task_targets
for each row execute function public.set_updated_at();

alter table public.manual_social_task_targets enable row level security;

create policy manual_social_task_targets_authenticated_read
on public.manual_social_task_targets for select to authenticated
using (exists (
  select 1 from public.tasks t
  where t.id = manual_social_task_targets.task_id and t.is_active = true
));

revoke all on table public.manual_social_task_targets from anon, authenticated;
grant select on table public.manual_social_task_targets to authenticated;

create table if not exists public.social_task_evidence (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete restrict,
  user_id uuid not null references public.users(id) on delete restrict,
  storage_path text not null unique check (char_length(storage_path) between 1 and 300),
  mime_type text not null check (mime_type in ('image/jpeg', 'image/png', 'image/webp')),
  byte_size integer not null check (byte_size > 0 and byte_size <= 5242880),
  sha256 text not null check (sha256 ~ '^[a-f0-9]{64}$'),
  status text not null default 'uploading' check (status in ('uploading', 'pending', 'approved', 'rejected')),
  review_note text null check (review_note is null or char_length(review_note) <= 280),
  reviewed_by uuid null references public.users(id) on delete set null,
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz null,
  check (
    (status in ('uploading', 'pending') and reviewed_by is null and reviewed_at is null)
    or (status in ('approved', 'rejected') and reviewed_by is not null and reviewed_at is not null)
  ),
  unique (task_id, sha256)
);

create index if not exists social_task_evidence_pending_idx
on public.social_task_evidence (status, submitted_at)
where status = 'pending';

create unique index if not exists social_task_evidence_open_per_user_task_idx
on public.social_task_evidence (task_id, user_id)
where status in ('uploading', 'pending', 'approved');

alter table public.social_task_evidence enable row level security;

create policy social_task_evidence_owner_read
on public.social_task_evidence for select to authenticated
using (user_id = auth.uid());

revoke all on table public.social_task_evidence from anon, authenticated;
grant select on table public.social_task_evidence to authenticated;

-- Screenshots are never public. Upload tokens are minted only by the JWT-gated
-- evidence endpoint; reviews use short-lived signed URLs returned only to an
-- authorized administrator by the service role.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'paxi-task-evidence',
  'paxi-task-evidence',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']::text[]
)
on conflict (id) do nothing;

-- This is the only database path that can mark a manual social task complete.
-- It locks the evidence and exact task, forbids a reviewer from approving their
-- own evidence, and runs the same guarded one-time progress logic used by the
-- Telegram-specific completion procedure.
create or replace function public.admin_review_manual_social_evidence(
  p_reviewer_user_id uuid,
  p_evidence_id uuid,
  p_action text,
  p_review_note text default null
)
returns public.social_task_evidence
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_evidence public.social_task_evidence;
  v_task public.tasks;
  v_period_start date;
  v_period_end date;
  v_progress public.user_task_progress;
  v_newly_completed boolean := false;
  v_note text := nullif(trim(coalesce(p_review_note, '')), '');
begin
  if p_reviewer_user_id is null then
    raise exception 'A reviewer identity is required';
  end if;
  if p_action not in ('approved', 'rejected') then
    raise exception 'Unsupported review action';
  end if;
  if v_note is not null and char_length(v_note) > 280 then
    raise exception 'Review note must be at most 280 characters';
  end if;
  if p_action = 'rejected' and (v_note is null or char_length(v_note) < 3) then
    raise exception 'A rejection reason of at least 3 characters is required';
  end if;

  select e.* into v_evidence
  from public.social_task_evidence e
  where e.id = p_evidence_id
  for update;
  if not found then
    raise exception 'Evidence submission was not found';
  end if;
  if v_evidence.status <> 'pending' then
    raise exception 'Evidence has already been reviewed';
  end if;
  if v_evidence.user_id = p_reviewer_user_id then
    raise exception 'A different authorized administrator must review their own evidence';
  end if;

  select t.* into v_task
  from public.tasks t
  join public.manual_social_task_targets target on target.task_id = t.id
  where t.id = v_evidence.task_id
    and t.frequency = 'one_time'
    and t.requirement_type = 'manual_social_evidence'
  for update of t;
  if not found then
    raise exception 'The linked manual social task is unavailable';
  end if;
  if p_action = 'approved' and not v_task.is_active then
    raise exception 'Inactive tasks cannot receive new evidence approvals';
  end if;

  update public.social_task_evidence
  set status = p_action,
      review_note = v_note,
      reviewed_by = p_reviewer_user_id,
      reviewed_at = now()
  where id = v_evidence.id
  returning * into v_evidence;

  if p_action = 'rejected' then
    return v_evidence;
  end if;

  select period_start, period_end into v_period_start, v_period_end
  from public.resolve_task_period(v_task.frequency, v_task.created_at);

  select * into v_progress
  from public.user_task_progress
  where user_id = v_evidence.user_id
    and task_id = v_task.id
    and period_start = v_period_start
  for update;

  if not found then
    insert into public.user_task_progress (user_id, task_id, period_start, period_end, progress)
    values (v_evidence.user_id, v_task.id, v_period_start, v_period_end, 0)
    returning * into v_progress;
  end if;

  if v_progress.completed_at is null then
    v_newly_completed := v_progress.progress < v_task.requirement_value;
    perform set_config('paxi.allow_task_progress_update', 'on', true);
    update public.user_task_progress
    set progress = v_task.requirement_value,
        completed_at = now()
    where id = v_progress.id
    returning * into v_progress;
    perform set_config('paxi.allow_task_progress_update', 'off', true);
  end if;

  if v_newly_completed then
    perform public.report_task_event(v_evidence.user_id, 'tasks_completed', 1);
  end if;

  return v_evidence;
end;
$$;

revoke execute on function public.admin_review_manual_social_evidence(uuid, uuid, text, text) from public;
grant execute on function public.admin_review_manual_social_evidence(uuid, uuid, text, text) to service_role;
