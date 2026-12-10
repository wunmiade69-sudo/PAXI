-- ============================================================================
-- PAXI - Helper: get_my_equipped_cosmetics
--
-- user_equipped_cosmetics is intentionally publicly readable (profiles/
-- leaderboards need to show anyone's equipped cosmetics), so a plain
-- client-side select with no filter would return every user's rows.
-- This RPC scopes it to the caller via current_user_id() so the
-- Inventory page can cheaply ask "what do *I* have equipped".
-- ============================================================================
create or replace function public.get_my_equipped_cosmetics()
returns setof public.user_equipped_cosmetics
language sql
stable
security definer
set search_path = public
as $$
  select * from public.user_equipped_cosmetics where user_id = public.current_user_id();
$$;

grant execute on function public.get_my_equipped_cosmetics() to authenticated;
