-- PREPARED, NOT APPLIED. Requires separate owner approval and native staging
-- acceptance. This is deliberately outside the automatic migration directory.
-- SET paxi.stage_achievements_approved = 'on'; before running on an approved host.
-- New catalogue rows start UNPUBLISHED. Both new Edge handlers default OFF.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';

do $$
begin
  if current_setting('paxi.stage_achievements_approved', true) is distinct from 'on' then
    raise exception 'Stage achievement installation requires explicit owner approval';
  end if;
  if current_setting('server_version_num')::int < 170000 then
    raise exception 'Native PostgreSQL 17+ acceptance is required';
  end if;
  if current_user in ('anon','authenticated','service_role') or not exists (
    select 1 from pg_catalog.pg_roles where rolname=current_user and (rolsuper or rolbypassrls)
  ) then raise exception 'A trusted non-client BYPASSRLS installer is required'; end if;
  if to_regclass('public.achievements') is null or to_regclass('public.user_achievements') is null
    or to_regclass('public.user_task_progress') is null or to_regclass('public.mining_sessions') is null then
    raise exception 'Canonical achievement/task/mining schema is required';
  end if;
  if to_regprocedure('public.stage_achievement_definitions_v1()') is not null
    or to_regprocedure('public.sync_stage_achievements_v1(uuid)') is not null
    or to_regprocedure('public.stage_achievement_admin_overview_v1()') is not null
    or to_regprocedure('public.collect_stage_badge_v1(uuid,uuid)') is not null
    or to_regprocedure('public.guard_stage_badge_collection_v1()') is not null
    or to_regprocedure('public.guard_stage_achievement_catalogue_v1()') is not null then
    raise exception 'Stage v1 routines already exist; inspect the installed release rather than overwriting it';
  end if;
  if not exists (select 1 from pg_trigger where tgrelid = 'public.user_achievements'::regclass
    and tgname = 'trg_user_achievements_guard_update' and tgenabled = 'O') then
    raise exception 'The existing achievement update guard must remain enabled';
  end if;
  if not (select relrowsecurity from pg_class where oid = 'public.user_achievements'::regclass) then
    raise exception 'Existing achievement RLS must remain enabled';
  end if;
end; $$;

create function public.stage_achievement_definitions_v1()
returns table (code text, name text, requirement_type text, requirement_value numeric, sort_order int)
language sql immutable security invoker set search_path = '' as $$
  values
    ('paxi_stage_v1_tasks_1', 'Task trail: Foundation', 'stage_v1_tasks_completed', 1::numeric, 201),
    ('paxi_stage_v1_tasks_2', 'Task trail: Momentum', 'stage_v1_tasks_completed', 10::numeric, 202),
    ('paxi_stage_v1_tasks_3', 'Task trail: Distinction', 'stage_v1_tasks_completed', 50::numeric, 203),
    ('paxi_stage_v1_tasks_4', 'Task trail: Mastery', 'stage_v1_tasks_completed', 100::numeric, 204),
    ('paxi_stage_v1_points_1', 'PTS explorer: Foundation', 'stage_v1_mined_points', 1000::numeric, 211),
    ('paxi_stage_v1_points_2', 'PTS explorer: Momentum', 'stage_v1_mined_points', 10000::numeric, 212),
    ('paxi_stage_v1_points_3', 'PTS explorer: Distinction', 'stage_v1_mined_points', 100000::numeric, 213),
    ('paxi_stage_v1_points_4', 'PTS explorer: Mastery', 'stage_v1_mined_points', 1000000::numeric, 214),
    ('paxi_stage_v1_sessions_1', 'Session builder: Foundation', 'stage_v1_mining_claims', 1::numeric, 221),
    ('paxi_stage_v1_sessions_2', 'Session builder: Momentum', 'stage_v1_mining_claims', 10::numeric, 222),
    ('paxi_stage_v1_sessions_3', 'Session builder: Distinction', 'stage_v1_mining_claims', 50::numeric, 223),
    ('paxi_stage_v1_sessions_4', 'Session builder: Mastery', 'stage_v1_mining_claims', 100::numeric, 224);
$$;
revoke all on function public.stage_achievement_definitions_v1() from public, anon, authenticated;
grant execute on function public.stage_achievement_definitions_v1() to service_role;

