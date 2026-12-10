-- Synthetic schemas only. Runner creates an isolated socket-only cluster.
create role anon;
create role authenticated;
create role service_role bypassrls;
alter default privileges in schema public grant all on tables to service_role;
create function public.current_user_id() returns uuid language sql stable as $$select nullif(current_setting('paxi.test_user_id',true),'')::uuid$$;
create function public.test_uuid(n integer) returns uuid language sql immutable as $$select ('00000000-0000-4000-8000-' || lpad(to_hex(n),12,'0'))::uuid$$;
create table public.users(id uuid primary key);
create table public.admin_roles(id uuid primary key, name text, permissions jsonb);
create table public.admin_users(id uuid primary key,role_id uuid references public.admin_roles(id),is_active boolean);
create table public.audit_logs(id uuid primary key default gen_random_uuid(),actor_type text,actor_id uuid,action text,entity_type text,entity_id uuid,after_data jsonb);
create table public.reward_config(id uuid primary key default gen_random_uuid(),code text,amount numeric,is_active boolean);
create table public.reward_pools(id uuid primary key default gen_random_uuid(),name text,currency text,is_active boolean);
create table public.checkin_config(id uuid primary key default gen_random_uuid(),day_number integer,is_active boolean,xp_amount numeric);
create table public.user_checkins(id uuid primary key default gen_random_uuid(),user_id uuid references public.users(id),checkin_date date,streak_count integer,reward_config_id uuid,unique(user_id,checkin_date));
create table public.idempotency_keys(id uuid primary key default gen_random_uuid(),scope text,key text,user_id uuid,result jsonb,unique(scope,key));
create table public.reward_claims(id uuid primary key default gen_random_uuid(),user_id uuid,reward_config_id uuid,reward_pool_id uuid,reference_type text,reference_id uuid,idempotency_key text);
create table public.ad_providers(id uuid primary key default gen_random_uuid(),name text,is_active boolean);
create table public.ad_configs(id uuid primary key default gen_random_uuid(),ad_provider_id uuid references public.ad_providers(id),ad_type text,is_active boolean,reward_config_id uuid,reward_pool_id uuid,daily_limit integer default 0,cooldown_seconds integer default 0);
create table public.user_ad_events(id uuid primary key default gen_random_uuid(),user_id uuid,ad_config_id uuid,event_type text,reward_granted numeric,reward_currency text,created_at timestamptz default clock_timestamp());
create table public.monetag_reward_sessions(id uuid primary key default gen_random_uuid(),tracking_id uuid unique,user_id uuid,zone_id text,request_var text,status text default 'pending',reward_amount numeric,reward_currency text,expires_at timestamptz,reward_event_id uuid,completed_at timestamptz,provider_event jsonb,created_at timestamptz default clock_timestamp(),updated_at timestamptz default clock_timestamp());
-- Economical side effects are stand-ins: record exact calls so recovery itself
-- can be proven non-crediting, and check-in's unchanged call path can execute.
create table public.test_economics(kind text,user_id uuid,amount numeric,reference_id uuid,key text);
create function public.test_audit_failure() returns trigger language plpgsql as $$
begin
  if current_setting('paxi.test_fail_audit',true)='on' and new.action='checkins.ad_streak_recovery' then raise exception 'synthetic_audit_failure'; end if;
  return new;
