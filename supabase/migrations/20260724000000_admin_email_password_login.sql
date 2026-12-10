-- ============================================================================
-- PAXI - Email + Password Admin Login (for testing outside Telegram)
--
-- The existing admin-auth flow requires real Telegram initData, which is
-- only available when the mini app is opened inside Telegram. For local/
-- staging testing, this adds a second, independent login path: email +
-- password, verified against admin_users via the same pgcrypto bcrypt
-- approach as verify_admin_password (see 20260710000000_admin_password_verify_fn.sql).
--
-- admin_users.user_id still requires a users row (telegram_id is
-- not-null-unique on that table), so a test-only admin gets a synthetic
-- negative telegram_id - real Telegram IDs are always positive, so this
-- can never collide with an actual account.
-- ============================================================================

alter table public.admin_users
  add column email text unique;

create index idx_admin_users_email on public.admin_users (email) where email is not null;

-- Reuses admin_password_hash (already bcrypt via pgcrypto) as the
-- password for this login path too - one hash column, two ways in.
create or replace function public.verify_admin_email_password(p_email text, p_password text)
returns public.admin_users
language plpgsql
security definer
set search_path = public
stable
as $$
declare
  v_admin public.admin_users;
begin
  select * into v_admin
  from public.admin_users
  where lower(email) = lower(p_email)
    and is_active = true
    and admin_password_hash is not null
    and admin_password_hash = extensions.crypt(p_password, admin_password_hash);

  return v_admin; -- null row if no match; caller checks v_admin.id is null
end;
$$;

revoke all on function public.verify_admin_email_password(text, text) from public;
grant execute on function public.verify_admin_email_password(text, text) to service_role;

-- Lets admin-team (invite flow, and later a "change password" action) set
-- an admin's password hash without the plaintext ever touching a SQL
-- string built in application code - crypt()/gen_salt() run entirely
-- inside this security definer function.
create or replace function public.admin_set_password(p_admin_id uuid, p_password text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_password is null or length(p_password) < 8 then
    raise exception 'Password must be at least 8 characters.';
  end if;

  update public.admin_users
  set admin_password_hash = extensions.crypt(p_password, extensions.gen_salt('bf'))
  where id = p_admin_id;

  if not found then
    raise exception 'Admin user % not found.', p_admin_id;
  end if;
end;
$$;

revoke all on function public.admin_set_password(uuid, text) from public;
grant execute on function public.admin_set_password(uuid, text) to service_role;

-- ----------------------------------------------------------------------------
-- Seed one test Super Admin so there's something to log in with right away.
-- ⚠️ TEST CREDENTIALS - rotate/remove before going to production.
--    email:    admin@paxi.test
--    password: PaxiTest123!
-- ----------------------------------------------------------------------------
do $$
declare
  v_user_id uuid;
  v_super_admin_role_id uuid;
begin
  select id into v_super_admin_role_id from public.admin_roles where name = 'Super Admin' limit 1;
  if v_super_admin_role_id is null then
    raise notice 'Super Admin role not found - skipping test admin seed.';
    return;
  end if;

  if exists (select 1 from public.admin_users where email = 'admin@paxi.test') then
    return; -- already seeded, don't duplicate on re-run
  end if;

  insert into public.users (telegram_id, telegram_username, first_name)
  values (-1000000001, 'paxi_test_admin', 'Test Admin')
  returning id into v_user_id;

  insert into public.admin_users (user_id, role_id, email, admin_password_hash, is_active)
  values (
    v_user_id,
    v_super_admin_role_id,
    'admin@paxi.test',
    extensions.crypt('PaxiTest123!', extensions.gen_salt('bf')),
    true
  );
end $$;
