-- FORWARD REPAIR, REVIEW/APPROVAL REQUIRED. Never run automatically.
-- Recovery accepts provider-qualified rewarded-interstitial shows, NOT a
-- full-duration-view claim. Ordinary paid ad accounting remains separate.
-- COORDINATED CUTOVER ONLY: installation retires manual restore immediately.
-- After native/router/provider acceptance and an explicit retirement decision,
-- an approved operator must insert this setting INSIDE the transaction:
-- set local paxi.approve_streak_recovery_cutover = 'reviewed-v1';
-- An Edge flag is NOT an installation/retirement approval or a rollback plan.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $preflight$
declare baseline record; routine record;
begin
  if current_setting('paxi.approve_streak_recovery_cutover', true) is distinct from 'reviewed-v1' then
    raise exception 'Explicit coordinated recovery cutover approval required; manual restore must not retire early';
  end if;
  if current_setting('server_version_num')::int < 170000 then
    raise exception 'Native PostgreSQL 17+ acceptance is required';
  end if;
  if current_user in ('anon','authenticated','service_role') or not exists (
    select 1 from pg_catalog.pg_roles where rolname=current_user and (rolsuper or rolbypassrls)
  ) then raise exception 'A trusted non-client BYPASSRLS installer is required'; end if;
  -- Exact whole-body baselines, not anchor presence or whitespace equivalence.
  -- Repository and separately inspected 2026-12-04 live bodies are allowlisted.
  for baseline in select * from (values
    ('public.perform_checkin(uuid,text)', array['ce53f6ac230cd8baa0297132380fdb96','556371899ea888a8ceb45c42e8bfdfb9']),
    ('public.admin_restore_user_streak(uuid,uuid,integer,text)', array['9b85756d735e4cdd710cb464ee46dbd6','d0d510bf7925a4a7ae80d79ca1da2909']),
    ('public.get_my_streak_restore_notice()', array['a27974f0c0f8e5d2407dda422102be62'])
  ) as b(signature,body_md5s)
  loop
    select p.* into routine from pg_catalog.pg_proc p where p.oid=pg_catalog.to_regprocedure(baseline.signature);
    if not found then raise exception 'Missing recovery cutover baseline: %',baseline.signature; end if;
    if not (pg_catalog.md5(pg_catalog.btrim(routine.prosrc,E' \n\r\t')) = any(baseline.body_md5s))
      or routine.proowner <> current_user::regrole::oid or not routine.prosecdef
      or routine.proconfig is distinct from array['search_path=public'] then
      raise exception 'Unreviewed recovery cutover baseline: %',baseline.signature;
    end if;
  end loop;
end $preflight$;

create table public.streak_recovery_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id),
  request_id uuid not null,
  source_checkin_id uuid not null references public.user_checkins(id),
  streak_count integer not null check (streak_count between 1 and 100000),
  effective_date date not null,
  status text not null default 'pending' check (status in ('pending','completed','cancelled','failed','expired')),
  created_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null,
  completed_at timestamptz,
  unique(user_id, request_id),
  unique(id, user_id),
  check (expires_at > created_at and expires_at <= created_at + interval '30 minutes')
);
create unique index streak_recovery_one_pending on public.streak_recovery_attempts(user_id) where status='pending';
create index streak_recovery_month on public.streak_recovery_attempts(user_id, completed_at) where status='completed';
create unique index streak_recovery_source_once on public.streak_recovery_attempts(user_id, source_checkin_id) where status='completed';

create table public.streak_recovery_ads (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null,
  user_id uuid not null,
  ordinal integer not null check (ordinal between 1 and 3),
  request_id uuid not null,
  provider text not null default 'monetag' check (provider='monetag'),
  zone_id text not null default '11102556' check (zone_id='11102556'),
  request_var text not null default 'paxi_streak_recovery' check (request_var='paxi_streak_recovery'),
  status text not null default 'pending' check(status in ('pending','verified','consumed','failed')),
  created_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null,
  verified_at timestamptz,
  consumed_at timestamptz,
  foreign key(attempt_id,user_id) references public.streak_recovery_attempts(id,user_id),
  unique(attempt_id,ordinal),
  unique(attempt_id,request_id)
);
create index streak_recovery_ads_user on public.streak_recovery_ads(user_id);

