-- PAXI Admin Operations: service controls, two-person approvals and economy reporting.
-- Additive only. Existing admin roles, sessions, wallet and points ledgers remain intact.

create table if not exists public.admin_action_approvals (
  id uuid primary key default gen_random_uuid(),
  action_type text not null check (action_type in ('set_feature_flag')),
  payload jsonb not null,
  reason text not null check (length(trim(reason)) between 8 and 1000),
  status text not null default 'pending' check (status in ('pending','approved','rejected','executed','failed','cancelled')),
  requested_by uuid not null references public.admin_users(id),
  reviewed_by uuid references public.admin_users(id),
  reviewed_at timestamptz,
  executed_at timestamptz,
  execution_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (reviewed_by is null or reviewed_by <> requested_by)
);
create index if not exists idx_admin_action_approvals_status_created
  on public.admin_action_approvals(status, created_at desc);
create index if not exists idx_admin_action_approvals_requester
  on public.admin_action_approvals(requested_by, created_at desc);
alter table public.admin_action_approvals enable row level security;
-- No browser policies. Read/write exclusively through the session-validated Edge Function.

create or replace function public.admin_execute_feature_flag_approval(
  p_approval_id uuid,
  p_approver_admin_user_id uuid,
  p_ip_address inet default null,
  p_user_agent text default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_approval public.admin_action_approvals%rowtype;
  v_flag public.feature_flags%rowtype;
  v_enabled boolean;
  v_flag_id uuid;
begin
  select * into v_approval
  from public.admin_action_approvals
  where id = p_approval_id
  for update;

  if not found then
    raise exception 'approval_not_found' using errcode = 'P0002';
  end if;
  if v_approval.status <> 'pending' then
    raise exception 'approval_not_pending' using errcode = 'P0001';
  end if;
  if v_approval.requested_by = p_approver_admin_user_id then
    raise exception 'separation_of_duties_violation' using errcode = '42501';
  end if;
  if v_approval.action_type <> 'set_feature_flag'
     or jsonb_typeof(v_approval.payload) <> 'object'
     or coalesce(v_approval.payload->>'flagId', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12} then
    raise exception 'invalid_approval_payload' using errcode = '22023';
  end if;

  v_flag_id := (v_approval.payload->>'flagId')::uuid;
  v_enabled := (v_approval.payload->>'isEnabled')::boolean;

  select * into v_flag from public.feature_flags where id = v_flag_id for update;
  if not found then
    raise exception 'feature_flag_not_found' using errcode = 'P0002';
  end if;

  update public.feature_flags
  set is_enabled = v_enabled,
      updated_at = now(),
      updated_by = p_approver_admin_user_id,
      last_updated_by = p_approver_admin_user_id
  where id = v_flag_id;

  update public.admin_action_approvals
  set status = 'executed',
      reviewed_by = p_approver_admin_user_id,
      reviewed_at = now(),
      executed_at = now(),
      updated_at = now(),
      execution_error = null
  where id = p_approval_id;

  insert into public.audit_logs (
    actor_type, actor_id, action, entity_type, entity_id,
    before_data, after_data, ip_address, user_agent
  ) values (
    'admin', p_approver_admin_user_id, 'admin.approval.executed',
    'feature_flags', v_flag_id,
    jsonb_build_object('is_enabled', v_flag.is_enabled),
    jsonb_build_object('is_enabled', v_enabled, 'approval_id', p_approval_id, 'requested_by', v_approval.requested_by),
    p_ip_address, p_user_agent
  );

  return jsonb_build_object('success', true, 'approvalId', p_approval_id, 'flagId', v_flag_id, 'isEnabled', v_enabled);
end;
$$;

revoke all on function public.admin_execute_feature_flag_approval(uuid, uuid, inet, text) from public, anon, authenticated;
grant execute on function public.admin_execute_feature_flag_approval(uuid, uuid, inet, text) to service_role;

-- Fine-grained capability grants. Existing role assignments are not changed.
update public.admin_roles
set permissions = coalesce(permissions, '{}'::jsonb) || jsonb_build_object(
  'service_controls', jsonb_build_object('view', true, 'request_change', true, 'approve_change', true),
  'maintenance', jsonb_build_object('view', true, 'request_change', true, 'approve_change', true),
  'admin_approvals', jsonb_build_object('view', true, 'request', true, 'approve', true),
  'economy_reports', jsonb_build_object('view', true)
)
where name = 'Super Admin';

update public.admin_roles
set permissions = coalesce(permissions, '{}'::jsonb) || jsonb_build_object(
  'service_controls', jsonb_build_object('view', true, 'request_change', false, 'approve_change', false),
  'maintenance', jsonb_build_object('view', true, 'request_change', false, 'approve_change', false),
  'admin_approvals', jsonb_build_object('view', true, 'request', false, 'approve', false),
  'economy_reports', jsonb_build_object('view', true)
)
where name = 'Admin';

update public.admin_roles
set permissions = coalesce(permissions, '{}'::jsonb) || jsonb_build_object(
  'economy_reports', jsonb_build_object('view', true),
  'admin_approvals', jsonb_build_object('view', true, 'request', false, 'approve', false)
)
where name = 'Treasury Manager';

do $$
begin
  if not exists (select 1 from public.admin_roles where name = 'Super Admin') then
    raise exception 'Super Admin role missing; operations permissions were not provisioned';
  end if;
end $$;

     or jsonb_typeof(v_approval.payload->'isEnabled') is distinct from 'boolean' then
    raise exception 'invalid_approval_payload' using errcode = '22023';
  end if;

  v_flag_id := (v_approval.payload->>'flagId')::uuid;
  v_enabled := (v_approval.payload->>'isEnabled')::boolean;

  select * into v_flag from public.feature_flags where id = v_flag_id for update;
  if not found then
    raise exception 'feature_flag_not_found' using errcode = 'P0002';
  end if;

  update public.feature_flags
  set is_enabled = v_enabled,
      updated_at = now(),
      updated_by = p_approver_admin_user_id,
      last_updated_by = p_approver_admin_user_id
  where id = v_flag_id;

  update public.admin_action_approvals
  set status = 'executed',
      reviewed_by = p_approver_admin_user_id,
      reviewed_at = now(),
      executed_at = now(),
      updated_at = now(),
      execution_error = null
  where id = p_approval_id;

  insert into public.audit_logs (
    actor_type, actor_id, action, entity_type, entity_id,
    before_data, after_data, ip_address, user_agent
  ) values (
    'admin', p_approver_admin_user_id, 'admin.approval.executed',
    'feature_flags', v_flag_id,
    jsonb_build_object('is_enabled', v_flag.is_enabled),
    jsonb_build_object('is_enabled', v_enabled, 'approval_id', p_approval_id, 'requested_by', v_approval.requested_by),
    p_ip_address, p_user_agent
  );

  return jsonb_build_object('success', true, 'approvalId', p_approval_id, 'flagId', v_flag_id, 'isEnabled', v_enabled);
end;
$$;

revoke all on function public.admin_execute_feature_flag_approval(uuid, uuid, inet, text) from public, anon, authenticated;
grant execute on function public.admin_execute_feature_flag_approval(uuid, uuid, inet, text) to service_role;

-- Fine-grained capability grants. Existing role assignments are not changed.
update public.admin_roles
set permissions = coalesce(permissions, '{}'::jsonb) || jsonb_build_object(
  'service_controls', jsonb_build_object('view', true, 'request_change', true, 'approve_change', true),
  'maintenance', jsonb_build_object('view', true, 'request_change', true, 'approve_change', true),
  'admin_approvals', jsonb_build_object('view', true, 'request', true, 'approve', true),
  'economy_reports', jsonb_build_object('view', true)
)
where name = 'Super Admin';

update public.admin_roles
set permissions = coalesce(permissions, '{}'::jsonb) || jsonb_build_object(
  'service_controls', jsonb_build_object('view', true, 'request_change', false, 'approve_change', false),
  'maintenance', jsonb_build_object('view', true, 'request_change', false, 'approve_change', false),
  'admin_approvals', jsonb_build_object('view', true, 'request', false, 'approve', false),
  'economy_reports', jsonb_build_object('view', true)
)
where name = 'Admin';

update public.admin_roles
set permissions = coalesce(permissions, '{}'::jsonb) || jsonb_build_object(
  'economy_reports', jsonb_build_object('view', true),
  'admin_approvals', jsonb_build_object('view', true, 'request', false, 'approve', false)
)
where name = 'Treasury Manager';

do $$
begin
  if not exists (select 1 from public.admin_roles where name = 'Super Admin') then
    raise exception 'Super Admin role missing; operations permissions were not provisioned';
  end if;
end $$;
