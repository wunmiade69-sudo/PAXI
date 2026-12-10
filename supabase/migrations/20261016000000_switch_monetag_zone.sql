-- PAXI Season 0: corrected Monetag rewarded-interstitial zone.
-- The previous zone 11044682 was incorrect for the live publisher account.

update public.ad_configs ac
set metadata = coalesce(ac.metadata, '{}'::jsonb)
  || jsonb_build_object('sdk_zone_id', '11102556')
from public.ad_providers ap
where ac.ad_provider_id = ap.id
  and ap.name = 'Monetag'
  and ac.ad_type = 'rewarded_video';
