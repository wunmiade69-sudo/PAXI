-- ============================================================================
-- PAXI - Seed Normal + VIP Spin Wheel Prize Tables
--
-- Found while fixing the spin wheel: spin_wheel_config only ever had the
-- seasonal wheel row (added earlier this project) - 'normal' and 'vip'
-- were never seeded at all, and spin_rewards had zero rows for any
-- wheel type. The real, booster/event-aware spin_wheel_spin() engine
-- has been fully functional all session with nothing to actually spin.
-- ============================================================================

insert into public.spin_wheel_config (wheel_type, name, description, cooldown_minutes, max_daily_spins, ticket_drop_chance, ticket_drop_quantity, is_active)
values
  ('normal', 'Free Spin', 'One free spin every few hours.', 240, 2, 0.05, 1, true),
  ('vip', 'VIP Spin', 'Faster, better odds — VIP members only.', 120, 5, 0.10, 1, true)
on conflict (wheel_type) do update set is_active = true;

-- ----------------------------------------------------------------------------
-- Reward pool for spin payouts (grant_reward needs one for currency rewards)
-- ----------------------------------------------------------------------------
insert into public.reward_pools (name, category, currency, total_allocated, total_distributed, is_active)
values
  ('Spin Wheel Points Pool', 'spin_wheel', 'points', 500000, 0, true),
  ('Spin Wheel USDT Pool', 'spin_wheel', 'usdt', 1000, 0, true)
on conflict (name) do nothing;

-- ----------------------------------------------------------------------------
-- Normal wheel: 8 segments, mostly Points with a couple of item slots
-- ----------------------------------------------------------------------------
do $$
declare
  v_pool_id uuid;
  v_ticket_item_id uuid;
  v_key_item_id uuid;
  v_rc uuid;
begin
  select id into v_pool_id from public.reward_pools where name = 'Spin Wheel Points Pool';
  select id into v_ticket_item_id from public.items where code = 'spin_ticket_normal';
  select id into v_key_item_id from public.items where code = 'bronze_key';

  -- 50 Points
  insert into public.reward_config (code, label, type, currency_type, amount)
  values ('spin_normal_pts_50', 'Spin: 50 Points', 'currency', 'points', 50)
  on conflict (code) do nothing;
  select id into v_rc from public.reward_config where code = 'spin_normal_pts_50';
  insert into public.spin_rewards (wheel_type, label, reward_config_id, reward_pool_id, probability_weight, color, icon, sort_order, is_active)
  values ('normal', (select label from public.reward_config where id = v_rc), v_rc, v_pool_id, 35, '#EC4899', '✨', 1, true)
  on conflict do nothing;

  -- 100 Points
  insert into public.reward_config (code, label, type, currency_type, amount)
  values ('spin_normal_pts_100', 'Spin: 100 Points', 'currency', 'points', 100)
  on conflict (code) do nothing;
  select id into v_rc from public.reward_config where code = 'spin_normal_pts_100';
  insert into public.spin_rewards (wheel_type, label, reward_config_id, reward_pool_id, probability_weight, color, icon, sort_order, is_active)
  values ('normal', (select label from public.reward_config where id = v_rc), v_rc, v_pool_id, 30, '#3B82F6', '💠', 2, true)
  on conflict do nothing;

  -- 150 Points
  insert into public.reward_config (code, label, type, currency_type, amount)
  values ('spin_normal_pts_150', 'Spin: 150 Points', 'currency', 'points', 150)
  on conflict (code) do nothing;
  select id into v_rc from public.reward_config where code = 'spin_normal_pts_150';
  insert into public.spin_rewards (wheel_type, label, reward_config_id, reward_pool_id, probability_weight, color, icon, sort_order, is_active)
  values ('normal', (select label from public.reward_config where id = v_rc), v_rc, v_pool_id, 25, '#10B981', '🍀', 3, true)
  on conflict do nothing;

  -- 75 Points
  insert into public.reward_config (code, label, type, currency_type, amount)
  values ('spin_normal_pts_75', 'Spin: 75 Points', 'currency', 'points', 75)
  on conflict (code) do nothing;
  select id into v_rc from public.reward_config where code = 'spin_normal_pts_75';
  insert into public.spin_rewards (wheel_type, label, reward_config_id, reward_pool_id, probability_weight, color, icon, sort_order, is_active)
  values ('normal', (select label from public.reward_config where id = v_rc), v_rc, v_pool_id, 30, '#06B6D4', '💧', 4, true)
  on conflict do nothing;

  -- 200 Points
  insert into public.reward_config (code, label, type, currency_type, amount)
  values ('spin_normal_pts_200', 'Spin: 200 Points', 'currency', 'points', 200)
  on conflict (code) do nothing;
  select id into v_rc from public.reward_config where code = 'spin_normal_pts_200';
  insert into public.spin_rewards (wheel_type, label, reward_config_id, reward_pool_id, probability_weight, color, icon, sort_order, is_active)
  values ('normal', (select label from public.reward_config where id = v_rc), v_rc, v_pool_id, 22, '#6366F1', '🔷', 5, true)
  on conflict do nothing;

  -- 500 Points (rare)
  insert into public.reward_config (code, label, type, currency_type, amount)
  values ('spin_normal_pts_500', 'Spin: 500 Points', 'currency', 'points', 500)
  on conflict (code) do nothing;
  select id into v_rc from public.reward_config where code = 'spin_normal_pts_500';
  insert into public.spin_rewards (wheel_type, label, reward_config_id, reward_pool_id, probability_weight, color, icon, sort_order, is_active)
  values ('normal', (select label from public.reward_config where id = v_rc), v_rc, v_pool_id, 10, '#F59E0B', '🌟', 6, true)
  on conflict do nothing;

  -- 1000 Points (jackpot)
  insert into public.reward_config (code, label, type, currency_type, amount)
  values ('spin_normal_pts_1000', 'Spin: 1000 Points', 'currency', 'points', 1000)
  on conflict (code) do nothing;
  select id into v_rc from public.reward_config where code = 'spin_normal_pts_1000';
  insert into public.spin_rewards (wheel_type, label, reward_config_id, reward_pool_id, probability_weight, color, icon, sort_order, is_active)
  values ('normal', (select label from public.reward_config where id = v_rc), v_rc, v_pool_id, 5, '#EF4444', '👑', 7, true)
  on conflict do nothing;

  -- 1x Spin Ticket (item) - keeps the loop going for engaged spinners
  if v_ticket_item_id is not null then
    insert into public.reward_config (code, label, type, item_id, item_quantity)
    values ('spin_normal_ticket', 'Spin: Bonus Ticket', 'item', v_ticket_item_id, 1)
    on conflict (code) do nothing;
    select id into v_rc from public.reward_config where code = 'spin_normal_ticket';
    insert into public.spin_rewards (wheel_type, label, reward_config_id, reward_pool_id, probability_weight, color, icon, sort_order, is_active)
    values ('normal', (select label from public.reward_config where id = v_rc), v_rc, null, 18, '#8B5CF6', '🎟️', 8, true)
    on conflict do nothing;
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- VIP wheel: better average payout, includes a small USDT slot
-- ----------------------------------------------------------------------------
do $$
declare
  v_pool_id uuid;
  v_usdt_pool_id uuid;
  v_rc uuid;
