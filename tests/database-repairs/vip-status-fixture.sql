-- Synthetic, disposable PostgreSQL fixture. Never run against an existing DB.
create role anon;
create role authenticated;
create role service_role;

create function public.current_user_id() returns uuid language sql stable as $$
  select nullif(current_setting('paxi.test_user_id', true), '')::uuid;
$$;

create table public.vip_tiers (
  id uuid primary key,
  code text not null,
  name text not null,
  mining_multiplier numeric not null,
  xp_multiplier numeric not null
);
create table public.vip_memberships (
  id integer primary key,
  user_id uuid not null,
  vip_tier_id uuid references public.vip_tiers(id),
  is_active boolean not null,
  started_at timestamptz not null,
  expires_at timestamptz
);

insert into public.vip_tiers values
  ('00000000-0000-4000-8000-000000000001', 'TEST', 'Synthetic tier', 2, 3);

insert into public.vip_memberships values
  (1, '00000000-0000-4000-8000-00000000000a', '00000000-0000-4000-8000-000000000001', true, now()-interval '60 days', now()-interval '1 second'),
  (2, '00000000-0000-4000-8000-00000000000a', '00000000-0000-4000-8000-000000000001', true, now()-interval '2 days', now()+interval '1 day'),
  (3, '00000000-0000-4000-8000-00000000000b', '00000000-0000-4000-8000-000000000001', true, now()-interval '60 days', now()-interval '1 day'),
  (4, '00000000-0000-4000-8000-00000000000c', '00000000-0000-4000-8000-000000000001', true, now()-interval '60 days', null),
  (5, '00000000-0000-4000-8000-00000000000d', '00000000-0000-4000-8000-000000000001', true, now()-interval '60 days', now()-interval '1 day');

select set_config('paxi.test_user_id', '00000000-0000-4000-8000-00000000000a', false);