create table public.streak_recovery_restores (
  attempt_id uuid primary key references public.streak_recovery_attempts(id),
  user_id uuid not null references public.users(id),
  restored_streak_count integer not null check(restored_streak_count between 1 and 100000),
  effective_date date not null,
  created_at timestamptz not null default clock_timestamp(),
  unique(user_id,effective_date)
);
alter table public.streak_recovery_attempts enable row level security;
alter table public.streak_recovery_ads enable row level security;
alter table public.streak_recovery_restores enable row level security;
revoke all on public.streak_recovery_attempts, public.streak_recovery_ads, public.streak_recovery_restores from public, anon, authenticated;
grant select,insert,update on public.streak_recovery_attempts, public.streak_recovery_ads, public.streak_recovery_restores to service_role;

-- All writers (including perform_checkin below) acquire this user lock first.
-- Functions are service-role-only; the Edge resolves identity from auth.getUser.
create function public.streak_recovery_action(p_user_id uuid, p_action text, p_attempt_id uuid default null, p_request_id uuid default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  a public.streak_recovery_attempts;
  c public.user_checkins;
  d public.streak_recovery_ads;
  t timestamptz;
  today date;
  month_start timestamptz;
  month_end timestamptz;
  used integer;
  verified integer;
  eligible boolean;
  pending_ad boolean;
  ad_status text;
  reason text;
begin
  if p_action is null or p_action not in ('status','start','start_ad','complete','cancel') then raise exception 'invalid_action'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('streak:' || p_user_id::text,0));
  t := clock_timestamp();
  today := (t at time zone 'UTC')::date;
  month_start := date_trunc('month', t at time zone 'UTC') at time zone 'UTC';
  month_end := (date_trunc('month', t at time zone 'UTC') + interval '1 month') at time zone 'UTC';
  if not exists(select 1 from public.users where id=p_user_id) then raise exception 'user_not_found'; end if;
  update public.streak_recovery_attempts set status='expired' where user_id=p_user_id and status='pending' and expires_at<=t;
  update public.streak_recovery_attempts expired_attempt set status='failed'
  where expired_attempt.user_id=p_user_id and expired_attempt.status='pending'
    and exists(select 1 from public.streak_recovery_ads expired_ad where expired_ad.attempt_id=expired_attempt.id and expired_ad.status='pending' and expired_ad.expires_at<=t);
  update public.streak_recovery_ads terminal_ad set status='failed'
  where terminal_ad.user_id=p_user_id and terminal_ad.status='pending'
    and exists(select 1 from public.streak_recovery_attempts terminal_attempt where terminal_attempt.id=terminal_ad.attempt_id and terminal_attempt.status<>'pending');
  select count(*) into used from public.streak_recovery_attempts where user_id=p_user_id and status='completed' and completed_at>=month_start and completed_at<month_end;
  select * into c from public.user_checkins where user_id=p_user_id order by checkin_date desc limit 1;
  eligible := c.id is not null and c.checkin_date<today-1 and c.checkin_date>=today-7
    and not exists(select 1 from public.streak_recovery_attempts where user_id=p_user_id and source_checkin_id=c.id and status='completed')
    and not exists(select 1 from public.admin_streak_restores where user_id=p_user_id and effective_date=today-1)
    and not exists(select 1 from public.streak_recovery_restores where user_id=p_user_id and effective_date=today-1);
  if p_action='start' then
    if p_request_id is null then raise exception 'request_id_required'; end if;
    select * into a from public.streak_recovery_attempts where user_id=p_user_id and request_id=p_request_id for update;
    if a.id is null then
      if exists(select 1 from public.streak_recovery_attempts where user_id=p_user_id and status='pending') then
        raise exception 'attempt_in_progress';
      else
        if used>=4 then raise exception 'monthly_limit_reached'; end if;
        if not coalesce(eligible,false) then raise exception 'streak_not_eligible'; end if;
        insert into public.streak_recovery_attempts(user_id,request_id,source_checkin_id,streak_count,effective_date,created_at,expires_at)
        values(p_user_id,p_request_id,c.id,c.streak_count,today-1,t,least(t+interval '30 minutes',(today+1)::timestamp at time zone 'UTC')) returning * into a;
      end if;
    end if;
  elsif p_attempt_id is not null then
    select * into a from public.streak_recovery_attempts where id=p_attempt_id and user_id=p_user_id for update;
    if a.id is null then raise exception 'attempt_not_found'; end if;
  elsif p_action='status' then
    select * into a from public.streak_recovery_attempts where user_id=p_user_id order by created_at desc limit 1;
  else raise exception 'attempt_id_required';
  end if;
  if p_action='cancel' and a.status='pending' then
    update public.streak_recovery_attempts set status='cancelled' where id=a.id returning * into a;
    update public.streak_recovery_ads set status='failed' where attempt_id=a.id and status='pending';
  elsif p_action='start_ad' and a.status='pending' then
    if p_request_id is null then raise exception 'request_id_required'; end if;
    if not coalesce(eligible,false) or c.id<>a.source_checkin_id or a.effective_date<>today-1 then raise exception 'streak_not_eligible'; end if;
    -- A retried launch click cannot accidentally issue the next ad after its
    -- callback has already verified the previous one.
    select * into d from public.streak_recovery_ads where attempt_id=a.id and request_id=p_request_id;
    if d.id is null then
      if exists(select 1 from public.streak_recovery_ads where attempt_id=a.id and status='pending') then raise exception 'ad_in_progress'; end if;
      select count(*) into verified from public.streak_recovery_ads where attempt_id=a.id;
      if verified>=3 then raise exception 'three_ads_already_started'; end if;
      insert into public.streak_recovery_ads(attempt_id,user_id,ordinal,request_id,created_at,expires_at)
      values(a.id,p_user_id,verified+1,p_request_id,t,least(a.expires_at,t+interval '5 minutes')) returning * into d;
    end if;
  elsif p_action='complete' and a.status='pending' then
    if used>=4 then raise exception 'monthly_limit_reached'; end if;
    if not coalesce(eligible,false) or c.id<>a.source_checkin_id or a.effective_date<>today-1 then raise exception 'streak_not_eligible'; end if;
    perform 1 from public.streak_recovery_ads where attempt_id=a.id for update;
    select count(*) into verified from public.streak_recovery_ads where attempt_id=a.id and user_id=p_user_id and status='verified' and verified_at is not null;
    if verified<>3 then raise exception 'exactly_three_verified_ads_required'; end if;
    update public.streak_recovery_ads set status='consumed',consumed_at=t where attempt_id=a.id and status='verified';
    insert into public.streak_recovery_restores(attempt_id,user_id,restored_streak_count,effective_date) values(a.id,p_user_id,a.streak_count,a.effective_date);
    update public.streak_recovery_attempts set status='completed',completed_at=t where id=a.id returning * into a;
    insert into public.audit_logs(actor_type,actor_id,action,entity_type,entity_id,after_data)
    values('system',null,'checkins.ad_streak_recovery','streak_recovery_attempts',a.id,jsonb_build_object('user_id',p_user_id,'verified_ads',3,'effective_date',a.effective_date));
    used:=used+1;
    eligible:=false;
  end if;
  select count(*) into verified from public.streak_recovery_ads where attempt_id=a.id and status in ('verified','consumed');
  pending_ad := a.status='pending' and exists(select 1 from public.streak_recovery_ads where attempt_id=a.id and status='pending' and expires_at>t);
  select s.status into ad_status from public.streak_recovery_ads s where s.attempt_id=a.id order by s.ordinal desc limit 1;
  reason := case
    when a.status='completed' then 'completed'
    when used>=4 then 'monthly_limit_reached'
    when coalesce(pending_ad,false) then 'pending_verification'
    when a.status='pending' and verified=3 then 'ready_to_complete'
    when a.status in ('cancelled','failed','expired') then a.status
    when not coalesce(eligible,false) then 'streak_not_eligible'
    else 'eligible' end;
  return jsonb_build_object(
    'attemptId',a.id,'status',a.status,'verifiedAds',verified,'requiredAds',3,
    'monthlyUsed',used,'monthlyLimit',4,'monthlyRemaining',greatest(4-used,0),
    'month',to_char(t at time zone 'UTC','YYYY-MM'),'monthlyResetsAt',month_end,
    'eligible',coalesce(eligible,false) and used<4,'reason',reason,
    'pendingAd',coalesce(pending_ad,false),'adStatus',ad_status,
    'expiresAt',a.expires_at,'restoredStreakCount',a.streak_count,
    'ad',case when p_action='start_ad' and a.status='pending' and d.id is not null and d.status='pending' and d.expires_at>t
      then jsonb_build_object('trackingId',d.id,'requestVar',d.request_var,'zoneId',d.zone_id,'expiresAt',d.expires_at) else null end);
