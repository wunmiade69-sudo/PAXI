-- PAXI referral-v2 policy: 200 valid referrals grants a two-month VIP 1 trial.
-- This is configuration-only and does not backfill or grant historical rewards.

update public.referral_milestone_config
set reward_config_id = null,
    bonus_reward_config_id = null,
    reward_pool_id = null,
    vip_trial_tier_id = (
      select id
      from public.vip_tiers
      where code = 'vip1'
        and is_active = true
      limit 1
    ),
    vip_trial_days = 60,
    is_active = true,
    program_key = 'referral_v2',
    effective_from = coalesce(effective_from, now()),
    updated_at = now()
where milestone_count = 200
  and program_key = 'referral_v2';