-- Do not overwrite a previously configured row, reactivate it or attach rewards.
insert into public.achievements (code, name, description, category, requirement_type,
  requirement_value, reward_config_id, reward_pool_id, is_active, sort_order)
select code, name, 'Recognition badge only. Based on confirmed task periods or claimed mining sessions; no monetary reward.',
  'stage_v1', requirement_type, requirement_value, null, null, false, sort_order
from public.stage_achievement_definitions_v1()
on conflict (code) do nothing;

do $$
begin
  if exists (
    select 1 from public.stage_achievement_definitions_v1() d
    left join public.achievements a on a.code = d.code
    where a.id is null or a.category is distinct from 'stage_v1'
      or a.requirement_type is distinct from d.requirement_type
      or a.requirement_value is distinct from d.requirement_value
      or a.reward_config_id is not null or a.reward_pool_id is not null
  ) then
    raise exception 'A reserved stage code conflicts with existing configuration; no changes committed';
  end if;
end; $$;

-- Keep the reserved v1 milestones non-financial even if a catalogue writer later
-- tries to attach a reward between a board read and the existing claim call.
create function public.guard_stage_achievement_catalogue_v1()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if old.category = 'stage_v1' or left(old.code, 14) = 'paxi_stage_v1_' then
      raise exception 'Stage history must be retained; use an approved rollout hold instead';
    end if;
    return old;
  end if;
  if tg_op = 'UPDATE' then
    if (old.category = 'stage_v1' or left(old.code, 14) = 'paxi_stage_v1_')
      and (new.code is distinct from old.code or new.category is distinct from old.category) then
      raise exception 'Stage identity is immutable';
    end if;
  end if;
  if new.category = 'stage_v1' or left(new.code, 14) = 'paxi_stage_v1_' then
    if new.reward_config_id is not null or new.reward_pool_id is not null or not exists (
      select 1 from public.stage_achievement_definitions_v1() d where d.code = new.code
        and new.category = 'stage_v1' and d.requirement_type = new.requirement_type
        and d.requirement_value = new.requirement_value
    ) then raise exception 'Stage v1 definitions are fixed recognition-only milestones'; end if;
  end if;
  return new;
end; $$;
revoke all on function public.guard_stage_achievement_catalogue_v1() from public, anon, authenticated;
grant execute on function public.guard_stage_achievement_catalogue_v1() to service_role;
create trigger trg_stage_achievement_catalogue_v1 before insert or update or delete on public.achievements
  for each row execute function public.guard_stage_achievement_catalogue_v1();

-- Used only for bounded aggregate counts; never exposes individual players.
create index idx_stage_achievement_unlocked on public.user_achievements (achievement_id)
  where unlocked_at is not null;

create function public.sync_stage_achievements_v1(p_user_id uuid)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  v_tasks numeric;
  v_points numeric;
  v_sessions numeric;
  v_active int;
  v_guard text := current_setting('paxi.allow_achievement_progress_update', true);
