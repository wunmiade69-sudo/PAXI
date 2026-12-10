-- Secure administrator wallet reward allocations.
-- Rewards are funded from existing reward pools and credited through the
-- canonical grant_reward() ledger path. No direct balance writes are allowed.

create table if not exists public.admin_user_reward_grants (
  id uuid primary key default gen_random_uuid(),
  idempotency_key text not null unique,
  admin_user_id uuid not null references public.admin_users(id),
  recipient_user_id uuid not null references public.users(id),
  reward_claim_id uuid not null references public.reward_claims(id),
  reward_pool_id uuid not null references public.reward_pools(id),
  reward_config_id uuid not null references public.reward_config(id),
  currency public.currency_type not null,
  amount numeric(30, 8) not null check (amount > 0),
  reason text not null check (char_length(reason) between 3 and 120),
  created_at timestamptz not null default now()
);

create index if not exists admin_user_reward_grants_recipient_created_idx
  on public.admin_user_reward_grants(recipient_user_id, created_at desc);

create index if not exists admin_user_reward_grants_admin_created_idx
  on public.admin_user_reward_grants(admin_user_id, created_at desc);

alter table public.admin_user_reward_grants enable row level security;
revoke all on table public.admin_user_reward_grants from public, anon, authenticated;

create or replace function public.admin_grant_user_wallet_reward(
  p_admin_user_id uuid,
  p_user_id uuid,
  p_currency public.currency_type,
  p_amount numeric,
  p_reward_pool_id uuid,
  p_reason text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_permissions jsonb;
  v_user public.users;
  v_pool public.reward_pools;
  v_reward_config public.reward_config;
  v_claim public.reward_claims;
  v_existing public.admin_user_reward_grants;
  v_reference_id uuid;
  v_reason text;
begin
  if p_admin_user_id is null or p_user_id is null or p_reward_pool_id is null then
    raise exception 'Administrator, recipient and reward pool are required';
  end if;
  if p_currency is null or p_currency not in ('points', 'tokens', 'usdt') then
    raise exception 'Unsupported wallet reward currency';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount > 1000000000000 then
    raise exception 'Reward amount is outside the permitted range';
  end if;
  if p_currency = 'points' and p_amount <> pg_catalog.trunc(p_amount) then
    raise exception 'PTS rewards must be whole numbers';
  end if;
  if p_currency = 'usdt' and p_amount <> pg_catalog.round(p_amount, 2) then
    raise exception 'USDT rewards support a maximum of two decimal places';
  end if;
  if p_currency = 'tokens' and p_amount <> pg_catalog.round(p_amount, 8) then
    raise exception 'PAXI reward tokens support a maximum of eight decimal places';
  end if;
  v_reason := nullif(pg_catalog.btrim(p_reason), '');
  if v_reason is null or pg_catalog.char_length(v_reason) < 3 or pg_catalog.char_length(v_reason) > 120 then
    raise exception 'Enter an allocation reason between 3 and 120 characters';
  end if;
  if p_idempotency_key !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
    raise exception 'A valid idempotency key is required';
  end if;

  -- Serialize retries carrying the same key. This makes a network retry safe.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_idempotency_key, 0));

  select * into v_existing
  from public.admin_user_reward_grants
  where idempotency_key = p_idempotency_key;
  if found then
    return jsonb_build_object(
      'grantId', v_existing.id,
      'rewardClaimId', v_existing.reward_claim_id,
      'recipientUserId', v_existing.recipient_user_id,
      'currency', v_existing.currency,
      'amount', v_existing.amount,
      'reason', v_existing.reason,
      'createdAt', v_existing.created_at,
      'replayed', true
    );
  end if;

  select ar.permissions into v_permissions
  from public.admin_users au
  join public.admin_roles ar on ar.id = au.role_id
  where au.id = p_admin_user_id and au.is_active = true;
  if not found
     or coalesce((v_permissions #>> '{users,view}')::boolean, false) is not true
     or coalesce((v_permissions #>> '{reward_pools,edit}')::boolean, false) is not true then
    raise exception 'Administrator is not authorized to allocate wallet rewards';
  end if;

  select * into v_user
  from public.users
  where id = p_user_id
  for update;
  if not found then
    raise exception 'PAXI account was not found';
  end if;
  if v_user.is_banned then
    raise exception 'Rewards cannot be allocated to a banned account';
  end if;
  if not exists (select 1 from public.wallets where user_id = p_user_id) then
    raise exception 'The PAXI account has no wallet ledger';
  end if;

  select * into v_pool
  from public.reward_pools
  where id = p_reward_pool_id
  for update;
  if not found or not v_pool.is_active then
    raise exception 'The selected reward pool is unavailable';
  end if;
  if v_pool.currency <> p_currency then
    raise exception 'The selected reward pool currency does not match the allocation';
  end if;
  if (v_pool.total_allocated - v_pool.total_distributed) < p_amount then
    raise exception 'The selected reward pool has insufficient available funds';
  end if;

  v_reference_id := pg_catalog.gen_random_uuid();
  insert into public.reward_config (
    code, label, type, currency_type, amount, description, is_active
  ) values (
    'admin_reward_' || pg_catalog.replace(p_idempotency_key, '-', ''),
    pg_catalog.left('Admin allocation · ' || v_reason, 100),
    'currency', p_currency, p_amount,
    'Administrator allocation: ' || v_reason,
    true
  ) returning * into v_reward_config;

  select * into v_claim
  from public.grant_reward(
    p_user_id,
    v_reward_config.id,
    p_reward_pool_id,
    'admin_user_reward',
    v_reference_id,
    p_idempotency_key
  );
  if v_claim.id is null then
    raise exception 'The reward ledger did not confirm the allocation';
  end if;

  update public.reward_config set is_active = false, updated_at = now()
  where id = v_reward_config.id;

  insert into public.admin_user_reward_grants (
    idempotency_key, admin_user_id, recipient_user_id, reward_claim_id,
    reward_pool_id, reward_config_id, currency, amount, reason
  ) values (
    p_idempotency_key, p_admin_user_id, p_user_id, v_claim.id,
    p_reward_pool_id, v_reward_config.id, p_currency, p_amount, v_reason
  ) returning * into v_existing;

  return jsonb_build_object(
    'grantId', v_existing.id,
    'rewardClaimId', v_claim.id,
    'recipientUserId', p_user_id,
    'currency', p_currency,
    'amount', p_amount,
    'reason', v_reason,
    'createdAt', v_existing.created_at,
    'replayed', false
  );
end;
$function$;

revoke all on function public.admin_grant_user_wallet_reward(uuid, uuid, public.currency_type, numeric, uuid, text, text) from public, anon, authenticated;
grant execute on function public.admin_grant_user_wallet_reward(uuid, uuid, public.currency_type, numeric, uuid, text, text) to service_role;
