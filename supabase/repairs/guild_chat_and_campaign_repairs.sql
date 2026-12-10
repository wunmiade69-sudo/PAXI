-- PREPARED ONLY / NOT APPLIED / NATIVE ACCEPTANCE PENDING (2026-12-03).
-- One-shot forward repair for exactly three guild defects. No historical edits.
-- See tests/guild-review/backend/README.md for the source baseline and gates.
-- Do NOT run against an unreviewed/live catalog. Serialize schema changes first.
-- This single DO statement keeps preflight + DDL atomic without an external
-- transaction command. Any exception rolls back this statement's entire repair.
-- It deliberately rejects a second installation or ANY unreviewed body drift.

do $guild_repair$
declare
  v_expected record;
  v_proc record;
  v_acl record;
  v_policy record;
  v_snapshot jsonb := '[]'::jsonb;
  v_saved jsonb;
  v_owner oid := current_user::regrole::oid;
  v_vip_oid oid;
  v_vip_definition text;
  v_normalized text;
  v_body_md5 text;
begin
  -- Make catalog deparsing deterministic; all application references are qualified.
  perform pg_catalog.set_config('search_path', 'pg_catalog, pg_temp', true);

  if not exists (select 1 from pg_catalog.pg_roles
                 where oid = v_owner and (rolsuper or rolbypassrls)) then
    raise exception 'guild repair preflight: installer must already bypass RLS';
  end if;
  if pg_catalog.to_regnamespace('guild_chat_private') is not null then
    raise exception 'guild repair preflight: private schema already exists; review, do not replay';
  end if;
  if coalesce(pg_catalog.current_setting('pgrst.db_schemas', true), '')
       ~ '(^|,)[[:space:]]*(guild_chat_private|\*)[[:space:]]*(,|$)' then
    raise exception 'guild repair preflight: helper schema must not be API-exposed';
  end if;

  -- Require the reviewed tables, existing owner, enabled RLS, and no FORCE RLS
  -- change. Never alter ownership, grants or RLS flags to make this repair work.
  for v_expected in select * from (values
    ('public.guild_members'), ('public.guild_messages'),
    ('public.guild_contribution_events')
  ) as baseline(relation_name)
  loop
    if not exists (
      select 1 from pg_catalog.pg_class c
      where c.oid = pg_catalog.to_regclass(v_expected.relation_name)
        and c.relkind = 'r' and c.relowner = v_owner
        and c.relrowsecurity and not c.relforcerowsecurity
    ) then
      raise exception 'guild repair preflight: unexpected table/owner/RLS: %', v_expected.relation_name;
    end if;
  end loop;
  if not pg_catalog.has_table_privilege('authenticated', 'public.guild_members', 'SELECT')
     or not pg_catalog.has_table_privilege('authenticated', 'public.guild_messages', 'SELECT') then
    raise exception 'guild repair preflight: expected authenticated raw read grants';
  end if;
  for v_expected in select * from (values
    ('public.guild_members'), ('public.guild_messages'), ('public.guild_contribution_events')
  ) as baseline(relation_name)
  loop
    if pg_catalog.has_table_privilege('anon', v_expected.relation_name, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
       or pg_catalog.has_any_column_privilege('anon', v_expected.relation_name, 'SELECT,INSERT,UPDATE,REFERENCES')
       or pg_catalog.has_table_privilege('authenticated', v_expected.relation_name, 'INSERT,UPDATE,DELETE,TRUNCATE')
       or pg_catalog.has_any_column_privilege('authenticated', v_expected.relation_name, 'INSERT,UPDATE') then
      raise exception 'guild repair preflight: unexpected raw data privileges: %', v_expected.relation_name;
    end if;
  end loop;
  if (select pg_catalog.array_agg(a.attname::text order by a.attnum)
      from pg_catalog.pg_attribute a
      where a.attrelid = 'public.guild_messages'::regclass
        and a.attnum > 0 and not a.attisdropped) is distinct from
      array['id','guild_id','user_id','body','created_at','is_deleted','deleted_at','deleted_by_user_id'] then
    raise exception 'guild repair preflight: unexpected guild_messages composite';
  end if;
  if (select pg_catalog.array_agg(a.atttypid order by a.attnum)
      from pg_catalog.pg_attribute a
      where a.attrelid = 'public.guild_messages'::regclass
        and a.attnum > 0 and not a.attisdropped) is distinct from
      array['uuid'::regtype::oid,'uuid'::regtype::oid,'uuid'::regtype::oid,
            'text'::regtype::oid,'timestamptz'::regtype::oid,'boolean'::regtype::oid,
            'timestamptz'::regtype::oid,'uuid'::regtype::oid] then
    raise exception 'guild repair preflight: unexpected guild_messages column types';
  end if;
  if not exists (select 1 from pg_catalog.pg_attribute a
                 where a.attrelid = 'public.guild_contribution_events'::regclass
                   and a.attname = 'contribution_points' and a.atttypid = 'bigint'::regtype
                   and a.attnotnull and not a.attisdropped)
     or exists (select 1 from pg_catalog.pg_attribute a
                where a.attrelid = 'public.guild_contribution_events'::regclass
                  and a.attname = 'points' and a.attnum > 0 and not a.attisdropped) then
    raise exception 'guild repair preflight: contribution column baseline differs';
  end if;

  -- md5 is a drift detector, NOT authentication. Hash precisely btrim(prosrc),
  -- retaining interior whitespace/comments. Source tests derive these from the
  -- latest repository definitions. The ONE alternate below was separately read
  -- and reviewed from production on 2026-12-04; never normalize SQL to admit drift.
  for v_expected in select * from (values
    ('public.current_user_id()', 'a49e4cc3c5f563d714e99e2725d2e829', 'sql', 's',
     '', 'uuid', array[]::text[], null::text, 'resolver'),
    ('public.guild_chat_member_role(uuid)', 'd9a56177064b4524b56a6f67819fcef9', 'plpgsql', 's',
     'uuid', 'text', array['p_guild_id'], null, 'internal'),
    ('public.get_guild_chat_messages(uuid,integer)', 'a351a58f17e9e098949653aa25886757', 'plpgsql', 's',
     'uuid, integer', 'TABLE(id uuid, guild_id uuid, user_id uuid, display_name text, photo_url text, role text, body text, created_at timestamp with time zone)',
     array['p_guild_id','p_limit','id','guild_id','user_id','display_name','photo_url','role','body','created_at'], '80', 'chat'),
    ('public.post_guild_chat_message(uuid,text)', '81a6e6a1b96284701c6fd34aadd816cf', 'plpgsql', 'v',
     'uuid, text', 'TABLE(id uuid, guild_id uuid, user_id uuid, display_name text, photo_url text, role text, body text, created_at timestamp with time zone)',
     array['p_guild_id','p_body','id','guild_id','user_id','display_name','photo_url','role','body','created_at'], null, 'chat'),
    ('public.get_guild_messages(uuid,integer)', 'a88bccf2ffb8c501fc1dfb6944e25d14', 'sql', 's',
     'uuid, integer', 'TABLE(id uuid, guild_id uuid, user_id uuid, body text, created_at timestamp with time zone)',
     array['p_guild_id','p_limit','id','guild_id','user_id','body','created_at'], '50', 'chat'),
    ('public.post_guild_message(uuid,text)', 'd40606e6a0ca0585242fe4ef38204c5a', 'plpgsql', 'v',
     'uuid, text', 'public.guild_messages', array['p_guild_id','p_body'], null, 'chat'),
    ('public.settle_due_guild_vip_campaigns()', 'b3231cc9be31704528446047da511486', 'plpgsql', 'v',
     '', 'jsonb', array[]::text[], null, 'service')
  ) as baseline(signature, body_md5, language_name, volatility, input_types, result_type, argument_names, defaults, acl_kind)
  loop
    select p.*, l.lanname into v_proc
    from pg_catalog.pg_proc p join pg_catalog.pg_language l on l.oid = p.prolang
    where p.oid = pg_catalog.to_regprocedure(v_expected.signature);
    if not found then
      raise exception 'guild repair preflight: missing function %', v_expected.signature;
    end if;
    v_body_md5 := pg_catalog.md5(pg_catalog.btrim(v_proc.prosrc, E' \n\r\t'));
    if (v_body_md5 <> v_expected.body_md5 and not (
          v_expected.signature = 'public.post_guild_chat_message(uuid,text)'
          and v_body_md5 = 'f0988c94f064d321dc8ec214a05aeff7'))
       or v_proc.proowner <> v_owner or not v_proc.prosecdef
       or v_proc.lanname <> v_expected.language_name
       or v_proc.provolatile::text <> v_expected.volatility
       or v_proc.prokind <> 'f' or v_proc.proisstrict or v_proc.proleakproof
       or v_proc.proparallel <> 'u'
       or v_proc.procost <> 100 or v_proc.prorows <> (case when v_proc.proretset then 1000 else 0 end)
       or v_proc.prosupport <> 0 or v_proc.provariadic <> 0
       or v_proc.protrftypes is not null or v_proc.probin is not null or v_proc.prosqlbody is not null
       or v_proc.proconfig is distinct from array['search_path=pg_catalog, public']
       or pg_catalog.oidvectortypes(v_proc.proargtypes) <> v_expected.input_types
       or pg_catalog.pg_get_function_result(v_proc.oid) <> v_expected.result_type
       or coalesce(v_proc.proargnames, array[]::text[]) <> v_expected.argument_names
       or pg_catalog.pg_get_expr(v_proc.proargdefaults, 0) is distinct from v_expected.defaults then
      raise exception 'guild repair preflight: unreviewed function definition/owner: %', v_expected.signature;
    end if;

    if v_expected.acl_kind <> 'resolver' then
      -- No new grant is made to an existing RPC. Preserve its exact ACL below.
      -- Allow only its owner, optional existing service_role, and (chat only)
      -- authenticated. Reject PUBLIC, anon, extra roles and unexpected inheritance.
      if exists (
        select 1 from pg_catalog.aclexplode(coalesce(v_proc.proacl, pg_catalog.acldefault('f', v_proc.proowner))) a
        where a.grantee not in (v_owner, 'service_role'::regrole::oid)
          and not (v_expected.acl_kind = 'chat' and a.grantee = 'authenticated'::regrole::oid)
      ) or pg_catalog.has_function_privilege('anon', v_proc.oid, 'EXECUTE')
        or (v_expected.acl_kind = 'chat' and not pg_catalog.has_function_privilege('authenticated', v_proc.oid, 'EXECUTE'))
        or (v_expected.acl_kind in ('service','internal') and pg_catalog.has_function_privilege('authenticated', v_proc.oid, 'EXECUTE'))
        or (v_expected.acl_kind = 'service' and not pg_catalog.has_function_privilege('service_role', v_proc.oid, 'EXECUTE')) then
        raise exception 'guild repair preflight: unexpected execution ACL: %', v_expected.signature;
      end if;
    end if;
    v_snapshot := v_snapshot || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
      'oid', v_proc.oid, 'owner', v_proc.proowner, 'acl', v_proc.proacl::text,
      'name', v_proc.proname, 'body_md5', v_body_md5));
  end loop;

  -- Both existing read policies must match the reviewed expressions and roles.
  -- Refuse extra permissive/restrictive policies rather than silently broadening
  -- or deleting an installation-specific policy. Normalize deparser trivia only.
  for v_expected in select * from (values
    ('public.guild_members', 'guild_members_member_read',
     'existsselect1fromguild_membersself_memberwhereself_member.guild_id=guild_members.guild_idandself_member.user_id=current_user_id'),
    ('public.guild_messages', 'guild_messages_member_read',
     'is_deleted=falseandexistsselect1fromguild_membersgmwheregm.guild_id=guild_messages.guild_idandgm.user_id=current_user_id')
  ) as baseline(relation_name, policy_name, predicate)
  loop
    if (select count(*) from pg_catalog.pg_policy
        where polrelid = v_expected.relation_name::regclass) <> 1 then
      raise exception 'guild repair preflight: unexpected policy set: %', v_expected.relation_name;
    end if;
    select * into v_policy from pg_catalog.pg_policy
    where polrelid = v_expected.relation_name::regclass and polname = v_expected.policy_name;
    if not found then
      raise exception 'guild repair preflight: missing policy %', v_expected.policy_name;
    end if;
    v_normalized := pg_catalog.regexp_replace(
      pg_catalog.replace(pg_catalog.lower(pg_catalog.pg_get_expr(v_policy.polqual, v_policy.polrelid)), 'public.', ''),
      '[[:space:]()]', '', 'g');
    if v_policy.polcmd <> 'r' or not v_policy.polpermissive or v_policy.polwithcheck is not null
       or v_policy.polroles is distinct from array['authenticated'::regrole::oid]
       or v_normalized <> v_expected.predicate then
      raise exception 'guild repair preflight: unreviewed policy: %', v_expected.policy_name;
    end if;
  end loop;

  v_vip_oid := 'public.settle_due_guild_vip_campaigns()'::regprocedure::oid;
  v_vip_definition := pg_catalog.pg_get_functiondef(v_vip_oid);
  if (pg_catalog.length(v_vip_definition) - pg_catalog.length(pg_catalog.replace(v_vip_definition, 'gce.points', '')))
       / pg_catalog.length('gce.points') <> 5 then
    raise exception 'guild repair preflight: expected exactly five VIP column references';
  end if;

  -- ALL preflight checks precede the first DDL. No tables/data are recreated.
  execute 'create schema guild_chat_private';
  -- Also clear installation-specific default ACLs, not just stock PUBLIC grants.
  for v_acl in
    select distinct a.grantee from pg_catalog.pg_namespace n,
      lateral pg_catalog.aclexplode(coalesce(n.nspacl, pg_catalog.acldefault('n', n.nspowner))) a
    where n.nspname = 'guild_chat_private' and a.grantee <> v_owner
  loop
    execute pg_catalog.format('revoke all on schema guild_chat_private from %s',
      case when v_acl.grantee = 0 then 'public' else pg_catalog.quote_ident(pg_catalog.pg_get_userbyid(v_acl.grantee)) end);
  end loop;
  execute 'grant usage on schema guild_chat_private to authenticated';
  execute $ddl$
    create function guild_chat_private.is_current_user_guild_member(p_guild_id uuid)
    returns boolean language sql stable security definer
    set search_path = pg_catalog, pg_temp
    as $helper$
      select exists (
        select 1 from public.guild_members gm
        where gm.guild_id = p_guild_id
          and gm.user_id = (select public.current_user_id())
      );
    $helper$
  $ddl$;
  execute 'revoke all on function guild_chat_private.is_current_user_guild_member(uuid) from public, anon, authenticated, service_role';
  for v_acl in
    select distinct a.grantee from pg_catalog.pg_proc p,
      lateral pg_catalog.aclexplode(coalesce(p.proacl, pg_catalog.acldefault('f', p.proowner))) a
    where p.oid = 'guild_chat_private.is_current_user_guild_member(uuid)'::regprocedure
      and a.grantee <> v_owner
  loop
    execute pg_catalog.format('revoke all on function guild_chat_private.is_current_user_guild_member(uuid) from %s',
      case when v_acl.grantee = 0 then 'public' else pg_catalog.quote_ident(pg_catalog.pg_get_userbyid(v_acl.grantee)) end);
  end loop;
  execute 'grant execute on function guild_chat_private.is_current_user_guild_member(uuid) to authenticated';
  execute 'alter policy guild_members_member_read on public.guild_members using (guild_chat_private.is_current_user_guild_member(guild_id))';

  -- Keep the legacy five-column shape, default 50, cap 100, descending order.
  -- Nonmembers now receive the SAME membership denial as the current reader.
  execute $ddl$
    create or replace function public.get_guild_messages(p_guild_id uuid, p_limit integer default 50)
    returns table(id uuid, guild_id uuid, user_id uuid, body text, created_at timestamptz)
    language sql stable security definer set search_path = pg_catalog, public
    as $legacy_read$
      select chat.id, chat.guild_id, chat.user_id, chat.body, chat.created_at
      from public.get_guild_chat_messages(
        p_guild_id, least(greatest(coalesce(p_limit, 50), 1), 100)
      ) as chat
      order by chat.created_at desc;
    $legacy_read$
  $ddl$;
  -- Exactly one call performs the insert, current auth, membership, mute, lock,
  -- and shared three-second throttle. Re-read ONLY its new row for the original
  -- public.guild_messages composite (including the added deletion columns).
  execute $ddl$
    create or replace function public.post_guild_message(p_guild_id uuid, p_body text)
    returns public.guild_messages
    language plpgsql security definer set search_path = pg_catalog, public
    as $legacy_post$
    declare
      v_message_id uuid;
      v_message public.guild_messages;
    begin
      select chat.id into strict v_message_id
      from public.post_guild_chat_message(p_guild_id, p_body) as chat;
      select message.* into strict v_message
      from public.guild_messages as message
      where message.id = v_message_id and message.guild_id = p_guild_id
        and message.user_id = public.current_user_id();
      return v_message;
    end;
    $legacy_post$
  $ddl$;

  -- Preserve the installed reviewed function definition in every other byte:
  -- allocation, ordering, rounding, eligibility, time windows, locking, pool
  -- deduction, wallet ledger keys and replay logic are NOT redesigned here.
  execute pg_catalog.replace(v_vip_definition, 'gce.points', 'gce.contribution_points');
  if (select pg_catalog.md5(pg_catalog.btrim(prosrc, E' \n\r\t')) from pg_catalog.pg_proc where oid = v_vip_oid)
       <> 'd7f333f9303c14bb5c9535e9054abcbf' then
    raise exception 'guild repair postcondition: unexpected VIP body';
  end if;
  for v_saved in select value from pg_catalog.jsonb_array_elements(v_snapshot)
  loop
    if not exists (select 1 from pg_catalog.pg_proc p
                   where p.oid = (v_saved->>'oid')::oid
                     and p.proowner = (v_saved->>'owner')::oid
                     and p.proacl::text is not distinct from (v_saved->>'acl')) then
      raise exception 'guild repair postcondition: existing function identity/owner/ACL changed';
    end if;
    if v_saved->>'name' not in ('get_guild_messages','post_guild_message','settle_due_guild_vip_campaigns')
       and (select pg_catalog.md5(pg_catalog.btrim(p.prosrc, E' \n\r\t'))
            from pg_catalog.pg_proc p where p.oid = (v_saved->>'oid')::oid) <> v_saved->>'body_md5' then
      raise exception 'guild repair postcondition: canonical function changed during installation';
    end if;
  end loop;
  if pg_catalog.has_function_privilege('anon', 'guild_chat_private.is_current_user_guild_member(uuid)', 'EXECUTE')
     or not pg_catalog.has_function_privilege('authenticated', 'guild_chat_private.is_current_user_guild_member(uuid)', 'EXECUTE')
     or pg_catalog.has_schema_privilege('authenticated', 'guild_chat_private', 'CREATE')
     or pg_catalog.has_schema_privilege('anon', 'guild_chat_private', 'USAGE') then
    raise exception 'guild repair postcondition: helper privileges differ from minimum access';
  end if;
end;
$guild_repair$;
