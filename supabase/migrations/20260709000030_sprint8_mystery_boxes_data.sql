-- ============================================================================
-- PAXI Sprint 8 - Mystery Boxes & Inventory
-- Data: Mystery Box, Key, and Ticket Items
-- ============================================================================

-- Insert Mystery Box items
INSERT INTO public.items (category, code, name, description, rarity, is_active)
VALUES
  (
    'mystery_box',
    'bronze_mystery_box',
    'Bronze Mystery Box',
    'Contains common rewards, mostly tickets.',
    'common',
    TRUE
  ),
  (
    'mystery_box',
    'silver_mystery_box',
    'Silver Mystery Box',
    'Contains uncommon rewards, mostly tickets.',
    'uncommon',
    TRUE
  ),
  (
    'mystery_box',
    'gold_mystery_box',
    'Gold Mystery Box',
    'Contains rare rewards, mostly keys.',
    'rare',
    TRUE
  ),
  (
    'mystery_box',
    'diamond_mystery_box',
    'Diamond Mystery Box',
    'Contains legendary rewards, mostly keys and rare USDT.',
    'legendary',
    TRUE
  )
ON CONFLICT (code) DO NOTHING;

-- Insert Key items
INSERT INTO public.items (category, code, name, description, rarity, is_active)
VALUES
  (
    'key',
    'bronze_key',
    'Bronze Key',
    'Opens Bronze Mystery Boxes.',
    'common',
    TRUE
  ),
  (
    'key',
    'silver_key',
    'Silver Key',
    'Opens Silver Mystery Boxes.',
    'uncommon',
    TRUE
  ),
  (
    'key',
    'gold_key',
    'Gold Key',
    'Opens Gold Mystery Boxes.',
    'rare',
    TRUE
  ),
  (
    'key',
    'diamond_key',
    'Diamond Key',
    'Opens Diamond Mystery Boxes.',
    'legendary',
    TRUE
  )
ON CONFLICT (code) DO NOTHING;

-- Insert Ticket items (if not already present from previous sprints)
INSERT INTO public.items (category, code, name, description, rarity, is_active)
VALUES
  (
    'ticket',
    'spin_ticket_normal',
    'Normal Spin Ticket',
    'Grants one spin on the Normal Spin Wheel.',
    'common',
    TRUE
  ),
  (
    'ticket',
    'spin_ticket_vip',
    'VIP Spin Ticket',
    'Grants one spin on the VIP Spin Wheel.',
    'rare',
    TRUE
  )
ON CONFLICT (code) DO NOTHING;

-- Insert Mystery Box configurations
INSERT INTO public.mystery_box_config (box_item_id, key_item_id, name, description, is_active)
SELECT
  (SELECT id FROM public.items WHERE code = 'bronze_mystery_box'),
  (SELECT id FROM public.items WHERE code = 'bronze_key'),
  'Bronze Mystery Box Config',
  'Configuration for the Bronze Mystery Box, requires a Bronze Key.',
  TRUE
ON CONFLICT (box_item_id) DO NOTHING;

INSERT INTO public.mystery_box_config (box_item_id, key_item_id, name, description, is_active)
SELECT
  (SELECT id FROM public.items WHERE code = 'silver_mystery_box'),
  (SELECT id FROM public.items WHERE code = 'silver_key'),
  'Silver Mystery Box Config',
  'Configuration for the Silver Mystery Box, requires a Silver Key.',
  TRUE
ON CONFLICT (box_item_id) DO NOTHING;

INSERT INTO public.mystery_box_config (box_item_id, key_item_id, name, description, is_active)
SELECT
  (SELECT id FROM public.items WHERE code = 'gold_mystery_box'),
  (SELECT id FROM public.items WHERE code = 'gold_key'),
  'Gold Mystery Box Config',
  'Configuration for the Gold Mystery Box, requires a Gold Key.',
  TRUE
ON CONFLICT (box_item_id) DO NOTHING;

