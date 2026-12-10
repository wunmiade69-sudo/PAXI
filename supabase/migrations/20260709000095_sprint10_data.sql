-- ============================================================================
-- PAXI Sprint 10 - Referral Engine, Lucky Draw & Jackpot
-- Data Seeding
-- ============================================================================

-- Insert referral onboarding tasks
INSERT INTO public.referral_onboarding_tasks_config (task_code, description)
VALUES
  (
    'complete_profile',
    'Complete user profile information.'
  ),
  (
    'first_mining_session',
    'Complete the first mining session.'
  ),
  (
    'first_checkin',
    'Perform the first daily check-in.'
  )
ON CONFLICT (task_code) DO NOTHING;

-- Insert a sample lucky draw event
INSERT INTO public.lucky_draw_events (name, entry_cost_amount, entry_currency, max_entries_per_user, starts_at, ends_at, status)
VALUES (
  'Weekly USDT Draw',
  1.00,
  'usdt',
  10,
  now() - INTERVAL '1 day',
  now() + INTERVAL '6 days',
  'active'
)
ON CONFLICT (id) DO NOTHING;

-- Seed the reward configuration referenced by the sample prize.
INSERT INTO public.reward_config (code, label, type, currency_type, amount)
VALUES ('lucky_draw_weekly_usdt_100', 'Weekly Lucky Draw: 100 USDT', 'currency', 'usdt', 100)
ON CONFLICT (code) DO UPDATE SET amount = EXCLUDED.amount, currency_type = EXCLUDED.currency_type;

-- Insert a sample prize for the lucky draw event
INSERT INTO public.lucky_draw_prizes (event_id, rank, reward_config_id, quantity_available)
VALUES (
  (SELECT id FROM public.lucky_draw_events WHERE name = 'Weekly USDT Draw'),
  1,
  (SELECT id FROM public.reward_config WHERE code = 'lucky_draw_weekly_usdt_100'),
  1
)
ON CONFLICT (event_id, rank) DO NOTHING;

-- Insert a sample jackpot pool
INSERT INTO public.jackpot_pools (name, currency, current_amount, seed_amount, status)
VALUES (
  'Progressive USDT Jackpot',
  'usdt',
  100.00,
  10.00,
  'active'
)
ON CONFLICT (name) DO NOTHING;
