-- PAXI Season 0: make Mystery Box currency rewards claimable through
-- dedicated treasury pools. The previous RPC passed NULL to grant_reward()
-- for all box rewards, which correctly rejected currency rewards but made
-- every Points/USDT box opening fail. Item rewards remain pool-free.

insert into public.reward_pools (
  season_id, name, category, currency, total_allocated, total_distributed, is_active
)
values
  (
    (select id from public.seasons where season_number = 0 limit 1),
    'Mystery Boxes Points Pool',
    'mystery_boxes',
    'points',
    500000,
    0,
    true
  ),
  (
    (select id from public.seasons where season_number = 0 limit 1),
    'Mystery Boxes USDT Pool',
    'mystery_boxes',
    'usdt',
    1000,
    0,
    true
  )
on conflict (name) do update set
  category = excluded.category,
  currency = excluded.currency,
  total_allocated = greatest(public.reward_pools.total_allocated, excluded.total_allocated),
  is_active = true;

create or replace function public.open_mystery_box(
  p_user_id uuid,
  p_box_item_id uuid,
  p_idempotency_key text
)
returns table (
  mystery_box_opening_id uuid,
  reward_config_id uuid,
  reward_label text,
  reward_type public.reward_type,
  currency_type public.currency_type,
  amount numeric,
  item_id uuid,
  item_quantity numeric,
  xp_amount numeric,
  bonus_lucky_draw_tickets int
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_claim_id uuid;
  v_existing jsonb;
  v_box_config public.mystery_box_config;
  v_mystery_box_reward public.mystery_box_rewards;
  v_mystery_box_opening public.mystery_box_openings;
  v_total_weight numeric;
  v_random_value numeric;
  v_current_weight numeric := 0;
  v_reward_config public.reward_config;
  v_reward_pool_id uuid;
  v_bonus_tickets int := 0;
begin
  v_claim_id := public.claim_idempotency_key('mystery_box_open', p_idempotency_key, p_user_id);
  if v_claim_id is null then
    v_existing := public.get_idempotent_result('mystery_box_open', p_idempotency_key);
    if v_existing is null then
      raise exception 'Mystery box opening operation % is already being processed', p_idempotency_key;
    end if;
    return query select
      (v_existing ->> 'mystery_box_opening_id')::uuid,
      (v_existing ->> 'reward_config_id')::uuid,
      (v_existing ->> 'reward_label')::text,
      (v_existing ->> 'reward_type')::public.reward_type,
      (v_existing ->> 'currency_type')::public.currency_type,
      (v_existing ->> 'amount')::numeric,
      (v_existing ->> 'item_id')::uuid,
      (v_existing ->> 'item_quantity')::numeric,
      (v_existing ->> 'xp_amount')::numeric,
      coalesce((v_existing ->> 'bonus_lucky_draw_tickets')::int, 0);
    return;
  end if;

  select * into v_box_config
  from public.mystery_box_config
  where box_item_id = p_box_item_id and is_active = true
  for update;

  if not found then
    raise exception 'Mystery box config for item % not found or inactive', p_box_item_id;
  end if;

  perform public.inventory_adjust_quantity(
    p_user_id, p_box_item_id, 'debit', 1, 'mystery_box_open', v_claim_id, p_idempotency_key || ':box_debit'
  );

  if v_box_config.key_item_id is not null then
    perform public.inventory_adjust_quantity(
      p_user_id, v_box_config.key_item_id, 'debit', 1, 'mystery_box_open', v_claim_id, p_idempotency_key || ':key_debit'
    );
  end if;

  select sum(probability_weight) into v_total_weight
  from public.mystery_box_rewards
  where mystery_box_config_id = v_box_config.id and is_active = true;

  if v_total_weight is null or v_total_weight = 0 then
    raise exception 'No active mystery box rewards configured for box %', p_box_item_id;
  end if;

  v_random_value := random() * v_total_weight;

  for v_mystery_box_reward in
    select * from public.mystery_box_rewards
    where mystery_box_config_id = v_box_config.id and is_active = true
    order by probability_weight desc, created_at asc
  loop
    v_current_weight := v_current_weight + v_mystery_box_reward.probability_weight;
    if v_random_value <= v_current_weight then
      exit;
    end if;
  end loop;

  if v_mystery_box_reward.id is null then
    select * into v_mystery_box_reward
    from public.mystery_box_rewards
    where mystery_box_config_id = v_box_config.id and is_active = true
    order by probability_weight desc, created_at asc
    limit 1;
  end if;

  if v_mystery_box_reward.id is null then
    raise exception 'Failed to select a reward for mystery box %', p_box_item_id;
  end if;

  select * into v_reward_config
  from public.reward_config
  where id = v_mystery_box_reward.reward_config_id and is_active = true;

  if not found then
    raise exception 'Mystery box reward configuration % not found or inactive', v_mystery_box_reward.reward_config_id;
  end if;

  if v_reward_config.type = 'currency' then
    select id into v_reward_pool_id
    from public.reward_pools
    where category = 'mystery_boxes'
      and currency = v_reward_config.currency_type
      and is_active = true
    order by created_at asc
    limit 1;

    if v_reward_pool_id is null then
      raise exception 'No active Mystery Box reward pool is configured for currency %', v_reward_config.currency_type;
    end if;
  end if;

  perform public.grant_reward(
    p_user_id,
    v_mystery_box_reward.reward_config_id,
    v_reward_pool_id,
    'mystery_box_open',
    v_claim_id,
    p_idempotency_key || ':reward_grant'
  );

  if v_box_config.ticket_drop_chance > 0 and random() < v_box_config.ticket_drop_chance then
    v_bonus_tickets := v_box_config.ticket_drop_quantity;
    insert into public.lucky_draw_ticket_credits (user_id, quantity, source_type, source_id)
    values (p_user_id, v_bonus_tickets, 'mystery_box', v_claim_id);
  end if;

  perform set_config('paxi.allow_mystery_box_openings_update', 'on', true);
  insert into public.mystery_box_openings (
    user_id, box_item_id, key_item_id, mystery_box_reward_id
  ) values (
    p_user_id, p_box_item_id, v_box_config.key_item_id, v_mystery_box_reward.id
  )
  returning * into v_mystery_box_opening;
  perform set_config('paxi.allow_mystery_box_openings_update', 'off', true);

  update public.idempotency_keys
  set result = jsonb_build_object(
    'mystery_box_opening_id', v_mystery_box_opening.id,
    'reward_config_id', v_reward_config.id,
    'reward_label', v_reward_config.label,
    'reward_type', v_reward_config.type,
    'currency_type', v_reward_config.currency_type,
    'amount', v_reward_config.amount,
    'item_id', v_reward_config.item_id,
    'item_quantity', v_reward_config.item_quantity,
    'xp_amount', v_reward_config.xp_amount,
    'bonus_lucky_draw_tickets', v_bonus_tickets
  )
  where id = v_claim_id;

  return query select
    v_mystery_box_opening.id as mystery_box_opening_id,
    v_reward_config.id as reward_config_id,
    v_reward_config.label as reward_label,
    v_reward_config.type as reward_type,
    v_reward_config.currency_type as currency_type,
    v_reward_config.amount as amount,
    v_reward_config.item_id as item_id,
    v_reward_config.item_quantity as item_quantity,
    v_reward_config.xp_amount as xp_amount,
    v_bonus_tickets as bonus_lucky_draw_tickets;
end;
$$;

revoke execute on function public.open_mystery_box(uuid, uuid, text) from public;
grant execute on function public.open_mystery_box(uuid, uuid, text) to service_role;
