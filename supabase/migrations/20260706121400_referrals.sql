-- ============================================================================
-- PAXI Database Foundation
-- Migration: Referral System
-- ============================================================================

create table public.referral_codes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.users (id) on delete cascade,
  code text not null unique,
  created_at timestamptz not null default now()
);

create index idx_referral_codes_code on public.referral_codes (code);

alter table public.referral_codes enable row level security;

create policy "users can view their own referral code"
  on public.referral_codes for select
  to authenticated
  using (user_id = public.current_user_id());

-- ----------------------------------------------------------------------------
-- referral_relationships
-- One row per referee - a user can only ever have one referrer,
-- enforced by the unique constraint on referee_id.
-- ----------------------------------------------------------------------------
create table public.referral_relationships (
  id uuid primary key default gen_random_uuid(),
  referrer_id uuid not null references public.users (id) on delete cascade,
  referee_id uuid not null unique references public.users (id) on delete cascade,
  referral_code_id uuid references public.referral_codes (id),
  created_at timestamptz not null default now(),

  constraint referral_relationships_no_self_referral check (referrer_id <> referee_id)
);

create index idx_referral_relationships_referrer on public.referral_relationships (referrer_id);

alter table public.referral_relationships enable row level security;

create policy "users can view relationships where they are referrer or referee"
  on public.referral_relationships for select
  to authenticated
  using (
    referrer_id = public.current_user_id()
    or referee_id = public.current_user_id()
  );

-- ----------------------------------------------------------------------------
-- referral_milestone_config
-- Milestone-based rewards for hitting N referrals (e.g. "invite 5
-- friends"). No thresholds/rewards are seeded here.
-- ----------------------------------------------------------------------------
create table public.referral_milestone_config (
  id uuid primary key default gen_random_uuid(),
  milestone_count int not null unique check (milestone_count > 0),
  reward_config_id uuid not null references public.reward_config (id),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_referral_milestone_config_updated_at
  before update on public.referral_milestone_config
  for each row execute function public.set_updated_at();

alter table public.referral_milestone_config enable row level security;

create policy "active referral milestones are readable by authenticated users"
  on public.referral_milestone_config for select
  to authenticated
  using (is_active = true);

-- ----------------------------------------------------------------------------
-- referral_commission_config
-- Ongoing commission rate for referee activity (e.g. a % of what the
-- referee earns from mining, or deposits). event_type is free-text so
-- new commissionable events can be added without a migration.
-- ----------------------------------------------------------------------------
create table public.referral_commission_config (
  id uuid primary key default gen_random_uuid(),
  event_type text not null unique,
  commission_percentage numeric(6, 3) not null check (commission_percentage >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_referral_commission_config_updated_at
  before update on public.referral_commission_config
  for each row execute function public.set_updated_at();

alter table public.referral_commission_config enable row level security;

create policy "active referral commission config is readable by authenticated users"
  on public.referral_commission_config for select
  to authenticated
  using (is_active = true);

-- ----------------------------------------------------------------------------
-- referral_reward_logs
-- Append-only log of every referral reward actually paid out (milestone
-- or commission), so payouts are fully auditable.
-- ----------------------------------------------------------------------------
create table public.referral_reward_logs (
  id uuid primary key default gen_random_uuid(),
  referrer_id uuid not null references public.users (id) on delete cascade,
  referee_id uuid references public.users (id),

  source_type text not null, -- e.g. 'milestone', 'commission'
  source_reference_id uuid,

  currency public.currency_type,
  amount numeric(30, 8),
  reward_config_id uuid references public.reward_config (id),

  created_at timestamptz not null default now()
);

create index idx_referral_reward_logs_referrer on public.referral_reward_logs (referrer_id, created_at desc);

alter table public.referral_reward_logs enable row level security;

create policy "users can view their own referral reward logs"
  on public.referral_reward_logs for select
  to authenticated
  using (referrer_id = public.current_user_id());

create trigger trg_referral_reward_logs_immutable_update
  before update on public.referral_reward_logs
  for each row execute function public.prevent_mutation();

create trigger trg_referral_reward_logs_immutable_delete
  before delete on public.referral_reward_logs
  for each row execute function public.prevent_mutation();
