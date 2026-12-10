-- PAXI Lucky Draw: canonical live totals and funded-prize settlement controls.
-- This migration adds no prize, pool, winner, credit, or entry data. It only
-- creates the configuration link and validates it before a future service-only
-- settlement action can select winners and call the canonical reward engine.

alter table public.lucky_draw_prizes
  add column if not exists reward_pool_id uuid null references public.reward_pools(id) on delete restrict;

create index if not exists idx_lucky_draw_prizes_reward_pool_id
  on public.lucky_draw_prizes (reward_pool_id);

-- Authenticated players may read only non-sensitive aggregates for a draw.
-- The function deliberately returns no entry rows, user IDs, wallet values,
-- pool balances, or settlement data.
create or replace function public.get_lucky_draw_event_summary(p_event_id uuid)
returns table (
  total_entries bigint,
  configured_prize_total numeric,
  active_prize_count integer
)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if p_event_id is null then
    raise exception 'p_event_id is required';
  end if;

  if not exists (
    select 1
    from public.lucky_draw_events
    where id = p_event_id
  ) then
    raise exception 'Lucky draw event not found';
  end if;

  return query
  select
    coalesce((
      select sum(entry.entry_count)::bigint
      from public.lucky_draw_entries entry
      where entry.event_id = p_event_id
    ), 0::bigint),
    coalesce((
      select sum(reward.amount * prize.quantity_available)
      from public.lucky_draw_prizes prize
      join public.reward_config reward on reward.id = prize.reward_config_id
      where prize.event_id = p_event_id
        and prize.is_active = true
        and reward.is_active = true
        and reward.type = 'currency'
    ), 0::numeric),
    coalesce((
      select count(*)::integer
      from public.lucky_draw_prizes prize
      where prize.event_id = p_event_id
        and prize.is_active = true
    ), 0::integer);
end;
$$;

revoke execute on function public.get_lucky_draw_event_summary(uuid) from public;
revoke execute on function public.get_lucky_draw_event_summary(uuid) from anon;
revoke execute on function public.get_lucky_draw_event_summary(uuid) from service_role;
grant execute on function public.get_lucky_draw_event_summary(uuid) to authenticated;

-- Service-only settlement. Every currency prize must now name one active,
-- currency-matching reward pool whose available allocation covers all planned
-- awards from that pool. Pool rows are locked before winner selection; the
-- canonical grant_reward routine deducts and records each award atomically.
create or replace function public.select_lucky_draw_winners(
  p_event_id uuid,
  p_idempotency_key text
)
returns setof public.lucky_draw_winners
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_claim_id uuid;
  v_existing jsonb;
  v_event public.lucky_draw_events;
  v_total_entries bigint;
  v_prize public.lucky_draw_prizes;
  v_winner_entry_id uuid;
  v_winner_user_id uuid;
  v_winner public.lucky_draw_winners;
  v_random_offset bigint;
  v_pool public.reward_pools;
  v_pool_requirement record;
  v_active_prize_count integer;
