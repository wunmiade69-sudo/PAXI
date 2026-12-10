-- UNEXECUTED. Local rollback-only financial fixtures, NOT funding policy changes.
-- Real dedicated-pool/ledger engines run only if the native suite is authorized.
reset role;
insert into public.guild_wars(id,season_id,week_start,week_end,status,settled_at) values
('96000000-0000-0000-0000-000000000001','93000000-0000-0000-0000-000000000001',current_date-21,current_date-14,'settled',now()-interval '1 day'),
('96000000-0000-0000-0000-000000000002','93000000-0000-0000-0000-000000000001',current_date-14,current_date-7,'settled',now()-interval '1 day'),
('96000000-0000-0000-0000-000000000003','93000000-0000-0000-0000-000000000001',current_date-7,current_date,'active',null);
insert into public.reward_pools(id,season_id,name,category,currency,total_allocated) values
('97000000-0000-0000-0000-000000000001','93000000-0000-0000-0000-000000000001','Guild native remaining allocation','guild_vip_campaign','tokens',120.00000001),
('97000000-0000-0000-0000-000000000002','93000000-0000-0000-0000-000000000001','Guild native no eligible contributors','guild_vip_campaign','tokens',50),
('97000000-0000-0000-0000-000000000003','93000000-0000-0000-0000-000000000001','Guild native unfinished war','guild_vip_campaign','tokens',50);
-- Establish prior distribution through the actual audited pool engine.
select public.reward_pool_deduct('97000000-0000-0000-0000-000000000001',20,'guild_native_fixture',
  '97000000-0000-0000-0000-000000000001',null,'guild-native-prior-distribution');
insert into public.guild_vip_campaigns(id,guild_war_id,reward_pool_id,name,status) values
('98000000-0000-0000-0000-000000000001','96000000-0000-0000-0000-000000000001','97000000-0000-0000-0000-000000000001','Native column and economics fixture','active'),
('98000000-0000-0000-0000-000000000002','96000000-0000-0000-0000-000000000002','97000000-0000-0000-0000-000000000002','Native no contributors','active'),
('98000000-0000-0000-0000-000000000003','96000000-0000-0000-0000-000000000003','97000000-0000-0000-0000-000000000003','Native unfinished war','active');
insert into public.vip_tiers(id,code,name)
values ('99000000-0000-0000-0000-000000000001','guild_native_fixture','Native VIP fixture');
insert into public.vip_memberships(user_id,vip_tier_id,is_active,expires_at) values
('92000000-0000-0000-0000-000000000001','99000000-0000-0000-0000-000000000001',true,null),
('92000000-0000-0000-0000-000000000002','99000000-0000-0000-0000-000000000001',true,now()+interval '1 day'),
('92000000-0000-0000-0000-000000000003','99000000-0000-0000-0000-000000000001',true,now()-interval '1 day'),
('92000000-0000-0000-0000-000000000004','99000000-0000-0000-0000-000000000001',false,null);
-- User 5 intentionally has no VIP; user 3 expires EXACTLY at settled_at.
-- User 2 was kicked above: eligibility still uses immutable war evidence, not a
-- newly invented current-membership rule. This preserves the reviewed contract.
do $events$
declare n integer; v_user uuid; v_tx public.wallet_transactions; v_points integer;
begin
  for n in 1..5 loop
    v_user := ('92000000-0000-0000-0000-' || lpad(n::text,12,'0'))::uuid;
    v_points := case when n <= 2 then n else 100 end;
    v_tx := public.wallet_adjust_balance(v_user,'points','credit',v_points,'guild_native_fixture',
      '98000000-0000-0000-0000-000000000001','Native immutable contribution evidence','guild-native-evidence-' || n);
    insert into public.guild_contribution_events(guild_war_id,guild_id,user_id,wallet_transaction_id,source_type,contribution_points)
    values ('96000000-0000-0000-0000-000000000001','94000000-0000-0000-0000-000000000001',v_user,v_tx.id,'guild_native_fixture',v_points);
  end loop;
  -- Out-of-war contribution MUST NOT enter the selected campaign's denominator.
  v_tx := public.wallet_adjust_balance('92000000-0000-0000-0000-000000000001','points','credit',500,'guild_native_fixture',
    '96000000-0000-0000-0000-000000000003','Native other-war evidence','guild-native-other-war');
  insert into public.guild_contribution_events(guild_war_id,guild_id,user_id,wallet_transaction_id,source_type,contribution_points)
  values ('96000000-0000-0000-0000-000000000003','94000000-0000-0000-0000-000000000001',
    '92000000-0000-0000-0000-000000000001',v_tx.id,'guild_native_fixture',500);
end;
$events$;

