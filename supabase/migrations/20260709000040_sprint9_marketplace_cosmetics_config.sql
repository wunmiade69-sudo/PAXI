-- ============================================================================
-- PAXI Sprint 9 - Marketplace & Cosmetics
-- Migration: Marketplace Configuration and Functions
-- ============================================================================

-- ----------------------------------------------------------------------------
-- buy_marketplace_item
-- Handles the purchase of an item from the marketplace. This function
-- validates stock, user balance, debits the user, credits the treasury,
-- and grants the item to the user's inventory.
-- ----------------------------------------------------------------------------
create or replace function public.buy_marketplace_item(
  p_user_id uuid,
  p_marketplace_item_id uuid,
  p_quantity int,
  p_idempotency_key text
)
returns public.marketplace_purchases
language plpgsql
security definer
set search_path = public
as $$
declare
  v_claim_id uuid;
  v_existing jsonb;
  v_marketplace_item public.marketplace_items;
  v_total_cost numeric;
  v_purchase public.marketplace_purchases;
  v_treasury_account_id uuid;
  v_current_user_purchases int;
begin
  if p_quantity <= 0 then
    raise exception 'Purchase quantity must be positive.';
  end if;

  -- Top-level idempotency for the entire purchase operation.
  v_claim_id := public.claim_idempotency_key(
    'marketplace_purchase',
    p_idempotency_key,
    p_user_id
  );
  if v_claim_id is null then
    v_existing := public.get_idempotent_result(
      'marketplace_purchase',
      p_idempotency_key
    );
    if v_existing is null then
      raise exception 'Marketplace purchase operation % is already being processed', p_idempotency_key;
    end if;
    select * into v_purchase from public.marketplace_purchases where id = (v_existing ->> 'id')::uuid;
    return v_purchase;
  end if;

  -- Fetch marketplace item details and lock the row for update
  select * into v_marketplace_item
  from public.marketplace_items
  where id = p_marketplace_item_id and is_active = true
  for update;

  if not found then
    raise exception 'Marketplace item % not found or inactive.', p_marketplace_item_id;
  end if;

  -- Check item availability dates
  if v_marketplace_item.available_from is not null and now() < v_marketplace_item.available_from then
    raise exception 'Marketplace item % is not yet available.', p_marketplace_item_id;
  end if;
  if v_marketplace_item.available_until is not null and now() > v_marketplace_item.available_until then
    raise exception 'Marketplace item % is no longer available.', p_marketplace_item_id;
  end if;

  -- Check stock quantity (if limited)
  if v_marketplace_item.stock_quantity is not null then
    if v_marketplace_item.stock_quantity < p_quantity then
      raise exception 'Insufficient stock for item %.', p_marketplace_item_id;
    end if;
  end if;

  -- Check purchase limit per user (if limited)
  if v_marketplace_item.purchase_limit_per_user is not null then
    select count(*) into v_current_user_purchases
    from public.marketplace_purchases
    where user_id = p_user_id and marketplace_item_id = p_marketplace_item_id;

    if (v_current_user_purchases + p_quantity) > v_marketplace_item.purchase_limit_per_user then
      raise exception 'User has exceeded purchase limit for item %.', p_marketplace_item_id;
    end if;
  end if;

  v_total_cost := v_marketplace_item.price_amount * p_quantity;

  -- Debit user's wallet
  perform public.wallet_adjust_balance(
    p_user_id,
    v_marketplace_item.price_currency,
    'debit',
    v_total_cost,
    'marketplace_purchase',
    v_claim_id,
    'Purchase: ' || v_marketplace_item.item_id,
    p_idempotency_key || ':wallet_debit'
  );

  -- Credit treasury account (assuming a default treasury account for purchases)
  -- In a real system, this might be configurable per item or currency.
  select id into v_treasury_account_id from public.treasury_accounts
  where name = 'main_marketplace_treasury' and currency = v_marketplace_item.price_currency and is_active = true;

  if not found then
    raise exception 'Main marketplace treasury account not found for currency %.', v_marketplace_item.price_currency;
  end if;

  perform public.treasury_adjust_balance(
    v_treasury_account_id,
    'credit',
    v_total_cost,
    'marketplace_purchase',
    v_claim_id,
    p_user_id,
    p_idempotency_key || ':treasury_credit'
  );

  -- Grant item to user's inventory
  perform public.inventory_adjust_quantity(
    p_user_id,
    v_marketplace_item.item_id,
    'credit',
    p_quantity,
    'marketplace_purchase',
    v_claim_id,
    p_idempotency_key || ':inventory_credit'
  );

  -- Update stock quantity (if limited)
  if v_marketplace_item.stock_quantity is not null then
    update public.marketplace_items
    set stock_quantity = stock_quantity - p_quantity
    where id = p_marketplace_item_id;
  end if;

  -- Record purchase history
  insert into public.marketplace_purchases (
    user_id, marketplace_item_id, quantity, unit_price, total_price, currency
  ) values (
    p_user_id, v_marketplace_item.id, p_quantity, v_marketplace_item.price_amount, v_total_cost, v_marketplace_item.price_currency
  )
  returning * into v_purchase;

  -- Update idempotency key result
  update public.idempotency_keys
  set result = jsonb_build_object('id', v_purchase.id)
  where id = v_claim_id;

  return v_purchase;
end;
$$;

revoke execute on function public.buy_marketplace_item(uuid, uuid, int, text) from public;
grant execute on function public.buy_marketplace_item(uuid, uuid, int, text) to service_role;

-- ----------------------------------------------------------------------------
-- equip_cosmetic
-- Allows a user to equip a cosmetic item they own.
-- ----------------------------------------------------------------------------
create or replace function public.equip_cosmetic(
  p_user_id uuid,
  p_item_id uuid
)
returns public.user_equipped_cosmetics
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item public.items;
  v_user_inventory public.user_inventory;
  v_equipped_cosmetic public.user_equipped_cosmetics;
begin
  -- Check if the item is a cosmetic
  select * into v_item from public.items where id = p_item_id and category = 'cosmetic';
  if not found then
    raise exception 'Item % is not a cosmetic or does not exist.', p_item_id;
  end if;

  -- Check if the user owns the cosmetic
  select * into v_user_inventory
  from public.user_inventory
  where user_id = p_user_id and item_id = p_item_id and quantity > 0;

  if not found then
    raise exception 'User % does not own cosmetic item %.', p_user_id, p_item_id;
  end if;

  -- Insert or update the equipped cosmetic for the given slot
  insert into public.user_equipped_cosmetics (user_id, slot, item_id)
  values (p_user_id, (v_item.metadata->>'cosmetic_slot')::public.cosmetic_slot, p_item_id)
  on conflict (user_id, slot) do update
  set item_id = EXCLUDED.item_id, equipped_at = now()
  returning * into v_equipped_cosmetic;

  return v_equipped_cosmetic;
end;
$$;

revoke execute on function public.equip_cosmetic(uuid, uuid) from public;
grant execute on function public.equip_cosmetic(uuid, uuid) to service_role;

-- ----------------------------------------------------------------------------
-- unequip_cosmetic
-- Allows a user to unequip a cosmetic item from a specific slot.
-- ----------------------------------------------------------------------------
create or replace function public.unequip_cosmetic(
  p_user_id uuid,
  p_slot public.cosmetic_slot
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.user_equipped_cosmetics
  where user_id = p_user_id and slot = p_slot;
end;
$$;

revoke execute on function public.unequip_cosmetic(uuid, public.cosmetic_slot) from public;
grant execute on function public.unequip_cosmetic(uuid, public.cosmetic_slot) to service_role;
