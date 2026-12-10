-- PAXI - Secure admin password verification.
--
-- admin_users.admin_password_hash must be set with pgcrypto's bcrypt:
--   update public.admin_users
--   set admin_password_hash = extensions.crypt('the-real-password', extensions.gen_salt('bf'))
--   where id = '<admin-user-id>';
--
-- This function is SECURITY DEFINER so the admin-auth Edge Function (using
-- the service role) can verify a password without ever pulling the hash
-- itself back to application code. It replaces the hardcoded
-- `password === 'paxiadmin'` placeholder that previously lived in
-- supabase/functions/admin-auth/index.ts.
create or replace function public.verify_admin_password(p_admin_id uuid, p_password text)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select admin_password_hash is not null
    and admin_password_hash = extensions.crypt(p_password, admin_password_hash)
  from public.admin_users
  where id = p_admin_id;
$$;

revoke all on function public.verify_admin_password(uuid, text) from public;
