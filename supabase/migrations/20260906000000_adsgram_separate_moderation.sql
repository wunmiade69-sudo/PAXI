-- Keep AdsGram economically separate from Monetag while its TMA platform is in moderation.
-- Monetag remains the only active verified-ad settlement provider until AdsGram is approved.

insert into public.ad_providers (name, is_active, config)
values (
  'AdsGram',
  false,
  jsonb_build_object(
    'platform_id', '43788',
    'block_id', '56621',
    'platform_type', 'TMA',
    'moderation_status', 'in_moderation',
    'reward_callback_configured', false
  )
)
on conflict (name) do update set
  is_active = false,
  config = coalesce(public.ad_providers.config, '{}'::jsonb) || excluded.config,
  updated_at = now();

insert into public.ad_configs (
  ad_provider_id,
  ad_type,
  reward_amount,
  reward_currency,
  daily_limit,
  cooldown_seconds,
  is_active,
  metadata
)
select
  id,
  'rewarded_video',
  50,
  'points',
  15,
  15,
  false,
  jsonb_build_object(
    'platform_id', '43788',
    'block_id', '56621',
    'platform_type', 'TMA',
    'moderation_status', 'in_moderation',
    'settlement_mode', 'server_reward_url_required'
  )
from public.ad_providers
where name = 'AdsGram'
on conflict (ad_provider_id, ad_type) do update set
  reward_amount = excluded.reward_amount,
  reward_currency = excluded.reward_currency,
  daily_limit = excluded.daily_limit,
  cooldown_seconds = excluded.cooldown_seconds,
  is_active = false,
  metadata = coalesce(public.ad_configs.metadata, '{}'::jsonb) || excluded.metadata,
  updated_at = now();

-- Reassert Monetag as the independent active provider with its existing 100-point policy.
update public.ad_providers
set is_active = true, updated_at = now()
where name = 'Monetag';

update public.ad_configs
set reward_amount = 100,
    reward_currency = 'points',
    daily_limit = 15,
    is_active = true,
    metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object('provider_policy', 'monetag_100_points_verified_postback'),
    updated_at = now()
where ad_provider_id = (select id from public.ad_providers where name = 'Monetag')
  and ad_type = 'rewarded_video';
