-- Guild Chat hardening and collaboration features.
-- Additive only: Guild Wars settlement, contribution scoring, wallet balances, and
-- existing membership identity remain authoritative in their current contracts.

alter table public.guild_messages
  add column if not exists is_deleted boolean not null default false,
  add column if not exists deleted_at timestamptz,
  add column if not exists deleted_by_user_id uuid references public.users(id) on delete set null;

create index if not exists guild_messages_visible_guild_created_idx
  on public.guild_messages (guild_id, created_at desc)
  where is_deleted = false;

create table if not exists public.guild_chat_read_state (
  guild_id uuid not null references public.guilds(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  last_read_at timestamptz not null default 'epoch'::timestamptz,
  updated_at timestamptz not null default now(),
  primary key (guild_id, user_id)
);

create index if not exists guild_chat_read_state_user_idx
  on public.guild_chat_read_state (user_id, guild_id);

create table if not exists public.guild_member_mutes (
  guild_id uuid not null references public.guilds(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  muted_until timestamptz not null,
  muted_by_user_id uuid not null references public.users(id) on delete restrict,
  reason text not null default '' check (char_length(reason) <= 180),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (guild_id, user_id)
);

create table if not exists public.guild_announcements (
  id uuid primary key default gen_random_uuid(),
  guild_id uuid not null references public.guilds(id) on delete cascade,
  author_user_id uuid not null references public.users(id) on delete restrict,
  title text not null check (char_length(trim(title)) between 1 and 90),
  body text not null check (char_length(trim(body)) between 1 and 800),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists guild_announcements_guild_created_idx
  on public.guild_announcements (guild_id, created_at desc);

create table if not exists public.guild_moderation_events (
  id uuid primary key default gen_random_uuid(),
  guild_id uuid not null references public.guilds(id) on delete cascade,
  actor_user_id uuid not null references public.users(id) on delete restrict,
  target_user_id uuid references public.users(id) on delete set null,
  message_id uuid references public.guild_messages(id) on delete set null,
  action text not null check (action in ('role_changed', 'member_kicked', 'member_muted', 'member_unmuted', 'message_deleted', 'announcement_created')),
  reason text not null default '' check (char_length(reason) <= 180),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists guild_moderation_events_guild_created_idx
  on public.guild_moderation_events (guild_id, created_at desc);

alter table public.guild_chat_read_state enable row level security;
alter table public.guild_member_mutes enable row level security;
alter table public.guild_announcements enable row level security;
alter table public.guild_moderation_events enable row level security;

-- Chat remains private to a member's own Guild. Raw table access is required for
-- Realtime filtering, while the app uses the projection RPCs below for profile data.
drop policy if exists guild_messages_member_read on public.guild_messages;
create policy guild_messages_member_read
  on public.guild_messages for select to authenticated
  using (
    is_deleted = false
    and exists (
      select 1 from public.guild_members gm
      where gm.guild_id = guild_messages.guild_id
        and gm.user_id = public.current_user_id()
    )
  );

drop policy if exists guild_members_authenticated_read on public.guild_members;
create policy guild_members_member_read
  on public.guild_members for select to authenticated
  using (
    exists (
      select 1 from public.guild_members self_member
      where self_member.guild_id = guild_members.guild_id
        and self_member.user_id = public.current_user_id()
    )
  );

revoke all on public.guild_chat_read_state, public.guild_member_mutes,
  public.guild_announcements, public.guild_moderation_events from anon, authenticated;

-- A Guild member can only read announcements for their own Guild via the controlled
-- RPC. Moderation and mute records stay server-only.
create or replace function public.guild_chat_member_role(p_guild_id uuid)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public
stable
as $$
declare
  v_user_id uuid := public.current_user_id();
  v_role text;
begin
  if v_user_id is null then
    raise exception 'authentication required';
  end if;

  select gm.role into v_role
  from public.guild_members gm
  where gm.guild_id = p_guild_id
    and gm.user_id = v_user_id;

  if v_role is null then
    raise exception 'guild membership required';
  end if;

  return v_role;
end;
$$;

revoke all on function public.guild_chat_member_role(uuid) from public, anon, authenticated;

create or replace function public.get_guild_chat_messages(
  p_guild_id uuid,
  p_limit integer default 80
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
stable
as $$
begin
  perform public.guild_chat_member_role(p_guild_id);

  return query
  select
    gm.id,
    gm.guild_id,
    gm.user_id,
    coalesce(nullif(trim(u.first_name || ' ' || coalesce(u.last_name, '')), ''), u.username, 'PAXI member')::text,
    u.photo_url,
    coalesce(member.role, 'member')::text,
    gm.body,
    gm.created_at
  from public.guild_messages gm
  join public.users u on u.id = gm.user_id
  left join public.guild_members member
    on member.guild_id = gm.guild_id and member.user_id = gm.user_id
  where gm.guild_id = p_guild_id
    and gm.is_deleted = false
  order by gm.created_at desc
  limit least(greatest(coalesce(p_limit, 80), 1), 150);
end;
$$;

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

  select muted_until into v_muted_until
  from public.guild_member_mutes
  where guild_id = p_guild_id and user_id = v_user_id;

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
    coalesce(nullif(trim(v_user.first_name || ' ' || coalesce(v_user.last_name, '')), ''), v_user.username, 'PAXI member')::text,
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
    coalesce(nullif(trim(u.first_name || ' ' || coalesce(u.last_name, '')), ''), u.username, 'PAXI member')::text,
    u.username,
    u.photo_url,
    gm.role,
    gm.contribution_points,
    gm.joined_at,
    coalesce(u.last_login_at >= now() - interval '5 minutes', false),
    mute.muted_until
  from public.guild_members gm
  join public.users u on u.id = gm.user_id
  left join public.guild_member_mutes mute
    on mute.guild_id = gm.guild_id
   and mute.user_id = gm.user_id
   and mute.muted_until > now()
  where gm.guild_id = p_guild_id
  order by case gm.role when 'leader' then 1 when 'officer' then 2 else 3 end,
    gm.contribution_points desc,
    gm.joined_at asc;
end;
$$;

create or replace function public.mark_guild_chat_read(p_guild_id uuid)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_user_id uuid := public.current_user_id();
begin
  perform public.guild_chat_member_role(p_guild_id);

  insert into public.guild_chat_read_state (guild_id, user_id, last_read_at, updated_at)
  values (p_guild_id, v_user_id, now(), now())
  on conflict (guild_id, user_id)
  do update set last_read_at = excluded.last_read_at, updated_at = excluded.updated_at;

  return true;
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

  select last_read_at into v_last_read_at
  from public.guild_chat_read_state
  where guild_id = p_guild_id and user_id = v_user_id;

  return (
    select count(*)::integer
    from public.guild_messages gm
    where gm.guild_id = p_guild_id
      and gm.user_id <> v_user_id
      and gm.is_deleted = false
      and gm.created_at > coalesce(v_last_read_at, 'epoch'::timestamptz)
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
    a.id,
    a.guild_id,
    a.author_user_id,
    coalesce(nullif(trim(u.first_name || ' ' || coalesce(u.last_name, '')), ''), u.username, 'Guild leader')::text,
    a.title,
    a.body,
    a.created_at
  from public.guild_announcements a
  join public.users u on u.id = a.author_user_id
  where a.guild_id = p_guild_id
  order by a.created_at desc
  limit least(greatest(coalesce(p_limit, 20), 1), 50);
end;
$$;

create or replace function public.create_guild_announcement(
  p_guild_id uuid,
  p_title text,
  p_body text
)
returns public.guild_announcements
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_user_id uuid := public.current_user_id();
  v_role text;
  v_announcement public.guild_announcements;
  v_title text := trim(coalesce(p_title, ''));
  v_body text := trim(coalesce(p_body, ''));
begin
  v_role := public.guild_chat_member_role(p_guild_id);
  if v_role <> 'leader' then
    raise exception 'leader permission required';
  end if;
  if char_length(v_title) not between 1 and 90 or char_length(v_body) not between 1 and 800 then
    raise exception 'announcement title or body is invalid';
  end if;

  insert into public.guild_announcements (guild_id, author_user_id, title, body)
  values (p_guild_id, v_user_id, v_title, v_body)
  returning * into v_announcement;

  insert into public.guild_moderation_events (guild_id, actor_user_id, action, metadata)
  values (p_guild_id, v_user_id, 'announcement_created', jsonb_build_object('announcement_id', v_announcement.id));

  return v_announcement;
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

  select * into v_target from public.guild_members
  where guild_id = p_guild_id and user_id = p_target_user_id
  for update;
  if not found then
    raise exception 'guild member not found';
  end if;
  if v_target.role = 'leader' then
    raise exception 'leadership transfer is not available through this action';
  end if;

  update public.guild_members
  set role = v_role, updated_at = now()
  where guild_id = p_guild_id and user_id = p_target_user_id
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

  select role into v_target_role from public.guild_members
  where guild_id = p_guild_id and user_id = p_target_user_id;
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

  delete from public.guild_member_mutes
  where guild_id = p_guild_id and user_id = p_target_user_id;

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

  select * into v_message from public.guild_messages
  where id = p_message_id and guild_id = p_guild_id
  for update;
  if not found or v_message.is_deleted then
    raise exception 'message not found';
  end if;

  update public.guild_messages
  set is_deleted = true, deleted_at = now(), deleted_by_user_id = v_actor_id
  where id = p_message_id;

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

  select role into v_target_role from public.guild_members
  where guild_id = p_guild_id and user_id = p_target_user_id
  for update;
  if v_target_role is null then raise exception 'guild member not found'; end if;
  if v_target_role = 'leader' then raise exception 'cannot remove the guild leader'; end if;

  delete from public.guild_member_mutes where guild_id = p_guild_id and user_id = p_target_user_id;
  delete from public.guild_chat_read_state where guild_id = p_guild_id and user_id = p_target_user_id;
  delete from public.guild_members where guild_id = p_guild_id and user_id = p_target_user_id;

  insert into public.guild_moderation_events (guild_id, actor_user_id, target_user_id, action, reason)
  values (p_guild_id, v_actor_id, p_target_user_id, 'member_kicked', v_reason);

  return true;
end;
$$;

grant execute on function public.get_guild_chat_messages(uuid, integer) to authenticated;
grant execute on function public.post_guild_chat_message(uuid, text) to authenticated;
grant execute on function public.list_guild_members(uuid) to authenticated;
grant execute on function public.mark_guild_chat_read(uuid) to authenticated;
grant execute on function public.get_guild_chat_unread_count(uuid) to authenticated;
grant execute on function public.get_guild_announcements(uuid, integer) to authenticated;
grant execute on function public.create_guild_announcement(uuid, text, text) to authenticated;
grant execute on function public.set_guild_member_role(uuid, uuid, text) to authenticated;
grant execute on function public.mute_guild_member(uuid, uuid, integer, text) to authenticated;
grant execute on function public.unmute_guild_member(uuid, uuid) to authenticated;
grant execute on function public.delete_guild_message(uuid, uuid, text) to authenticated;
grant execute on function public.kick_guild_member(uuid, uuid, text) to authenticated;

alter table public.guild_messages replica identity full;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'guild_messages'
    ) then
    alter publication supabase_realtime add table public.guild_messages;
  end if;
end;
$$;

comment on table public.guild_chat_read_state is 'Private per-member Guild Chat read watermark used for unread counts.';
comment on table public.guild_member_mutes is 'Leader-controlled server-enforced Guild Chat mute state.';
comment on table public.guild_announcements is 'Leader-only Guild announcements visible only to current Guild members.';
comment on table public.guild_moderation_events is 'Server-only audit trail for Guild leadership and moderation actions.';