begin
  if p_user_id is null or not exists (select 1 from public.users where id = p_user_id) then
    raise exception 'A canonical authenticated user is required' using errcode = '22023';
  end if;
  -- Concurrent refreshes for the same owner serialize. A refresh SETs a maximum,
  -- never increments: retries cannot replay credits or multiply progress.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('paxi_stage_v1:' || p_user_id::text, 0));
  select count(*) into v_tasks from public.user_task_progress
    where user_id = p_user_id and completed_at is not null;
  select count(*), coalesce(sum(tokens_earned) filter (where currency_snapshot = 'points'), 0)
    into v_sessions, v_points from public.mining_sessions
    where user_id = p_user_id and status = 'claimed' and claimed_at is not null and tokens_earned >= 0;

  -- Refuse altered monetary/threshold definitions. No existing engine, balance,
  -- claim, pool, XP, session or task row is rewritten by this routine.
  if exists (
    select 1 from public.stage_achievement_definitions_v1() d join public.achievements a on a.code = d.code
    where a.category is distinct from 'stage_v1' or a.requirement_type is distinct from d.requirement_type
      or a.requirement_value is distinct from d.requirement_value
      or a.reward_config_id is not null or a.reward_pool_id is not null
  ) then raise exception 'Stage configuration needs review'; end if;

  perform pg_catalog.set_config('paxi.allow_achievement_progress_update', 'on', true);
  insert into public.user_achievements as existing (user_id, achievement_id, progress, unlocked_at)
  select p_user_id, a.id, least(a.requirement_value, trunc(total.value, 4)),
    case when total.value >= a.requirement_value then pg_catalog.clock_timestamp() else null end
  from public.stage_achievement_definitions_v1() d
  join public.achievements a on a.code = d.code and a.is_active = true
  cross join lateral (select case d.requirement_type
    when 'stage_v1_tasks_completed' then v_tasks
    when 'stage_v1_mined_points' then v_points
    when 'stage_v1_mining_claims' then v_sessions end as value) total
  order by d.sort_order
  on conflict (user_id, achievement_id) do update
    set progress = greatest(existing.progress, excluded.progress),
      unlocked_at = coalesce(existing.unlocked_at, excluded.unlocked_at)
    where existing.progress < excluded.progress
      or (existing.unlocked_at is null and excluded.unlocked_at is not null);
  perform pg_catalog.set_config('paxi.allow_achievement_progress_update', coalesce(v_guard, 'off'), true);
  select count(*) into v_active from public.stage_achievement_definitions_v1() d
    join public.achievements a on a.code = d.code and a.is_active = true;
  return pg_catalog.jsonb_build_object('ownerId', p_user_id, 'syncedAt', pg_catalog.clock_timestamp(), 'activeStages', v_active);
end; $$;
revoke all on function public.sync_stage_achievements_v1(uuid) from public, anon, authenticated;
grant execute on function public.sync_stage_achievements_v1(uuid) to service_role;

-- The legacy generic claim routine can collect a null-reward achievement too.
-- Do not let that route bypass the new handler's rollout gate or create generic
-- idempotency records for stages. The exception rolls back the legacy call's
-- entire transaction. Unrelated legacy achievements retain their old path.
-- This transaction-local marker is an internal routing guard, not a substitute
-- for the service-role-only ACLs, owner resolution and row lock below.
create function public.guard_stage_badge_collection_v1()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if exists (
    select 1 from public.achievements a where a.id = old.achievement_id
      and (a.category = 'stage_v1' or left(a.code, 14) = 'paxi_stage_v1_')
  ) and current_setting('paxi.allow_stage_badge_collection_v1', true) is distinct from 'on' then
    raise exception 'Stage badges must use the dedicated recognition-only collection route';
  end if;
  return new;
end; $$;
revoke all on function public.guard_stage_badge_collection_v1() from public, anon, authenticated;
grant execute on function public.guard_stage_badge_collection_v1() to service_role;
create trigger trg_stage_badge_collection_v1 before update of claimed_at on public.user_achievements
  for each row when (old.claimed_at is distinct from new.claimed_at)
  execute function public.guard_stage_badge_collection_v1();

-- Separate cosmetic collection from the existing reward/idempotency engine.
-- The canonical owner + achievement row is the idempotency boundary. A replay
-- returns that SAME owner's row and original timestamp, with no ledger writes.
create function public.collect_stage_badge_v1(p_user_id uuid, p_achievement_id uuid)
returns public.user_achievements language plpgsql security invoker set search_path = '' as $$
declare
  v_progress public.user_achievements;
  v_guard text := current_setting('paxi.allow_achievement_progress_update', true);
  v_collection_guard text := current_setting('paxi.allow_stage_badge_collection_v1', true);
begin
  select u.* into v_progress from public.user_achievements u
  join public.achievements a on a.id = u.achievement_id
  join public.stage_achievement_definitions_v1() d on d.code = a.code
  where u.user_id = p_user_id and u.achievement_id = p_achievement_id
    and a.is_active = true and a.category = 'stage_v1'
    and a.requirement_type = d.requirement_type and a.requirement_value = d.requirement_value
    and a.reward_config_id is null and a.reward_pool_id is null
  for update of u;
  if not found or v_progress.unlocked_at is null then
    raise exception 'An unlocked recognition badge belonging to this user is required';
  end if;
  if v_progress.claimed_at is not null then return v_progress; end if;
  perform pg_catalog.set_config('paxi.allow_achievement_progress_update', 'on', true);
  perform pg_catalog.set_config('paxi.allow_stage_badge_collection_v1', 'on', true);
  update public.user_achievements set claimed_at = pg_catalog.clock_timestamp()
    where id = v_progress.id and user_id = p_user_id returning * into v_progress;
  perform pg_catalog.set_config('paxi.allow_achievement_progress_update', coalesce(v_guard, 'off'), true);
  perform pg_catalog.set_config('paxi.allow_stage_badge_collection_v1', coalesce(v_collection_guard, 'off'), true);
  return v_progress;
