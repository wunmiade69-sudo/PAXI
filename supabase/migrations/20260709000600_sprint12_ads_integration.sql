-- ============================================================================
-- PAXI Database Foundation
-- Migration: Sprint 12 Ads Integration
-- ============================================================================

-- Ad Providers (Monetag, AdsGram)
create table public.ad_providers (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  is_active boolean not null default true,
  config jsonb not null default 
    -- Example config for provider-specific settings
    (
      '{ "api_key": "", "base_url": "" }'
    )::jsonb,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_ad_providers_updated_at
  before update on public.ad_providers
  for each row execute function public.set_updated_at();

alter table public.ad_providers enable row level security;

-- Ad Configurations (reward amounts, daily limits, cooldowns)
create table public.ad_configs (
  id uuid primary key default gen_random_uuid(),
  ad_provider_id uuid not null references public.ad_providers (id) on delete cascade,
  ad_type text not null, -- e.g., 'rewarded_video', 'interstitial'
  reward_amount numeric not null default 0,
  reward_currency text not null default 'points', -- e.g., 'points', 'tokens'
  daily_limit int not null default 0, -- 0 for no limit
  cooldown_seconds int not null default 0, -- seconds
  is_active boolean not null default true,
  metadata jsonb,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index idx_ad_configs_provider_type on public.ad_configs (ad_provider_id, ad_type);

create trigger trg_ad_configs_updated_at
  before update on public.ad_configs
  for each row execute function public.set_updated_at();

alter table public.ad_configs enable row level security;

-- User Ad Events (for tracking daily limits, cooldowns, and reporting)
create table public.user_ad_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  ad_config_id uuid not null references public.ad_configs (id) on delete cascade,
  event_type text not null, -- e.g., 'watched', 'rewarded'
  reward_granted numeric,
  reward_currency text,
  ip_address inet,
  user_agent text,

  created_at timestamptz not null default now()
);

create index idx_user_ad_events_user_id on public.user_ad_events (user_id);
create index idx_user_ad_events_created_at on public.user_ad_events (created_at desc);

alter table public.user_ad_events enable row level security;
create policy "Users can view their own ad events" on public.user_ad_events
  for select to authenticated using (user_id = public.current_user_id());
