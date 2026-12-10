-- ============================================================================
-- PAXI Sprint 7 - Spin Wheel Engine
-- Migration: Spin Wheel Configuration
-- ============================================================================

-- ----------------------------------------------------------------------------
-- spin_wheel_type
-- Differentiates between various spin wheel types (e.g., Normal, VIP).
-- ----------------------------------------------------------------------------
create type public.spin_wheel_type as enum (
  'normal',
  'vip'
);

-- ----------------------------------------------------------------------------
-- spin_wheel_config
-- Configuration for each spin wheel type, including cooldowns, daily limits,
-- and the item required to spin (e.g., a ticket).
-- ----------------------------------------------------------------------------
create table public.spin_wheel_config (
  id uuid primary key default gen_random_uuid(),
  wheel_type public.spin_wheel_type not null unique,
  name text not null,
  description text,

  -- Cooldown period in minutes between spins for this wheel type
  cooldown_minutes int not null default 0 check (cooldown_minutes >= 0),
  -- Maximum number of spins allowed per day for this wheel type
  max_daily_spins int,

  -- Item required to spin this wheel (e.g., a 'ticket' item)
  ticket_item_id uuid references public.items (id),

  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_spin_wheel_config_updated_at
  before update on public.spin_wheel_config
  for each row execute function public.set_updated_at();

alter table public.spin_wheel_config enable row level security;

create policy "active spin wheel configs are readable by authenticated users"
  on public.spin_wheel_config for select
  to authenticated
  using (is_active = true);

-- ----------------------------------------------------------------------------
-- Modify spin_rewards to link to spin_wheel_config and add reward_pool_id
-- ----------------------------------------------------------------------------
alter table public.spin_rewards
  add column wheel_type public.spin_wheel_type not null default 'normal',
  add column reward_pool_id uuid references public.reward_pools (id);

-- Add a foreign key constraint to link spin_rewards to spin_wheel_config
alter table public.spin_rewards
  add constraint fk_spin_rewards_wheel_type
  foreign key (wheel_type) references public.spin_wheel_config (wheel_type);

-- Ensure that reward_pool_id is required for currency rewards in spin_rewards.
-- PostgreSQL CHECK constraints cannot reference another table, so enforce the
-- same invariant with a row-level trigger instead.
create or replace function public.validate_spin_reward_pool_requirement()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_reward_type public.reward_type;
begin
  select type into v_reward_type
  from public.reward_config
  where id = new.reward_config_id;

  if v_reward_type = 'currency' and new.reward_pool_id is null then
    raise exception 'Currency spin rewards must reference a reward pool';
  end if;

  return new;
end;
$$;

create trigger trg_spin_rewards_validate_reward_pool
  before insert or update of reward_config_id, reward_pool_id on public.spin_rewards
  for each row execute function public.validate_spin_reward_pool_requirement();

-- Update existing spin_rewards to default 'normal' wheel_type
UPDATE public.spin_rewards SET wheel_type = 'normal' WHERE wheel_type IS NULL;

-- Add a guard trigger to prevent direct updates to spin_history
create or replace function public.guard_spin_history_update()
returns trigger
language plpgsql
as $$
begin
  if current_setting('paxi.allow_spin_history_update', true) is distinct from 'on' then
    if new.spin_reward_id is distinct from old.spin_reward_id
      or new.ticket_item_id is distinct from old.ticket_item_id then
      raise exception 'Direct spin_history updates are not allowed - use public.record_spin_history()';
    end if;
  end if;
  return new;
end;
$$;

create trigger trg_spin_history_guard_update
  before update on public.spin_history
  for each row execute function public.guard_spin_history_update();

-- ----------------------------------------------------------------------------
-- spin_wheel_spin
-- The core function for spinning the wheel. Handles ticket consumption,
-- reward selection based on probability, and reward granting.
-- ----------------------------------------------------------------------------
create or replace function public.spin_wheel_spin(
  p_user_id uuid,
  p_wheel_type public.spin_wheel_type,
  p_idempotency_key text
)
returns table (
  spin_history_id uuid,
  reward_config_id uuid,
  reward_label text,
  reward_type public.reward_type,
  currency_type public.currency_type,
  amount numeric,
  item_id uuid,
  item_quantity numeric,
  xp_amount numeric,
  winning_slot_color text,
  winning_slot_icon text
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_claim_id uuid;
  v_existing jsonb;
  v_wheel_config public.spin_wheel_config;
  v_spin_reward public.spin_rewards;
  v_spin_history public.spin_history;
  v_total_weight numeric;
  v_random_value numeric;
  v_current_weight numeric := 0;
  v_reward_config public.reward_config;
  v_last_spin public.spin_history;
  v_daily_spins_count int;
begin
  -- Top-level idempotency for the entire spin operation.
  v_claim_id := public.claim_idempotency_key(
    'spin_wheel_spin',
    p_idempotency_key,
    p_user_id
  );
  if v_claim_id is null then
    v_existing := public.get_idempotent_result(
      'spin_wheel_spin',
      p_idempotency_key
    );
    if v_existing is null then
      raise exception 'Spin operation % is already being processed', p_idempotency_key;
    end if;
    return query select
      (v_existing ->> 'spin_history_id')::uuid,
      (v_existing ->> 'reward_config_id')::uuid,
      (v_existing ->> 'reward_label')::text,
      (v_existing ->> 'reward_type')::public.reward_type,
      (v_existing ->> 'currency_type')::public.currency_type,
      (v_existing ->> 'amount')::numeric,
      (v_existing ->> 'item_id')::uuid,
      (v_existing ->> 'item_quantity')::numeric,
      (v_existing ->> 'xp_amount')::numeric,
      (v_existing ->> 'winning_slot_color')::text,
      (v_existing ->> 'winning_slot_icon')::text;
    return;
  end if;

  -- Fetch spin wheel configuration
  select * into v_wheel_config
  from public.spin_wheel_config
  where wheel_type = p_wheel_type and is_active = true
  for update;

  if not found then
    raise exception 'Spin wheel config for type % not found or inactive', p_wheel_type;
  end if;

  -- Check cooldown
  if v_wheel_config.cooldown_minutes > 0 then
    select * into v_last_spin
    from public.spin_history
    where user_id = p_user_id
      and spin_reward_id in (select id from public.spin_rewards where wheel_type = p_wheel_type)
    order by created_at desc
    limit 1;

    if v_last_spin.id is not null and now() < v_last_spin.created_at + make_interval(mins => v_wheel_config.cooldown_minutes) then
      raise exception 'Spin cooldown active for user %, try again after %',
        p_user_id, (v_last_spin.created_at + make_interval(mins => v_wheel_config.cooldown_minutes));
    end if;
  end if;

  -- Check daily spin limit
  if v_wheel_config.max_daily_spins is not null then
    select count(*) into v_daily_spins_count
    from public.spin_history
    where user_id = p_user_id
      and spin_reward_id in (select id from public.spin_rewards where wheel_type = p_wheel_type)
      and created_at >= date_trunc('day', now());

    if v_daily_spins_count >= v_wheel_config.max_daily_spins then
      raise exception 'Daily spin limit reached for user % and wheel type %', p_user_id, p_wheel_type;
    end if;
  end if;

  -- Consume ticket if required
  if v_wheel_config.ticket_item_id is not null then
    perform public.inventory_adjust_quantity(
      p_user_id,
      v_wheel_config.ticket_item_id,
      'debit',
      1,
      'spin_wheel_spin',
      v_claim_id, -- Use the idempotency key of the spin itself as reference_id
      p_idempotency_key || ':ticket_debit'
    );
  end if;

  -- Select a reward based on probability_weight
  select sum(probability_weight) into v_total_weight
  from public.spin_rewards
  where wheel_type = p_wheel_type and is_active = true;

  if v_total_weight is null or v_total_weight = 0 then
    raise exception 'No active spin rewards configured for wheel type %', p_wheel_type;
  end if;

  v_random_value := random() * v_total_weight;

  for v_spin_reward in
    select * from public.spin_rewards
    where wheel_type = p_wheel_type and is_active = true
    order by sort_order asc, created_at asc
  loop
    v_current_weight := v_current_weight + v_spin_reward.probability_weight;
    if v_random_value <= v_current_weight then
      exit;
    end if;
  end loop;

  if v_spin_reward.id is null then
    -- Fallback in case of floating point issues or no reward selected (should not happen with proper weights)
    select * into v_spin_reward from public.spin_rewards
    where wheel_type = p_wheel_type and is_active = true
    order by probability_weight desc, sort_order asc, created_at asc
    limit 1;
  end if;

  if v_spin_reward.id is null then
    raise exception 'Failed to select a spin reward for wheel type %', p_wheel_type;
  end if;

  -- Grant the selected reward using the Universal Reward Engine
  perform public.grant_reward(
    p_user_id,
    v_spin_reward.reward_config_id,
    v_spin_reward.reward_pool_id, -- Will be null for non-currency rewards, handled by grant_reward
    'spin_wheel_spin',
    v_claim_id, -- Use the idempotency key of the spin itself as reference_id
    p_idempotency_key || ':reward_grant'
  );

  -- Record spin history
  perform set_config('paxi.allow_spin_history_update', 'on', true);
  insert into public.spin_history (
    user_id, spin_reward_id, ticket_item_id
  ) values (
    p_user_id, v_spin_reward.id, v_wheel_config.ticket_item_id
  )
  returning * into v_spin_history;
  perform set_config('paxi.allow_spin_history_update', 'off', true);

  -- Fetch reward config details for the return value
  select * into v_reward_config from public.reward_config where id = v_spin_reward.reward_config_id;

  -- Update idempotency key result
  update public.idempotency_keys
  set result = jsonb_build_object(
    'spin_history_id', v_spin_history.id,
    'reward_config_id', v_reward_config.id,
    'reward_label', v_reward_config.label,
    'reward_type', v_reward_config.type,
    'currency_type', v_reward_config.currency_type,
    'amount', v_reward_config.amount,
    'item_id', v_reward_config.item_id,
    'item_quantity', v_reward_config.item_quantity,
    'xp_amount', v_reward_config.xp_amount,
    'winning_slot_color', v_spin_reward.color,
    'winning_slot_icon', v_spin_reward.icon
  )
  where id = v_claim_id;

  return query select
    v_spin_history.id as spin_history_id,
    v_reward_config.id as reward_config_id,
    v_reward_config.label as reward_label,
    v_reward_config.type as reward_type,
    v_reward_config.currency_type as currency_type,
    v_reward_config.amount as amount,
    v_reward_config.item_id as item_id,
    v_reward_config.item_quantity as item_quantity,
    v_reward_config.xp_amount as xp_amount,
    v_spin_reward.color as winning_slot_color,
    v_spin_reward.icon as winning_slot_icon;
end;
$$;

revoke execute on function public.spin_wheel_spin(uuid, public.spin_wheel_type, text) from public;
grant execute on function public.spin_wheel_spin(uuid, public.spin_wheel_type, text) to service_role;
