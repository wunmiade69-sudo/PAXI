-- UNEXECUTED / NATIVE POSTGRESQL ACCEPTANCE PENDING. No automatic runner.
-- Requires a fully migrated, un-repaired, isolated local disposable database.
\set ON_ERROR_STOP on
begin;
\ir native-gate.sql
\ir ../../../supabase/repairs/guild_chat_and_campaign_repairs.sql
set local search_path = pg_catalog, public, pg_temp;

select pg_temp.assert_true(not exists (
  select 1 from guild_function_before b left join pg_catalog.pg_proc p on p.oid = b.oid
  where p.oid is null or p.proowner <> b.proowner or p.proacl::text is distinct from b.acl
), 'existing function identity, owner and ACL preserved');
select pg_temp.assert_true((select count(*) from guild_function_before b
  join pg_catalog.pg_proc p on p.oid = b.oid where p.prosrc <> b.prosrc) = 3,
  'only the two legacy wrappers and VIP body changed');
select pg_temp.assert_true(not exists (
  select 1 from guild_function_before b join pg_catalog.pg_proc p on p.oid = b.oid
  where b.proname not in ('get_guild_messages','post_guild_message','settle_due_guild_vip_campaigns')
    and p.prosrc <> b.prosrc
), 'canonical chat, identity and role helper bodies untouched');
select pg_temp.assert_true(not exists (
  select 1 from guild_relation_before b join pg_catalog.pg_class c on c.oid = b.oid
  where c.relacl::text is distinct from b.acl or c.relowner <> b.relowner
     or c.relrowsecurity <> b.relrowsecurity or c.relforcerowsecurity <> b.relforcerowsecurity
), 'table grants, owners and RLS flags untouched');
select pg_temp.assert_true((select p.prosrc = replace(b.prosrc, 'gce.points', 'gce.contribution_points')
  from guild_function_before b join pg_catalog.pg_proc p on p.oid = b.oid
  where b.proname = 'settle_due_guild_vip_campaigns'), 'VIP change is exactly the column correction');
select pg_temp.assert_true((select p.prosecdef and p.provolatile = 's'
  and p.proconfig = array['search_path=pg_catalog, pg_temp'] and p.pronargs = 1
  and p.prorettype = 'boolean'::regtype and not p.proretset
  from pg_catalog.pg_proc p where p.oid = 'guild_chat_private.is_current_user_guild_member(uuid)'::regprocedure),
  'helper is the narrow stable definer, not a broad callable read');
select pg_temp.assert_true(not exists (
  select 1 from pg_catalog.pg_proc p, lateral pg_catalog.aclexplode(p.proacl) a
  where p.oid = 'guild_chat_private.is_current_user_guild_member(uuid)'::regprocedure
    and a.grantee not in (p.proowner, 'authenticated'::regrole::oid)
), 'helper has no PUBLIC, anon, service or unexpected default execution grant');
select pg_temp.assert_true(not has_schema_privilege('authenticated','guild_chat_private','CREATE')
  and not has_schema_privilege('anon','guild_chat_private','USAGE'), 'private schema grants only minimum access');

\ir native-fixture.sql
\ir native-chat-assertions.sql
\ir native-vip-assertions.sql
rollback;
\echo 'Native guild suite reached ROLLBACK; retain the actual psql transcript before claiming a pass.'
