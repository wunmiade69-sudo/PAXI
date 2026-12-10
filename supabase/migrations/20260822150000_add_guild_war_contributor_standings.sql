-- Read-only Guild War contributor analytics.
-- This function projects canonical contribution events for the caller's own Guild only.
-- It never writes scores, payouts, wallets, memberships, or Guild War state.

create or replace function public.get_my_guild_war_contributors(
  p_season_id uuid,
  p_limit integer default 5
)
returns table (
  war_id uuid,
  war_status text,
  week_start date,
  week_end date,
  guild_id uuid,
  guild_name text,
  guild_tag text,
  guild_rank integer,
  guild_score_points bigint,
  guild_contribution_points bigint,
  member_user_id uuid,
  display_name text,
  username text,
  photo_url text,
  role text,
  contribution_points bigint,
  contribution_rank integer,
  contribution_share numeric,
  is_current_user boolean
)
language sql
security definer
set search_path = pg_catalog, public
stable
as $$
  with current_member as (
    select gm.guild_id
    from public.guild_members gm
    join public.guilds g on g.id = gm.guild_id
    where gm.user_id = public.current_user_id()
      and g.season_id = p_season_id
      and g.status <> 'closed'
    limit 1
  ),
  target_war as (
    select w.id, w.status, w.week_start, w.week_end
    from public.guild_wars w
    where w.season_id = p_season_id
    order by
      case w.status
        when 'active' then 0
        when 'scheduled' then 1
        when 'settled' then 2
        else 3
      end,
      w.week_start desc
    limit 1
  ),
  ranked_guild_scores as (
    select
      gws.guild_id,
      gws.score_points::bigint as score_points,
      rank() over (order by gws.score_points desc, gws.guild_id asc)::integer as rank
    from public.guild_war_scores gws
    join target_war tw on tw.id = gws.guild_war_id
  ),
  guild_context as (
    select
      tw.id as war_id,
      tw.status as war_status,
      tw.week_start,
      tw.week_end,
      cm.guild_id,
      g.name as guild_name,
      g.tag as guild_tag,
      rgs.rank as guild_rank,
      coalesce(rgs.score_points, 0)::bigint as guild_score_points
    from current_member cm
    join public.guilds g on g.id = cm.guild_id
    join target_war tw on true
    left join ranked_guild_scores rgs on rgs.guild_id = cm.guild_id
  ),
  contributor_totals as (
    select
      gce.user_id,
      sum(gce.contribution_points)::bigint as contribution_points
    from public.guild_contribution_events gce
    join guild_context gc
      on gc.war_id = gce.guild_war_id
      and gc.guild_id = gce.guild_id
    group by gce.user_id
  ),
  ranked_contributors as (
    select
      ct.user_id,
      ct.contribution_points,
      rank() over (order by ct.contribution_points desc, ct.user_id asc)::integer as contribution_rank,
      sum(ct.contribution_points) over ()::bigint as guild_contribution_points
    from contributor_totals ct
  )
  select
    gc.war_id,
    gc.war_status,
    gc.week_start,
    gc.week_end,
    gc.guild_id,
    gc.guild_name,
    gc.guild_tag,
    gc.guild_rank,
    gc.guild_score_points,
    rc.guild_contribution_points,
    rc.user_id as member_user_id,
    coalesce(
      nullif(trim(concat_ws(' ', usr.first_name, usr.last_name)), ''),
      nullif(usr.telegram_username, ''),
      'PAXI member'
    ) as display_name,
    usr.telegram_username as username,
    usr.photo_url,
    coalesce(gm.role, 'former_member') as role,
    rc.contribution_points,
    rc.contribution_rank,
    round(
      rc.contribution_points::numeric / nullif(rc.guild_contribution_points, 0),
      4
    ) as contribution_share,
    rc.user_id = public.current_user_id() as is_current_user
  from guild_context gc
  join ranked_contributors rc on true
  join public.users usr on usr.id = rc.user_id
  left join public.guild_members gm
    on gm.guild_id = gc.guild_id
    and gm.user_id = rc.user_id
  where rc.contribution_rank <= least(greatest(coalesce(p_limit, 5), 1), 10)
    or rc.user_id = public.current_user_id()
  order by rc.contribution_rank asc, rc.user_id asc;
$$;

revoke all on function public.get_my_guild_war_contributors(uuid, integer) from public, anon;
grant execute on function public.get_my_guild_war_contributors(uuid, integer) to authenticated;

comment on function public.get_my_guild_war_contributors(uuid, integer) is
  'Authenticated read-only current/scheduled/latest Guild War contributor standings for the caller\'s own Guild, derived from canonical contribution events.';