set local role service_role;
select pg_temp.assert_true(public.settle_due_guild_vip_campaigns() = '{"settled_campaigns":1,"paid_recipients":2}'::jsonb,'service settlement executes corrected column and cancels empty campaign');
select pg_temp.assert_true(public.settle_due_guild_vip_campaigns() = '{"settled_campaigns":0,"paid_recipients":0}'::jsonb,'settlement replay pays nobody');
reset role;
select pg_temp.assert_true((select count(*) from public.guild_vip_campaign_payouts
  where campaign_id = '98000000-0000-0000-0000-000000000001') = 2,'only positive active/unexpired VIP contributors paid');
select pg_temp.assert_true((select amount = 66.66666667 and contribution_points = 2 and currency = 'tokens'
  from public.guild_vip_campaign_payouts where campaign_id = '98000000-0000-0000-0000-000000000001'
    and user_id = '92000000-0000-0000-0000-000000000002'),'existing descending allocation and eight-place truncation');
select pg_temp.assert_true((select amount = 33.33333334 and contribution_points = 1
  from public.guild_vip_campaign_payouts where campaign_id = '98000000-0000-0000-0000-000000000001'
    and user_id = '92000000-0000-0000-0000-000000000001'),'existing final-recipient remainder');
select pg_temp.assert_true((select sum(amount) from public.guild_vip_campaign_payouts
  where campaign_id = '98000000-0000-0000-0000-000000000001') = 100.00000001,'only remaining allocation distributed');
select pg_temp.assert_true((select total_allocated = 120.00000001 and total_distributed = 120.00000001
  from public.reward_pools where id = '97000000-0000-0000-0000-000000000001'),'pool total and debit preserved');
select pg_temp.assert_true((select count(*) = 2 and sum(amount) = 100.00000001
  from public.reward_pool_transactions where reference_type = 'guild_vip_campaign'
    and reference_id = '98000000-0000-0000-0000-000000000001' and direction = 'debit'),'exactly two audited pool debits');
select pg_temp.assert_true((select count(*) = 2 and sum(amount) = 100.00000001
  from public.wallet_transactions where reference_type = 'guild_vip_campaign'
    and reference_id = '98000000-0000-0000-0000-000000000001' and direction = 'credit' and currency = 'tokens'),
  'exactly two canonical wallet ledger credits, no replay');
select pg_temp.assert_true((select balance_tokens = 33.33333334 from public.wallets where user_id = '92000000-0000-0000-0000-000000000001')
  and (select balance_tokens = 66.66666667 from public.wallets where user_id = '92000000-0000-0000-0000-000000000002'), 'wallet balances equal audited payouts');
select pg_temp.assert_true(not exists (select 1 from public.wallets where user_id in
  ('92000000-0000-0000-0000-000000000003','92000000-0000-0000-0000-000000000004','92000000-0000-0000-0000-000000000005') and balance_tokens <> 0),'expired, inactive and absent VIP receive zero');
select pg_temp.assert_true((select status = 'cancelled' from public.guild_vip_campaigns where id = '98000000-0000-0000-0000-000000000002')
  and (select total_distributed = 0 from public.reward_pools where id = '97000000-0000-0000-0000-000000000002'),'zero eligible contributors cancel without spending');
select pg_temp.assert_true((select status = 'active' from public.guild_vip_campaigns where id = '98000000-0000-0000-0000-000000000003')
  and (select total_distributed = 0 from public.reward_pools where id = '97000000-0000-0000-0000-000000000003'),'unfinished war is not settled or spent');
select pg_temp.assert_true((select count(*) from public.idempotency_keys
  where idempotency_key like 'guild-vip-campaign:98000000-0000-0000-0000-000000000001:%') = 2
  and (select count(*) from public.idempotency_keys
  where idempotency_key like 'guild-vip-campaign-wallet:98000000-0000-0000-0000-000000000001:%') = 2,
  'original pool and wallet idempotency keys retained');

-- A due campaign whose pool is inactive must fail atomically, not fabricate pay.
update public.guild_wars set status = 'settled', settled_at = now()
where id = '96000000-0000-0000-0000-000000000003';
update public.reward_pools set is_active = false where id = '97000000-0000-0000-0000-000000000003';
set local role service_role;
select pg_temp.expect_error('select public.settle_due_guild_vip_campaigns()','P0001','reward pool is missing or inactive');
reset role;
select pg_temp.assert_true(not exists (select 1 from public.guild_vip_campaign_payouts
  where campaign_id = '98000000-0000-0000-0000-000000000003'),'inactive-pool failure makes no payout');
update public.reward_pools set is_active = true, total_allocated = 0 where id = '97000000-0000-0000-0000-000000000003';
set local role service_role;
select pg_temp.expect_error('select public.settle_due_guild_vip_campaigns()','P0001','reward pool has no remaining allocation');
reset role;
select pg_temp.assert_true((select status = 'active' from public.guild_vip_campaigns where id = '98000000-0000-0000-0000-000000000003'), 'empty-pool failure leaves campaign un-settled');
