-- PAXI production hardening: cache auth.uid() once per query in high-traffic
-- RLS policies. Authorization semantics remain unchanged.

begin;

drop policy if exists "users can view their own profile" on public.users;
create policy "users can view their own profile"
  on public.users
  for select
  to authenticated
  using (auth_user_id = (select auth.uid()));

drop policy if exists "users can update limited profile fields" on public.users;
create policy "users can update limited profile fields"
  on public.users
  for update
  to authenticated
  using (auth_user_id = (select auth.uid()))
  with check (auth_user_id = (select auth.uid()));

drop policy if exists "Users can view own guild war payouts" on public.guild_war_payouts;
create policy "Users can view own guild war payouts"
  on public.guild_war_payouts
  for select
  to public
  using (user_id = (select auth.uid()));

commit;
