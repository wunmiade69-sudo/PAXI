-- ============================================================================
-- PAXI - Secret Codes
--
-- Admin-created promo/giveaway codes ("PAXI100") that users redeem once
-- each for a reward. Built on the existing reward engine (reward_config +
-- grant_reward) so a code's payout is deducted from the real 'secret_codes'
-- reward_pools row seeded in Season 0, exactly like every other reward
-- source in the app - not a separate, disconnected counter.
-- ============================================================================

create table public.secret_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  reward_config_id uuid not null references public.reward_config (id),

  max_claims int, -- null = unlimited
  claims_count int not null default 0 check (claims_count >= 0),
  expires_at timestamptz, -- null = never expires

  is_active boolean not null default true,
  created_by uuid references public.admin_users (id),

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint secret_codes_claims_within_max check (max_claims is null or claims_count <= max_claims)
);

create index idx_secret_codes_code on public.secret_codes (upper(code));

create trigger trg_secret_codes_updated_at
  before update on public.secret_codes
  for each row execute function public.set_updated_at();

alter table public.secret_codes enable row level security;
-- No client-facing SELECT policy: a user should never be able to list
-- codes (that would defeat the "share it as a giveaway" model) - they
-- can only redeem one by exact code via the RPC below.

-- ----------------------------------------------------------------------------
-- secret_code_claims
-- One row per successful redemption. The unique constraint is the real
-- guarantee against double-claiming; the RPC's own check is just a
-- friendlier error message before hitting it.
-- ----------------------------------------------------------------------------
create table public.secret_code_claims (
  id uuid primary key default gen_random_uuid(),
  code_id uuid not null references public.secret_codes (id) on delete cascade,
  user_id uuid not null references public.users (id) on delete cascade,
  claimed_at timestamptz not null default now(),

  unique (code_id, user_id)
);

create index idx_secret_code_claims_user on public.secret_code_claims (user_id);

alter table public.secret_code_claims enable row level security;

create policy "users can view their own secret code claims"
  on public.secret_code_claims for select
  to authenticated
  using (user_id = public.current_user_id());

create trigger trg_secret_code_claims_immutable_update
  before update on public.secret_code_claims
  for each row execute function public.prevent_mutation();

create trigger trg_secret_code_claims_immutable_delete
  before delete on public.secret_code_claims
  for each row execute function public.prevent_mutation();

-- ----------------------------------------------------------------------------
-- redeem_secret_code
-- ----------------------------------------------------------------------------
create or replace function public.redeem_secret_code(
  p_user_id uuid,
  p_code text,
  p_idempotency_key text
)
returns public.reward_claims
language plpgsql
security definer
set search_path = public
as $$
declare
  v_claim_id uuid;
  v_existing jsonb;
  v_code public.secret_codes;
  v_pool_id uuid;
  v_reward_claim public.reward_claims;
begin
  v_claim_id := public.claim_idempotency_key('secret_code_redeem', p_idempotency_key, p_user_id);
  if v_claim_id is null then
    v_existing := public.get_idempotent_result('secret_code_redeem', p_idempotency_key);
    if v_existing is null then
      raise exception 'Secret code redemption % is already being processed', p_idempotency_key;
    end if;
    select * into v_reward_claim from public.reward_claims where id = (v_existing ->> 'id')::uuid;
    return v_reward_claim;
  end if;

  select * into v_code
  from public.secret_codes
  where upper(code) = upper(trim(p_code))
  for update;

  if not found or v_code.is_active is not true then
    raise exception 'This code isn''t valid.';
  end if;
  if v_code.expires_at is not null and now() > v_code.expires_at then
    raise exception 'This code has expired.';
  end if;
  if v_code.max_claims is not null and v_code.claims_count >= v_code.max_claims then
    raise exception 'This code has reached its claim limit.';
  end if;
  if exists (select 1 from public.secret_code_claims where code_id = v_code.id and user_id = p_user_id) then
    raise exception 'You''ve already claimed this code.';
  end if;

  select id into v_pool_id from public.reward_pools where category = 'secret_codes' and is_active = true limit 1;

  perform public.grant_reward(
    p_user_id, v_code.reward_config_id, v_pool_id,
    'secret_code_redeem', v_code.id, p_idempotency_key || ':reward_grant'
  );

  insert into public.secret_code_claims (code_id, user_id) values (v_code.id, p_user_id);

  update public.secret_codes set claims_count = claims_count + 1 where id = v_code.id;

  select * into v_reward_claim
  from public.reward_claims
  where reference_type = 'secret_code_redeem' and reference_id = v_code.id and user_id = p_user_id
  order by created_at desc
  limit 1;

  update public.idempotency_keys
  set result = jsonb_build_object('id', v_reward_claim.id)
  where id = v_claim_id;

  return v_reward_claim;
end;
$$;

revoke execute on function public.redeem_secret_code(uuid, text, text) from public;
grant execute on function public.redeem_secret_code(uuid, text, text) to service_role;
