-- PAXI - scheduled Telegram and in-app operational alerts
--
-- This migration adds a server-only alert configuration, a deduplication
-- ledger, and a pg_cron/pg_net job that invokes the paxi-alerts Edge Function.
-- No secret is exposed to the browser: the function URL and a generated
-- invocation key live in the private schema only.

create extension if not exists pg_cron with schema extensions;
create extension if not exists pg_net with schema extensions;

create schema if not exists private;

create table if not exists private.paxi_alert_config (
  singleton boolean primary key default true check (singleton = true),
  endpoint_url text not null,
  alert_key text not null,
  admin_telegram_id bigint not null,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into private.paxi_alert_config (
  singleton,
  endpoint_url,
  alert_key,
  admin_telegram_id,
  enabled
)
values (
  true,
  'https://adgfjjrcsutmezzlovad.supabase.co/functions/v1/paxi-alerts',
  encode(gen_random_bytes(32), 'hex'),
  7416266174,
  true
)
on conflict (singleton) do update
set endpoint_url = excluded.endpoint_url,
    admin_telegram_id = excluded.admin_telegram_id,
    enabled = true,
    updated_at = now();

create table if not exists private.paxi_alert_deliveries (
  id uuid primary key default gen_random_uuid(),
  alert_key text not null unique,
  alert_type text not null,
  user_id uuid references public.users(id) on delete set null,
  metadata jsonb not null default '{}'::jsonb,
  delivered_at timestamptz not null default now()
);

create index if not exists idx_paxi_alert_deliveries_type_time
  on private.paxi_alert_deliveries (alert_type, delivered_at desc);

insert into public.notification_types (name, description, default_enabled)
values
  ('vip_expiring_soon', 'Your VIP membership expires soon', true),
  ('mining_session_due', 'Your mining session is ready for attention', true)
on conflict (name) do nothing;

create or replace function public.invoke_paxi_telegram_alerts()
returns bigint
language plpgsql
security definer
set search_path = public, private, extensions
as $$
declare
  v_config private.paxi_alert_config;
  v_request_id bigint;
begin
  select * into v_config
  from private.paxi_alert_config
  where singleton = true
  limit 1;

  if v_config.enabled is not true then
    return null;
  end if;

  select net.http_post(
    url := v_config.endpoint_url,
    body := '{}'::jsonb,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'X-Paxi-Alert-Key', v_config.alert_key
    ),
    timeout_milliseconds := 10000
  ) into v_request_id;

  return v_request_id;
end;
$$;

revoke all on table private.paxi_alert_config from public, anon, authenticated;
revoke all on table private.paxi_alert_deliveries from public, anon, authenticated;
revoke all on function public.invoke_paxi_telegram_alerts() from public, anon, authenticated;
grant execute on function public.invoke_paxi_telegram_alerts() to service_role;

do $$
declare
  v_job_id bigint;
begin
  for v_job_id in
    select jobid from cron.job where jobname = 'paxi-telegram-alerts'
  loop
    perform cron.unschedule(v_job_id);
  end loop;

  perform cron.schedule(
    'paxi-telegram-alerts',
    '*/15 * * * *',
    'select public.invoke_paxi_telegram_alerts();'
  );
end;
$$;
