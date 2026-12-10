-- FORWARD PROPOSAL ONLY — NOT APPLIED. Requires separate owner/schema approval.
-- No role grants, prompts, generated text, tokens or provider keys are stored.
-- Execute only as a trusted DB owner with BYPASSRLS after native PostgreSQL ACL,
-- UTC rollover, concurrency and failure/rollback acceptance. Do not add to old
-- migrations or run against a database merely to test this local feature.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '15s';
-- A separately authorized operator must deliberately insert the following here:
-- set local paxi.approve_admin_ai_public_help = 'reviewed-v1';
do $$
begin
  if current_setting('paxi.approve_admin_ai_public_help', true) is distinct from 'reviewed-v1' then
    raise exception 'Separate approval required for public-help quota schema';
  end if;
  if current_setting('server_version_num')::int < 170000 then
    raise exception 'Native PostgreSQL 17+ acceptance is required';
  end if;
  if coalesce(current_setting('pgrst.db_schemas', true), '')
      ~ '(^|,)[[:space:]]*(admin_ai_private|\*)[[:space:]]*(,|$)' then
    raise exception 'AI private schema must not be API-exposed';
  end if;
  if current_user in ('anon', 'authenticated', 'service_role') or not exists (
    select 1 from pg_catalog.pg_roles
    where rolname = current_user and (rolsuper or rolbypassrls)
  ) then
    raise exception 'A separately reviewed non-client BYPASSRLS owner is required';
  end if;
end;
$$;

-- Fail on existing conflicting objects instead of trusting an unknown schema.
create schema admin_ai_private;
revoke all on schema admin_ai_private from public, anon, authenticated, service_role;

create table admin_ai_private.usage_buckets (
  utc_day date not null,
  -- All-zero UUID is the global bucket; every other value is an admin UUID.
  scope_id uuid not null,
  day_count integer not null check (day_count between 0 and 50),
  utc_minute timestamptz not null,
  minute_count integer not null check (minute_count between 0 and 5),
  primary key (utc_day, scope_id)
);
create table admin_ai_private.leases (
  reservation_id uuid primary key default gen_random_uuid(),
  admin_user_id uuid not null references public.admin_users(id) on delete cascade,
  expires_at timestamptz not null
);
create index admin_ai_leases_expiry on admin_ai_private.leases (expires_at);
alter table admin_ai_private.usage_buckets enable row level security;
alter table admin_ai_private.usage_buckets force row level security;
alter table admin_ai_private.leases enable row level security;
alter table admin_ai_private.leases force row level security;
-- No client policies. Only the reviewed SECURITY DEFINER functions may access.
revoke all on table admin_ai_private.usage_buckets, admin_ai_private.leases from public, anon, authenticated, service_role;

