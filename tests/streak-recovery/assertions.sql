set role service_role;
set timezone='Pacific/Auckland';
select public.test_assert(not has_function_privilege('anon','public.streak_recovery_action(uuid,text,uuid,uuid)','execute'),'anon RPC denied');
select public.test_assert(not has_function_privilege('authenticated','public.qualify_streak_recovery_ad(uuid,text,text,text,text,text)','execute'),'authenticated qualifier denied');
select public.test_assert(not has_function_privilege('authenticated','public.process_monetag_postback(uuid,text,text,text,jsonb,boolean)','execute'),'authenticated router denied');
select public.test_assert(not has_table_privilege('authenticated','public.streak_recovery_ads','insert'),'browser cannot forge evidence');
select public.test_assert(not has_table_privilege('anon','public.streak_recovery_attempts','select'),'anon cannot read attempts');
select public.test_assert((select bool_and(relrowsecurity) from pg_class where oid in ('public.streak_recovery_ads'::regclass,'public.streak_recovery_attempts'::regclass,'public.streak_recovery_restores'::regclass)),'RLS enabled');
select public.test_assert((select definition=pg_get_functiondef('public.complete_monetag_reward_session(uuid,text,text,text,jsonb)'::regprocedure) from public.test_original_functions where name='normal_ad'),'ordinary paid-ad function untouched byte-for-byte');
select public.test_assert((select position('  select max(day_number)' in definition)>0
  and position('  select max(day_number)' in pg_get_functiondef('public.perform_checkin(uuid,text)'::regprocedure))>0
  and substring(definition from position('  select max(day_number)' in definition))=substring(pg_get_functiondef('public.perform_checkin(uuid,text)'::regprocedure) from position('  select max(day_number)' in pg_get_functiondef('public.perform_checkin(uuid,text)'::regprocedure))) from public.test_original_functions where name='checkin'),'check-in reward/pool/booster/XP/task tail unchanged with nonempty anchors');
select public.test_assert(position('v_restore public.admin_streak_restores;' in pg_get_functiondef('public.perform_checkin(uuid,text)'::regprocedure))>0,'typed restore descriptor retained for ordinary consecutive check-in');

