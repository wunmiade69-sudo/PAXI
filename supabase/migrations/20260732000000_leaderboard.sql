-- ============================================================================
-- PAXI - Leaderboard
--
-- users/user_xp/wallets/referral_relationships/airdrop_points_ledger are
-- all "own row only" under RLS, so a leaderboard (which needs everyone's
-- ranked, non-sensitive data at once) goes through a SECURITY DEFINER
-- function rather than a plain view - it deliberately returns only
-- display_name/photo_url/rank/value, never telegram_id, ban status, or
-- anything else from the underlying tables.
-- ============================================================================

create type public.leaderboard_metric as enum ('xp', 'paxi_balance', 'referrals', 'airdrop_points');

create or replace function public.get_leaderboard(
  p_metric public.leaderboard_metric,
  p_limit int default 50
)
returns table (
  rank bigint,
  user_id uuid,
  display_name text,
  photo_url text,
  value numeric
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if p_metric = 'xp' then
    return query
    select
      row_number() over (order by ux.current_xp desc) as rank,
      u.id as user_id,
      coalesce(u.telegram_username, u.first_name, 'Player') as display_name,
      u.photo_url,
      ux.current_xp as value
    from public.user_xp ux
    join public.users u on u.id = ux.user_id
    where u.is_banned = false and ux.current_xp > 0
    order by ux.current_xp desc
    limit p_limit;

  elsif p_metric = 'paxi_balance' then
    return query
    select
      row_number() over (order by w.balance_tokens desc) as rank,
      u.id as user_id,
      coalesce(u.telegram_username, u.first_name, 'Player') as display_name,
      u.photo_url,
      w.balance_tokens as value
    from public.wallets w
    join public.users u on u.id = w.user_id
    where u.is_banned = false and w.balance_tokens > 0
    order by w.balance_tokens desc
    limit p_limit;

  elsif p_metric = 'referrals' then
    return query
    select
      row_number() over (order by count(*) desc) as rank,
      u.id as user_id,
      coalesce(u.telegram_username, u.first_name, 'Player') as display_name,
      u.photo_url,
      count(*)::numeric as value
    from public.referral_relationships rr
    join public.users u on u.id = rr.referrer_id
    where u.is_banned = false and rr.is_validated = true
    group by u.id, u.telegram_username, u.first_name, u.photo_url
    order by count(*) desc
    limit p_limit;

  elsif p_metric = 'airdrop_points' then
    return query
    select
      row_number() over (order by sum(apl.points) desc) as rank,
      u.id as user_id,
      coalesce(u.telegram_username, u.first_name, 'Player') as display_name,
      u.photo_url,
      sum(apl.points) as value
    from public.airdrop_points_ledger apl
    join public.users u on u.id = apl.user_id
    where u.is_banned = false and apl.season_id = public.get_active_season_id()
    group by u.id, u.telegram_username, u.first_name, u.photo_url
    order by sum(apl.points) desc
    limit p_limit;
  end if;
end;
$$;

grant execute on function public.get_leaderboard(public.leaderboard_metric, int) to authenticated;

-- ----------------------------------------------------------------------------
-- get_my_leaderboard_rank - "you're #N" for the caller, even if they're
-- outside the top p_limit shown by get_leaderboard.
-- ----------------------------------------------------------------------------
create or replace function public.get_my_leaderboard_rank(
  p_metric public.leaderboard_metric
)
returns table (rank bigint, value numeric)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_user_id uuid := public.current_user_id();
begin
  if p_metric = 'xp' then
    return query
    select r.rank, r.value from (
      select row_number() over (order by ux.current_xp desc) as rank, ux.user_id, ux.current_xp as value
      from public.user_xp ux join public.users u on u.id = ux.user_id
      where u.is_banned = false
    ) r where r.user_id = v_user_id;

  elsif p_metric = 'paxi_balance' then
    return query
    select r.rank, r.value from (
      select row_number() over (order by w.balance_tokens desc) as rank, w.user_id, w.balance_tokens as value
      from public.wallets w join public.users u on u.id = w.user_id
      where u.is_banned = false
    ) r where r.user_id = v_user_id;

  elsif p_metric = 'referrals' then
    return query
    select r.rank, r.value from (
      select row_number() over (order by count(*) desc) as rank, rr.referrer_id as user_id, count(*)::numeric as value
      from public.referral_relationships rr join public.users u on u.id = rr.referrer_id
      where u.is_banned = false and rr.is_validated = true
      group by rr.referrer_id
    ) r where r.user_id = v_user_id;

  elsif p_metric = 'airdrop_points' then
    return query
    select r.rank, r.value from (
      select row_number() over (order by sum(apl.points) desc) as rank, apl.user_id, sum(apl.points) as value
      from public.airdrop_points_ledger apl join public.users u on u.id = apl.user_id
      where u.is_banned = false and apl.season_id = public.get_active_season_id()
      group by apl.user_id
    ) r where r.user_id = v_user_id;
  end if;
end;
$$;

grant execute on function public.get_my_leaderboard_rank(public.leaderboard_metric) to authenticated;