end $$;

-- Called only through the authenticated Monetag GET postback. A tracking ID is
-- the documented per-show ymid, not a fabricated provider transaction ID.
-- Identity/attempt/placement are resolved from server-issued rows, never URLs.
create function public.qualify_streak_recovery_ad(p_tracking_id uuid,p_zone_id text,p_sub_zone_id text,p_request_var text,p_event_type text,p_reward_event_type text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare a public.streak_recovery_attempts; d public.streak_recovery_ads; t timestamptz;
begin
  select * into d from public.streak_recovery_ads where id=p_tracking_id;
  if d.id is null then return jsonb_build_object('status','ignored'); end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('streak:' || d.user_id::text,0));
  t:=clock_timestamp();
  select * into a from public.streak_recovery_attempts where id=d.attempt_id and user_id=d.user_id for update;
  select * into d from public.streak_recovery_ads where id=p_tracking_id and attempt_id=a.id and user_id=a.user_id for update;
  if d.id is null or p_zone_id is distinct from d.zone_id
     or p_sub_zone_id is distinct from d.zone_id or p_request_var is distinct from d.request_var then
    return jsonb_build_object('status','ignored');
  end if;
  -- A popup has a prefixed placement/different subzone; automatic ads have
  -- request_var=auto. Neither can qualify this rewarded-interstitial launch.
  if p_event_type is distinct from 'impression' then return jsonb_build_object('status','ignored'); end if;
  if d.status in ('verified','consumed') then
    return jsonb_build_object('status',d.status);
  end if;
  if a.status<>'pending' or d.status<>'pending' then return jsonb_build_object('status','ignored'); end if;
  if a.expires_at<=t or d.expires_at<=t then
    update public.streak_recovery_attempts set status='expired' where id=a.id;
    update public.streak_recovery_ads set status='failed' where id=d.id;
    return jsonb_build_object('status','expired');
  end if;
  if p_reward_event_type='non_valued' then
    update public.streak_recovery_attempts set status='failed' where id=a.id;
    update public.streak_recovery_ads set status='failed' where id=d.id;
    return jsonb_build_object('status','failed');
  end if;
  if p_reward_event_type is distinct from 'valued' then return jsonb_build_object('status','ignored'); end if;
  update public.streak_recovery_ads set status='verified',verified_at=t where id=d.id;
  return jsonb_build_object('status','verified');
