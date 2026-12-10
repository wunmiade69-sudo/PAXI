-- PAXI launch repair: existing or pre-seeded users (including admins) may
-- predate the original AFTER INSERT provisioning trigger. Ensure the three
-- required zero-value dependency rows exist before a verified user session is
-- allowed to bootstrap the authenticated application.

create or replace function public.ensure_user_bootstrap(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.wallets (user_id)
  values (p_user_id)
  on conflict (user_id) do nothing;

  insert into public.user_xp (user_id)
  values (p_user_id)
  on conflict (user_id) do nothing;

  insert into public.user_trust_profiles (user_id)
  values (p_user_id)
  on conflict (user_id) do nothing;
end;
$$;

grant execute on function public.ensure_user_bootstrap(uuid) to service_role;
