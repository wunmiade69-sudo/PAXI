-- ============================================================================
-- PAXI Database Foundation
-- Migration: New User Provisioning Trigger
--
-- Sprint 2 (Authentication) requires that a wallet and XP record exist
-- for every user immediately after their first login, and a trust
-- profile for the risk system to operate against. Rather than
-- duplicating this provisioning logic in the auth Edge Function (which
-- could partially fail, leaving a user without a wallet), it's done in
-- a single AFTER INSERT trigger on public.users so it's atomic with the
-- user row's own creation - either all of it commits, or none of it does.
--
-- This sets only zero-value defaults (balances start at 0, XP starts at
-- 0, trust_score starts at 0 / risk_level 'low') - no business values,
-- no reward amounts.
-- ============================================================================

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.wallets (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  insert into public.user_xp (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  insert into public.user_trust_profiles (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

create trigger trg_users_provision_on_insert
  after insert on public.users
  for each row execute function public.handle_new_user();
