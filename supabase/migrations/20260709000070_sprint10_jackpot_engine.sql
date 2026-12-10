-- ============================================================================
-- PAXI Sprint 10 - Referral Engine, Lucky Draw & Jackpot
-- Part 3: Jackpot System
-- ============================================================================

-- ----------------------------------------------------------------------------
-- contribute_to_jackpot
-- Allows a user or system to contribute to a jackpot pool.
-- ----------------------------------------------------------------------------
create or replace function public.contribute_to_jackpot(
  p_pool_id uuid,
  p_user_id uuid,
  p_amount numeric,
  p_source_type text,
  p_source_reference_id uuid,
  p_idempotency_key text
)
returns public.jackpot_contributions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_claim_id uuid;
  v_existing jsonb;
  v_pool public.jackpot_pools;
  v_contribution public.jackpot_contributions;
begin
  if p_amount <= 0 then
    raise exception 'Contribution amount must be positive.';
  end if;

  -- Top-level idempotency for the entire contribution operation.
  v_claim_id := public.claim_idempotency_key(
    'jackpot_contribution',
    p_idempotency_key,
    p_user_id
  );
  if v_claim_id is null then
    v_existing := public.get_idempotent_result(
      'jackpot_contribution',
      p_idempotency_key
    );
    if v_existing is null then
      raise exception 'Jackpot contribution operation % is already being processed', p_idempotency_key;
    end if;
    select * into v_contribution from public.jackpot_contributions where id = (v_existing ->> 'id')::uuid;
    return v_contribution;
  end if;

  -- Fetch jackpot pool details and lock the row for update
  select * into v_pool
  from public.jackpot_pools
  where id = p_pool_id and status = 'active'
  for update;

  if not found then
    raise exception 'Jackpot pool % not found or not active.', p_pool_id;
  end if;

  -- Debit user's wallet if user_id is provided (user contribution)
  if p_user_id is not null then
    perform public.wallet_adjust_balance(
      p_user_id,
      v_pool.currency,
      'debit',
      p_amount,
      'jackpot_contribution',
      v_claim_id,
      'Jackpot Contribution: ' || v_pool.name,
      p_idempotency_key || ':wallet_debit'
    );
  end if;

  -- Update jackpot pool amount
  update public.jackpot_pools
  set current_amount = current_amount + p_amount
  where id = p_pool_id;

  -- Record contribution
  insert into public.jackpot_contributions (
    pool_id, user_id, amount, source_type, source_reference_id
  ) values (
    p_pool_id, p_user_id, p_amount, p_source_type, p_source_reference_id
  )
  returning * into v_contribution;

  -- Log analytics event for jackpot contribution
  perform public.log_analytics_event(
    'jackpot_contribution',
    p_user_id,
    jsonb_build_object(
      'pool_id', p_pool_id,
      'amount', p_amount,
      'source_type', p_source_type
    )
  );

  -- Update idempotency key result
  update public.idempotency_keys
  set result = jsonb_build_object('id', v_contribution.id)
  where id = v_claim_id;

  return v_contribution;
end;
$$;

revoke execute on function public.contribute_to_jackpot(uuid, uuid, numeric, text, uuid, text) from public;
grant execute on function public.contribute_to_jackpot(uuid, uuid, numeric, text, uuid, text) to service_role;

-- ----------------------------------------------------------------------------
-- select_jackpot_winner
-- Selects a winner for a jackpot pool and grants the reward.
-- This function should be called by a scheduled job or admin action.
-- ----------------------------------------------------------------------------
create or replace function public.select_jackpot_winner(
  p_pool_id uuid,
  p_idempotency_key text
)
returns public.jackpot_winners
language plpgsql
security definer
set search_path = public
as $$
declare
  v_claim_id uuid;
  v_existing jsonb;
  v_pool public.jackpot_pools;
  v_winner public.jackpot_winners;
  v_winner_user_id uuid;
  v_total_contributions numeric;
  v_random_value numeric;
  v_reward_config_id uuid;
  v_reward_pool_id uuid;
