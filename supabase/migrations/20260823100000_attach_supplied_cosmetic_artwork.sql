-- User-supplied PAXI cosmetic artwork, prepared as project-managed external assets.
-- This updates only the five existing seeded cosmetic catalog records; it does not
-- create items, grant inventory, alter rarity, price, supply, ownership, or listing state.

UPDATE public.items AS item
SET
  metadata = item.metadata || jsonb_build_object('artwork_url', artwork.artwork_url),
  updated_at = now()
FROM (
  VALUES
    ('live_space_panda', '/manus-storage/paxi-moonwalker_94c6ab3e.png'),
    ('cyber_panda', '/manus-storage/paxi-portrait-06_f5253f3b.png'),
    ('neon_panda', '/manus-storage/paxi-innovator_a438a8f9.png'),
    ('samurai_panda', '/manus-storage/paxi-portrait-07_1ac55b2e.png'),
    ('galaxy_panda', '/manus-storage/paxi-portrait-08_02324aa5.png')
) AS artwork(code, artwork_url)
WHERE item.code = artwork.code
  AND item.category = 'cosmetic';