do $$declare u uuid:=public.test_uuid(1); a uuid; d uuid; k uuid:=gen_random_uuid(); launch uuid:=gen_random_uuid(); r jsonb;
begin
  a:=(public.streak_recovery_action(u,'start',null,k)->>'attemptId')::uuid;
  perform public.test_assert((public.streak_recovery_action(u,'start',null,k)->>'attemptId')::uuid=a,'start idempotent');
  perform public.test_reject(format('select public.streak_recovery_action(%L,%L,null,%L)',u,'start',gen_random_uuid()),'attempt_in_progress');
  perform public.test_reject(format('select public.streak_recovery_action(%L,%L,%L)',u,'complete',a),'exactly_three_verified_ads_required');
  d:=(public.streak_recovery_action(u,'start_ad',a,launch)->'ad'->>'trackingId')::uuid;
  r:=public.streak_recovery_action(u,'status',a);
  perform public.test_assert(r->>'pendingAd'='true' and r->>'adStatus'='pending' and r->'ad'='null'::jsonb,'status survives refresh without relaunching');
  perform public.test_assert(r->>'monthlyRemaining'='4' and r->>'month'=to_char(clock_timestamp() at time zone 'UTC','YYYY-MM') and (r->>'monthlyResetsAt')::timestamptz=(date_trunc('month',clock_timestamp() at time zone 'UTC')+interval '1 month') at time zone 'UTC','UTC quota metadata');
  perform public.test_assert(r->>'reason'='pending_verification','pending reason');
  perform public.test_assert((select expires_at<=created_at+interval '30 minutes' and expires_at<=(date_trunc('day',created_at at time zone 'UTC')+interval '1 day') at time zone 'UTC' from public.streak_recovery_attempts where id=a),'attempt bounded at 30 minutes and UTC midnight');
  perform public.test_assert((select x.expires_at<=x.created_at+interval '5 minutes' and x.expires_at<=y.expires_at from public.streak_recovery_ads x join public.streak_recovery_attempts y on y.id=x.attempt_id where x.id=d),'ad expires within five minutes and before attempt expiry');
  perform public.test_assert((public.streak_recovery_action(u,'start_ad',a,launch)->'ad'->>'trackingId')::uuid=d,'launch idempotent');
  perform public.test_reject(format('select public.streak_recovery_action(%L,%L,%L,%L)',u,'start_ad',a,gen_random_uuid()),'ad_in_progress');
  perform public.test_reject(format('select public.streak_recovery_action(%L,%L,%L)',public.test_uuid(2),'status',a),'attempt_not_found');
  perform public.test_reject(format('select public.streak_recovery_action(%L,%L,%L)',public.test_uuid(2),'complete',a),'attempt_not_found');
  perform public.test_reject(format('select public.streak_recovery_action(%L,%L,%L,%L)',public.test_uuid(2),'start_ad',a,gen_random_uuid()),'attempt_not_found');
  perform public.test_assert(public.qualify_streak_recovery_ad(d,'wrong','11102556','paxi_streak_recovery','impression','valued')->>'status'='ignored','wrong main zone ignored');
  perform public.test_assert(public.test_callback(d,'valued','click')->>'status'='ignored','click not another rewarded show');
  perform public.test_assert(public.test_callback(d,'valued','impression','auto')->>'status'='ignored','automatic placement rejected');
  perform public.test_assert(public.test_callback(d,'valued','impression','paxi_watch_ad')->>'status'='ignored','ordinary placement rejected');
  perform public.test_assert(public.test_callback(d,'valued','impression','11102556_paxi_streak_recovery')->>'status'='ignored','popup placement rejected');
  perform public.test_assert(public.test_callback(d,'valued','impression',null)->>'status'='ignored','missing placement rejected');
  perform public.test_assert(public.test_callback(d,'valued','impression','paxi_streak_recovery','popup-zone')->>'status'='ignored','wrong subzone rejected');
  perform public.test_assert(public.test_callback(d,'valued','impression','paxi_streak_recovery',null)->>'status'='ignored','missing subzone rejected');
  perform public.test_assert(public.test_callback(d,null)->>'status'='ignored','missing reward qualification rejected');
  perform public.test_assert(public.test_callback(d,'valued','impression','paxi_streak_recovery','11102556',false)->>'reason'='recovery_disabled','default-off cannot qualify');
  perform public.test_assert((select status='pending' from public.streak_recovery_ads where id=d),'no partial progress from rejected evidence');
  perform public.test_callback(d);
  perform public.test_callback(d);
  r:=public.streak_recovery_action(u,'start_ad',a,launch);
  perform public.test_assert(r->>'verifiedAds'='1' and r->'ad'='null'::jsonb,'verified launch replay does not start next');
  perform public.test_assert(r->>'pendingAd'='false' and r->>'adStatus'='verified','verified progress disables pending state');
  perform public.test_assert((select count(*) from public.streak_recovery_ads where attempt_id=a)=1,'one physical ad');
  perform public.test_reject(format('select public.streak_recovery_action(%L,%L,%L)',u,'complete',a),'exactly_three_verified_ads_required');
  for n in 2..3 loop
    d:=(public.streak_recovery_action(u,'start_ad',a,gen_random_uuid())->'ad'->>'trackingId')::uuid;
    perform public.test_callback(d);
    if n=2 then perform public.test_reject(format('select public.streak_recovery_action(%L,%L,%L)',u,'complete',a),'exactly_three_verified_ads_required'); end if;
  end loop;
  perform public.test_reject(format('select public.streak_recovery_action(%L,%L,%L,%L)',u,'start_ad',a,gen_random_uuid()),'three_ads_already_started');
  perform public.test_assert(not exists(select 1 from public.test_economics),'verification has zero economic side effects');
  r:=public.streak_recovery_action(u,'complete',a);
  perform public.test_assert(r->>'status'='completed' and r->>'verifiedAds'='3' and r->>'monthlyUsed'='1','three verifies complete once');
  perform public.streak_recovery_action(u,'complete',a);
  perform public.test_assert((select count(*) from public.streak_recovery_restores where user_id=u)=1,'one restore');
  perform public.test_assert((select count(*) from public.audit_logs where entity_id=a and action='checkins.ad_streak_recovery')=1,'one audit');
  perform public.test_assert((select count(*) from public.streak_recovery_ads where attempt_id=a and status='consumed')=3,'exactly three consumed');
  perform public.test_callback(d);
  perform public.test_callback(d,'valued','click');
  perform public.test_assert((select count(*) from public.streak_recovery_ads where attempt_id=a and status='consumed')=3,'impression/click/retry replays cannot add consumption');
  perform public.test_assert(not exists(select 1 from public.test_economics),'recovery has zero economic side effects');
  perform public.test_reject(format('select public.streak_recovery_action(%L,%L,null,%L)',u,'start',gen_random_uuid()),'streak_not_eligible');
