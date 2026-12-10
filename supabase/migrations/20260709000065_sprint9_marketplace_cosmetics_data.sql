-- Insert Cosmetic items
INSERT INTO public.items (category, code, name, description, rarity, is_tradeable, is_active, metadata, max_supply)
VALUES
  (
    'cosmetic',
    'live_space_panda',
    'Live Space Panda Avatar Frame',
    'A vibrant avatar frame featuring a live space panda.',
    'epic',
    TRUE,
    TRUE,
    '{"cosmetic_slot": "avatar_frame"}',
    3000
  ),
  (
    'cosmetic',
    'cyber_panda',
    'Cyber Panda Avatar Frame',
    'A futuristic avatar frame with a cybernetic panda design.',
    'rare',
    TRUE,
    TRUE,
    '{"cosmetic_slot": "avatar_frame"}',
    NULL
  ),
  (
    'cosmetic',
    'neon_panda',
    'Neon Panda Avatar Frame',
    'A glowing neon panda avatar frame.',
    'uncommon',
    TRUE,
    TRUE,
    '{"cosmetic_slot": "avatar_frame"}',
    NULL
  ),
  (
    'cosmetic',
    'samurai_panda',
    'Samurai Panda Avatar Frame',
    'An honorable samurai panda avatar frame.',
    'legendary',
    TRUE,
    TRUE,
    '{"cosmetic_slot": "avatar_frame"}',
    NULL
  ),
  (
    'cosmetic',
    'galaxy_panda',
    'Galaxy Panda Avatar Frame',
    'A cosmic avatar frame with a galaxy panda.',
    'mythic',
    TRUE,
    TRUE,
    '{"cosmetic_slot": "avatar_frame"}',
    NULL
  ),
  (
    'cosmetic',
    'genesis_badge',
    'Genesis Badge',
    'Badge for the first 200 users.',
    'legendary',
    FALSE,
    TRUE,
    '{"cosmetic_slot": "badge_slot"}',
    200
  ),
  (
    'cosmetic',
    'og_badge',
    'OG Badge',
    'Badge for original supporters, achievement reward only.',
    'epic',
    FALSE,
    TRUE,
    '{"cosmetic_slot": "badge_slot"}',
    NULL
  )
ON CONFLICT (code) DO NOTHING;

-- Insert Marketplace items
INSERT INTO public.marketplace_items (item_id, price_amount, price_currency, stock_quantity, is_active)
VALUES
  (
    (SELECT id FROM public.items WHERE code = 'live_space_panda'),
    5.00,
    'usdt',
    3000,
    TRUE
  ),
  (
    (SELECT id FROM public.items WHERE code = 'cyber_panda'),
    3.00,
    'usdt',
    NULL,
    TRUE
  ),
  (
    (SELECT id FROM public.items WHERE code = 'neon_panda'),
    1.00,
    'usdt',
    NULL,
    TRUE
  ),
  (
    (SELECT id FROM public.items WHERE code = 'samurai_panda'),
    10.00,
    'usdt',
    NULL,
    TRUE
  ),
  (
    (SELECT id FROM public.items WHERE code = 'galaxy_panda'),
    15.00,
    'usdt',
    NULL,
    TRUE
  )
ON CONFLICT (item_id) DO NOTHING;

-- Insert main marketplace treasury account
INSERT INTO public.treasury_accounts (name, currency, balance, description, is_active)
VALUES (
  'main_marketplace_treasury',
  'usdt',
  0,
  'Main treasury account for marketplace purchases.',
  TRUE
)
ON CONFLICT (name) DO NOTHING;

;
