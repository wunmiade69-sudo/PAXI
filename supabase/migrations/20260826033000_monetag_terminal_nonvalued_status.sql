-- PAXI Monetag terminal-status repair.
-- Preserve provider-postback-only reward settlement while ensuring a valued
-- callback that is rejected by server cooldown or daily-limit policy cannot
-- leave its session permanently pending in the player UI.

create or replace function public.complete_monetag_reward_session(
  p_tracking_id uuid,
  p_zone_id text,
  p_event_type text,
  p_reward_event_type text,
  p_provider_event jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_session public.monetag_reward_sessions;
  v_config record;
  v_last_event_at timestamptz;
  v_today_count int;
  v_event public.user_ad_events;
begin
  select * into v_session
  from public.monetag_reward_sessions
  where tracking_id = p_tracking_id
  for update;

  if v_session.id is null then
    return jsonb_build_object('status', 'ignored', 'reason', 'unknown_tracking_id');
  end if;

  if v_session.status = 'granted' then
    return jsonb_build_object('status', 'granted', 'event_id', v_session.reward_event_id);
  end if;

  if v_session.status <> 'pending' then
    return jsonb_build_object('status', v_session.status);
  end if;

  if v_session.zone_id <> p_zone_id then
    return jsonb_build_object('status', 'ignored', 'reason', 'zone_mismatch');
  end if;

  if v_session.expires_at < now() then
    update public.monetag_reward_sessions
    set status = 'expired', completed_at = now(), provider_event = p_provider_event, updated_at = now()
    where id = v_session.id;
    return jsonb_build_object('status', 'expired');
  end if;

  if p_event_type <> 'impression' or p_reward_event_type <> 'valued' then
    update public.monetag_reward_sessions
    set status = 'non_valued', completed_at = now(), provider_event = p_provider_event, updated_at = now()
    where id = v_session.id;
    return jsonb_build_object('status', 'non_valued');
  end if;

  select ac.id, ac.reward_amount, ac.reward_currency, ac.daily_limit, ac.cooldown_seconds
  into v_config
  from public.ad_configs ac
  join public.ad_providers ap on ap.id = ac.ad_provider_id
  where ap.name = 'Monetag'
    and ac.ad_type = 'rewarded_video'
    and ap.is_active
    and ac.is_active;

  if v_config.id is null then
    raise exception 'Monetag rewarded ads are unavailable';
  end if;

  select created_at into v_last_event_at
  from public.user_ad_events
  where user_id = v_session.user_id and ad_config_id = v_config.id
  order by created_at desc
  limit 1;

  if v_config.cooldown_seconds > 0
    and v_last_event_at is not null
    and v_last_event_at > now() - make_interval(secs => v_config.cooldown_seconds) then
    update public.monetag_reward_sessions
    set status = 'non_valued', completed_at = now(), provider_event = p_provider_event, updated_at = now()
    where id = v_session.id;
    return jsonb_build_object('status', 'non_valued', 'reason', 'cooldown');
  end if;

  if v_config.daily_limit > 0 then
    select count(*) into v_today_count
    from public.user_ad_events
    where user_id = v_session.user_id
      and ad_config_id = v_config.id
      and created_at > now() - interval '24 hours';

    if v_today_count >= v_config.daily_limit then
      update public.monetag_reward_sessions
      set status = 'non_valued', completed_at = now(), provider_event = p_provider_event, updated_at = now()
      where id = v_session.id;
      return jsonb_build_object('status', 'non_valued', 'reason', 'daily_limit');
    end if;
  end if;

  insert into public.user_ad_events (user_id, ad_config_id, event_type, reward_granted, reward_currency)
  values (v_session.user_id, v_config.id, 'rewarded', v_config.reward_amount, v_config.reward_currency)
  returning * into v_event;

  perform public.wallet_adjust_balance(
    v_session.user_id,
    v_config.reward_currency::public.currency_type,
    'credit',
    v_config.reward_amount,
    'ad_reward',
    v_event.id,
    format('Verified Monetag ad reward: %s', v_session.tracking_id),
    v_session.tracking_id::text
  );

  perform public.report_task_event(v_session.user_id, 'ad_watch', 1);

  update public.monetag_reward_sessions
  set status = 'granted',
      reward_event_id = v_event.id,
      completed_at = now(),
      provider_event = p_provider_event,
      updated_at = now()
  where id = v_session.id;

  insert into public.audit_logs (actor_type, actor_id, action, entity_type, entity_id, after_data)
  values (
    'system', null, 'ad.reward_granted', 'user_ad_events', v_event.id,
    jsonb_build_object(
      'reward_amount', v_config.reward_amount,
      'reward_currency', v_config.reward_currency,
      'provider', 'Monetag',
      'tracking_id', v_session.tracking_id
    )
  );

  return jsonb_build_object('status', 'granted', 'event_id', v_event.id);
end;
$$;

revoke all on function public.complete_monetag_reward_session(uuid, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.complete_monetag_reward_session(uuid, text, text, text, jsonb) to service_role;
