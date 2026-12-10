-- Correct Guild Chat projections against the canonical users schema and remove
-- PL/pgSQL column-variable ambiguity from all interactive guild predicates.
-- This is additive: it preserves the existing Guild War and Guild Chat contracts.

create or replace function public.post_guild_chat_message(
  p_guild_id uuid,
  p_body text
)
returns table (
  id uuid,
  guild_id uuid,
  user_id uuid,
  display_name text,
  photo_url text,
  role text,
  body text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_user_id uuid := public.current_user_id();
  v_role text;
  v_muted_until timestamptz;
  v_body text := trim(coalesce(p_body, ''));
  v_message public.guild_messages;
  v_user public.users;
begin
  if v_user_id is null then
    raise exception 'authentication required';
  end if;
  if char_length(v_body) not between 1 and 500 then
    raise exception 'message must be 1-500 characters';
  end if;

  perform pg_advisory_xact_lock(hashtext(p_guild_id::text || ':' || v_user_id::text));
  v_role := public.guild_chat_member_role(p_guild_id);

  select mute_state.muted_until into v_muted_until
  from public.guild_member_mutes mute_state
  where mute_state.guild_id = p_guild_id and mute_state.user_id = v_user_id;

  if v_muted_until is not null and v_muted_until > now() then
    raise exception 'chat is muted until %', v_muted_until;
  end if;

  if exists (
    select 1 from public.guild_messages existing
    where existing.guild_id = p_guild_id
      and existing.user_id = v_user_id
      and existing.created_at > now() - interval '3 seconds'
  ) then
    raise exception 'please wait before sending another message';
  end if;

  insert into public.guild_messages (guild_id, user_id, body)
  values (p_guild_id, v_user_id, v_body)
  returning * into v_message;

  select * into v_user from public.users where id = v_user_id;

  return query select
    v_message.id,
    v_message.guild_id,
    v_message.user_id,
    coalesce(nullif(trim(v_user.first_name || ' ' || coalesce(v_user.last_name, '')), ''), v_user.telegram_username, 'PAXI member')::text,
    v_user.photo_url,
    v_role,
    v_message.body,
    v_message.created_at;
end;
$$;

create or replace function public.list_guild_members(p_guild_id uuid)
returns table (
  user_id uuid,
  display_name text,
  username text,
  photo_url text,
  role text,
  contribution_points bigint,
  joined_at timestamptz,
  is_active boolean,
  muted_until timestamptz
)
language plpgsql
security definer
set search_path = pg_catalog, public
stable
as $$
begin
  perform public.guild_chat_member_role(p_guild_id);

  return query
  select
    gm.user_id,
    coalesce(nullif(trim(u.first_name || ' ' || coalesce(u.last_name, '')), ''), u.telegram_username, 'PAXI member')::text,
    u.telegram_username,
    u.photo_url,
    gm.role,
    gm.contribution_points,
    gm.joined_at,
    coalesce(u.last_login_at >= now() - interval '5 minutes', false),
    mute_state.muted_until
  from public.guild_members gm
  join public.users u on u.id = gm.user_id
  left join public.guild_member_mutes mute_state
    on mute_state.guild_id = gm.guild_id
   and mute_state.user_id = gm.user_id
   and mute_state.muted_until > now()
  where gm.guild_id = p_guild_id
  order by case gm.role when 'leader' then 1 when 'officer' then 2 else 3 end,
    gm.contribution_points desc,
    gm.joined_at asc;
end;
$$;

create or replace function public.get_guild_chat_unread_count(p_guild_id uuid)
returns integer
language plpgsql
security definer
set search_path = pg_catalog, public
stable
as $$
declare
  v_user_id uuid := public.current_user_id();
  v_last_read_at timestamptz := 'epoch'::timestamptz;
begin
  perform public.guild_chat_member_role(p_guild_id);

  select read_state.last_read_at into v_last_read_at
  from public.guild_chat_read_state read_state
  where read_state.guild_id = p_guild_id and read_state.user_id = v_user_id;

  return (
    select count(*)::integer
    from public.guild_messages message_row
    where message_row.guild_id = p_guild_id
      and message_row.user_id <> v_user_id
      and message_row.is_deleted = false
      and message_row.created_at > coalesce(v_last_read_at, 'epoch'::timestamptz)
  );
end;
$$;

create or replace function public.get_guild_announcements(
  p_guild_id uuid,
  p_limit integer default 20
)
returns table (
  id uuid,
  guild_id uuid,
  author_user_id uuid,
  author_name text,
  title text,
  body text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = pg_catalog, public
stable
as $$
begin
  perform public.guild_chat_member_role(p_guild_id);

  return query
  select
    announcement.id,
    announcement.guild_id,
    announcement.author_user_id,
    coalesce(nullif(trim(u.first_name || ' ' || coalesce(u.last_name, '')), ''), u.telegram_username, 'Guild leader')::text,
    announcement.title,
    announcement.body,
    announcement.created_at
  from public.guild_announcements announcement
  join public.users u on u.id = announcement.author_user_id
  where announcement.guild_id = p_guild_id
  order by announcement.created_at desc
  limit least(greatest(coalesce(p_limit, 20), 1), 50);
end;
$$;

create or replace function public.set_guild_member_role(
  p_guild_id uuid,
  p_target_user_id uuid,
  p_role text
)
returns public.guild_members
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_actor_id uuid := public.current_user_id();
  v_target public.guild_members;
  v_role text := lower(trim(coalesce(p_role, '')));
begin
  if public.guild_chat_member_role(p_guild_id) <> 'leader' then
    raise exception 'leader permission required';
  end if;
  if v_actor_id = p_target_user_id then
    raise exception 'cannot change your own leadership role';
  end if;
  if v_role not in ('officer', 'member') then
    raise exception 'role must be officer or member';
  end if;

  select * into v_target from public.guild_members member_row
  where member_row.guild_id = p_guild_id and member_row.user_id = p_target_user_id
  for update;
  if not found then
    raise exception 'guild member not found';
  end if;
  if v_target.role = 'leader' then
    raise exception 'leadership transfer is not available through this action';
  end if;

  update public.guild_members member_row
  set role = v_role, updated_at = now()
  where member_row.guild_id = p_guild_id and member_row.user_id = p_target_user_id
  returning * into v_target;

  insert into public.guild_moderation_events (guild_id, actor_user_id, target_user_id, action, metadata)
  values (p_guild_id, v_actor_id, p_target_user_id, 'role_changed', jsonb_build_object('role', v_role));

  return v_target;
end;
$$;

create or replace function public.mute_guild_member(
  p_guild_id uuid,
  p_target_user_id uuid,
  p_minutes integer,
  p_reason text default ''
)
returns timestamptz
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_actor_id uuid := public.current_user_id();
  v_target_role text;
  v_until timestamptz;
  v_reason text := left(trim(coalesce(p_reason, '')), 180);
begin
  if public.guild_chat_member_role(p_guild_id) <> 'leader' then
    raise exception 'leader permission required';
  end if;
  if p_target_user_id = v_actor_id then
    raise exception 'cannot mute yourself';
  end if;
  if coalesce(p_minutes, 0) not between 1 and 1440 then
    raise exception 'mute duration must be 1-1440 minutes';
  end if;

  select member_row.role into v_target_role from public.guild_members member_row
  where member_row.guild_id = p_guild_id and member_row.user_id = p_target_user_id;
  if v_target_role is null then raise exception 'guild member not found'; end if;
  if v_target_role = 'leader' then raise exception 'cannot mute the guild leader'; end if;

  v_until := now() + make_interval(mins => p_minutes);
  insert into public.guild_member_mutes (guild_id, user_id, muted_until, muted_by_user_id, reason)
  values (p_guild_id, p_target_user_id, v_until, v_actor_id, v_reason)
  on conflict (guild_id, user_id) do update
  set muted_until = excluded.muted_until,
      muted_by_user_id = excluded.muted_by_user_id,
      reason = excluded.reason,
      updated_at = now();

  insert into public.guild_moderation_events (guild_id, actor_user_id, target_user_id, action, reason, metadata)
  values (p_guild_id, v_actor_id, p_target_user_id, 'member_muted', v_reason, jsonb_build_object('muted_until', v_until));

  return v_until;
end;
$$;

create or replace function public.unmute_guild_member(
  p_guild_id uuid,
  p_target_user_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_actor_id uuid := public.current_user_id();
begin
  if public.guild_chat_member_role(p_guild_id) <> 'leader' then
    raise exception 'leader permission required';
  end if;

  delete from public.guild_member_mutes mute_state
  where mute_state.guild_id = p_guild_id and mute_state.user_id = p_target_user_id;

  insert into public.guild_moderation_events (guild_id, actor_user_id, target_user_id, action)
  values (p_guild_id, v_actor_id, p_target_user_id, 'member_unmuted');

  return true;
end;
$$;

create or replace function public.delete_guild_message(
  p_guild_id uuid,
  p_message_id uuid,
  p_reason text default ''
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_actor_id uuid := public.current_user_id();
  v_role text;
  v_message public.guild_messages;
  v_reason text := left(trim(coalesce(p_reason, '')), 180);
begin
  v_role := public.guild_chat_member_role(p_guild_id);
  if v_role not in ('leader', 'officer') then
    raise exception 'moderator permission required';
  end if;

  select * into v_message from public.guild_messages message_row
  where message_row.id = p_message_id and message_row.guild_id = p_guild_id
  for update;
  if not found or v_message.is_deleted then
    raise exception 'message not found';
  end if;

  update public.guild_messages message_row
  set is_deleted = true, deleted_at = now(), deleted_by_user_id = v_actor_id
  where message_row.id = p_message_id;

  insert into public.guild_moderation_events (guild_id, actor_user_id, target_user_id, message_id, action, reason)
  values (p_guild_id, v_actor_id, v_message.user_id, p_message_id, 'message_deleted', v_reason);

  return true;
end;
$$;

create or replace function public.kick_guild_member(
  p_guild_id uuid,
  p_target_user_id uuid,
  p_reason text default ''
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_actor_id uuid := public.current_user_id();
  v_target_role text;
  v_reason text := left(trim(coalesce(p_reason, '')), 180);
begin
  if public.guild_chat_member_role(p_guild_id) <> 'leader' then
    raise exception 'leader permission required';
  end if;
  if v_actor_id = p_target_user_id then
    raise exception 'cannot remove yourself';
  end if;

  select member_row.role into v_target_role from public.guild_members member_row
  where member_row.guild_id = p_guild_id and member_row.user_id = p_target_user_id
  for update;
  if v_target_role is null then raise exception 'guild member not found'; end if;
  if v_target_role = 'leader' then raise exception 'cannot remove the guild leader'; end if;

  delete from public.guild_member_mutes mute_state where mute_state.guild_id = p_guild_id and mute_state.user_id = p_target_user_id;
  delete from public.guild_chat_read_state read_state where read_state.guild_id = p_guild_id and read_state.user_id = p_target_user_id;
  delete from public.guild_members member_row where member_row.guild_id = p_guild_id and member_row.user_id = p_target_user_id;

  insert into public.guild_moderation_events (guild_id, actor_user_id, target_user_id, action, reason)
  values (p_guild_id, v_actor_id, p_target_user_id, 'member_kicked', v_reason);

  return true;
end;
$$;

revoke all on function public.post_guild_chat_message(uuid, text) from public, anon;
grant execute on function public.post_guild_chat_message(uuid, text) to authenticated;
revoke all on function public.list_guild_members(uuid) from public, anon;
grant execute on function public.list_guild_members(uuid) to authenticated;
revoke all on function public.get_guild_chat_unread_count(uuid) from public, anon;
grant execute on function public.get_guild_chat_unread_count(uuid) to authenticated;
revoke all on function public.get_guild_announcements(uuid, integer) from public, anon;
grant execute on function public.get_guild_announcements(uuid, integer) to authenticated;
revoke all on function public.set_guild_member_role(uuid, uuid, text) from public, anon;
grant execute on function public.set_guild_member_role(uuid, uuid, text) to authenticated;
revoke all on function public.mute_guild_member(uuid, uuid, integer, text) from public, anon;
grant execute on function public.mute_guild_member(uuid, uuid, integer, text) to authenticated;
revoke all on function public.unmute_guild_member(uuid, uuid) from public, anon;
grant execute on function public.unmute_guild_member(uuid, uuid) to authenticated;
revoke all on function public.delete_guild_message(uuid, uuid, text) from public, anon;
grant execute on function public.delete_guild_message(uuid, uuid, text) to authenticated;
revoke all on function public.kick_guild_member(uuid, uuid, text) from public, anon;
grant execute on function public.kick_guild_member(uuid, uuid, text) to authenticated;