INSERT INTO public.mystery_box_config (box_item_id, key_item_id, name, description, is_active)
SELECT
  (SELECT id FROM public.items WHERE code = 'diamond_mystery_box'),
  (SELECT id FROM public.items WHERE code = 'diamond_key'),
  'Diamond Mystery Box Config',
  'Configuration for the Diamond Mystery Box, requires a Diamond Key.',
  TRUE
ON CONFLICT (box_item_id) DO NOTHING;

-- Insert Reward Configurations for Mystery Box contents
-- Points
INSERT INTO public.reward_config (type, currency_type, amount, label, code, is_active)
VALUES (
  'currency', 'points', 100, '100 Points', 'reward_100_points', TRUE
) ON CONFLICT (code) DO NOTHING;
INSERT INTO public.reward_config (type, currency_type, amount, label, code, is_active)
VALUES (
  'currency', 'points', 500, '500 Points', 'reward_500_points', TRUE
) ON CONFLICT (code) DO NOTHING;
INSERT INTO public.reward_config (type, currency_type, amount, label, code, is_active)
VALUES (
  'currency', 'points', 1000, '1000 Points', 'reward_1000_points', TRUE
) ON CONFLICT (code) DO NOTHING;

-- Tickets
INSERT INTO public.reward_config (type, item_id, item_quantity, label, code, is_active)
SELECT
  'item',
  id,
  1,
  '1 Normal Spin Ticket',
  'reward_1_normal_spin_ticket',
  TRUE
FROM public.items
WHERE code = 'spin_ticket_normal'
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.reward_config (type, item_id, item_quantity, label, code, is_active)
SELECT
  'item',
  id,
  1,
  '1 VIP Spin Ticket',
  'reward_1_vip_spin_ticket',
  TRUE
FROM public.items
WHERE code = 'spin_ticket_vip'
ON CONFLICT (code) DO NOTHING;

-- Keys
INSERT INTO public.reward_config (type, item_id, item_quantity, label, code, is_active)
SELECT
  'item',
  id,
  1,
  '1 Bronze Key',
  'reward_1_bronze_key',
  TRUE
FROM public.items
WHERE code = 'bronze_key'
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.reward_config (type, item_id, item_quantity, label, code, is_active)
SELECT
  'item',
  id,
  1,
  '1 Silver Key',
  'reward_1_silver_key',
  TRUE
FROM public.items
WHERE code = 'silver_key'
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.reward_config (type, item_id, item_quantity, label, code, is_active)
SELECT
  'item',
  id,
  1,
  '1 Gold Key',
  'reward_1_gold_key',
  TRUE
FROM public.items
WHERE code = 'gold_key'
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.reward_config (type, item_id, item_quantity, label, code, is_active)
SELECT
  'item',
  id,
  1,
  '1 Diamond Key',
  'reward_1_diamond_key',
  TRUE
FROM public.items
WHERE code = 'diamond_key'
ON CONFLICT (code) DO NOTHING;

-- USDT
INSERT INTO public.reward_config (type, currency_type, amount, label, code, is_active)
VALUES (
  'currency', 'usdt', 0.01, '0.01 USDT', 'reward_0_01_usdt', TRUE
) ON CONFLICT (code) DO NOTHING;
INSERT INTO public.reward_config (type, currency_type, amount, label, code, is_active)
VALUES (
  'currency', 'usdt', 0.05, '0.05 USDT', 'reward_0_05_usdt', TRUE
) ON CONFLICT (code) DO NOTHING;
INSERT INTO public.reward_config (type, currency_type, amount, label, code, is_active)
VALUES (
  'currency', 'usdt', 0.10, '0.10 USDT', 'reward_0_10_usdt', TRUE
) ON CONFLICT (code) DO NOTHING;
INSERT INTO public.reward_config (type, currency_type, amount, label, code, is_active)
VALUES (
  'currency', 'usdt', 0.20, '0.20 USDT', 'reward_0_20_usdt', TRUE
) ON CONFLICT (code) DO NOTHING;
INSERT INTO public.reward_config (type, currency_type, amount, label, code, is_active)
VALUES (
  'currency', 'usdt', 1.50, '1.50 USDT Jackpot', 'reward_1_50_usdt_jackpot', TRUE
) ON CONFLICT (code) DO NOTHING;

