-- ============================================================================
-- PAXI Sprint 3 - Wallet / Reward / Treasury / Reward Pool Engines
-- Part 4: Universal Reward Engine
--
-- grant_reward() is the single entry point every future feature (Mining,
-- Daily Check-in, Tasks, Spins, Mystery Boxes, Lucky Draw, ...) will
-- call once its own business rules decide a user has earned a
-- reward_config row. It does not decide WHETHER a reward is earned -
-- that is each feature's own server-side logic in a later sprint - it
-- only handles safely, atomically, idempotently GRANTING one.
--
-- Sequencing guarantee: for currency rewards, reward_pool_deduct() is
-- called BEFORE wallet_adjust_balance(). Since both run inside this
-- same function call (one transaction), if the wallet credit somehow
-- failed, the pool deduction that already happened is rolled back too -
-- Postgres transactions make "pool deducted but user never credited"
-- impossible, not just unlikely.
-- ============================================================================

create or replace function public.grant_reward(
  p_user_id uuid,
  p_reward_config_id uuid,
  p_reward_pool_id uuid, -- required for currency rewards, ignored otherwise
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
begin
  -- Top-level idempotency: the entire grant is one logical operation.
  -- A retried call with the same key returns the original claim
  -- untouched, regardless of which reward type it was.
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

    -- Reward pool is deducted BEFORE the user is credited.
    perform public.reward_pool_deduct(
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

  update public.idempotency_keys
  set result = jsonb_build_object('id', v_claim.id)
  where id = v_claim_id;

  return v_claim;
end;
$$;

revoke execute on function public.grant_reward(uuid, uuid, uuid, text, uuid, text) from public;
grant execute on function public.grant_reward(uuid, uuid, uuid, text, uuid, text) to service_role;
