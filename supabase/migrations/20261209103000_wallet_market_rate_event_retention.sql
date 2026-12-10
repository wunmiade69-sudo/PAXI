create table if not exists public.wallet_market_rate_maintenance (
  id integer primary key check (id = 1),
  last_pruned_at timestamptz
);
insert into public.wallet_market_rate_maintenance (id, last_pruned_at)
values (1, null)
on conflict (id) do nothing;
alter table public.wallet_market_rate_maintenance enable row level security;
revoke all on public.wallet_market_rate_maintenance from public, anon, authenticated;
grant select, insert, update, delete on public.wallet_market_rate_maintenance to service_role;

create or replace function public.consume_wallet_market_rate_limit(p_user_id uuid, p_event_type text)
returns jsonb language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  v_now timestamptz := clock_timestamp();
  v_user_min integer; v_user_day integer; v_global_min integer; v_global_hour integer; v_global_day integer;
  v_user_min_limit integer; v_user_day_limit integer; v_global_min_limit integer; v_global_hour_limit integer; v_global_day_limit integer;
  v_retry integer := 60; v_should_prune boolean := false;
begin
  if p_user_id is null or p_event_type is null or p_event_type not in ('request','price','logo','balances','metadata') then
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
  perform pg_advisory_xact_lock(hashtextextended('wallet-market-rate-gc', 0));
  update public.wallet_market_rate_maintenance
     set last_pruned_at=v_now
   where id=1 and (last_pruned_at is null or last_pruned_at < v_now - interval '30 minutes')
   returning true into v_should_prune;
  if coalesce(v_should_prune,false) then
    delete from public.wallet_market_request_events
     where id in (select id from public.wallet_market_request_events where created_at < v_now - interval '2 days' order by id limit 10000);
  end if;
  select count(*) filter (where created_at > v_now - interval '1 minute'), count(*) filter (where created_at > v_now - interval '24 hours')
    into v_user_min, v_user_day from public.wallet_market_request_events
   where user_id=p_user_id and event_type=p_event_type and created_at > v_now - interval '24 hours';
  select count(*) filter (where created_at > v_now - interval '1 minute'), count(*) filter (where created_at > v_now - interval '1 hour'), count(*)
    into v_global_min, v_global_hour, v_global_day from public.wallet_market_request_events
   where event_type=p_event_type and created_at > v_now - interval '24 hours';
  if v_user_min >= v_user_min_limit or v_global_min >= v_global_min_limit or v_global_hour >= v_global_hour_limit
     or v_user_day >= v_user_day_limit or v_global_day >= v_global_day_limit then
    if v_user_day >= v_user_day_limit or v_global_day >= v_global_day_limit then v_retry:=86400;
    elsif v_global_hour >= v_global_hour_limit then v_retry:=3600;
    else v_retry:=60; end if;
    return jsonb_build_object('allowed',false,'retryAfterSeconds',v_retry,'eventType',p_event_type);
  end if;
  insert into public.wallet_market_request_events(user_id,event_type,created_at) values(p_user_id,p_event_type,v_now);
  return jsonb_build_object('allowed',true,'retryAfterSeconds',0,'eventType',p_event_type);
end; $$;
revoke all on function public.consume_wallet_market_rate_limit(uuid,text) from public, anon, authenticated;
grant execute on function public.consume_wallet_market_rate_limit(uuid,text) to service_role;
