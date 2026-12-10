-- ============================================================================
-- PAXI Sprint 10 - Referral Engine, Lucky Draw & Jackpot
-- Part 2: Lucky Draw System
-- ============================================================================

-- ----------------------------------------------------------------------------
-- enter_lucky_draw
-- Allows a user to enter a lucky draw event by paying the entry cost.
-- ----------------------------------------------------------------------------
create or replace function public.enter_lucky_draw(
  p_user_id uuid,
  p_event_id uuid,
  p_quantity int,
  p_idempotency_key text
)
returns public.lucky_draw_entries
language plpgsql
security definer
set search_path = public
as $$
declare
  v_claim_id uuid;
  v_existing jsonb;
  v_event public.lucky_draw_events;
  v_entry public.lucky_draw_entries;
  v_total_cost numeric;
begin
  if p_quantity <= 0 then
    raise exception 'Entry quantity must be positive.';
  end if;

  -- Top-level idempotency for the entire entry operation.
  v_claim_id := public.claim_idempotency_key(
    'lucky_draw_entry',
    p_idempotency_key,
    p_user_id
  );
  if v_claim_id is null then
    v_existing := public.get_idempotent_result(
      'lucky_draw_entry',
      p_idempotency_key
    );
    if v_existing is null then
      raise exception 'Lucky draw entry operation % is already being processed', p_idempotency_key;
    end if;
    select * into v_entry from public.lucky_draw_entries where id = (v_existing ->> 'id')::uuid;
    return v_entry;
  end if;

  -- Fetch lucky draw event details and lock the row for update
  select * into v_event
  from public.lucky_draw_events
  where id = p_event_id and status = 'active'
  for update;

  if not found then
    raise exception 'Lucky draw event % not found or not active.', p_event_id;
  end if;

  if now() < v_event.starts_at then
    raise exception 'Lucky draw event % has not started yet.', p_event_id;
  end if;
  if now() > v_event.ends_at then
    raise exception 'Lucky draw event % has already ended.', p_event_id;
  end if;

  -- Check max entries per user
  if v_event.max_entries_per_user is not null then
    select * into v_entry from public.lucky_draw_entries
    where user_id = p_user_id and event_id = p_event_id;

    if v_entry.id is not null and (v_entry.entry_count + p_quantity) > v_event.max_entries_per_user then
      raise exception 'User has exceeded max entries for lucky draw event %.', p_event_id;
    end if;
  end if;

  v_total_cost := v_event.entry_cost_amount * p_quantity;

  -- Debit user's wallet for entry cost
  perform public.wallet_adjust_balance(
    p_user_id,
    v_event.entry_currency,
    'debit',
    v_total_cost,
    'lucky_draw_entry',
    v_claim_id,
    'Lucky Draw Entry: ' || v_event.name,
    p_idempotency_key || ':wallet_debit'
  );

  -- Update or insert lucky draw entry
  insert into public.lucky_draw_entries (event_id, user_id, entry_count, total_paid, currency)
  values (p_event_id, p_user_id, p_quantity, v_total_cost, v_event.entry_currency)
  on conflict (event_id, user_id) do update
  set
    entry_count = lucky_draw_entries.entry_count + EXCLUDED.entry_count,
    total_paid = lucky_draw_entries.total_paid + EXCLUDED.total_paid,
    updated_at = now()
  returning * into v_entry;

  -- Log analytics event for lucky draw entry
  perform public.log_analytics_event(
    'lucky_draw_entry',
    p_user_id,
    jsonb_build_object(
      'event_id', p_event_id,
      'quantity', p_quantity,
      'total_cost', v_total_cost
    )
  );

  -- Update idempotency key result
  update public.idempotency_keys
  set result = jsonb_build_object('id', v_entry.id)
  where id = v_claim_id;

  return v_entry;
end;
$$;

revoke execute on function public.enter_lucky_draw(uuid, uuid, int, text) from public;
grant execute on function public.enter_lucky_draw(uuid, uuid, int, text) to service_role;

-- ----------------------------------------------------------------------------
-- select_lucky_draw_winners
-- Selects winners for a lucky draw event and grants rewards.
-- This function should be called by a scheduled job or admin action.
-- ----------------------------------------------------------------------------
create or replace function public.select_lucky_draw_winners(
  p_event_id uuid,
  p_idempotency_key text
)
returns setof public.lucky_draw_winners
language plpgsql
security definer
set search_path = public
as $$
declare
  v_claim_id uuid;
  v_existing jsonb;
  v_event public.lucky_draw_events;
  v_total_entries int;
  v_prize public.lucky_draw_prizes;
  v_winner_entry_id uuid;
  v_winner_user_id uuid;
  v_winner public.lucky_draw_winners;
  v_random_offset int;
  v_prize_pool_id uuid;
  v_treasury_account_id uuid;
