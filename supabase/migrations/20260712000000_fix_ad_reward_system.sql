-- PAXI - Fix the ads system (report-ad-event).
--
-- The original report-ad-event Edge Function had two real bugs:
--   1. It trusted a client-supplied `userId` instead of resolving the
--      caller's identity server-side - anyone could credit rewards to
--      any account.
--   2. It logged an audit entry saying "ad.reward_granted" but never
--      actually called anything that credits the wallet. The reward
--      was recorded as granted and nothing was granted.
-- This migration adds the RPC that does it correctly; the Edge
-- Function is updated separately to call it instead of writing to the
-- tables directly. Also seeds Monetag's provider/config row, since
-- ad_providers/ad_configs had no seed data at all.

insert into public.ad_providers (name, is_active)
values ('Monetag', true)
on conflict (name) do nothing;

insert into public.ad_configs (ad_provider_id, ad_type, reward_amount, reward_currency, daily_limit, cooldown_seconds)
select id, 'rewarded_video', 20, 'points', 15, 20
from public.ad_providers
where name = 'Monetag'
on conflict (ad_provider_id, ad_type) do nothing;

create or replace function public.claim_ad_event_reward(
  p_user_id uuid,
  p_ad_provider_name text,
  p_ad_type text,
  p_ip_address text,
  p_user_agent text,
  p_idempotency_key text
)
returns public.user_ad_events
language plpgsql
security definer
set search_path = public
as $$
declare
  v_config record;
  v_last_event_at timestamptz;
  v_today_count int;
  v_event public.user_ad_events;
begin
  select ac.id, ac.reward_amount, ac.reward_currency, ac.daily_limit, ac.cooldown_seconds
  into v_config
  from public.ad_configs ac
  join public.ad_providers ap on ap.id = ac.ad_provider_id
  where ap.name = p_ad_provider_name
    and ac.ad_type = p_ad_type
    and ac.is_active
    and ap.is_active;

  if v_config.id is null then
    raise exception 'No active ad config for % / %', p_ad_provider_name, p_ad_type;
  end if;

  if v_config.cooldown_seconds > 0 then
    select created_at into v_last_event_at
    from public.user_ad_events
    where user_id = p_user_id and ad_config_id = v_config.id
    order by created_at desc
    limit 1;

    if v_last_event_at is not null
      and v_last_event_at > now() - make_interval(secs => v_config.cooldown_seconds) then
      raise exception 'Please wait before watching another ad';
    end if;
  end if;

  if v_config.daily_limit > 0 then
    select count(*) into v_today_count
    from public.user_ad_events
    where user_id = p_user_id
      and ad_config_id = v_config.id
      and created_at > now() - interval '24 hours';

    if v_today_count >= v_config.daily_limit then
      raise exception 'Daily ad reward limit reached';
    end if;
  end if;

  insert into public.user_ad_events (user_id, ad_config_id, event_type, reward_granted, reward_currency, ip_address, user_agent)
  values (
    p_user_id,
    v_config.id,
    'rewarded',
    nullif(v_config.reward_amount, 0),
    v_config.reward_currency,
    nullif(p_ip_address, '')::inet,
    p_user_agent
  )
  returning * into v_event;

  if v_config.reward_amount > 0 then
    perform public.wallet_adjust_balance(
      p_user_id,
      v_config.reward_currency::public.currency_type,
      'credit',
      v_config.reward_amount,
      'ad_reward',
      v_event.id,
      format('Ad reward: %s / %s', p_ad_provider_name, p_ad_type),
      p_idempotency_key
    );
  end if;

  perform public.report_task_event(p_user_id, 'ad_watch', 1);

  insert into public.audit_logs (actor_type, actor_id, action, entity_type, entity_id, after_data, ip_address, user_agent)
  values (
    'system', null, 'ad.reward_granted', 'user_ad_events', v_event.id,
    jsonb_build_object(
      'reward_amount', v_config.reward_amount,
      'reward_currency', v_config.reward_currency,
      'provider', p_ad_provider_name
    ),
    nullif(p_ip_address, '')::inet,
    p_user_agent
  );

  return v_event;
end;
$$;

revoke execute on function public.claim_ad_event_reward(uuid, text, text, text, text, text) from public;
grant execute on function public.claim_ad_event_reward(uuid, text, text, text, text, text) to service_role;
