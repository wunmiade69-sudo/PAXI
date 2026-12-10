-- global_config had zero RLS policies for any role - not even a read
-- policy for regular authenticated users, who legitimately need to read
-- things like deposit addresses at app startup. Admin writes (and admin
-- reads, since the admin panel has no real Supabase Auth session at
-- all) already go through admin-legacy-config with the service role;
-- this policy only opens read access for real authenticated mini-app
-- users, matching the pattern already used for reward_config/feature_flags.
create policy "global config is readable by authenticated users"
  on public.global_config for select
  to authenticated
  using (true);
