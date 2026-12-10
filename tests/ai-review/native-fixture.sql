-- Synthetic fixture ONLY. Loaded exclusively into the runner's NEW local cluster.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create role quota_unexpected nologin;
create role quota_inheritor nologin inherit;
grant quota_unexpected to quota_inheritor;

create table public.admin_users (id uuid primary key);
insert into public.admin_users
select ('00000000-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid
from generate_series(1,12) n;

-- Deliberately contaminated installer defaults. The exact repair must remove
-- these grants on its NEW objects, without changing defaults globally.
alter default privileges grant execute on functions to quota_unexpected with grant option;
alter default privileges grant select on tables to quota_unexpected with grant option;
alter default privileges grant usage on schemas to quota_unexpected with grant option;

create function public.test_assert(ok boolean, label text) returns void
language plpgsql as $$
begin
  if ok is distinct from true then raise exception 'Fixture assertion failed: %', label; end if;
end;
$$;