begin
  if p_event_id is null or nullif(trim(p_idempotency_key), '') is null then
    raise exception 'p_event_id and p_idempotency_key are required';
  end if;

  v_claim_id := public.claim_idempotency_key(
    'lucky_draw_winner_selection',
    p_idempotency_key,
    null
  );
  if v_claim_id is null then
    v_existing := public.get_idempotent_result('lucky_draw_winner_selection', p_idempotency_key);
    if v_existing is null then
      raise exception 'Lucky draw winner selection operation % is already being processed', p_idempotency_key;
    end if;
    return query
      select *
      from public.lucky_draw_winners
      where id in (
        select jsonb_array_elements_text(v_existing -> 'ids')::uuid
      );
    return;
  end if;

  select * into v_event
  from public.lucky_draw_events
  where id = p_event_id
    and status = 'active'
  for update;

  if not found then
    raise exception 'Lucky draw event % not found or not active.', p_event_id;
  end if;

  if now() < v_event.ends_at then
    raise exception 'Lucky draw event % has not ended yet.', p_event_id;
  end if;

  select count(*) into v_active_prize_count
  from public.lucky_draw_prizes
  where event_id = p_event_id
    and is_active = true;
  if v_active_prize_count = 0 then
    raise exception 'Lucky draw event % has no active prizes configured.', p_event_id;
  end if;

  if exists (
    select 1
    from public.lucky_draw_prizes prize
    join public.reward_config reward on reward.id = prize.reward_config_id
    where prize.event_id = p_event_id
      and prize.is_active = true
      and reward.is_active = true
      and reward.type = 'currency'
      and reward.currency_type <> v_event.entry_currency
  ) then
    raise exception 'Each currency Lucky Draw prize must use the draw entry currency.';
  end if;

  -- Lock every currency-prize pool in a deterministic order and validate the
  -- aggregate requirement before changing the event status or drawing anyone.
  for v_pool_requirement in
    select
      prize.reward_pool_id,
      reward.currency_type,
      sum(reward.amount * prize.quantity_available) as required_amount
    from public.lucky_draw_prizes prize
    join public.reward_config reward on reward.id = prize.reward_config_id
    where prize.event_id = p_event_id
      and prize.is_active = true
      and reward.is_active = true
      and reward.type = 'currency'
    group by prize.reward_pool_id, reward.currency_type
    order by prize.reward_pool_id
  loop
    if v_pool_requirement.reward_pool_id is null then
      raise exception 'Every active currency prize must have a reward pool configured.';
    end if;

    select * into v_pool
    from public.reward_pools
    where id = v_pool_requirement.reward_pool_id
      and is_active = true
    for update;

    if not found then
      raise exception 'Configured Lucky Draw reward pool % is missing or inactive.', v_pool_requirement.reward_pool_id;
    end if;
    if v_pool.currency <> v_pool_requirement.currency_type then
      raise exception 'Reward pool currency does not match a configured Lucky Draw currency prize.';
    end if;
    if (v_pool.total_allocated - v_pool.total_distributed) < v_pool_requirement.required_amount then
      raise exception 'Reward pool % has insufficient available allocation for all configured Lucky Draw prizes.', v_pool.id;
    end if;
  end loop;

  select coalesce(sum(entry_count), 0)::bigint into v_total_entries
  from public.lucky_draw_entries
  where event_id = p_event_id;
  if v_total_entries = 0 then
    raise exception 'No entries for lucky draw event %.', p_event_id;
  end if;

  update public.lucky_draw_events
  set status = 'completed'
  where id = p_event_id;

  for v_prize in
    select *
    from public.lucky_draw_prizes
    where event_id = p_event_id
      and is_active = true
    order by rank asc
  loop
    for i in 1..v_prize.quantity_available loop
      v_random_offset := floor(random() * v_total_entries) + 1;

      select user_id, id into v_winner_user_id, v_winner_entry_id
      from (
        select
          user_id,
          id,
          sum(entry_count) over (order by created_at, id) as running_total
        from public.lucky_draw_entries
        where event_id = p_event_id
      ) ranked_entries
      where running_total >= v_random_offset
      order by running_total
      limit 1;

      if v_winner_user_id is null then
        raise exception 'Could not resolve a weighted entry for Lucky Draw event %.', p_event_id;
      end if;

      perform public.grant_reward(
        v_winner_user_id,
        v_prize.reward_config_id,
        v_prize.reward_pool_id,
        'lucky_draw_win',
        v_event.id,
        p_idempotency_key || ':prize:' || v_prize.id || ':winner:' || v_winner_user_id || ':' || i
      );

      insert into public.lucky_draw_winners (event_id, prize_id, user_id, entry_id)
      values (p_event_id, v_prize.id, v_winner_user_id, v_winner_entry_id)
      returning * into v_winner;

      perform public.log_analytics_event(
        'lucky_draw_win',
        v_winner_user_id,
        jsonb_build_object(
          'event_id', p_event_id,
          'prize_id', v_prize.id,
          'rank', v_prize.rank
        )
      );

      return next v_winner;
    end loop;
  end loop;

  update public.idempotency_keys
  set result = jsonb_build_object(
    'ids', (
      select coalesce(jsonb_agg(id order by drawn_at, id), '[]'::jsonb)
      from public.lucky_draw_winners
      where event_id = p_event_id
    )
  )
  where id = v_claim_id;
end;
$$;

revoke execute on function public.select_lucky_draw_winners(uuid, text) from public;
revoke execute on function public.select_lucky_draw_winners(uuid, text) from anon;
revoke execute on function public.select_lucky_draw_winners(uuid, text) from authenticated;
grant execute on function public.select_lucky_draw_winners(uuid, text) to service_role;
