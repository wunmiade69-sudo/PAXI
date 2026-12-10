-- ============================================================================
-- PAXI - Season 0 Tokenomics Seed
--
-- Translates the Season 0 allocation table (2,000,000 PAXI, 180 days) into
-- the app's real reward_pools + treasury_accounts tables - the ones the
-- admin panel's Reward Pools and Treasury sections actually read/write.
--
-- Deliberately does NOT create a separate `pool_state` table: reward_pools
-- (total_allocated vs total_distributed, enforced by a CHECK constraint)
-- already does that job, and reward_pool_transactions is the ledger. Two
-- parallel pool-tracking tables would drift out of sync with each other.
--
-- Currency: PAXI is the app's token, mapped to currency_type = 'tokens'
-- throughout (there's no separate on-chain PAXI currency type - USDT is
-- the only real-money currency in this schema).
-- ============================================================================

do $$
declare
  v_season_id uuid;
begin
  insert into public.seasons (season_number, name, starts_at, ends_at, status, is_active)
  values (0, 'Season 0', now(), now() + interval '180 days', 'active', true)
  on conflict (season_number) do update set is_active = true
  returning id into v_season_id;

  if v_season_id is null then
    select id into v_season_id from public.seasons where season_number = 0;
  end if;

  insert into public.reward_pools (season_id, name, category, currency, total_allocated, total_distributed, is_active)
  values
    (v_season_id, 'VIP Mining Pool',       'vip_mining',     'tokens', 300000, 0, true),
    (v_season_id, 'Daily Missions Pool',   'daily_missions', 'tokens', 300000, 0, true),
    (v_season_id, 'Daily Check-in Pool',   'daily_checkin',  'tokens', 240000, 0, true),
    (v_season_id, 'Tasks Pool',            'tasks',          'tokens', 180000, 0, true),
    (v_season_id, 'Spin Wheel Pool',       'spin_wheel',     'tokens', 144000, 0, true),
    (v_season_id, 'Mystery Boxes Pool',    'mystery_boxes',  'tokens', 96000, 0, true),
    (v_season_id, 'Events Pool',           'events',         'tokens', 84000, 0, true),
    (v_season_id, 'Achievements Pool',     'achievements',   'tokens', 72000, 0, true),
    (v_season_id, 'Secret Codes Pool',     'secret_codes',   'tokens', 48000, 0, true),
    (v_season_id, 'Mining Pool (Free)',    'mining',         'tokens', 36000, 0, true)
  on conflict (name) do update set
    total_allocated = excluded.total_allocated,
    season_id = excluded.season_id,
    is_active = true;

  insert into public.treasury_accounts (name, currency, balance, description, is_active)
  values ('Season 0 Reserve', 'tokens', 500000, 'Held back from Season 0''s 2,000,000 PAXI cap for future seasons.', true)
  on conflict (name) do update set balance = excluded.balance;
end $$;