end$$;

do $$declare u uuid:=public.test_uuid(2); a uuid; b uuid; d uuid; next_ad uuid;
begin
  a:=(public.streak_recovery_action(u,'start',null,gen_random_uuid())->>'attemptId')::uuid;
  d:=(public.streak_recovery_action(u,'start_ad',a,gen_random_uuid())->'ad'->>'trackingId')::uuid;
  perform public.test_callback(d);
  perform public.streak_recovery_action(u,'cancel',a);
  b:=(public.streak_recovery_action(u,'start',null,gen_random_uuid())->>'attemptId')::uuid;
  perform public.test_assert(a<>b,'explicit new attempt');
  perform public.test_callback(d);
  perform public.test_assert((public.streak_recovery_action(u,'status',b)->>'verifiedAds')::int=0,'cancelled evidence cannot transfer to another attempt');
  next_ad:=(public.streak_recovery_action(u,'start_ad',b,gen_random_uuid())->'ad'->>'trackingId')::uuid;
  perform public.test_assert(next_ad<>d,'new attempt gets a distinct tracking ID');
  perform public.test_reject(format('select public.streak_recovery_action(%L,%L,%L)',u,'complete',b),'exactly_three_verified_ads_required');
  perform public.test_assert(public.streak_recovery_action(u,'start_ad',a,gen_random_uuid())->>'status'='cancelled','cancelled start does not replay');
  perform public.test_assert((select count(*) from public.streak_recovery_ads where attempt_id=a)=1,'cancel never creates replacement ads');
end$$;

do $$declare u uuid:=public.test_uuid(3); a uuid; d uuid; r jsonb;
begin
  a:=(public.streak_recovery_action(u,'start',null,gen_random_uuid())->>'attemptId')::uuid;
  d:=(public.streak_recovery_action(u,'start_ad',a,gen_random_uuid())->'ad'->>'trackingId')::uuid;
  perform public.test_callback(d,'non_valued');
  perform public.test_callback(d);
  r:=public.streak_recovery_action(u,'start_ad',a,gen_random_uuid());
  perform public.test_assert(r->>'status'='failed' and r->>'verifiedAds'='0' and r->'ad'='null'::jsonb,'failure terminal and no auto retry');
end$$;

do $$declare u uuid:=public.test_uuid(4); a uuid; d uuid;
begin
  a:=(public.streak_recovery_action(u,'start',null,gen_random_uuid())->>'attemptId')::uuid;
  d:=(public.streak_recovery_action(u,'start_ad',a,gen_random_uuid())->'ad'->>'trackingId')::uuid;
  update public.streak_recovery_ads set expires_at=clock_timestamp()-interval '1 second' where id=d;
  perform public.test_assert(public.streak_recovery_action(u,'status',a)->>'status'='failed','ad timeout ends attempt');
  perform public.test_assert(public.test_callback(d)->>'status'='ignored','expired ad not resurrected');
