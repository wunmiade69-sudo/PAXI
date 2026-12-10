-- PAXI Telegram Mini App: BSC custom-token storage and enforceable Free-tier quota.
-- The daily Free allowance has two independent ceilings: per player and global.
-- Active VIP members are excluded from both Free counters.

begin;

create table if not exists public.wallet_custom_token_quota_config (
  singleton_id smallint primary key default 1 check (singleton_id = 1),
  free_per_user_daily_limit integer not null default 10 check (free_per_user_daily_limit between 0 and 1000),
  free_global_daily_limit integer not null default 2000 check (free_global_daily_limit between 0 and 1000000),
  updated_at timestamptz not null default now()
);

insert into public.wallet_custom_token_quota_config(singleton_id, free_per_user_daily_limit, free_global_daily_limit)
values (1, 10, 2000)
on conflict (singleton_id) do nothing;

create table if not exists public.wallet_custom_token_quota_usage (
  id bigint generated always as identity primary key,
  usage_date date not null,
  scope text not null check (scope in ('global', 'user')),
  user_id uuid references public.users(id) on delete cascade,
  request_count integer not null default 0 check (request_count >= 0),
  updated_at timestamptz not null default now(),
  constraint wallet_custom_token_quota_scope_user_check
    check ((scope = 'global' and user_id is null) or (scope = 'user' and user_id is not null))
);
create unique index if not exists wallet_custom_token_quota_usage_global_uq
  on public.wallet_custom_token_quota_usage(usage_date, scope) where user_id is null;
create unique index if not exists wallet_custom_token_quota_usage_user_uq
  on public.wallet_custom_token_quota_usage(usage_date, scope, user_id) where user_id is not null;

create table if not exists public.user_wallet_custom_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  chain_id integer not null default 56 check (chain_id = 56),
  token_address text not null check (token_address ~ '^0x[0-9a-f]{40}$'),
  token_name text not null check (char_length(token_name) between 1 and 64),
  token_symbol text not null check (char_length(token_symbol) between 1 and 16),
  token_decimals integer not null check (token_decimals between 0 and 36),
  created_at timestamptz not null default now(),
  unique(user_id, chain_id, token_address)
);
create index if not exists user_wallet_custom_tokens_user_created_idx
  on public.user_wallet_custom_tokens(user_id, created_at desc);

alter table public.wallet_custom_token_quota_config enable row level security;
alter table public.wallet_custom_token_quota_usage enable row level security;
alter table public.user_wallet_custom_tokens enable row level security;

revoke all on public.wallet_custom_token_quota_config from public, anon, authenticated;
revoke all on public.wallet_custom_token_quota_usage from public, anon, authenticated;
revoke all on public.user_wallet_custom_tokens from public, anon, authenticated;
grant all on public.wallet_custom_token_quota_config to service_role;
grant all on public.wallet_custom_token_quota_usage to service_role;
grant all on public.user_wallet_custom_tokens to service_role;
grant usage, select on sequence public.wallet_custom_token_quota_usage_id_seq to service_role;

