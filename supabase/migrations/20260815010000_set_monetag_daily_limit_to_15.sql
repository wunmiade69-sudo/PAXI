-- PAXI Monetag policy: users can receive at most 15 verified 100-point rewards daily.
update public.ad_configs
set daily_limit = 15,
    updated_at = now()
where ad_type = 'rewarded_video'
  and ad_provider_id = (
    select id from public.ad_providers where name = 'Monetag'
  );