BEGIN
  -- Top-level idempotency for the entire winner selection operation.
  v_claim_id := public.claim_idempotency_key(
    'jackpot_winner_selection',
    p_idempotency_key,
    null -- Not user-specific
  );
  if v_claim_id is null then
    v_existing := public.get_idempotent_result(
      'jackpot_winner_selection',
      p_idempotency_key
    );
    if v_existing is null then
      raise exception 'Jackpot winner selection operation % is already being processed', p_idempotency_key;
    end if;
    select * into v_winner from public.jackpot_winners where id = (v_existing ->> 'id')::uuid;
    return v_winner;
  end if;

  -- Fetch jackpot pool details and lock the row for update
  select * into v_pool
  from public.jackpot_pools
  where id = p_pool_id and status = 'active'
  for update;

  if not found then
    raise exception 'Jackpot pool % not found or not active.', p_pool_id;
  end if;

  if v_pool.current_amount <= 0 then
    raise exception 'Jackpot pool % has no amount to distribute.', p_pool_id;
  end if;

  -- Calculate total contributions from users (excluding system contributions)
  SELECT SUM(amount) INTO v_total_contributions
  FROM public.jackpot_contributions
  WHERE pool_id = p_pool_id AND user_id IS NOT NULL;

  IF v_total_contributions IS NULL OR v_total_contributions = 0 THEN
    RAISE EXCEPTION 'No user contributions to jackpot pool %.', p_pool_id;
  END IF;

  -- Select a random winner based on contribution weight
  v_random_value := random() * v_total_contributions;

  SELECT user_id INTO v_winner_user_id
  FROM (
    SELECT
      user_id,
      SUM(amount) OVER (ORDER BY created_at, id) as running_total
    FROM public.jackpot_contributions
    WHERE pool_id = p_pool_id AND user_id IS NOT NULL
  ) AS sub
  WHERE running_total >= v_random_value
  ORDER BY running_total
  LIMIT 1;

  IF v_winner_user_id IS NULL THEN
    RAISE EXCEPTION 'Could not select a winner for jackpot pool %.', p_pool_id;
  END IF;

  -- Set pool status to locked before distributing
  UPDATE public.jackpot_pools SET status = 'locked' WHERE id = p_pool_id;

  -- Grant the entire jackpot amount to the winner
  -- Create a temporary reward_config for the jackpot amount
  INSERT INTO public.reward_config (reward_type, currency, amount, is_active)
  VALUES (
    'currency',
    v_pool.currency,
    v_pool.current_amount,
    TRUE
  )
  RETURNING id INTO v_reward_config_id;

  -- Use the jackpot pool itself as the reward_pool_id for tracking
  v_reward_pool_id := v_pool.id;

  PERFORM public.grant_reward(
    v_winner_user_id,
    v_reward_config_id,
    v_reward_pool_id,
    'jackpot_win',
    null, -- No specific reference ID for the grant_reward call
    p_idempotency_key || ':reward'
  );

  -- Record winner
  INSERT INTO public.jackpot_winners (pool_id, user_id, amount_won)
  VALUES (p_pool_id, v_winner_user_id, v_pool.current_amount)
  RETURNING * INTO v_winner;

  -- Reset jackpot pool (or create a new one)
  UPDATE public.jackpot_pools
  SET current_amount = seed_amount,
      status = 'active'
  WHERE id = p_pool_id;

  -- Log analytics event for jackpot win
  PERFORM public.log_analytics_event(
    'jackpot_win',
    v_winner_user_id,
    jsonb_build_object(
      'pool_id', p_pool_id,
      'amount_won', v_pool.current_amount
    )
  );

  -- Update idempotency key result
  update public.idempotency_keys
  set result = jsonb_build_object('id', v_winner.id)
  where id = v_claim_id;

  return v_winner;
END;
$$;

revoke execute on function public.select_jackpot_winner(uuid, text) from public;
grant execute on function public.select_jackpot_winner(uuid, text) to service_role;
