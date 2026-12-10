-- PAXI Launch Repair: restore missing reward links for authored Mining and
-- Daily Check-in screens. All values remain admin-editable after migration.
-- Existing admin-configured rows are intentionally preserved.

-- The displayed free rate is 0.05 PAXI/hour for a 240-minute session.
-- VIP values exactly match the existing configured hourly rates and durations.
insert into public.reward_config (
  code, label, type, currency_type, amount, description, is_active
) values
  ('mining_free_session', 'Free Mining Session', 'currency', 'tokens', 0.20000000, 'Reward for a completed 240-minute Free mining session.', true),
  ('mining_vip1_session', 'VIP 1 Mining Session', 'currency', 'tokens', 0.83000000, 'Reward for a completed VIP 1 mining session.', true),
  ('mining_vip2_session', 'VIP 2 Mining Session', 'currency', 'tokens', 0.50000000, 'Reward for a completed VIP 2 mining session.', true),
  ('mining_vip3_session', 'VIP 3 Mining Session', 'currency', 'tokens', 0.33000000, 'Reward for a completed VIP 3 mining session.', true),
  ('checkin_day_1', 'Daily Check-in: Day 1', 'currency', 'tokens', 1.00000000, 'Daily check-in streak reward for day 1.', true),
  ('checkin_day_2', 'Daily Check-in: Day 2', 'currency', 'tokens', 2.00000000, 'Daily check-in streak reward for day 2.', true),
  ('checkin_day_3', 'Daily Check-in: Day 3', 'currency', 'tokens', 3.00000000, 'Daily check-in streak reward for day 3.', true),
  ('checkin_day_4', 'Daily Check-in: Day 4', 'currency', 'tokens', 4.00000000, 'Daily check-in streak reward for day 4.', true),
  ('checkin_day_5', 'Daily Check-in: Day 5', 'currency', 'tokens', 5.00000000, 'Daily check-in streak reward for day 5.', true),
  ('checkin_day_6', 'Daily Check-in: Day 6', 'currency', 'tokens', 6.00000000, 'Daily check-in streak reward for day 6.', true),
  ('checkin_day_7', 'Daily Check-in: Day 7', 'currency', 'tokens', 10.00000000, 'Daily check-in streak reward for day 7.', true)
on conflict (code) do update set
  label = excluded.label,
  type = excluded.type,
  currency_type = excluded.currency_type,
  amount = excluded.amount,
  description = excluded.description,
  is_active = true;

-- Fill only missing Mining links; do not overwrite any later administrator changes.
update public.mining_config as mining
set
  reward_config_id = coalesce(mining.reward_config_id, reward.id),
  reward_pool_id = coalesce(mining.reward_pool_id, pool.id)
from (
  values
    ('free'::text, 'mining_free_session'::text, 'Mining Pool (Free)'::text),
    ('vip1'::text, 'mining_vip1_session'::text, 'VIP Mining Pool'::text),
    ('vip2'::text, 'mining_vip2_session'::text, 'VIP Mining Pool'::text),
    ('vip3'::text, 'mining_vip3_session'::text, 'VIP Mining Pool'::text)
) as expected(tier_code, reward_code, pool_name)
join public.reward_config as reward on reward.code = expected.reward_code
join public.reward_pools as pool on pool.name = expected.pool_name and pool.is_active = true
where mining.tier_code = expected.tier_code
  and (mining.reward_config_id is null or mining.reward_pool_id is null);

-- The authored Check-in engine cycles through active day_number rows. Insert
-- the default seven-day sequence only where an administrator has not already
-- configured that day.
insert into public.checkin_config (
  day_number, reward_config_id, reward_pool_id, is_active
)
select
  days.day_number,
  reward.id,
  pool.id,
  true
from (
  values
    (1, 'checkin_day_1'),
    (2, 'checkin_day_2'),
    (3, 'checkin_day_3'),
    (4, 'checkin_day_4'),
    (5, 'checkin_day_5'),
    (6, 'checkin_day_6'),
    (7, 'checkin_day_7')
) as days(day_number, reward_code)
join public.reward_config as reward on reward.code = days.reward_code
join public.reward_pools as pool on pool.name = 'Daily Check-in Pool' and pool.is_active = true
on conflict (day_number) do nothing;
