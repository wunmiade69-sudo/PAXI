-- ============================================================================
-- PAXI Database Foundation
-- Migration: User Trust & Risk System
--
-- Foundational trust/risk infrastructure that later sprints (withdrawal
-- approval, referral validation, anti-cheat, Genesis eligibility, airdrop
-- qualification) will read from. This migration creates state storage,
-- an auditable history/flag trail, and configurable thresholds only -
-- no scoring algorithm or gating logic is implemented here.
--
-- Design decision: trust/risk data is kept in its own tables rather than
-- columns on `users`, and is NOT exposed to the client (no SELECT policy
-- for `authenticated`) - surfacing fraud-detection internals to the user
-- being evaluated would let bad actors reverse-engineer and game the
-- system. It's read by server-side logic and the admin dashboard only.
-- ============================================================================

create type public.risk_level as enum ('low', 'medium', 'high', 'critical');

create type public.trust_review_status as enum (
  'unreviewed',
  'in_review',
  'cleared',
  'restricted',
  'banned'
);

-- ----------------------------------------------------------------------------
-- risk_config
-- Generic key/value store for tunable risk parameters that don't fit a
-- single "score range" shape - e.g. minimum trust score required to
-- withdraw, minimum score for a referral to count, max open fraud flags
-- before auto-restriction, Genesis/airdrop eligibility floors. Every
-- number this system uses at decision time should be looked up from
-- here (or risk_level_thresholds below), never hardcoded in app code.
-- ----------------------------------------------------------------------------
create table public.risk_config (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  value jsonb not null,
  description text,
  is_active boolean not null default true,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.users (id)
);

create trigger trg_risk_config_updated_at
  before update on public.risk_config
  for each row execute function public.set_updated_at();

alter table public.risk_config enable row level security;
-- Admin/internal only - no client SELECT policy.

-- ----------------------------------------------------------------------------
-- risk_level_thresholds
-- Configurable trust_score ranges that map to a risk_level (e.g. score
-- 80-100 -> 'low'). No ranges are seeded - the Architect supplies real
-- thresholds via the admin dashboard.
-- ----------------------------------------------------------------------------
create table public.risk_level_thresholds (
  id uuid primary key default gen_random_uuid(),
  risk_level public.risk_level not null unique,
  min_score numeric(6, 2) not null,
  max_score numeric(6, 2) not null,
  is_active boolean not null default true,
  updated_at timestamptz not null default now(),

  constraint risk_level_thresholds_valid_range check (max_score >= min_score)
);

create trigger trg_risk_level_thresholds_updated_at
  before update on public.risk_level_thresholds
  for each row execute function public.set_updated_at();

alter table public.risk_level_thresholds enable row level security;
-- Admin/internal only - no client SELECT policy.

-- ----------------------------------------------------------------------------
-- user_trust_profiles
-- One row per user holding current trust/risk state. trust_score and
-- risk_level are written by server-side logic (a later sprint) that
-- reads risk_config/risk_level_thresholds to decide new values - this
-- migration only stores the resulting state.
-- ----------------------------------------------------------------------------
create table public.user_trust_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.users (id) on delete cascade,

  trust_score numeric(6, 2) not null default 0,
  risk_level public.risk_level not null default 'low',

  last_risk_check_at timestamptz,
  review_status public.trust_review_status not null default 'unreviewed',
  reviewed_by uuid references public.users (id),
  reviewed_at timestamptz,
  review_notes text,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_user_trust_profiles_user_id on public.user_trust_profiles (user_id);
create index idx_user_trust_profiles_risk_level on public.user_trust_profiles (risk_level);
create index idx_user_trust_profiles_review_status on public.user_trust_profiles (review_status);

create trigger trg_user_trust_profiles_updated_at
  before update on public.user_trust_profiles
  for each row execute function public.set_updated_at();

alter table public.user_trust_profiles enable row level security;
-- Admin/internal only - no client SELECT policy. Gating decisions that
-- depend on this data (e.g. "can I withdraw") are surfaced to the user
-- as an outcome (approved/rejected), never as their raw trust profile.

-- ----------------------------------------------------------------------------
-- user_fraud_flags
-- Individual fraud/risk signals raised against a user, from any source
-- (automated rule, ML model, admin manual flag). Kept separate from
-- user_trust_profiles so the full history of *why* a score changed is
-- queryable, not just the current aggregate state.
-- ----------------------------------------------------------------------------
create table public.user_fraud_flags (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,

  flag_type text not null,
  severity public.risk_level not null,
  description text,

  source_type text not null, -- e.g. 'auto_system', 'ml_model', 'admin'
  source_reference_id uuid,

  is_resolved boolean not null default false,
  resolved_at timestamptz,
  resolved_by uuid references public.users (id),
  resolution_notes text,

  created_at timestamptz not null default now()
);

create index idx_user_fraud_flags_user_id on public.user_fraud_flags (user_id, created_at desc);
create index idx_user_fraud_flags_unresolved on public.user_fraud_flags (user_id, is_resolved);

alter table public.user_fraud_flags enable row level security;
-- Admin/internal only - no client SELECT policy.

-- ----------------------------------------------------------------------------
-- trust_score_history
-- Append-only audit trail of every trust_score change, so scoring
-- decisions remain fully explainable/appealable. Distinct from
-- user_fraud_flags: a flag is a raw signal, a history row is the
-- resulting score change (which may be caused by one or more flags,
-- or by a positive action).
-- ----------------------------------------------------------------------------
create table public.trust_score_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,

  previous_score numeric(6, 2) not null,
  new_score numeric(6, 2) not null,
  delta numeric(6, 2) not null,

  reason text not null,
  reference_type text,
  reference_id uuid,

  created_at timestamptz not null default now(),
  created_by uuid references public.users (id)
);

create index idx_trust_score_history_user_id on public.trust_score_history (user_id, created_at desc);

alter table public.trust_score_history enable row level security;
-- Admin/internal only - no client SELECT policy.

create trigger trg_trust_score_history_immutable_update
  before update on public.trust_score_history
  for each row execute function public.prevent_mutation();

create trigger trg_trust_score_history_immutable_delete
  before delete on public.trust_score_history
  for each row execute function public.prevent_mutation();