end; $$;
revoke all on function public.collect_stage_badge_v1(uuid, uuid) from public, anon, authenticated;
grant execute on function public.collect_stage_badge_v1(uuid, uuid) to service_role;

create function public.stage_achievement_admin_overview_v1()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('generatedAt', statement_timestamp(), 'stages', coalesce(jsonb_agg(
    jsonb_build_object('code', a.code, 'requirementType', a.requirement_type,
      'requirementValue', a.requirement_value::text, 'active', a.is_active,
      'hasReward', a.reward_config_id is not null or a.reward_pool_id is not null,
      'earnedCount', (select count(*)::text from public.user_achievements u where u.achievement_id = a.id and u.unlocked_at is not null),
      'collectedCount', (select count(*)::text from public.user_achievements u where u.achievement_id = a.id and u.unlocked_at is not null and u.claimed_at is not null)
    ) order by d.sort_order) filter (where a.id is not null), '[]'::jsonb))
  from public.stage_achievement_definitions_v1() d left join public.achievements a on a.code = d.code;
$$;
revoke all on function public.stage_achievement_admin_overview_v1() from public, anon, authenticated;
grant execute on function public.stage_achievement_admin_overview_v1() to service_role;

-- Installer defaults may grant arbitrary roles, not just stock clients. Strip
-- all non-owner grants/options on exactly these NEW routines and fail atomically
-- if a client inherits service/owner execution. Never rewrite role memberships.
do $stage_acl_guard$
declare v_signature text; v_proc record; v_acl record;
begin
  foreach v_signature in array array[
    'public.stage_achievement_definitions_v1()',
    'public.guard_stage_achievement_catalogue_v1()',
    'public.sync_stage_achievements_v1(uuid)',
    'public.guard_stage_badge_collection_v1()',
    'public.collect_stage_badge_v1(uuid,uuid)',
    'public.stage_achievement_admin_overview_v1()'
  ] loop
    select p.* into strict v_proc from pg_catalog.pg_proc p where p.oid=v_signature::regprocedure;
    for v_acl in select distinct a.grantee
      from pg_catalog.aclexplode(coalesce(v_proc.proacl,pg_catalog.acldefault('f',v_proc.proowner))) a
      where a.grantee <> v_proc.proowner
    loop
      execute pg_catalog.format('revoke all privileges on function %s from %s',v_signature,
        case when v_acl.grantee=0 then 'public' else pg_catalog.quote_ident(pg_catalog.pg_get_userbyid(v_acl.grantee)) end);
    end loop;
    execute pg_catalog.format('grant execute on function %s to service_role',v_signature);
    select p.* into strict v_proc from pg_catalog.pg_proc p where p.oid=v_signature::regprocedure;
    if exists (select 1 from pg_catalog.aclexplode(v_proc.proacl) a
      where a.grantee <> v_proc.proowner and (a.grantee <> 'service_role'::regrole::oid
        or a.privilege_type <> 'EXECUTE' or a.is_grantable))
      or pg_catalog.has_function_privilege('anon',v_proc.oid,'EXECUTE')
      or pg_catalog.has_function_privilege('authenticated',v_proc.oid,'EXECUTE')
      or not pg_catalog.has_function_privilege('service_role',v_proc.oid,'EXECUTE') then
      raise exception 'Unexpected stage routine ACL or inherited client privilege: %',v_signature;
    end if;
  end loop;
end $stage_acl_guard$;

-- No new browser grants, RLS policies or shared engine replacements. Keep the
-- existing owner-scoped catalogue/progress reads and legacy achievement-claim route.
notify pgrst, 'reload schema';
commit;