end $$;
revoke all on function public.streak_recovery_action(uuid,text,uuid,uuid), public.qualify_streak_recovery_ad(uuid,text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.streak_recovery_action(uuid,text,uuid,uuid), public.qualify_streak_recovery_ad(uuid,text,text,text,text,text) to service_role;

-- One atomic routing boundary, not two speculative completion calls. Never
-- fall back to the paid RPC for any recovery tracking ID, including terminal
-- and disabled attempts. A collision with a normal session fails closed.
create function public.process_monetag_postback(p_tracking_id uuid,p_zone_id text,p_event_type text,p_reward_event_type text,p_provider_event jsonb,p_recovery_enabled boolean default false)
returns jsonb language plpgsql security invoker set search_path='' as $$
begin
  -- Serialize routing as well as settlement: two concurrent callbacks cannot
  -- choose different purposes for a tracking ID while issuance is in flight.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('monetag-show:' || p_tracking_id::text,0));
  if exists(select 1 from public.streak_recovery_ads where id=p_tracking_id) then
    if exists(select 1 from public.monetag_reward_sessions where tracking_id=p_tracking_id) then
      return jsonb_build_object('status','ignored','reason','tracking_collision');
    end if;
    if p_recovery_enabled is distinct from true then return jsonb_build_object('status','ignored','reason','recovery_disabled'); end if;
    return public.qualify_streak_recovery_ad(p_tracking_id,p_zone_id,p_provider_event->>'sub_zone_id',p_provider_event->>'request_var',p_event_type,p_reward_event_type);
  end if;
  return public.complete_monetag_reward_session(p_tracking_id,p_zone_id,p_event_type,p_reward_event_type,p_provider_event);
