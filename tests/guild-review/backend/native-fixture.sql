-- UNEXECUTED. Seed only inside native-suite.sql's gated, rollback-only transaction.
-- Real schema/RPCs/identity resolver remain installed; no mocks or stubs replace them.
insert into public.seasons(id, season_number, name, starts_at)
values ('93000000-0000-0000-0000-000000000001',2147000001,'Guild native fixture',now() - interval '30 days');
-- Auth IDs deliberately differ from application user IDs, proving server mapping.
insert into auth.users(id)
select ('91000000-0000-0000-0000-' || lpad(n::text,12,'0'))::uuid from generate_series(1,5) n;
insert into public.users(id, auth_user_id, telegram_id, first_name)
select ('92000000-0000-0000-0000-' || lpad(n::text,12,'0'))::uuid,
       ('91000000-0000-0000-0000-' || lpad(n::text,12,'0'))::uuid,
       910000000000 + n, 'Guild fixture ' || n from generate_series(1,5) n;
-- Use actual zero-balance provisioning (and fail if its contract is absent).
select pg_temp.assert_true((select count(*) from public.wallets
  where user_id::text like '92000000-0000-0000-0000-%'
    and balance_points = 0 and balance_tokens = 0 and balance_usdt = 0) = 5,
  'fixture users have real, newly provisioned zero wallets');
insert into public.guilds(id,season_id,name,tag,leader_user_id) values
('94000000-0000-0000-0000-000000000001','93000000-0000-0000-0000-000000000001','Native guild A','NGFA','92000000-0000-0000-0000-000000000001'),
('94000000-0000-0000-0000-000000000002','93000000-0000-0000-0000-000000000001','Native guild B','NGFB','92000000-0000-0000-0000-000000000003');
insert into public.guild_members(guild_id,user_id,role) values
('94000000-0000-0000-0000-000000000001','92000000-0000-0000-0000-000000000001','leader'),
('94000000-0000-0000-0000-000000000001','92000000-0000-0000-0000-000000000002','member'),
('94000000-0000-0000-0000-000000000002','92000000-0000-0000-0000-000000000003','leader'),
('94000000-0000-0000-0000-000000000002','92000000-0000-0000-0000-000000000004','member'),
('94000000-0000-0000-0000-000000000002','92000000-0000-0000-0000-000000000005','member');
insert into public.guild_messages(id,guild_id,user_id,body,created_at)
select ('95000000-0000-0000-0000-' || lpad(n::text,12,'0'))::uuid,
  '94000000-0000-0000-0000-000000000001','92000000-0000-0000-0000-000000000001',
  'Native message ' || n, now() - make_interval(secs => 10 + n)
from generate_series(1,160) n;

-- Permission, cross-guild and unmapped-user checks use actual role switches.
set local role anon;
select pg_temp.expect_error('select * from public.get_guild_messages(''94000000-0000-0000-0000-000000000001'')','42501','permission denied');
select pg_temp.expect_error('select public.post_guild_message(''94000000-0000-0000-0000-000000000001'',''anon'')','42501','permission denied');
select pg_temp.expect_error('select guild_chat_private.is_current_user_guild_member(''94000000-0000-0000-0000-000000000001'')','42501','permission denied');
select pg_temp.expect_error('select public.settle_due_guild_vip_campaigns()','42501','permission denied');
select pg_temp.expect_error('select * from public.guild_members','42501','permission denied');
reset role;
select set_config('request.jwt.claim.sub','91000000-0000-0000-0000-000000000003',true);
select set_config('request.jwt.claims','{"sub":"91000000-0000-0000-0000-000000000003","role":"authenticated"}',true);
set local role authenticated;
select pg_temp.assert_true((select count(*) from public.guild_members where guild_id = '94000000-0000-0000-0000-000000000001') = 0,'outsider cannot see A roster');
select pg_temp.assert_true((select count(*) from public.guild_messages where guild_id = '94000000-0000-0000-0000-000000000001') = 0,'outsider cannot see A raw chat');
select pg_temp.assert_true(not guild_chat_private.is_current_user_guild_member('94000000-0000-0000-0000-000000000001'),'helper is caller-bound');
select pg_temp.assert_true(not guild_chat_private.is_current_user_guild_member(null),'NULL guild cannot broaden membership');
select pg_temp.expect_error('select * from public.get_guild_messages(''94000000-0000-0000-0000-000000000001'')','P0001','guild membership required');
select pg_temp.expect_error('select public.post_guild_message(''94000000-0000-0000-0000-000000000001'',''outsider'')','P0001','guild membership required');
select pg_temp.expect_error('select * from public.get_guild_chat_messages(''94000000-0000-0000-0000-000000000001'')','P0001','guild membership required');
select pg_temp.expect_error('select * from public.post_guild_chat_message(''94000000-0000-0000-0000-000000000001'',''outsider'')','P0001','guild membership required');
select pg_temp.expect_error('select public.settle_due_guild_vip_campaigns()','42501','permission denied');
select pg_temp.expect_error('select public.guild_chat_member_role(''94000000-0000-0000-0000-000000000001'')','42501','permission denied');
select pg_temp.expect_error('select guild_chat_private.is_current_user_guild_member(''94000000-0000-0000-0000-000000000001'',''92000000-0000-0000-0000-000000000001'')','42883','does not exist');
select pg_temp.expect_error('insert into public.guild_messages(guild_id,user_id,body) values (''94000000-0000-0000-0000-000000000001'',''92000000-0000-0000-0000-000000000001'',''spoof'')','42501','permission denied');
select pg_temp.expect_error('create function guild_chat_private.injected() returns int language sql as ''select 1''','42501','permission denied');
reset role;
-- A caller-controlled temp name/search path must not affect the definer lookup.
create temp table guild_members(guild_id uuid,user_id uuid);
insert into pg_temp.guild_members values ('94000000-0000-0000-0000-000000000001','92000000-0000-0000-0000-000000000003');
grant select on pg_temp.guild_members to authenticated;
set local search_path = pg_temp, public;
set local role authenticated;
select pg_temp.assert_true(not guild_chat_private.is_current_user_guild_member('94000000-0000-0000-0000-000000000001'),'temp table and caller path cannot spoof helper membership');
reset role;
set local search_path = pg_catalog, public, pg_temp;
select set_config('request.jwt.claim.sub','91000000-0000-0000-0000-000000000099',true);
select set_config('request.jwt.claims','{"sub":"91000000-0000-0000-0000-000000000099","role":"authenticated"}',true);
set local role authenticated;
select pg_temp.assert_true(public.current_user_id() is null,'unmapped identity remains null');
select pg_temp.assert_true((select count(*) from public.guild_members where guild_id::text like '94000000-%') = 0,'unmapped identity has no roster');
select pg_temp.expect_error('select * from public.get_guild_messages(''94000000-0000-0000-0000-000000000001'')','P0001','authentication required');
select pg_temp.expect_error('select public.post_guild_message(''94000000-0000-0000-0000-000000000001'',''unmapped'')','P0001','authentication required');
reset role;
