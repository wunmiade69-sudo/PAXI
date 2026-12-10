-- PAXI reward-pool payout ledger: exact recipient linkage for future
-- currency rewards. Historical pool transactions remain intentionally
-- unlinked because no authoritative transaction-to-claim key existed.

create table if not exists public.reward_pool_payout_ledger (
  pool_transaction_id uuid primary key references public.reward_pool_transactions (id) on delete restrict,
  reward_claim_id uuid not null unique references public.reward_claims (id) on delete restrict,
  recipient_user_id uuid not null references public.users (id) on delete restrict,
  created_at timestamptz not null default now()
);

create index if not exists idx_reward_pool_payout_ledger_recipient
  on public.reward_pool_payout_ledger (recipient_user_id, created_at desc);

alter table public.reward_pool_payout_ledger enable row level security;

create trigger trg_reward_pool_payout_ledger_immutable_update
  before update on public.reward_pool_payout_ledger
  for each row execute function public.prevent_mutation();

create trigger trg_reward_pool_payout_ledger_immutable_delete
  before delete on public.reward_pool_payout_ledger
  for each row execute function public.prevent_mutation();

-- Preserve grant_reward's sequencing and idempotency. The sole additive
-- behavior is to attach the debit returned by reward_pool_deduct to the
-- canonical reward claim and recipient inside the same transaction.
create or replace function public.grant_reward(
  p_user_id uuid,
  p_reward_config_id uuid,
  p_reward_pool_id uuid,
  p_reference_type text,
  p_reference_id uuid,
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
  v_reward public.reward_config;
  v_claim public.reward_claims;
  v_pool_tx public.reward_pool_transactions;
begin
  v_claim_id := public.claim_idempotency_key('reward_claim', p_idempotency_key, p_user_id);
  if v_claim_id is null then
    v_existing := public.get_idempotent_result('reward_claim', p_idempotency_key);
    if v_existing is null then
      raise exception 'Reward claim % is already being processed', p_idempotency_key;
    end if;
    select * into v_claim from public.reward_claims where id = (v_existing ->> 'id')::uuid;
    return v_claim;
  end if;

  select * into v_reward from public.reward_config
  where id = p_reward_config_id and is_active = true;
  if not found then
    raise exception 'reward config % not found or inactive', p_reward_config_id;
  end if;

  if v_reward.type = 'currency' then
    if p_reward_pool_id is null then
      raise exception 'p_reward_pool_id is required for currency rewards';
    end if;

    select * into v_pool_tx from public.reward_pool_deduct(
      p_reward_pool_id,
      v_reward.amount,
      'reward_config',
      p_reward_config_id,
      null,
      p_idempotency_key || ':pool'
    );

    perform public.wallet_adjust_balance(
      p_user_id,
      v_reward.currency_type,
      'credit',
      v_reward.amount,
      p_reference_type,
      p_reference_id,
      coalesce('Reward: ' || v_reward.label, 'Reward'),
      p_idempotency_key || ':wallet'
    );
  elsif v_reward.type = 'item' then
    perform public.inventory_adjust_quantity(
      p_user_id,
      v_reward.item_id,
      'credit',
      v_reward.item_quantity,
      p_reference_type,
      p_reference_id,
      p_idempotency_key || ':item'
    );
  elsif v_reward.type = 'xp' then
    perform public.credit_xp(
      p_user_id,
      v_reward.xp_amount,
      p_reference_type,
      p_reference_id,
      p_idempotency_key || ':xp'
    );
  else
    raise exception 'unsupported reward_config type: %', v_reward.type;
  end if;

  insert into public.reward_claims (
    user_id, reward_config_id, reward_pool_id, reference_type, reference_id, idempotency_key
  ) values (
    p_user_id, p_reward_config_id, p_reward_pool_id, p_reference_type, p_reference_id, p_idempotency_key
  )
  returning * into v_claim;

  if v_pool_tx.id is not null then
    insert into public.reward_pool_payout_ledger (
      pool_transaction_id, reward_claim_id, recipient_user_id
    ) values (
      v_pool_tx.id, v_claim.id, p_user_id
    );
  end if;

  update public.idempotency_keys
  set result = jsonb_build_object('id', v_claim.id)
  where id = v_claim_id;

  return v_claim;
end;
$$;

revoke execute on function public.grant_reward(uuid, uuid, uuid, text, uuid, text) from public;
grant execute on function public.grant_reward(uuid, uuid, uuid, text, uuid, text) to service_role;
