-- PAXI Season 0 - user-facing streak restore notice
-- Returns only the current user's latest restore metadata. No reason or admin identity is exposed.

create or replace function public.get_my_streak_restore_notice()
returns table (
  restored_streak_count int,
  effective_date date,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select r.restored_streak_count, r.effective_date, r.created_at
  from public.admin_streak_restores r
  where r.user_id = public.current_user_id()
  order by r.created_at desc
  limit 1;
$$;

revoke all on function public.get_my_streak_restore_notice() from public, anon;
grant execute on function public.get_my_streak_restore_notice() to authenticated;