create or replace function public.wallet_custom_token_quota_status(p_user_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_day date := (now() at time zone 'UTC')::date;
  v_reset timestamptz := (((now() at time zone 'UTC')::date + 1)::timestamp at time zone 'UTC');
  v_user_used integer := 0;
  v_global_used integer := 0;
  v_user_limit integer := 10;
  v_global_limit integer := 2000;
  v_vip boolean := false;
begin
  if not exists (select 1 from public.users u where u.id = p_user_id and coalesce(u.is_banned, false) = false) then
    raise exception 'wallet_user_invalid';
  end if;

  select exists (
    select 1 from public.vip_memberships vm
    join public.vip_tiers vt on vt.id = vm.vip_tier_id
    where vm.user_id = p_user_id and vm.is_active = true and vt.is_active = true
      and (vm.expires_at is null or vm.expires_at > now())
  ) into v_vip;

  select c.free_per_user_daily_limit, c.free_global_daily_limit
    into v_user_limit, v_global_limit
  from public.wallet_custom_token_quota_config c where c.singleton_id = 1;

  v_user_used := coalesce((
    select u.request_count from public.wallet_custom_token_quota_usage u
    where u.usage_date = v_day and u.scope = 'user' and u.user_id = p_user_id
  ), 0);
  v_global_used := coalesce((
    select u.request_count from public.wallet_custom_token_quota_usage u
    where u.usage_date = v_day and u.scope = 'global' and u.user_id is null
  ), 0);

  if v_vip then
    return jsonb_build_object(
      'tier', 'vip', 'allowed', true, 'usedToday', 0,
      'perUserDailyLimit', null, 'remainingToday', null,
      'globalUsedToday', null, 'globalDailyLimit', null,
      'globalRemainingToday', null, 'resetsAt', v_reset
    );
  end if;

  return jsonb_build_object(
    'tier', 'free', 'allowed', v_user_used < v_user_limit and v_global_used < v_global_limit,
    'usedToday', v_user_used, 'perUserDailyLimit', v_user_limit,
    'remainingToday', greatest(0, v_user_limit - v_user_used),
    'globalUsedToday', v_global_used, 'globalDailyLimit', v_global_limit,
    'globalRemainingToday', greatest(0, v_global_limit - v_global_used),
    'resetsAt', v_reset
  );
end;
$$;

create or replace function public.register_wallet_custom_token(
  p_user_id uuid,
  p_chain_id integer,
  p_token_address text,
  p_token_name text,
  p_token_symbol text,
  p_token_decimals integer
)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_day date := (now() at time zone 'UTC')::date;
  v_user_limit integer := 10;
  v_global_limit integer := 2000;
  v_user_used integer := 0;
  v_global_used integer := 0;
  v_vip boolean := false;
  v_existing public.user_wallet_custom_tokens;
  v_created public.user_wallet_custom_tokens;
  v_quota jsonb;
begin
  if p_user_id is null or p_chain_id is distinct from 56
     or p_token_address is null or p_token_address !~ '^0x[0-9a-f]{40}$'
     or p_token_name is null or char_length(p_token_name) not between 1 and 64
     or p_token_symbol is null or char_length(p_token_symbol) not between 1 and 16
     or p_token_decimals is null or p_token_decimals not between 0 and 36 then
    raise exception 'wallet_custom_token_invalid';
  end if;
  if not exists (select 1 from public.users u where u.id = p_user_id and coalesce(u.is_banned, false) = false) then
    raise exception 'wallet_user_invalid';
  end if;

  -- Serialize all Free-tier registrations for this UTC day before reading/updating counters.
  perform pg_advisory_xact_lock(hashtextextended('paxi-wallet-custom-token:' || v_day::text, 0));

  select * into v_existing from public.user_wallet_custom_tokens t
  where t.user_id = p_user_id and t.chain_id = p_chain_id and t.token_address = lower(p_token_address);
  if found then
    v_quota := public.wallet_custom_token_quota_status(p_user_id);
    return jsonb_build_object(
      'allowed', true, 'alreadyAdded', true,
      'token', jsonb_build_object('id', v_existing.id, 'chainId', v_existing.chain_id,
        'address', v_existing.token_address, 'name', v_existing.token_name,
        'symbol', v_existing.token_symbol, 'decimals', v_existing.token_decimals,
        'addedAt', v_existing.created_at),
      'quota', v_quota
    );
  end if;

  select exists (
    select 1 from public.vip_memberships vm
    join public.vip_tiers vt on vt.id = vm.vip_tier_id
    where vm.user_id = p_user_id and vm.is_active = true and vt.is_active = true
      and (vm.expires_at is null or vm.expires_at > now())
  ) into v_vip;

  if not v_vip then
    select c.free_per_user_daily_limit, c.free_global_daily_limit
      into v_user_limit, v_global_limit
    from public.wallet_custom_token_quota_config c where c.singleton_id = 1;

    v_user_used := coalesce((
      select u.request_count from public.wallet_custom_token_quota_usage u
      where u.usage_date = v_day and u.scope = 'user' and u.user_id = p_user_id
    ), 0);
    v_global_used := coalesce((
      select u.request_count from public.wallet_custom_token_quota_usage u
      where u.usage_date = v_day and u.scope = 'global' and u.user_id is null
    ), 0);

    if v_user_used >= v_user_limit or v_global_used >= v_global_limit then
      v_quota := public.wallet_custom_token_quota_status(p_user_id);
      return jsonb_build_object('allowed', false, 'alreadyAdded', false, 'quota', v_quota);
    end if;

    insert into public.wallet_custom_token_quota_usage(usage_date, scope, user_id, request_count)
    values (v_day, 'user', p_user_id, 1)
    on conflict (usage_date, scope, user_id) where user_id is not null
    do update set request_count = public.wallet_custom_token_quota_usage.request_count + 1, updated_at = now();

    insert into public.wallet_custom_token_quota_usage(usage_date, scope, user_id, request_count)
    values (v_day, 'global', null, 1)
    on conflict (usage_date, scope) where user_id is null
    do update set request_count = public.wallet_custom_token_quota_usage.request_count + 1, updated_at = now();
  end if;

  insert into public.user_wallet_custom_tokens(user_id, chain_id, token_address, token_name, token_symbol, token_decimals)
  values (p_user_id, p_chain_id, lower(p_token_address), p_token_name, p_token_symbol, p_token_decimals)
  returning * into v_created;

  v_quota := public.wallet_custom_token_quota_status(p_user_id);
  return jsonb_build_object(
    'allowed', true, 'alreadyAdded', false,
    'token', jsonb_build_object('id', v_created.id, 'chainId', v_created.chain_id,
      'address', v_created.token_address, 'name', v_created.token_name,
      'symbol', v_created.token_symbol, 'decimals', v_created.token_decimals,
      'addedAt', v_created.created_at),
    'quota', v_quota
  );
end;
$$;

revoke all on function public.wallet_custom_token_quota_status(uuid) from public, anon, authenticated;
revoke all on function public.register_wallet_custom_token(uuid, integer, text, text, text, integer) from public, anon, authenticated;
grant execute on function public.wallet_custom_token_quota_status(uuid) to service_role;
grant execute on function public.register_wallet_custom_token(uuid, integer, text, text, text, integer) to service_role;

commit;
