-- PAXI - Verified Monetag reward and automatic interstitial controls.
-- Preserves the existing ad interface while removing client-trusted credits.

create table if not exists public.monetag_reward_sessions (
  id uuid primary key default gen_random_uuid(),
  tracking_id uuid not null unique,
  user_id uuid not null references public.users(id) on delete cascade,
  zone_id text not null,
  request_var text not null,
  status text not null default 'pending' check (status in ('pending', 'granted', 'non_valued', 'expired')),
  reward_amount numeric not null,
  reward_currency text not null,
  reward_event_id uuid references public.user_ad_events(id) on delete set null,
  provider_event jsonb,
  expires_at timestamptz not null,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_monetag_reward_sessions_user_status
  on public.monetag_reward_sessions (user_id, status, created_at desc);

alter table public.monetag_reward_sessions enable row level security;

create table if not exists public.automatic_ad_cooldowns (
  user_id uuid primary key references public.users(id) on delete cascade,
  next_eligible_at timestamptz not null,
  updated_at timestamptz not null default now()
);

alter table public.automatic_ad_cooldowns enable row level security;

insert into public.ad_providers (name, is_active)
values ('Monetag', true)
on conflict (name) do update set is_active = true;

insert into public.ad_configs (
  ad_provider_id, ad_type, reward_amount, reward_currency, daily_limit, cooldown_seconds, metadata
)
select id, 'rewarded_video', 100, 'points', 15, 15,
  jsonb_build_object('sdk_zone_id', '11044682', 'format', 'rewarded_interstitial')
from public.ad_providers
where name = 'Monetag'
on conflict (ad_provider_id, ad_type) do update
set reward_amount = excluded.reward_amount,
    reward_currency = excluded.reward_currency,
    metadata = coalesce(public.ad_configs.metadata, '{}'::jsonb) || excluded.metadata,
    updated_at = now();

create or replace function public.arm_automatic_ad_cooldown(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_next_eligible_at timestamptz;
begin
  insert into public.automatic_ad_cooldowns (user_id, next_eligible_at)
  values (p_user_id, now() + interval '40 minutes')
  on conflict (user_id) do update set updated_at = now()
  returning next_eligible_at into v_next_eligible_at;

  return jsonb_build_object('next_eligible_at', v_next_eligible_at);
end;
$$;

create or replace function public.claim_automatic_ad_cooldown(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_next_eligible_at timestamptz;
begin
  perform public.arm_automatic_ad_cooldown(p_user_id);

  select next_eligible_at
  into v_next_eligible_at
  from public.automatic_ad_cooldowns
  where user_id = p_user_id
  for update;

  if v_next_eligible_at > now() then
    return jsonb_build_object('granted', false, 'next_eligible_at', v_next_eligible_at);
  end if;

  v_next_eligible_at := now() + interval '40 minutes';
  update public.automatic_ad_cooldowns
  set next_eligible_at = v_next_eligible_at, updated_at = now()
  where user_id = p_user_id;

  return jsonb_build_object('granted', true, 'next_eligible_at', v_next_eligible_at);
end;
$$;

create or replace function public.start_monetag_reward_session(
  p_user_id uuid,
  p_zone_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_config record;
  v_existing record;
  v_last_event_at timestamptz;
  v_today_count int;
begin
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

  select tracking_id, request_var, reward_amount, reward_currency, expires_at
  into v_existing
  from public.monetag_reward_sessions
  where user_id = p_user_id
    and status = 'pending'
    and expires_at > now()
  order by created_at desc
  limit 1;

  if v_existing.tracking_id is not null then
    return jsonb_build_object(
      'tracking_id', v_existing.tracking_id,
      'request_var', v_existing.request_var,
      'reward_amount', v_existing.reward_amount,
      'reward_currency', v_existing.reward_currency,
      'expires_at', v_existing.expires_at
    );
  end if;

  select created_at into v_last_event_at
  from public.user_ad_events
  where user_id = p_user_id and ad_config_id = v_config.id
  order by created_at desc
  limit 1;

  if v_config.cooldown_seconds > 0
    and v_last_event_at is not null
    and v_last_event_at > now() - make_interval(secs => v_config.cooldown_seconds) then
    raise exception 'Please wait before watching another ad';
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

  insert into public.monetag_reward_sessions (
    tracking_id, user_id, zone_id, request_var, reward_amount, reward_currency, expires_at
  ) values (
    gen_random_uuid(), p_user_id, p_zone_id, 'paxi_watch_ad_100_points',
    v_config.reward_amount, v_config.reward_currency, now() + interval '30 minutes'
  )
  returning tracking_id, request_var, reward_amount, reward_currency, expires_at
  into v_existing;

  return jsonb_build_object(
    'tracking_id', v_existing.tracking_id,
    'request_var', v_existing.request_var,
    'reward_amount', v_existing.reward_amount,
    'reward_currency', v_existing.reward_currency,
    'expires_at', v_existing.expires_at
  );
end;
$$;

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
set search_path = public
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
    return jsonb_build_object('status', 'non_valued', 'reason', 'cooldown');
  end if;

  if v_config.daily_limit > 0 then
    select count(*) into v_today_count
    from public.user_ad_events
    where user_id = v_session.user_id
      and ad_config_id = v_config.id
      and created_at > now() - interval '24 hours';

    if v_today_count >= v_config.daily_limit then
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

revoke all on function public.arm_automatic_ad_cooldown(uuid) from public;
revoke all on function public.claim_automatic_ad_cooldown(uuid) from public;
revoke all on function public.start_monetag_reward_session(uuid, text) from public;
revoke all on function public.complete_monetag_reward_session(uuid, text, text, text, jsonb) from public;
grant execute on function public.arm_automatic_ad_cooldown(uuid) to service_role;
grant execute on function public.claim_automatic_ad_cooldown(uuid) to service_role;
grant execute on function public.start_monetag_reward_session(uuid, text) to service_role;
grant execute on function public.complete_monetag_reward_session(uuid, text, text, text, jsonb) to service_role;
