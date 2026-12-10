-- ============================================================================
-- PAXI Sprint 8 - Mystery Boxes & Inventory
-- Migration: Mystery Box Configuration
-- ============================================================================

-- ----------------------------------------------------------------------------
-- mystery_box_config
-- Configuration for each type of mystery box, including the key required to
-- open it (if any).
-- ----------------------------------------------------------------------------
create table public.mystery_box_config (
  id uuid primary key default gen_random_uuid(),
  box_item_id uuid not null references public.items (id) unique,
  key_item_id uuid references public.items (id), -- Null if no key is required
  name text not null,
  description text,

  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_mystery_box_config_updated_at
  before update on public.mystery_box_config
  for each row execute function public.set_updated_at();

alter table public.mystery_box_config enable row level security;

create policy "active mystery box configs are readable by authenticated users"
  on public.mystery_box_config for select
  to authenticated
  using (is_active = true);

-- ----------------------------------------------------------------------------
-- Modify mystery_box_rewards to link to mystery_box_config
-- ----------------------------------------------------------------------------
alter table public.mystery_box_rewards
  add column mystery_box_config_id uuid references public.mystery_box_config (id);

-- Update existing mystery_box_rewards to link to the new config table
-- This assumes a 1:1 relationship for now, which will be set by admin after migration
UPDATE public.mystery_box_rewards mbr
SET mystery_box_config_id = mbc.id
FROM public.mystery_box_config mbc
WHERE mbr.box_item_id = mbc.box_item_id;

alter table public.mystery_box_rewards
  alter column mystery_box_config_id set not null;

-- Add a guard trigger to prevent direct updates to mystery_box_openings
create or replace function public.guard_mystery_box_openings_update()
returns trigger
language plpgsql
as $$
begin
  if current_setting('paxi.allow_mystery_box_openings_update', true) is distinct from 'on' then
    if new.mystery_box_reward_id is distinct from old.mystery_box_reward_id then
      raise exception 'Direct mystery_box_openings updates are not allowed - use public.open_mystery_box()';
    end if;
  end if;
  return new;
end;
$$;

create trigger trg_mystery_box_openings_guard_update
  before update on public.mystery_box_openings
  for each row execute function public.guard_mystery_box_openings_update();

-- ----------------------------------------------------------------------------
-- open_mystery_box
-- The core function for opening a mystery box. Handles box and key consumption,
-- reward selection based on probability, and reward granting.
-- ----------------------------------------------------------------------------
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
  xp_amount numeric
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
begin
  -- Top-level idempotency for the entire box opening operation.
  v_claim_id := public.claim_idempotency_key(
    'mystery_box_open',
    p_idempotency_key,
    p_user_id
  );
  if v_claim_id is null then
    v_existing := public.get_idempotent_result(
      'mystery_box_open',
      p_idempotency_key
    );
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
      (v_existing ->> 'xp_amount')::numeric;
    return;
  end if;

  -- Fetch mystery box configuration
  select * into v_box_config
  from public.mystery_box_config
  where box_item_id = p_box_item_id and is_active = true
  for update;

  if not found then
    raise exception 'Mystery box config for item % not found or inactive', p_box_item_id;
  end if;

  -- Consume box item
  perform public.inventory_adjust_quantity(
    p_user_id,
    p_box_item_id,
    'debit',
    1,
    'mystery_box_open',
    v_claim_id,
    p_idempotency_key || ':box_debit'
  );

  -- Consume key if required
  if v_box_config.key_item_id is not null then
    perform public.inventory_adjust_quantity(
      p_user_id,
      v_box_config.key_item_id,
      'debit',
      1,
      'mystery_box_open',
      v_claim_id,
      p_idempotency_key || ':key_debit'
    );
  end if;

  -- Select a reward based on probability_weight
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
    -- Fallback in case of floating point issues or no reward selected
    select * into v_mystery_box_reward from public.mystery_box_rewards
    where mystery_box_config_id = v_box_config.id and is_active = true
    order by probability_weight desc, created_at asc
    limit 1;
  end if;

  if v_mystery_box_reward.id is null then
    raise exception 'Failed to select a reward for mystery box %', p_box_item_id;
  end if;

  -- Grant the selected reward using the Universal Reward Engine
  perform public.grant_reward(
    p_user_id,
    v_mystery_box_reward.reward_config_id,
    null, -- Reward pool ID is handled by the reward_config itself if it's a currency reward
    'mystery_box_open',
    v_claim_id,
    p_idempotency_key || ':reward_grant'
  );

  -- Record mystery box opening history
  perform set_config('paxi.allow_mystery_box_openings_update', 'on', true);
  insert into public.mystery_box_openings (
    user_id, box_item_id, key_item_id, mystery_box_reward_id
  ) values (
    p_user_id, p_box_item_id, v_box_config.key_item_id, v_mystery_box_reward.id
  )
  returning * into v_mystery_box_opening;
  perform set_config('paxi.allow_mystery_box_openings_update', 'off', true);

  -- Fetch reward config details for the return value
  select * into v_reward_config from public.reward_config where id = v_mystery_box_reward.reward_config_id;

  -- Update idempotency key result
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
    'xp_amount', v_reward_config.xp_amount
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
    v_reward_config.xp_amount as xp_amount;
end;
$$;

revoke execute on function public.open_mystery_box(uuid, uuid, text) from public;
grant execute on function public.open_mystery_box(uuid, uuid, text) to service_role;
