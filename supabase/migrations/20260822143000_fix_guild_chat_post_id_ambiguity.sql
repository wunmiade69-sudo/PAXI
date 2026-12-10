-- Fix the live chat-post function's collision between its RETURNS TABLE(id) output variable and users.id.
-- Membership, mute validation, identity projection, and the 3-second server throttle remain authoritative.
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
  if v_user_id is null then raise exception 'authentication required'; end if;
  if char_length(v_body) not between 1 and 500 then raise exception 'message must be 1-500 characters'; end if;

  perform pg_advisory_xact_lock(hashtext(p_guild_id::text || ':' || v_user_id::text));
  v_role := public.guild_chat_member_role(p_guild_id);

  select mute_state.muted_until into v_muted_until
  from public.guild_member_mutes as mute_state
  where mute_state.guild_id = p_guild_id and mute_state.user_id = v_user_id;

  if v_muted_until is not null and v_muted_until > now() then raise exception 'chat is muted until %', v_muted_until; end if;

  if exists (
    select 1 from public.guild_messages as existing
    where existing.guild_id = p_guild_id
      and existing.user_id = v_user_id
      and existing.created_at > now() - interval '3 seconds'
  ) then raise exception 'please wait before sending another message'; end if;

  insert into public.guild_messages (guild_id, user_id, body)
  values (p_guild_id, v_user_id, v_body)
  returning * into v_message;

  select usr.* into v_user from public.users as usr where usr.id = v_user_id;

  return query
  select v_message.id, v_message.guild_id, v_message.user_id,
         coalesce(nullif(trim(v_user.first_name || ' ' || coalesce(v_user.last_name, '')), ''), v_user.telegram_username, 'PAXI member')::text,
         v_user.photo_url, v_role, v_message.body, v_message.created_at;
end;
$$;

revoke all on function public.post_guild_chat_message(uuid, text) from public, anon;
grant execute on function public.post_guild_chat_message(uuid, text) to authenticated;
