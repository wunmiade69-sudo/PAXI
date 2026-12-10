-- Shared, server-owned market/logo cache and wallet balance cache.
create table if not exists public.wallet_market_asset_cache (
  chain_id integer not null,
  token_address text not null,
  token_name text,
  token_symbol text,
  token_decimals integer,
  logo_public_url text,
  logo_storage_path text,
  logo_source text,
  logo_checked_at timestamptz,
  price_usd numeric(38,18),
  price_change_24h numeric(18,8),
  liquidity_usd numeric(38,8),
  volume_24h_usd numeric(38,8),
  market_cap_usd numeric(38,8),
  fdv_usd numeric(38,8),
  pair_address text,
  dex_id text,
  price_status text not null default 'unavailable' check (price_status in ('available','low_liquidity','no_market_data','unavailable')),
  price_source text,
  price_updated_at timestamptz,
  metadata_updated_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (chain_id, token_address),
  check (token_address = lower(token_address)),
  check (token_decimals is null or (token_decimals >= 0 and token_decimals <= 36))
);
create index if not exists wallet_market_asset_cache_price_updated_idx
  on public.wallet_market_asset_cache (price_updated_at desc);

create table if not exists public.wallet_market_request_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.users(id) on delete cascade,
  event_type text not null check (event_type in ('request','price','logo','balances','metadata')),
  created_at timestamptz not null default now()
);
create index if not exists wallet_market_request_events_user_type_created_idx
  on public.wallet_market_request_events (user_id, event_type, created_at desc);
create index if not exists wallet_market_request_events_type_created_idx
  on public.wallet_market_request_events (event_type, created_at desc);

create table if not exists public.wallet_onchain_balance_cache (
  user_id uuid not null references public.users(id) on delete cascade,
  wallet_address text not null,
  token_address text not null,
  token_name text not null,
  token_symbol text not null,
  token_decimals integer not null check (token_decimals >= 0 and token_decimals <= 36),
  raw_balance numeric(78,0) not null,
  block_number bigint not null,
  fetched_at timestamptz not null default now(),
  primary key (user_id, wallet_address, token_address),
  check (wallet_address = lower(wallet_address)),
  check (token_address = lower(token_address))
);
create index if not exists wallet_onchain_balance_cache_fetched_idx
  on public.wallet_onchain_balance_cache (user_id, wallet_address, fetched_at desc);

alter table public.wallet_market_asset_cache enable row level security;
alter table public.wallet_market_request_events enable row level security;
alter table public.wallet_onchain_balance_cache enable row level security;
revoke all on public.wallet_market_asset_cache from public, anon, authenticated;
revoke all on public.wallet_market_request_events from public, anon, authenticated;
revoke all on public.wallet_onchain_balance_cache from public, anon, authenticated;
grant select, insert, update, delete on public.wallet_market_asset_cache to service_role;
grant select, insert, update, delete on public.wallet_market_request_events to service_role;
grant select, insert, update, delete on public.wallet_onchain_balance_cache to service_role;
grant usage, select on sequence public.wallet_market_request_events_id_seq to service_role;

create or replace function public.consume_wallet_market_rate_limit(
  p_user_id uuid,
  p_event_type text
) returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_now timestamptz := clock_timestamp();
  v_user_min integer;
  v_user_day integer;
  v_global_min integer;
  v_global_hour integer;
  v_global_day integer;
  v_user_min_limit integer;
  v_user_day_limit integer;
  v_global_min_limit integer;
  v_global_hour_limit integer;
  v_global_day_limit integer;
  v_retry integer := 60;
begin
  if p_user_id is null or p_event_type not in ('request','price','logo','balances','metadata') then
    raise exception 'Invalid wallet market rate-limit request';
  end if;

  case p_event_type
    when 'request' then v_user_min_limit:=30; v_user_day_limit:=400; v_global_min_limit:=120; v_global_hour_limit:=6000; v_global_day_limit:=40000;
    when 'price' then v_user_min_limit:=4; v_user_day_limit:=80; v_global_min_limit:=10; v_global_hour_limit:=300; v_global_day_limit:=2500;
    when 'logo' then v_user_min_limit:=5; v_user_day_limit:=40; v_global_min_limit:=15; v_global_hour_limit:=300; v_global_day_limit:=3000;
    when 'balances' then v_user_min_limit:=8; v_user_day_limit:=120; v_global_min_limit:=40; v_global_hour_limit:=1200; v_global_day_limit:=3000;
    when 'metadata' then v_user_min_limit:=5; v_user_day_limit:=30; v_global_min_limit:=30; v_global_hour_limit:=600; v_global_day_limit:=2000;
  end case;

  perform pg_advisory_xact_lock(hashtextextended('wallet-market-user:'||p_user_id::text||':'||p_event_type, 0));
  perform pg_advisory_xact_lock(hashtextextended('wallet-market-global:'||p_event_type, 0));

  select count(*) filter (where created_at > v_now - interval '1 minute'),
         count(*) filter (where created_at > v_now - interval '24 hours')
    into v_user_min, v_user_day
    from public.wallet_market_request_events
   where user_id=p_user_id and event_type=p_event_type
     and created_at > v_now - interval '24 hours';

  select count(*) filter (where created_at > v_now - interval '1 minute'),
         count(*) filter (where created_at > v_now - interval '1 hour'),
         count(*)
    into v_global_min, v_global_hour, v_global_day
    from public.wallet_market_request_events
   where event_type=p_event_type and created_at > v_now - interval '24 hours';

  if v_user_min >= v_user_min_limit or v_global_min >= v_global_min_limit
     or v_global_hour >= v_global_hour_limit or v_user_day >= v_user_day_limit
     or v_global_day >= v_global_day_limit then
    if v_user_day >= v_user_day_limit or v_global_day >= v_global_day_limit then v_retry:=86400;
    elsif v_global_hour >= v_global_hour_limit then v_retry:=3600;
    else v_retry:=60;
    end if;
    return jsonb_build_object('allowed',false,'retryAfterSeconds',v_retry,'eventType',p_event_type);
  end if;

  insert into public.wallet_market_request_events(user_id,event_type,created_at)
  values(p_user_id,p_event_type,v_now);
  return jsonb_build_object('allowed',true,'retryAfterSeconds',0,'eventType',p_event_type);
end;
$$;
revoke all on function public.consume_wallet_market_rate_limit(uuid,text) from public, anon, authenticated;
grant execute on function public.consume_wallet_market_rate_limit(uuid,text) to service_role;

-- Public read-only delivery: only server/service_role may write logo objects.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('paxi-wallet-token-logos','paxi-wallet-token-logos',true,524288,array['image/png','image/jpeg','image/webp'])
on conflict (id) do update set public=true, file_size_limit=524288, allowed_mime_types=array['image/png','image/jpeg','image/webp'];
