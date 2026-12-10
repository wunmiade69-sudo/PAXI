-- PAXI Database Foundation
-- Migration: Sprint 12 Emergency Controls (Feature Flags)
-- ============================================================================

-- Feature Flags for Emergency Controls
-- The foundation migration already creates public.feature_flags with a richer
-- rollout-aware schema. Add only the fields needed by this emergency-control
-- feature and retain its existing trigger/policies.
alter table public.feature_flags
  add column if not exists last_updated_by uuid references public.admin_users (id) on delete set null,
  add column if not exists created_at timestamptz not null default now();

create unique index if not exists feature_flags_name_unique on public.feature_flags (name);

-- Insert default emergency control feature flags.
-- The flags are private operational controls; backend functions manage them.
insert into public.feature_flags (key, name, is_enabled, description, is_public) values
(
  'maintenance_mode',
  'maintenance_mode',
  false,
  'Enables/disables maintenance mode for the entire application.',
  false
),
(
  'pause_mining',
  'pause_mining',
  false,
  'Pauses/resumes all mining activities.',
  false
),
(
  'pause_spins',
  'pause_spins',
  false,
  'Pauses/resumes spin wheel functionality.',
  false
),
(
  'pause_marketplace',
  'pause_marketplace',
  false,
  'Pauses/resumes marketplace transactions.',
  false
),
(
  'pause_withdrawals',
  'pause_withdrawals',
  false,
  'Pauses/resumes user withdrawals.',
  false
),
(
  'pause_deposits',
  'pause_deposits',
  false,
  'Pauses/resumes user deposits.',
  false
),
(
  'pause_referrals',
  'pause_referrals',
  false,
  'Pauses/resumes referral system activities.',
  false
),
(
  'pause_lucky_draw',
  'pause_lucky_draw',
  false,
  'Pauses/resumes lucky draw events.',
  false
),
(
  'pause_jackpot',
  'pause_jackpot',
  false,
  'Pauses/resumes jackpot functionality.',
  false
),
(
  'pause_ads',
  'pause_ads',
  false,
  'Pauses/resumes ad integrations (Monetag, AdsGram).',
  false
),
(
  'pause_vip_purchases',
  'pause_vip_purchases',
  false,
  'Pauses/resumes VIP membership purchases.',
  false
)
ON CONFLICT (key) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  is_public = EXCLUDED.is_public;
