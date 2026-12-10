-- UNEXECUTED. Included inside native-suite.sql; real roles/RLS/RPCs, no SQL stubs.
select set_config('request.jwt.claim.sub','91000000-0000-0000-0000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"91000000-0000-0000-0000-000000000001","role":"authenticated"}',true);
set local role authenticated;
select pg_temp.assert_true(public.current_user_id() = '92000000-0000-0000-0000-000000000001','canonical auth-to-profile mapping, not auth.uid equality');
select pg_temp.assert_true((select count(*) from public.guild_members where guild_id = '94000000-0000-0000-0000-000000000001') = 2,'own roster visible without recursion');
select pg_temp.assert_true((select count(*) from public.guild_members where guild_id = '94000000-0000-0000-0000-000000000002') = 0,'other roster remains private');
select pg_temp.assert_true((select count(*) from public.guild_messages where guild_id = '94000000-0000-0000-0000-000000000001') = 160,'raw realtime read predicate no longer recurses');
select pg_temp.assert_true((select count(*) from public.get_guild_messages('94000000-0000-0000-0000-000000000001')) = 50,'legacy default 50');
select pg_temp.assert_true((select count(*) from public.get_guild_messages('94000000-0000-0000-0000-000000000001',null)) = 50,'legacy NULL default 50');
select pg_temp.assert_true((select count(*) from public.get_guild_messages('94000000-0000-0000-0000-000000000001',999)) = 100,'legacy cap 100');
select pg_temp.assert_true((select count(*) from public.get_guild_messages('94000000-0000-0000-0000-000000000001',0)) = 1,'legacy lower clamp');
select pg_temp.assert_true(
  (select jsonb_agg(to_jsonb(r) order by r.created_at desc,r.id) from public.get_guild_messages('94000000-0000-0000-0000-000000000001',80) r) =
  (select jsonb_agg(to_jsonb(r) order by r.created_at desc,r.id) from
    (select id,guild_id,user_id,body,created_at from public.get_guild_chat_messages('94000000-0000-0000-0000-000000000001',80)) r),
  'legacy reader equals five-column canonical projection');
select pg_temp.assert_true(public.delete_guild_message('94000000-0000-0000-0000-000000000001','95000000-0000-0000-0000-000000000001','native soft-delete fixture'),'real moderator RPC succeeds');
select pg_temp.assert_true(not exists (select 1 from public.get_guild_messages('94000000-0000-0000-0000-000000000001',100) where id = '95000000-0000-0000-0000-000000000001'),'legacy reader hides soft deletion');
select pg_temp.assert_true(not exists (select 1 from public.get_guild_chat_messages('94000000-0000-0000-0000-000000000001',150) where id = '95000000-0000-0000-0000-000000000001'),'canonical reader hides soft deletion');
select pg_temp.assert_true(not exists (select 1 from public.guild_messages where id = '95000000-0000-0000-0000-000000000001'),'raw table hides soft deletion');
select pg_temp.expect_error('select public.post_guild_message(''94000000-0000-0000-0000-000000000001'',''  '')','P0001','message must be 1-500 characters');
select pg_temp.expect_error('select public.post_guild_message(''94000000-0000-0000-0000-000000000001'',null)','P0001','message must be 1-500 characters');
select pg_temp.expect_error('select public.post_guild_message(''94000000-0000-0000-0000-000000000001'',repeat(''x'',501))','P0001','message must be 1-500 characters');
reset role;