end $$;
revoke all on function public.process_monetag_postback(uuid,text,text,text,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.process_monetag_postback(uuid,text,text,text,jsonb,boolean) to service_role;

-- Retire the arbitrary administrator bypass; preserve historical audit rows.
create or replace function public.admin_restore_user_streak(p_actor_admin_user_id uuid,p_user_id uuid,p_streak_count int,p_reason text)
returns public.admin_streak_restores language plpgsql security invoker set search_path='' as $$
begin raise exception 'Streak recovery requires exactly three verified ads; administrator bypass is disabled'; end $$;
revoke all on function public.admin_restore_user_streak(uuid,uuid,int,text) from public,anon,authenticated;

-- perform_checkin/notice continuity integration follows below.
-- Patch only the inspected latest continuity branch, retaining all existing
-- reward/pool/booster/XP/task accounting verbatim. Refuse unknown deployed SQL.
do $repair$
declare definition text; body_md5 text; old_branch text := $old$    select * into v_restore
    from public.admin_streak_restores
    where user_id = p_user_id
      and effective_date = v_yesterday
    order by created_at desc
    limit 1;$old$;
begin
  definition := pg_get_functiondef('public.perform_checkin(uuid,text)'::regprocedure);
  select pg_catalog.md5(pg_catalog.btrim(prosrc,E' \n\r\t')) into body_md5
    from pg_catalog.pg_proc where oid='public.perform_checkin(uuid,text)'::regprocedure;
  if body_md5 = '556371899ea888a8ceb45c42e8bfdfb9' then
    old_branch := '    select * into v_restore from public.admin_streak_restores where user_id = p_user_id and effective_date = v_yesterday order by created_at desc limit 1;';
  elsif body_md5 <> 'ce53f6ac230cd8baa0297132380fdb96' then
    raise exception 'Unrecognized perform_checkin whole body; no patch authorized';
  end if;
  if (length(definition)-length(replace(definition,old_branch,'')))/length(old_branch) <> 1
     or position('v_restore public.admin_streak_restores;' in definition)=0
     or (length(definition)-length(replace(definition,'  v_claim_id := public.claim_idempotency_key','')))
       /length('  v_claim_id := public.claim_idempotency_key') <> 1 then
    raise exception 'Unrecognized perform_checkin definition; inspect deployed SQL before approving this repair';
  end if;
  -- Keep the existing typed composite initialized even when yesterday's
  -- check-in skips this lookup. An unassigned generic record has no field
  -- descriptor when the later CASE is first prepared on that ordinary path.
  definition := replace(definition,old_branch,$new$    select r.id, r.restored_streak_count into v_restore.id, v_restore.restored_streak_count
    from (
      select id, restored_streak_count, user_id, effective_date, created_at from public.admin_streak_restores
      union all
      select attempt_id, restored_streak_count, user_id, effective_date, created_at from public.streak_recovery_restores
    ) r
    where r.user_id = p_user_id and r.effective_date = v_yesterday
    order by r.created_at desc limit 1;$new$);
  definition := replace(definition,'  v_claim_id := public.claim_idempotency_key',
    E'  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(''streak:'' || p_user_id::text,0));\n  v_today := (clock_timestamp() at time zone ''UTC'')::date;\n  v_yesterday := v_today-1;\n  v_claim_id := public.claim_idempotency_key');
  execute definition;
end $repair$;

create or replace function public.get_my_streak_restore_notice()
returns table(restored_streak_count int,effective_date date,created_at timestamptz)
language sql stable security definer set search_path='' as $$
  select r.restored_streak_count,r.effective_date,r.created_at from (
    select a.user_id,a.restored_streak_count,a.effective_date,a.created_at from public.admin_streak_restores a
    union all
    select s.user_id,s.restored_streak_count,s.effective_date,s.created_at from public.streak_recovery_restores s
  ) r where r.user_id=public.current_user_id() order by r.created_at desc limit 1;
$$;
revoke all on function public.get_my_streak_restore_notice() from public,anon;
grant execute on function public.get_my_streak_restore_notice() to authenticated;

-- Restrict exactly the SIX NEW objects, including arbitrary installer-default
-- grants/options. Existing paid-ad objects and historical restore ACLs are not
-- rewritten here. Effective client exposure aborts the entire cutover.
do $recovery_acl_guard$
declare v_identity text; v_object record; v_acl record; v_role text;
begin
  for v_object in
    select 'table'::text as kind,c.relowner as owner_id,
      coalesce(c.relacl,pg_catalog.acldefault('r',c.relowner)) as acl,
      pg_catalog.format('%I.%I',n.nspname,c.relname) as identity
    from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace
    where c.oid in ('public.streak_recovery_attempts'::regclass,'public.streak_recovery_ads'::regclass,'public.streak_recovery_restores'::regclass)
    union all
    select 'function',p.proowner,coalesce(p.proacl,pg_catalog.acldefault('f',p.proowner)),
      pg_catalog.format('%I.%I(%s)',n.nspname,p.proname,pg_catalog.pg_get_function_identity_arguments(p.oid))
    from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace
    where p.oid in ('public.streak_recovery_action(uuid,text,uuid,uuid)'::regprocedure,
      'public.qualify_streak_recovery_ad(uuid,text,text,text,text,text)'::regprocedure,
      'public.process_monetag_postback(uuid,text,text,text,jsonb,boolean)'::regprocedure)
  loop
    for v_acl in select distinct a.grantee from pg_catalog.aclexplode(v_object.acl) a where a.grantee <> v_object.owner_id loop
      execute pg_catalog.format('revoke all privileges on %s %s from %s',v_object.kind,v_object.identity,
        case when v_acl.grantee=0 then 'public' else pg_catalog.quote_ident(pg_catalog.pg_get_userbyid(v_acl.grantee)) end);
    end loop;
    execute pg_catalog.format('grant %s on %s %s to service_role',
      case when v_object.kind='table' then 'select,insert,update' else 'execute' end,v_object.kind,v_object.identity);
  end loop;
  foreach v_role in array array['anon','authenticated'] loop
    foreach v_identity in array array['public.streak_recovery_attempts','public.streak_recovery_ads','public.streak_recovery_restores'] loop
      if pg_catalog.has_table_privilege(v_role,v_identity,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
        or pg_catalog.has_any_column_privilege(v_role,v_identity,'SELECT,INSERT,UPDATE,REFERENCES') then
        raise exception 'Unexpected effective recovery table privilege: %',v_role;
      end if;
    end loop;
    foreach v_identity in array array['public.streak_recovery_action(uuid,text,uuid,uuid)',
      'public.qualify_streak_recovery_ad(uuid,text,text,text,text,text)',
      'public.process_monetag_postback(uuid,text,text,text,jsonb,boolean)'] loop
      if pg_catalog.has_function_privilege(v_role,v_identity,'EXECUTE') then
        raise exception 'Unexpected effective recovery RPC privilege: %',v_role;
      end if;
    end loop;
  end loop;
end $recovery_acl_guard$;
commit;
