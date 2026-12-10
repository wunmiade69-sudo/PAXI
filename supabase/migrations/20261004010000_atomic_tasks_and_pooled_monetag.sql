-- PAXI Season 0: atomic administrator task writes and pool-backed Monetag rewards.

alter table public.ad_configs
  add column if not exists reward_config_id uuid references public.reward_config(id),
  add column if not exists reward_pool_id uuid references public.reward_pools(id);

update public.reward_config
set amount = 100,
    currency_type = 'points',
    type = 'currency',
    is_active = true,
    label = 'Monetag Ad Watch Reward'
where code = 'ad_watch_reward';

insert into public.reward_config (code, label, type, currency_type, amount, description, is_active)
select 'ad_watch_reward', 'Monetag Ad Watch Reward', 'currency', 'points', 100,
       'Pool-backed points reward for a verified Monetag rewarded ad view.', true
where not exists (select 1 from public.reward_config where code = 'ad_watch_reward');

insert into public.reward_pools (name, category, currency, total_allocated, is_active)
values ('ad_watch_points_pool', 'ad', 'points', 10000000, true)
on conflict (name) do update set is_active = true;

update public.ad_configs ac
set reward_config_id = rc.id,
    reward_pool_id = rp.id,
    metadata = coalesce(ac.metadata, '{}'::jsonb)
      || jsonb_build_object('request_var_prefix', 'paxi_watch_ad', 'daily_limit_window', 'utc_calendar_day')
from public.ad_providers ap,
     public.reward_config rc,
     public.reward_pools rp
where ac.ad_provider_id = ap.id
  and ap.name = 'Monetag'
  and ac.ad_type = 'rewarded_video'
  and rc.code = 'ad_watch_reward'
  and rp.name = 'ad_watch_points_pool';

