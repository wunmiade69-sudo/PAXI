-- UNEXECUTED. Included by the two native drivers, never a bootstrap script.
\if :{?guild_native_acceptance}
  select :'guild_native_acceptance' = 'I_ACCEPT_DISPOSABLE_LOCAL_ONLY' as accepted \gset
\else
  \echo 'BLOCKED: explicit disposable-local acceptance token is required'
  \quit 1
\endif
\if :accepted
\else
  \echo 'BLOCKED: invalid disposable-local acceptance token'
  \quit 1
\endif

do $gate$
begin
  if current_database() !~ '^guild_repair_test_'
     or (inet_server_addr() is not null and inet_server_addr()::text not in ('127.0.0.1','::1')) then
    raise exception 'Native guild fixtures require a disposable local guild_repair_test_* database';
  end if;
  if exists (select 1 from public.guild_vip_campaigns where status = 'active') then
    raise exception 'Native guild fixtures require no pre-existing active VIP campaigns';
  end if;
end;
$gate$;

-- Test-only SECURITY INVOKER helpers: dynamic SQL executes with the active role,
-- never with the fixture owner's authority. Neither is installed by the repair.
create function pg_temp.assert_true(p_ok boolean, p_label text)
returns void language plpgsql security invoker as $assert$
begin
  if p_ok is distinct from true then raise exception 'native guild assertion: %', p_label; end if;
end;
$assert$;
create function pg_temp.expect_error(p_sql text, p_state text, p_pattern text)
returns void language plpgsql security invoker as $expect$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlstate <> p_state or sqlerrm !~ p_pattern then
      raise exception 'wrong rejection: wanted % / %, got % / %', p_state, p_pattern, sqlstate, sqlerrm;
    end if;
    return;
  end;
  raise exception 'missing rejection: %', p_sql;
end;
$expect$;

create temp table guild_function_before as
select oid, proname, prosrc, proowner, proacl::text as acl
from pg_catalog.pg_proc where pronamespace = 'public'::regnamespace
  and proname in ('current_user_id','guild_chat_member_role','get_guild_chat_messages',
    'post_guild_chat_message','get_guild_messages','post_guild_message','settle_due_guild_vip_campaigns');
create temp table guild_relation_before as
select oid, relacl::text as acl, relowner, relrowsecurity, relforcerowsecurity
from pg_catalog.pg_class where oid in ('public.guild_members'::regclass,
  'public.guild_messages'::regclass,'public.guild_contribution_events'::regclass);
