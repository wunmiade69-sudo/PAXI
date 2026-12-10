-- Guild Board runtime repair: every identifier is table-qualified and chat display uses the canonical Telegram username.
create or replace function public.ensure_current_guild_war(p_season_id uuid)
returns public.guild_wars
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_user_id uuid := public.current_user_id();
  v_week_start date := date_trunc('week', current_date)::date;
  v_week_end date := v_week_start + 7;
  v_war public.guild_wars;
begin
  if v_user_id is null then raise exception 'authentication required'; end if;
  if not exists (select 1 from public.seasons as s where s.id = p_season_id) then raise exception 'season not found'; end if;
  insert into public.guild_wars as gw (season_id, week_start, week_end, status, prize_pool_tokens)
  values (p_season_id, v_week_start, v_week_end, 'active', 0)
  on conflict (season_id, week_start) do update
    set status = case when gw.status = 'scheduled' then 'active' else gw.status end,
        updated_at = now()
  returning gw.* into v_war;
  if v_war.id is null then
    select gw.* into v_war from public.guild_wars as gw where gw.season_id = p_season_id and gw.week_start = v_week_start;
  end if;
  return v_war;
end;
$$;

create or replace function public.get_guild_board(p_season_id uuid, p_limit integer default 20)
returns table(id uuid, season_id uuid, name text, tag text, description text, leader_user_id uuid, member_count bigint, total_contribution bigint, created_at timestamptz)
language sql stable security definer set search_path = pg_catalog, public
as $$
  select g.id, g.season_id, g.name, g.tag, g.description, g.leader_user_id,
         count(gm.user_id)::bigint, coalesce(sum(gm.contribution_points), 0)::bigint, g.created_at
  from public.guilds as g
  left join public.guild_members as gm on gm.guild_id = g.id
  where g.season_id = p_season_id and g.status <> 'closed'
  group by g.id, g.season_id, g.name, g.tag, g.description, g.leader_user_id, g.created_at
  order by coalesce(sum(gm.contribution_points), 0) desc, g.created_at asc
  limit least(greatest(coalesce(p_limit, 20), 1), 50);
$$;

create or replace function public.get_guild_chat_messages(p_guild_id uuid, p_limit integer default 80)
returns table(id uuid, guild_id uuid, user_id uuid, display_name text, photo_url text, role text, body text, created_at timestamptz)
language plpgsql stable security definer set search_path = pg_catalog, public
as $$
begin
  perform public.guild_chat_member_role(p_guild_id);
  return query
  select gm.id, gm.guild_id, gm.user_id,
         coalesce(nullif(trim(u.first_name || ' ' || coalesce(u.last_name, '')), ''), u.telegram_username, 'PAXI member')::text,
         u.photo_url, coalesce(member.role, 'member')::text, gm.body, gm.created_at
  from public.guild_messages as gm
  join public.users as u on u.id = gm.user_id
  left join public.guild_members as member on member.guild_id = gm.guild_id and member.user_id = gm.user_id
  where gm.guild_id = p_guild_id and gm.is_deleted = false
  order by gm.created_at desc
  limit least(greatest(coalesce(p_limit, 80), 1), 150);
end;
$$;

revoke all on function public.ensure_current_guild_war(uuid), public.get_guild_board(uuid, integer), public.get_guild_chat_messages(uuid, integer) from public, anon;
grant execute on function public.ensure_current_guild_war(uuid), public.get_guild_board(uuid, integer), public.get_guild_chat_messages(uuid, integer) to authenticated;