-- Link rewards to Mystery Boxes
-- Bronze Mystery Box Rewards (mostly tickets)
INSERT INTO public.mystery_box_rewards (box_item_id, reward_config_id, probability_weight, is_active, mystery_box_config_id)
SELECT
  (SELECT id FROM public.items WHERE code = 'bronze_mystery_box'),
  (SELECT id FROM public.reward_config WHERE code = 'reward_1_normal_spin_ticket'),
  8000,
  TRUE,
  (SELECT id FROM public.mystery_box_config WHERE box_item_id = (SELECT id FROM public.items WHERE code = 'bronze_mystery_box'))
ON CONFLICT DO NOTHING;
INSERT INTO public.mystery_box_rewards (box_item_id, reward_config_id, probability_weight, is_active, mystery_box_config_id)
SELECT
  (SELECT id FROM public.items WHERE code = 'bronze_mystery_box'),
  (SELECT id FROM public.reward_config WHERE code = 'reward_100_points'),
  1500,
  TRUE,
  (SELECT id FROM public.mystery_box_config WHERE box_item_id = (SELECT id FROM public.items WHERE code = 'bronze_mystery_box'))
ON CONFLICT DO NOTHING;
INSERT INTO public.mystery_box_rewards (box_item_id, reward_config_id, probability_weight, is_active, mystery_box_config_id)
SELECT
  (SELECT id FROM public.items WHERE code = 'bronze_mystery_box'),
  (SELECT id FROM public.reward_config WHERE code = 'reward_0_01_usdt'),
  500,
  TRUE,
  (SELECT id FROM public.mystery_box_config WHERE box_item_id = (SELECT id FROM public.items WHERE code = 'bronze_mystery_box'))
ON CONFLICT DO NOTHING;

-- Silver Mystery Box Rewards (mostly tickets, better points)
INSERT INTO public.mystery_box_rewards (box_item_id, reward_config_id, probability_weight, is_active, mystery_box_config_id)
SELECT
  (SELECT id FROM public.items WHERE code = 'silver_mystery_box'),
  (SELECT id FROM public.reward_config WHERE code = 'reward_1_vip_spin_ticket'),
  7000,
  TRUE,
  (SELECT id FROM public.mystery_box_config WHERE box_item_id = (SELECT id FROM public.items WHERE code = 'silver_mystery_box'))
ON CONFLICT DO NOTHING;
INSERT INTO public.mystery_box_rewards (box_item_id, reward_config_id, probability_weight, is_active, mystery_box_config_id)
SELECT
  (SELECT id FROM public.items WHERE code = 'silver_mystery_box'),
  (SELECT id FROM public.reward_config WHERE code = 'reward_500_points'),
  2500,
  TRUE,
  (SELECT id FROM public.mystery_box_config WHERE box_item_id = (SELECT id FROM public.items WHERE code = 'silver_mystery_box'))
ON CONFLICT DO NOTHING;
INSERT INTO public.mystery_box_rewards (box_item_id, reward_config_id, probability_weight, is_active, mystery_box_config_id)
SELECT
  (SELECT id FROM public.items WHERE code = 'silver_mystery_box'),
  (SELECT id FROM public.reward_config WHERE code = 'reward_0_05_usdt'),
  500,
  TRUE,
  (SELECT id FROM public.mystery_box_config WHERE box_item_id = (SELECT id FROM public.items WHERE code = 'silver_mystery_box'))
ON CONFLICT DO NOTHING;