end$$;
create trigger test_audit_failure before insert on public.audit_logs for each row execute function public.test_audit_failure();
create function public.claim_idempotency_key(s text,k text,u uuid) returns uuid language sql as $$insert into public.idempotency_keys(scope,key,user_id) values(s,k,u) on conflict do nothing returning id$$;
create function public.get_idempotent_result(s text,k text) returns jsonb language sql as $$select result from public.idempotency_keys where scope=s and key=k$$;
create function public.reward_pool_deduct(p uuid,a numeric,t text,r uuid,x uuid,k text) returns void language sql as $$insert into public.test_economics values('pool',null,a,r,k)$$;
create function public.wallet_adjust_balance(u uuid,c text,d text,a numeric,t text,r uuid,m text,k text) returns void language sql as $$insert into public.test_economics values('wallet',u,a,r,k)$$;
create function public.get_active_booster_multiplier(u uuid,t text) returns numeric language sql as $$select 1::numeric$$;
create function public.credit_xp(u uuid,a numeric,t text,r uuid,k text) returns void language sql as $$insert into public.test_economics values('xp',u,a,r,k)$$;
create function public.report_task_event(u uuid,t text,a integer) returns void language sql as $$insert into public.test_economics values('task',u,a,null,t)$$;
create function public.report_achievement_event(u uuid,t text,a integer,m text) returns void language sql as $$insert into public.test_economics values('achievement',u,a,null,t)$$;
create function public.grant_reward(u uuid,c uuid,p uuid,t text,r uuid,k text) returns public.reward_claims language plpgsql as $$
declare claim public.reward_claims;
begin
  insert into public.test_economics values('normal_ad_grant',u,100,r,k);
  insert into public.reward_claims(user_id,reward_config_id,reward_pool_id,reference_type,reference_id,idempotency_key) values(u,c,p,t,r,k) returning * into claim;
  return claim;
end$$;
insert into public.reward_config(code,amount,is_active) values('checkin_progressive_points_dynamic',10,true);
insert into public.reward_pools(name,currency,is_active) values('Daily Check-in Points Pool','points',true);
insert into public.checkin_config(day_number,is_active,xp_amount) values(1,true,5);
insert into public.ad_providers(name,is_active) values('Monetag',true);
insert into public.ad_configs(ad_provider_id,ad_type,is_active,reward_config_id,reward_pool_id) select ap.id,'rewarded_video',true,rc.id,rp.id from public.ad_providers ap cross join public.reward_config rc cross join public.reward_pools rp;
insert into public.users select public.test_uuid(n) from generate_series(1,40) n;
insert into public.user_checkins(user_id,checkin_date,streak_count) select id,(clock_timestamp() at time zone 'UTC')::date-3,8 from public.users;
grant usage on schema public to service_role;
grant execute on all functions in schema public to service_role;

create function public.test_assert(ok boolean,message text) returns void language plpgsql as $$begin if ok is distinct from true then raise exception 'ASSERTION: %',message; end if; end$$;
create function public.test_reject(statement text,pattern text) returns void language plpgsql as $$
begin
  begin execute statement;
  exception when others then
    if sqlerrm not like '%'||pattern||'%' then raise exception 'Wrong rejection: % expected %',sqlerrm,pattern; end if;
    return;
  end;
  raise exception 'Expected rejection: %',pattern;
end$$;

-- Exercise the actual provider router with synthetic authenticated events.
-- There is no fabricated provider transaction ID; ymid is the per-show key.
create function public.test_callback(d uuid,reward text default 'valued',event text default 'impression',placement text default 'paxi_streak_recovery',subzone text default '11102556',enabled boolean default true) returns jsonb language plpgsql as $$
begin
  return public.process_monetag_postback(d,'11102556',event,reward,jsonb_build_object('ymid',d,'request_var',placement,'sub_zone_id',subzone),enabled);
end
$$;

-- Execute the real recovery API and provider router for three distinct ads.
create function public.test_prepare(u uuid,k uuid) returns uuid language plpgsql as $$
declare a uuid; d uuid; verified integer;
begin
  a:=(public.streak_recovery_action(u,'start',null,k)->>'attemptId')::uuid;
  select count(*) into verified from public.streak_recovery_ads where attempt_id=a and status='verified';
  for n in verified+1..3 loop
    d:=(public.streak_recovery_action(u,'start_ad',a,gen_random_uuid())->'ad'->>'trackingId')::uuid;
    perform public.test_callback(d);
  end loop;
  return a;
end$$;