begin
  select id into v_pool_id from public.reward_pools where name = 'Spin Wheel Points Pool';
  select id into v_usdt_pool_id from public.reward_pools where name = 'Spin Wheel USDT Pool';

  insert into public.reward_config (code, label, type, currency_type, amount)
  values ('spin_vip_pts_200', 'VIP Spin: 200 Points', 'currency', 'points', 200)
  on conflict (code) do nothing;
  select id into v_rc from public.reward_config where code = 'spin_vip_pts_200';
  insert into public.spin_rewards (wheel_type, label, reward_config_id, reward_pool_id, probability_weight, color, icon, sort_order, is_active)
  values ('vip', (select label from public.reward_config where id = v_rc), v_rc, v_pool_id, 30, '#3B82F6', '💠', 1, true)
  on conflict do nothing;

  insert into public.reward_config (code, label, type, currency_type, amount)
  values ('spin_vip_pts_350', 'VIP Spin: 350 Points', 'currency', 'points', 350)
  on conflict (code) do nothing;
  select id into v_rc from public.reward_config where code = 'spin_vip_pts_350';
  insert into public.spin_rewards (wheel_type, label, reward_config_id, reward_pool_id, probability_weight, color, icon, sort_order, is_active)
  values ('vip', (select label from public.reward_config where id = v_rc), v_rc, v_pool_id, 28, '#10B981', '🍀', 2, true)
  on conflict do nothing;

  insert into public.reward_config (code, label, type, currency_type, amount)
  values ('spin_vip_pts_750', 'VIP Spin: 750 Points', 'currency', 'points', 750)
  on conflict (code) do nothing;
  select id into v_rc from public.reward_config where code = 'spin_vip_pts_750';
  insert into public.spin_rewards (wheel_type, label, reward_config_id, reward_pool_id, probability_weight, color, icon, sort_order, is_active)
  values ('vip', (select label from public.reward_config where id = v_rc), v_rc, v_pool_id, 18, '#F59E0B', '🌟', 3, true)
  on conflict do nothing;

  insert into public.reward_config (code, label, type, currency_type, amount)
  values ('spin_vip_pts_2000', 'VIP Spin: 2000 Points', 'currency', 'points', 2000)
  on conflict (code) do nothing;
  select id into v_rc from public.reward_config where code = 'spin_vip_pts_2000';
  insert into public.spin_rewards (wheel_type, label, reward_config_id, reward_pool_id, probability_weight, color, icon, sort_order, is_active)
  values ('vip', (select label from public.reward_config where id = v_rc), v_rc, v_pool_id, 8, '#EF4444', '👑', 4, true)
  on conflict do nothing;

  insert into public.reward_config (code, label, type, currency_type, amount)
  values ('spin_vip_usdt_small', 'VIP Spin: $0.20 USDT', 'currency', 'usdt', 0.20)
  on conflict (code) do nothing;
  select id into v_rc from public.reward_config where code = 'spin_vip_usdt_small';
  insert into public.spin_rewards (wheel_type, label, reward_config_id, reward_pool_id, probability_weight, color, icon, sort_order, is_active)
  values ('vip', (select label from public.reward_config where id = v_rc), v_rc, v_usdt_pool_id, 6, '#22C55E', '💵', 5, true)
  on conflict do nothing;
end $$;