create function public.admin_ai_public_help_reserve(p_admin_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
set lock_timeout = '2s'
set statement_timeout = '3s'
as $$
declare
  v_now timestamptz;
  v_day date;
  v_minute timestamptz;
  v_global constant uuid := '00000000-0000-0000-0000-000000000000';
  v_id uuid;
  v_expiry timestamptz;
  v_admin admin_ai_private.usage_buckets%rowtype;
  v_total admin_ai_private.usage_buckets%rowtype;
begin
  if p_admin_user_id is null or p_admin_user_id = v_global then
    raise exception 'Invalid quota subject';
  end if;
  -- One global transaction lock serializes reserve + finish across all workers.
  -- Count, check, increment and lease insertion either all commit or all roll back.
  perform pg_catalog.pg_advisory_xact_lock(20261203, 41);
  v_now := pg_catalog.clock_timestamp();
  v_day := (v_now at time zone 'UTC')::date;
  v_minute := pg_catalog.date_trunc('minute', v_now, 'UTC');
  delete from admin_ai_private.leases where expires_at <= v_now;
  delete from admin_ai_private.usage_buckets where utc_day < v_day - 2;

  insert into admin_ai_private.usage_buckets values
    (v_day, v_global, 0, v_minute, 0),
    (v_day, p_admin_user_id, 0, v_minute, 0)
    on conflict (utc_day, scope_id) do nothing;
  update admin_ai_private.usage_buckets
    set utc_minute = v_minute, minute_count = 0
    where utc_day = v_day and scope_id in (v_global, p_admin_user_id) and utc_minute <> v_minute;
  select * into strict v_admin from admin_ai_private.usage_buckets
    where utc_day = v_day and scope_id = p_admin_user_id;
  select * into strict v_total from admin_ai_private.usage_buckets
    where utc_day = v_day and scope_id = v_global;

  -- Fixed conservative ATTEMPT budgets: admin 10/day + 1/minute; globally
  -- 50/day + 5/minute; at most 1 active/admin and 2 active globally.
  if v_admin.day_count >= 10 or v_total.day_count >= 50
     or v_admin.minute_count >= 1 or v_total.minute_count >= 5
     or (select count(*) from admin_ai_private.leases) >= 2
     or exists (select 1 from admin_ai_private.leases where admin_user_id = p_admin_user_id) then
    return pg_catalog.jsonb_build_object('allowed', false);
  end if;

  update admin_ai_private.usage_buckets
    set day_count = day_count + 1, minute_count = minute_count + 1
    where utc_day = v_day and scope_id in (v_global, p_admin_user_id);
  v_expiry := v_now + interval '45 seconds'; -- longer than the 12s provider cap
  insert into admin_ai_private.leases (admin_user_id, expires_at)
    values (p_admin_user_id, v_expiry) returning reservation_id into v_id;
  return pg_catalog.jsonb_build_object('allowed', true, 'reservation_id', v_id, 'expires_at', v_expiry);
end;
$$;

create function public.admin_ai_public_help_finish(p_reservation_id uuid, p_admin_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
set lock_timeout = '2s'
set statement_timeout = '3s'
as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(20261203, 41);
  delete from admin_ai_private.leases
    where reservation_id = p_reservation_id and admin_user_id = p_admin_user_id;
  -- Idempotent release only; never refunds usage or touches account state.
  return true;
end;
$$;

revoke all on function public.admin_ai_public_help_reserve(uuid) from public, anon, authenticated;
revoke all on function public.admin_ai_public_help_finish(uuid, uuid) from public, anon, authenticated;

-- An installer may have ALTER DEFAULT PRIVILEGES entries for arbitrary roles.
-- Clearing only stock roles is insufficient for newly created definer RPCs,
-- schemas AND tables. Clear EVERY direct non-owner grantee on these five new
-- objects, including any default grant options. Never alter global defaults or
-- unrelated objects. A failed REVOKE aborts the entire installation transaction.
do $clear_new_object_acls$
declare
  v_object record;
  v_grantee record;
  v_role text;
begin
  for v_object in
    select 'schema'::text as kind, n.nspowner as owner_id,
      coalesce(n.nspacl, pg_catalog.acldefault('n', n.nspowner)) as acl,
      pg_catalog.format('%I', n.nspname) as identity
    from pg_catalog.pg_namespace n where n.nspname = 'admin_ai_private'
    union all
    select 'table', c.relowner,
      coalesce(c.relacl, pg_catalog.acldefault('r', c.relowner)),
      pg_catalog.format('%I.%I', n.nspname, c.relname)
    from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'admin_ai_private' and c.relname in ('usage_buckets', 'leases') and c.relkind = 'r'
    union all
    select 'function', p.proowner,
      coalesce(p.proacl, pg_catalog.acldefault('f', p.proowner)),
      pg_catalog.format('%I.%I(%s)', n.nspname, p.proname, pg_catalog.pg_get_function_identity_arguments(p.oid))
    from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where p.oid in ('public.admin_ai_public_help_reserve(uuid)'::regprocedure,
                    'public.admin_ai_public_help_finish(uuid,uuid)'::regprocedure)
  loop
    for v_grantee in
      select distinct x.grantee from pg_catalog.aclexplode(v_object.acl) x
      where x.grantee <> v_object.owner_id
    loop
      v_role := case when v_grantee.grantee = 0 then 'PUBLIC'
        else pg_catalog.format('%I', pg_catalog.pg_get_userbyid(v_grantee.grantee)) end;
      execute pg_catalog.format('revoke all privileges on %s %s from %s', v_object.kind, v_object.identity, v_role);
    end loop;
  end loop;
end;
$clear_new_object_acls$;

grant execute on function public.admin_ai_public_help_reserve(uuid) to service_role;
grant execute on function public.admin_ai_public_help_finish(uuid, uuid) to service_role;

-- Postconditions examine actual catalog ACLs, not assumptions about stock
-- roles/defaults. Owners retain implicit rights; trusted superusers and role
-- membership/effective privilege reviews remain separate native acceptance.
do $assert_new_object_acls$
declare
  v_service oid := 'service_role'::regrole;
  v_count integer;
begin
  if exists (
    select 1 from pg_catalog.pg_namespace n
    cross join lateral pg_catalog.aclexplode(coalesce(n.nspacl, pg_catalog.acldefault('n', n.nspowner))) x
    where n.nspname = 'admin_ai_private' and x.grantee <> n.nspowner
  ) or exists (
    select 1 from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    cross join lateral pg_catalog.aclexplode(coalesce(c.relacl, pg_catalog.acldefault('r', c.relowner))) x
    where n.nspname = 'admin_ai_private' and c.relname in ('usage_buckets', 'leases')
      and c.relkind = 'r' and x.grantee <> c.relowner
  ) then
    raise exception 'Unexpected private schema/table grantee';
  end if;

  if exists (
    select 1 from pg_catalog.pg_proc p
    cross join lateral pg_catalog.aclexplode(coalesce(p.proacl, pg_catalog.acldefault('f', p.proowner))) x
    where p.oid in ('public.admin_ai_public_help_reserve(uuid)'::regprocedure,
                    'public.admin_ai_public_help_finish(uuid,uuid)'::regprocedure)
      and x.grantee <> p.proowner
      and (x.grantee <> v_service or x.privilege_type <> 'EXECUTE' or x.is_grantable)
  ) then
    raise exception 'Unexpected quota RPC grantee, privilege or grant option';
  end if;

  select count(*) into v_count from pg_catalog.pg_proc p
  cross join lateral pg_catalog.aclexplode(coalesce(p.proacl, pg_catalog.acldefault('f', p.proowner))) x
  where p.oid in ('public.admin_ai_public_help_reserve(uuid)'::regprocedure,
                  'public.admin_ai_public_help_finish(uuid,uuid)'::regprocedure)
    and x.grantee = v_service and x.privilege_type = 'EXECUTE' and not x.is_grantable;
  if v_count <> 2 then raise exception 'Missing service-only quota RPC grants'; end if;
end;
$assert_new_object_acls$;

-- Direct ACL cleanup is not enough if client roles inherit the service or
-- installer role. Reject effective exposure atomically; never rewrite the
-- project's role graph to make this installation succeed.
do $assert_effective_acls$
declare v_role text; v_table text; v_function text;
begin
  foreach v_role in array array['anon','authenticated','service_role'] loop
    if pg_catalog.has_schema_privilege(v_role,'admin_ai_private','USAGE,CREATE') then
      raise exception 'Unexpected effective AI private schema privilege: %',v_role;
    end if;
    foreach v_table in array array['admin_ai_private.usage_buckets','admin_ai_private.leases'] loop
      if pg_catalog.has_table_privilege(v_role,v_table,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
        or pg_catalog.has_any_column_privilege(v_role,v_table,'SELECT,INSERT,UPDATE,REFERENCES') then
        raise exception 'Unexpected effective AI private table privilege: %',v_role;
      end if;
    end loop;
  end loop;
  foreach v_role in array array['anon','authenticated'] loop
    foreach v_function in array array['public.admin_ai_public_help_reserve(uuid)','public.admin_ai_public_help_finish(uuid,uuid)'] loop
      if pg_catalog.has_function_privilege(v_role,v_function,'EXECUTE') then
        raise exception 'Unexpected effective AI quota RPC privilege: %',v_role;
      end if;
    end loop;
  end loop;
end $assert_effective_acls$;
commit;