-- The member (not the leader) is muted. Keep native moderation/audit behavior.
select set_config('request.jwt.claim.sub','91000000-0000-0000-0000-000000000001',true);
set local role authenticated;
select public.mute_guild_member('94000000-0000-0000-0000-000000000001','92000000-0000-0000-0000-000000000002',60,'native mute fixture');
reset role;
select set_config('request.jwt.claim.sub','91000000-0000-0000-0000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"91000000-0000-0000-0000-000000000002","role":"authenticated"}',true);
set local role authenticated;
select pg_temp.assert_true((select count(*) from public.guild_members where guild_id = '94000000-0000-0000-0000-000000000001') = 2,'member role can read own roster');
select pg_temp.assert_true((select count(*) from public.get_guild_messages('94000000-0000-0000-0000-000000000001')) = 50,'mute denies posts, not intended chat visibility');
select pg_temp.expect_error('select public.post_guild_message(''94000000-0000-0000-0000-000000000001'',''muted legacy'')','P0001','chat is muted until');
select pg_temp.expect_error('select * from public.post_guild_chat_message(''94000000-0000-0000-0000-000000000001'',''muted current'')','P0001','chat is muted until');
reset role;
-- Expiry boundary at now() is allowed, without sleeping or replacing server clock.
update public.guild_member_mutes set muted_until = now()
where guild_id = '94000000-0000-0000-0000-000000000001' and user_id = '92000000-0000-0000-0000-000000000002';
set local role authenticated;
do $post$
declare v_message public.guild_messages;
begin
  v_message := public.post_guild_message('94000000-0000-0000-0000-000000000001','  legacy member post  ');
  perform pg_temp.assert_true(v_message.id is not null and v_message.body = 'legacy member post'
    and v_message.guild_id = '94000000-0000-0000-0000-000000000001'
    and v_message.user_id = '92000000-0000-0000-0000-000000000002'
    and v_message.created_at = now() and not v_message.is_deleted
    and v_message.deleted_at is null and v_message.deleted_by_user_id is null,
    'legacy composite, trim, server authorship and deletion defaults');
end;
$post$;
select pg_temp.expect_error('select * from public.post_guild_chat_message(''94000000-0000-0000-0000-000000000001'',''current after legacy'')','P0001','please wait before sending another message');
select pg_temp.expect_error('select public.post_guild_message(''94000000-0000-0000-0000-000000000001'',''legacy replay'')','P0001','please wait before sending another message');
reset role;
select pg_temp.assert_true((select count(*) from public.guild_messages
  where guild_id = '94000000-0000-0000-0000-000000000001' and user_id = '92000000-0000-0000-0000-000000000002') = 1,'denials create no duplicate rows');
-- The production poster uses > now()-3s. Test its existing exact boundary.
update public.guild_messages set created_at = now() - interval '3 seconds'
where guild_id = '94000000-0000-0000-0000-000000000001' and user_id = '92000000-0000-0000-0000-000000000002';
set local role authenticated;
select * from public.post_guild_chat_message('94000000-0000-0000-0000-000000000001','current member post');
select pg_temp.expect_error('select public.post_guild_message(''94000000-0000-0000-0000-000000000001'',''legacy after current'')','P0001','please wait before sending another message');
reset role;
-- Leave/kick semantics must be effective immediately for the legacy surface.
select set_config('request.jwt.claim.sub','91000000-0000-0000-0000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"91000000-0000-0000-0000-000000000001","role":"authenticated"}',true);
set local role authenticated;
select pg_temp.assert_true(public.kick_guild_member('94000000-0000-0000-0000-000000000001','92000000-0000-0000-0000-000000000002','native kick fixture'),'real kick succeeds');
reset role;
select set_config('request.jwt.claim.sub','91000000-0000-0000-0000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"91000000-0000-0000-0000-000000000002","role":"authenticated"}',true);
set local role authenticated;
select pg_temp.assert_true((select count(*) from public.guild_members where guild_id = '94000000-0000-0000-0000-000000000001') = 0,'kicked member loses raw roster');
select pg_temp.assert_true((select count(*) from public.guild_messages where guild_id = '94000000-0000-0000-0000-000000000001') = 0,'kicked member loses raw chat');
select pg_temp.expect_error('select * from public.get_guild_messages(''94000000-0000-0000-0000-000000000001'')','P0001','guild membership required');
select pg_temp.expect_error('select public.post_guild_message(''94000000-0000-0000-0000-000000000001'',''after kick'')','P0001','guild membership required');
reset role;
select pg_temp.assert_true((select count(*) from public.guild_moderation_events
  where guild_id = '94000000-0000-0000-0000-000000000001'
    and actor_user_id = '92000000-0000-0000-0000-000000000001'
    and action in ('message_deleted','member_muted','member_kicked')) = 3,'existing moderation audit and actor preserved');
