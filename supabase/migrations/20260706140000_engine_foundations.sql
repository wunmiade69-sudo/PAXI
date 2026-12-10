-- ============================================================================
-- PAXI Sprint 3 - Wallet / Reward / Treasury / Reward Pool Engines
-- Part 1: Idempotency infrastructure + new ledger tables
-- ============================================================================

-- ----------------------------------------------------------------------------
-- idempotency_keys
-- Generic dedup mechanism shared by every engine function below. A
-- caller supplies a unique idempotency_key per logical operation (e.g.
-- "checkin:<user_id>:<date>"); retrying with the same key is guaranteed
-- to return the original result rather than reprocessing.
--
-- The (scope, idempotency_key) unique constraint plus
-- INSERT ... ON CONFLICT DO NOTHING (in claim_idempotency_key below) is
-- what makes this race-safe under concurrent requests - Postgres makes
-- a second concurrent inserter wait on the first, so two simultaneous
-- retries can never both "win".
-- ----------------------------------------------------------------------------
create table public.idempotency_keys (
  id uuid primary key default gen_random_uuid(),
  scope text not null,
  idempotency_key text not null,
  user_id uuid references public.users (id),
  result jsonb,
  created_at timestamptz not null default now(),

  unique (scope, idempotency_key)
);

create index idx_idempotency_keys_user_id on public.idempotency_keys (user_id);

alter table public.idempotency_keys enable row level security;
-- Internal only - no client policy. Only engine functions (running as
-- service_role) ever touch this table.

-- ----------------------------------------------------------------------------
-- reward_claims
-- Domain-level record of every reward granted by the Universal Reward
-- Engine, regardless of type (currency/item/xp). Distinct from the
-- mechanical ledger rows (wallet_transactions/inventory_transactions/
-- user_xp_transactions) it triggers - this is "user X was granted
-- reward Y because of Z", useful on its own for support/analytics.
-- ----------------------------------------------------------------------------
create table public.reward_claims (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  reward_config_id uuid not null references public.reward_config (id),
  reward_pool_id uuid references public.reward_pools (id),

  reference_type text not null,
  reference_id uuid,
  idempotency_key text not null unique,

  created_at timestamptz not null default now()
);

create index idx_reward_claims_user_id on public.reward_claims (user_id, created_at desc);
create index idx_reward_claims_reference on public.reward_claims (reference_type, reference_id);

alter table public.reward_claims enable row level security;

create policy "users can view their own reward claims"
  on public.reward_claims for select
  to authenticated
  using (user_id = public.current_user_id());

create trigger trg_reward_claims_immutable_update
  before update on public.reward_claims
  for each row execute function public.prevent_mutation();
create trigger trg_reward_claims_immutable_delete
  before delete on public.reward_claims
  for each row execute function public.prevent_mutation();

-- ----------------------------------------------------------------------------
-- user_xp_transactions
-- Append-only ledger mirroring wallet_transactions, but for XP. Added
-- now (rather than in the future XP & Level Engine sprint) because the
-- Universal Reward Engine must be able to grant type='xp' rewards
-- today, and "all balance changes must go through append-only ledgers"
-- applies to XP too. This does NOT implement level-up detection/
-- rewards - current_level is untouched here, reserved for its own
-- sprint.
-- ----------------------------------------------------------------------------
create table public.user_xp_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  direction public.ledger_direction not null,
  amount numeric(20, 4) not null check (amount > 0),
  balance_after numeric(20, 4) not null,

  reference_type text not null,
  reference_id uuid,

  created_at timestamptz not null default now()
);

create index idx_user_xp_tx_user_id on public.user_xp_transactions (user_id, created_at desc);

alter table public.user_xp_transactions enable row level security;

create policy "users can view their own xp transactions"
  on public.user_xp_transactions for select
  to authenticated
  using (user_id = public.current_user_id());

create trigger trg_user_xp_tx_immutable_update
  before update on public.user_xp_transactions
  for each row execute function public.prevent_mutation();
create trigger trg_user_xp_tx_immutable_delete
  before delete on public.user_xp_transactions
  for each row execute function public.prevent_mutation();

-- ----------------------------------------------------------------------------
-- Idempotency helpers, reused by every engine function below.
-- ----------------------------------------------------------------------------
create or replace function public.claim_idempotency_key(
  p_scope text,
  p_idempotency_key text,
  p_user_id uuid
)
returns uuid -- id of the newly claimed row, or null if this key already exists
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  insert into public.idempotency_keys (scope, idempotency_key, user_id)
  values (p_scope, p_idempotency_key, p_user_id)
  on conflict (scope, idempotency_key) do nothing
  returning id into v_id;

  return v_id;
end;
$$;

create or replace function public.get_idempotent_result(
  p_scope text,
  p_idempotency_key text
)
returns jsonb
language sql
security definer
set search_path = public
stable
as $$
  select result from public.idempotency_keys
  where scope = p_scope and idempotency_key = p_idempotency_key;
$$;

revoke execute on function public.claim_idempotency_key(text, text, uuid) from public;
revoke execute on function public.get_idempotent_result(text, text) from public;
grant execute on function public.claim_idempotency_key(text, text, uuid) to service_role;
grant execute on function public.get_idempotent_result(text, text) to service_role;