end$$;

do $$declare u uuid:=public.test_uuid(5); a uuid;
begin
  a:=(public.streak_recovery_action(u,'start',null,gen_random_uuid())->>'attemptId')::uuid;
  update public.streak_recovery_attempts set created_at=clock_timestamp()-interval '31 minutes',expires_at=clock_timestamp()-interval '2 minutes' where id=a;
  perform public.test_assert(public.streak_recovery_action(u,'status',a)->>'status'='expired','attempt expires');
end$$;

-- Ineligible today/yesterday/too-old and admin bypass.
insert into public.user_checkins(user_id,checkin_date,streak_count) values
  (public.test_uuid(6),(clock_timestamp() at time zone 'UTC')::date,1),
  (public.test_uuid(7),(clock_timestamp() at time zone 'UTC')::date-1,8);
update public.user_checkins set checkin_date=(clock_timestamp() at time zone 'UTC')::date-8 where user_id=public.test_uuid(8);
select public.test_reject(format('select public.streak_recovery_action(%L,%L,null,%L)',public.test_uuid(n),'start',gen_random_uuid()),'streak_not_eligible') from generate_series(6,8) n;
select public.test_reject(format('select public.admin_restore_user_streak(%L,%L,100,%L)',public.test_uuid(1),public.test_uuid(2),'bypass'),'administrator bypass is disabled');

-- Ordinary check-in still uses real latest function; only dependencies are
-- stand-ins. Recovery supplies yesterday continuity without minting a check-in.
-- Notice is a PLAYER RPC. Use its actual authenticated execution boundary,
-- not a service-role grant added just to make the fixture succeed.
reset role;
set role authenticated;
select set_config('paxi.test_user_id',public.test_uuid(1)::text,false);
select public.test_assert((select restored_streak_count=8 from public.get_my_streak_restore_notice()),'authenticated recovery notice');
reset role;
set role service_role;
do $$declare u uuid:=public.test_uuid(1); c public.user_checkins;
begin
  c:=public.perform_checkin(u,'recovery-checkin-1');
  perform public.test_assert(c.streak_count=9,'recovery continuity used once at normal checkin');
  perform public.perform_checkin(u,'recovery-checkin-1');
  perform public.test_assert((select count(*) from public.test_economics where kind='wallet' and user_id=u)=1,'checkin retry not double credited');
  perform public.test_assert((select amount from public.test_economics where kind='wallet' and user_id=u)=90,'unchanged progressive reward call');
  c:=public.perform_checkin(public.test_uuid(9),'ordinary-broken-checkin');
  perform public.test_assert(c.streak_count=1,'ordinary broken streak unaffected');
  -- Prepare/execute CASE on a path that never assigns v_restore: an untyped
  -- record here breaks ordinary consecutive-day check-ins before any recovery.
  c:=public.perform_checkin(public.test_uuid(7),'ordinary-consecutive-checkin');
  perform public.test_assert(c.streak_count=9,'ordinary yesterday continuity works with typed restore variable');
  c:=public.perform_checkin(public.test_uuid(30),'historical-admin-restore-checkin');
  perform public.test_assert(c.streak_count=13,'historical admin continuity preserved');
  perform public.test_assert((select count(*)=1 from public.admin_streak_restores where user_id=public.test_uuid(30)),'historical admin restore not deleted');
  perform public.test_assert((select count(*)=1 from public.audit_logs where action='checkins.streak_restore' and entity_id=public.test_uuid(300)),'historical administrator audit preserved');
end$$;