create or replace function public.start_monetag_reward_session(
  p_user_id uuid,
  p_zone_id text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_config record;
  v_existing record;
  v_label text;
  v_today_count integer;
begin
  select ac.id, ac.reward_amount, ac.reward_currency, ac.daily_limit,
    ac.cooldown_seconds, ac.metadata
  into v_config
  from public.ad_configs ac join public.ad_providers ap on ap.id=ac.ad_provider_id
  where ap.name='Monetag' and ac.ad_type='rewarded_video' and ap.is_active and ac.is_active;
  if v_config.id is null then raise exception 'Monetag rewarded ads are unavailable'; end if;

  select tracking_id, request_var, reward_amount, reward_currency, expires_at
  into v_existing from public.monetag_reward_sessions
  where user_id=p_user_id and status='pending' and expires_at > now()
  order by created_at desc limit 1;
  if v_existing.tracking_id is not null then
    return jsonb_build_object('tracking_id',v_existing.tracking_id,'request_var',v_existing.request_var,
      'reward_amount',v_existing.reward_amount,'reward_currency',v_existing.reward_currency,'expires_at',v_existing.expires_at);
  end if;

  if v_config.cooldown_seconds > 0 and exists (
    select 1 from public.user_ad_events where user_id=p_user_id and ad_config_id=v_config.id
      and created_at > now() - make_interval(secs => v_config.cooldown_seconds)
  ) then raise exception 'Please wait before watching another ad'; end if;

  if v_config.daily_limit > 0 then
    select count(*) into v_today_count from public.user_ad_events
    where user_id=p_user_id and ad_config_id=v_config.id
      and (created_at at time zone 'utc')::date = (now() at time zone 'utc')::date;
    if v_today_count >= v_config.daily_limit then raise exception 'Daily ad reward limit reached'; end if;
  end if;

  v_label := coalesce(nullif(v_config.metadata->>'request_var', ''),
    coalesce(nullif(v_config.metadata->>'request_var_prefix', ''), 'paxi_watch_ad')
      || '_' || regexp_replace(v_config.reward_amount::text, '\.?0+$', '', 'g')
      || '_' || lower(v_config.reward_currency));
  insert into public.monetag_reward_sessions (tracking_id,user_id,zone_id,request_var,reward_amount,reward_currency,expires_at)
  values (gen_random_uuid(),p_user_id,p_zone_id,v_label,v_config.reward_amount,v_config.reward_currency,now()+interval '30 minutes')
  returning tracking_id,request_var,reward_amount,reward_currency,expires_at into v_existing;
  return jsonb_build_object('tracking_id',v_existing.tracking_id,'request_var',v_existing.request_var,
    'reward_amount',v_existing.reward_amount,'reward_currency',v_existing.reward_currency,'expires_at',v_existing.expires_at);
end;
$$;

revoke all on function public.start_monetag_reward_session(uuid,text) from public, anon, authenticated;
grant execute on function public.start_monetag_reward_session(uuid,text) to service_role;

-- A single transaction owns the task row and its target row. The Edge Function
-- performs the detailed input validation; this RPC provides the atomic boundary.
create or replace function public.admin_upsert_task_atomic(
  p_task jsonb,
  p_telegram_target jsonb,
  p_social_target jsonb
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_task_id uuid;
  v_frequency public.task_frequency;
  v_requirement_type text;
  v_reward_pool_id uuid;
  v_season_id uuid;
begin
  v_task_id := nullif(p_task->>'id', '')::uuid;
  v_frequency := (p_task->>'frequency')::public.task_frequency;
  v_requirement_type := p_task->>'requirement_type';
  v_reward_pool_id := nullif(p_task->>'reward_pool_id', '')::uuid;
  v_season_id := nullif(p_task->>'season_id', '')::uuid;

  if v_task_id is null then
    insert into public.tasks (
      code, title, description, frequency, requirement_type,
      requirement_value, reward_config_id, reward_pool_id, season_id,
      sort_order, is_active
    ) values (
      p_task->>'code', p_task->>'title', nullif(p_task->>'description', ''),
      v_frequency, v_requirement_type, (p_task->>'requirement_value')::numeric,
      (p_task->>'reward_config_id')::uuid, v_reward_pool_id, v_season_id,
      coalesce((p_task->>'sort_order')::integer, 0), coalesce((p_task->>'is_active')::boolean, true)
    ) returning id into v_task_id;
  else
    update public.tasks set
      code = p_task->>'code',
      title = p_task->>'title',
      description = nullif(p_task->>'description', ''),
      frequency = v_frequency,
      requirement_type = v_requirement_type,
      requirement_value = (p_task->>'requirement_value')::numeric,
      reward_config_id = (p_task->>'reward_config_id')::uuid,
      reward_pool_id = v_reward_pool_id,
      season_id = v_season_id,
      sort_order = coalesce((p_task->>'sort_order')::integer, 0),
      is_active = coalesce((p_task->>'is_active')::boolean, true)
    where id = v_task_id;
    if not found then raise exception 'Task not found'; end if;
  end if;

  if v_requirement_type = 'telegram_membership' then
    insert into public.telegram_task_targets (task_id, chat_id, chat_label, join_url)
    values (
      v_task_id, (p_telegram_target->>'chat_id')::bigint,
      p_telegram_target->>'chat_label', p_telegram_target->>'join_url'
    )
    on conflict (task_id) do update set
      chat_id = excluded.chat_id, chat_label = excluded.chat_label,
      join_url = excluded.join_url, updated_at = now();
    delete from public.manual_social_task_targets where task_id = v_task_id;
  elsif v_requirement_type = 'manual_social_evidence' then
    insert into public.manual_social_task_targets (
      task_id, provider, target_identifier, target_label, target_url, instructions
    ) values (
      v_task_id, p_social_target->>'provider', p_social_target->>'target_identifier',
      p_social_target->>'target_label', p_social_target->>'target_url',
      nullif(p_social_target->>'instructions', '')
    )
    on conflict (task_id) do update set
      provider = excluded.provider, target_identifier = excluded.target_identifier,
      target_label = excluded.target_label, target_url = excluded.target_url,
      instructions = excluded.instructions, updated_at = now();
    delete from public.telegram_task_targets where task_id = v_task_id;
  else
    delete from public.telegram_task_targets where task_id = v_task_id;
    delete from public.manual_social_task_targets where task_id = v_task_id;
  end if;

  return v_task_id;
end;
$$;

revoke all on function public.admin_upsert_task_atomic(jsonb, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.admin_upsert_task_atomic(jsonb, jsonb, jsonb) to service_role;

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
  v_event public.user_ad_events;
  v_reward_claim public.reward_claims;
begin
  select * into v_session from public.monetag_reward_sessions
  where tracking_id = p_tracking_id for update;
  if v_session.id is null then return jsonb_build_object('status','ignored','reason','unknown_tracking_id'); end if;
  if v_session.status = 'granted' then return jsonb_build_object('status','granted','event_id',v_session.reward_event_id); end if;
  if v_session.status <> 'pending' then return jsonb_build_object('status',v_session.status); end if;
  if v_session.zone_id <> p_zone_id then return jsonb_build_object('status','ignored','reason','zone_mismatch'); end if;
  if v_session.expires_at < now() then
    update public.monetag_reward_sessions set status='expired', completed_at=now(), provider_event=p_provider_event, updated_at=now() where id=v_session.id;
    return jsonb_build_object('status','expired');
  end if;

  -- Ignore click, start, and other provider callbacks. Only an impression can
  -- close a session, and only a confirmed non-valued impression is terminal.
  if p_event_type <> 'impression' then
    return jsonb_build_object('status','pending','reason','awaiting_impression');
  end if;
  if p_reward_event_type <> 'valued' then
    update public.monetag_reward_sessions set status='non_valued', completed_at=now(), provider_event=p_provider_event, updated_at=now() where id=v_session.id;
    return jsonb_build_object('status','non_valued');
  end if;

  select ac.id, ac.reward_config_id, ac.reward_pool_id, ac.daily_limit, ac.cooldown_seconds
  into v_config
  from public.ad_configs ac join public.ad_providers ap on ap.id=ac.ad_provider_id
  where ap.name='Monetag' and ac.ad_type='rewarded_video' and ap.is_active and ac.is_active;
  if v_config.id is null or v_config.reward_config_id is null or v_config.reward_pool_id is null then
    raise exception 'Monetag reward is not fully configured';
  end if;

  if v_config.cooldown_seconds > 0 and exists (
    select 1 from public.user_ad_events
    where user_id=v_session.user_id and ad_config_id=v_config.id
      and created_at > now() - make_interval(secs => v_config.cooldown_seconds)
  ) then
    return jsonb_build_object('status','pending','reason','cooldown');
  end if;

  if v_config.daily_limit > 0 and (
    select count(*) from public.user_ad_events
    where user_id=v_session.user_id and ad_config_id=v_config.id
      and (created_at at time zone 'utc')::date = (now() at time zone 'utc')::date
  ) >= v_config.daily_limit then
    return jsonb_build_object('status','pending','reason','daily_limit');
  end if;

  insert into public.user_ad_events (user_id, ad_config_id, event_type, reward_granted, reward_currency)
  values (v_session.user_id, v_config.id, 'rewarded', v_session.reward_amount, v_session.reward_currency)
  returning * into v_event;

  select * into v_reward_claim from public.grant_reward(
    v_session.user_id, v_config.reward_config_id, v_config.reward_pool_id,
    'ad_reward', v_event.id, 'monetag:' || v_session.tracking_id::text
  );

  update public.monetag_reward_sessions set status='granted', reward_event_id=v_event.id,
    completed_at=now(), provider_event=p_provider_event, updated_at=now() where id=v_session.id;
  perform public.report_task_event(v_session.user_id, 'ad_watch', 1);
  insert into public.audit_logs (actor_type, action, entity_type, entity_id, after_data)
  values ('system','ad.reward_granted','user_ad_events',v_event.id,
    jsonb_build_object('provider','Monetag','tracking_id',v_session.tracking_id,'reward_claim_id',v_reward_claim.id,'reward_pool_id',v_config.reward_pool_id));
  return jsonb_build_object('status','granted','event_id',v_event.id);
end;
$$;

revoke all on function public.complete_monetag_reward_session(uuid,text,text,text,jsonb) from public, anon, authenticated;
grant execute on function public.complete_monetag_reward_session(uuid,text,text,text,jsonb) to service_role;
