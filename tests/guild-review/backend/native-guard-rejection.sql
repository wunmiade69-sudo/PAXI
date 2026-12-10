-- UNEXECUTED. Separate clean disposable clone, BEFORE installing the repair.
\set ON_ERROR_STOP on
begin;
\ir native-gate.sql
savepoint clean_catalog;
-- An unexpected canonical function body must reject the whole repair.
create or replace function public.get_guild_chat_messages(p_guild_id uuid,p_limit integer default 80)
returns table(id uuid,guild_id uuid,user_id uuid,display_name text,photo_url text,role text,body text,created_at timestamptz)
language plpgsql stable security definer set search_path = pg_catalog, public
as $drift$ begin raise exception 'native unexpected body fixture'; end; $drift$;
savepoint before_attempt;
\set ON_ERROR_STOP off
\ir ../../../supabase/repairs/guild_chat_and_campaign_repairs.sql
\if :ERROR
  \set rejection_state :SQLSTATE
  \set rejection_message :LAST_ERROR_MESSAGE
\else
  \echo 'FAIL: body drift was accepted'
  \quit 1
\endif
\set ON_ERROR_STOP on
rollback to savepoint before_attempt;
select pg_temp.assert_true(:'rejection_state' = 'P0001','body guard raised its explicit rejection');
select pg_temp.assert_true(:'rejection_message' like '%unreviewed function definition/owner:%get_guild_chat_messages%', 'rejection was the intended body guard, not another baseline failure');
select pg_temp.assert_true(to_regnamespace('guild_chat_private') is null,'failed preflight created no helper schema');
select pg_temp.assert_true(not exists (select 1 from guild_function_before b join pg_catalog.pg_proc p on p.oid = b.oid
  where b.proname in ('get_guild_messages','post_guild_message','settle_due_guild_vip_campaigns') and p.prosrc <> b.prosrc), 'failed preflight changed no repair target');
rollback to savepoint clean_catalog;
-- Unexpected service-function execution grant must also fail closed.
grant execute on function public.settle_due_guild_vip_campaigns() to authenticated;
savepoint before_acl_attempt;
\set ON_ERROR_STOP off
\ir ../../../supabase/repairs/guild_chat_and_campaign_repairs.sql
\if :ERROR
  \set rejection_state :SQLSTATE
  \set rejection_message :LAST_ERROR_MESSAGE
\else
  \echo 'FAIL: unexpected VIP ACL was accepted'
  \quit 1
\endif
\set ON_ERROR_STOP on
rollback to savepoint before_acl_attempt;
select pg_temp.assert_true(:'rejection_state' = 'P0001','ACL guard raised its explicit rejection');
select pg_temp.assert_true(:'rejection_message' like '%unexpected execution ACL:%settle_due_guild_vip_campaigns%', 'rejection was the intended ACL guard');
select pg_temp.assert_true(to_regnamespace('guild_chat_private') is null,'ACL rejection created no helper schema');
rollback;
\echo 'Native guard-rejection suite reached ROLLBACK; no pass claimed without actual execution.'