-- Normal paid ads still use the actual repository function with synthetic
-- reward/accounting dependencies, and never qualify a recovery show.
do $$declare u uuid:=public.test_uuid(10); d uuid:=gen_random_uuid(); a uuid; r jsonb;
begin
  insert into public.monetag_reward_sessions(tracking_id,user_id,zone_id,request_var,reward_amount,reward_currency,expires_at) values(d,u,'11102556','paxi_watch_ad',100,'points',clock_timestamp()+interval '5 minutes');
  perform public.test_callback(d,'valued','click','paxi_watch_ad',null);
  perform public.test_assert(not exists(select 1 from public.test_economics where kind='normal_ad_grant' and user_id=u),'normal click still non-crediting');
  r:=public.test_callback(d,'valued','impression','paxi_watch_ad',null);
  perform public.test_assert(r->>'status'='granted','ordinary valued-impression semantics unchanged without recovery subzone requirements');
  perform public.test_callback(d,'valued','impression','paxi_watch_ad',null);
  perform public.test_callback(d,'valued','click','paxi_watch_ad',null);
  perform public.test_assert((select count(*)=1 from public.test_economics where kind='normal_ad_grant' and user_id=u),'ordinary reward grant called once');
  a:=(public.streak_recovery_action(u,'start',null,gen_random_uuid())->>'attemptId')::uuid;
  perform public.test_assert(public.streak_recovery_action(u,'status',a)->>'verifiedAds'='0','ordinary shows do not transfer to recovery');
end$$;

do $$declare u uuid:=public.test_uuid(11); a uuid; d uuid;
begin
  a:=(public.streak_recovery_action(u,'start',null,gen_random_uuid())->>'attemptId')::uuid;
  d:=(public.streak_recovery_action(u,'start_ad',a,gen_random_uuid())->'ad'->>'trackingId')::uuid;
  insert into public.monetag_reward_sessions(tracking_id,user_id,zone_id,request_var,reward_amount,reward_currency,expires_at) values(d,u,'11102556','paxi_watch_ad',100,'points',clock_timestamp()+interval '5 minutes');
  perform public.test_assert(public.test_callback(d)->>'reason'='tracking_collision','ambiguous cross-purpose tracking ID fails closed');
  perform public.test_assert((select status='pending' from public.streak_recovery_ads where id=d),'collision cannot qualify recovery');
  perform public.test_assert(not exists(select 1 from public.test_economics where user_id=u),'collision cannot pay ordinary reward');
end$$;

do $$declare u uuid:=public.test_uuid(12); a uuid;
begin
  a:=public.test_prepare(u,gen_random_uuid());
  perform set_config('paxi.test_fail_audit','on',true);
  perform public.test_reject(format('select public.streak_recovery_action(%L,%L,%L)',u,'complete',a),'synthetic_audit_failure');
  perform public.test_assert((select status='pending' from public.streak_recovery_attempts where id=a),'audit failure rolls back attempt completion');
  perform public.test_assert((select count(*)=3 from public.streak_recovery_ads where attempt_id=a and status='verified'),'audit failure rolls back all evidence consumption');
  perform public.test_assert(not exists(select 1 from public.streak_recovery_restores where attempt_id=a),'audit failure rolls back continuity metadata');
  perform public.test_assert(not exists(select 1 from public.test_economics where user_id=u),'recovery rollback has no economic effects');
  perform set_config('paxi.test_fail_audit','off',true);
  perform public.test_assert(public.streak_recovery_action(u,'complete',a)->>'status'='completed','explicit retry consumes once after rollback');
end$$;
reset role;
set role anon;
select public.test_reject($q$select public.streak_recovery_action(public.test_uuid(1),'status')$q$,'permission denied');
select public.test_reject($q$select * from public.streak_recovery_ads$q$,'permission denied');
reset role;
set role authenticated;
select public.test_reject($q$select public.qualify_streak_recovery_ad(public.test_uuid(1),'11102556','11102556','paxi_streak_recovery','impression','valued')$q$,'permission denied');
select public.test_reject($q$select public.process_monetag_postback(public.test_uuid(1),'11102556','impression','valued','{}',true)$q$,'permission denied');
reset role;