-- Gold Mystery Box Rewards (mostly keys)
INSERT INTO public.mystery_box_rewards (box_item_id, reward_config_id, probability_weight, is_active, mystery_box_config_id)
SELECT
  (SELECT id FROM public.items WHERE code = 'gold_mystery_box'),
  (SELECT id FROM public.reward_config WHERE code = 'reward_1_gold_key'),
  7000,
  TRUE,
  (SELECT id FROM public.mystery_box_config WHERE box_item_id = (SELECT id FROM public.items WHERE code = 'gold_mystery_box'))
ON CONFLICT DO NOTHING;
INSERT INTO public.mystery_box_rewards (box_item_id, reward_config_id, probability_weight, is_active, mystery_box_config_id)
SELECT
  (SELECT id FROM public.items WHERE code = 'gold_mystery_box'),
  (SELECT id FROM public.reward_config WHERE code = 'reward_1000_points'),
  2000,
  TRUE,
  (SELECT id FROM public.mystery_box_config WHERE box_item_id = (SELECT id FROM public.items WHERE code = 'gold_mystery_box'))
ON CONFLICT DO NOTHING;
INSERT INTO public.mystery_box_rewards (box_item_id, reward_config_id, probability_weight, is_active, mystery_box_config_id)
SELECT
  (SELECT id FROM public.items WHERE code = 'gold_mystery_box'),
  (SELECT id FROM public.reward_config WHERE code = 'reward_0_10_usdt'),
  1000,
  TRUE,
  (SELECT id FROM public.mystery_box_config WHERE box_item_id = (SELECT id FROM public.items WHERE code = 'gold_mystery_box'))
ON CONFLICT DO NOTHING;

-- Diamond Mystery Box Rewards (mostly keys, rare USDT jackpot)
INSERT INTO public.mystery_box_rewards (box_item_id, reward_config_id, probability_weight, is_active, mystery_box_config_id)
SELECT
  (SELECT id FROM public.items WHERE code = 'diamond_mystery_box'),
  (SELECT id FROM public.reward_config WHERE code = 'reward_1_diamond_key'),
  6000,
  TRUE,
  (SELECT id FROM public.mystery_box_config WHERE box_item_id = (SELECT id FROM public.items WHERE code = 'diamond_mystery_box'))
ON CONFLICT DO NOTHING;
INSERT INTO public.mystery_box_rewards (box_item_id, reward_config_id, probability_weight, is_active, mystery_box_config_id)
SELECT
  (SELECT id FROM public.items WHERE code = 'diamond_mystery_box'),
  (SELECT id FROM public.reward_config WHERE code = 'reward_1000_points'),
  3000,
  TRUE,
  (SELECT id FROM public.mystery_box_config WHERE box_item_id = (SELECT id FROM public.items WHERE code = 'diamond_mystery_box'))
ON CONFLICT DO NOTHING;
INSERT INTO public.mystery_box_rewards (box_item_id, reward_config_id, probability_weight, is_active, mystery_box_config_id)
SELECT
  (SELECT id FROM public.items WHERE code = 'diamond_mystery_box'),
  (SELECT id FROM public.reward_config WHERE code = 'reward_0_20_usdt'),
  900,
  TRUE,
  (SELECT id FROM public.mystery_box_config WHERE box_item_id = (SELECT id FROM public.items WHERE code = 'diamond_mystery_box'))
ON CONFLICT DO NOTHING;
INSERT INTO public.mystery_box_rewards (box_item_id, reward_config_id, probability_weight, is_active, mystery_box_config_id)
SELECT
  (SELECT id FROM public.items WHERE code = 'diamond_mystery_box'),
  (SELECT id FROM public.reward_config WHERE code = 'reward_1_50_usdt_jackpot'),
  100,
  TRUE,
  (SELECT id FROM public.mystery_box_config WHERE box_item_id = (SELECT id FROM public.items WHERE code = 'diamond_mystery_box'))
ON CONFLICT DO NOTHING;