BEGIN
  -- Top-level idempotency for the entire winner selection operation.
  v_claim_id := public.claim_idempotency_key(
    'lucky_draw_winner_selection',
    p_idempotency_key,
    null -- Not user-specific
  );
  if v_claim_id is null then
    v_existing := public.get_idempotent_result(
      'lucky_draw_winner_selection',
      p_idempotency_key
    );
    if v_existing is null then
      raise exception 'Lucky draw winner selection operation % is already being processed', p_idempotency_key;
    end if;
    -- Assuming result stores an array of winner IDs, return them.
    RETURN QUERY SELECT * FROM public.lucky_draw_winners WHERE id = ANY(SELECT jsonb_array_elements_text(v_existing -> 'ids')::uuid);
    RETURN;
  end if;

  -- Fetch lucky draw event details and lock the row for update
  select * into v_event
  from public.lucky_draw_events
  where id = p_event_id and status = 'active'
  for update;

  if not found then
    raise exception 'Lucky draw event % not found or not active.', p_event_id;
  end if;

  if now() < v_event.ends_at then
    raise exception 'Lucky draw event % has not ended yet.', p_event_id;
  end if;

  -- Set event status to completed
  UPDATE public.lucky_draw_events SET status = 'completed' WHERE id = p_event_id;

  -- Calculate total entries
  SELECT SUM(entry_count) INTO v_total_entries FROM public.lucky_draw_entries WHERE event_id = p_event_id;

  IF v_total_entries IS NULL OR v_total_entries = 0 THEN
    RAISE EXCEPTION 'No entries for lucky draw event %.', p_event_id;
  END IF;

  -- Iterate through prizes and select winners
  FOR v_prize IN
    SELECT * FROM public.lucky_draw_prizes
    WHERE event_id = p_event_id AND is_active = TRUE
    ORDER BY rank ASC
  LOOP
    FOR i IN 1..v_prize.quantity_available LOOP
      -- Select a random entry (weighted by entry_count)
      v_random_offset := floor(random() * v_total_entries) + 1;

      SELECT user_id, id INTO v_winner_user_id, v_winner_entry_id
      FROM (
        SELECT
          user_id,
          id,
          SUM(entry_count) OVER (ORDER BY created_at, id) as running_total
        FROM public.lucky_draw_entries
        WHERE event_id = p_event_id
      ) AS sub
      WHERE running_total >= v_random_offset
      ORDER BY running_total
      LIMIT 1;

      IF v_winner_user_id IS NOT NULL THEN
        -- Grant reward to the winner
        PERFORM public.grant_reward(
          v_winner_user_id,
          v_prize.reward_config_id,
          v_prize_pool_id, -- Assuming prize_pool_id is configured per prize or event
          'lucky_draw_win',
          v_event.id,
          p_idempotency_key || ':prize:' || v_prize.id || ':winner:' || v_winner_user_id || ':' || i
        );

        -- Record winner
        INSERT INTO public.lucky_draw_winners (event_id, prize_id, user_id, entry_id)
        VALUES (p_event_id, v_prize.id, v_winner_user_id, v_winner_entry_id)
        RETURNING * INTO v_winner;

        -- Log analytics event for lucky draw win
        PERFORM public.log_analytics_event(
          'lucky_draw_win',
          v_winner_user_id,
          jsonb_build_object(
            'event_id', p_event_id,
            'prize_id', v_prize.id,
            'rank', v_prize.rank
          )
        );

        RETURN NEXT v_winner;
      END IF;
    END LOOP;
  END LOOP;

  -- Update idempotency key result with all winner IDs
  UPDATE public.idempotency_keys
  SET result = jsonb_build_object(
    'ids', (SELECT jsonb_agg(id) FROM public.lucky_draw_winners WHERE event_id = p_event_id)
  )
  WHERE id = v_claim_id;

  RETURN;
END;
$$;

revoke execute on function public.select_lucky_draw_winners(uuid, text) from public;
grant execute on function public.select_lucky_draw_winners(uuid, text) to service_role;

-- `public.resolve_task_period` is defined by the earlier check-in/task migration.
-- Keep that single canonical function rather than redeclaring the same signature.
