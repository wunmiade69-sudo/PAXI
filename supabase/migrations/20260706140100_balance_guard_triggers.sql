-- ============================================================================
-- PAXI Sprint 3 - Wallet / Reward / Treasury / Reward Pool Engines
-- Part 2: Balance-update guard triggers
--
-- Each of these blocks any UPDATE that changes a balance column unless
-- the transaction has first set a specific session-local flag via
-- set_config(..., true) (transaction-scoped, so it clears automatically
-- at commit/rollback). Only the engine functions in Part 3 set these
-- flags, immediately before their own controlled update and immediately
-- after it - so the window where direct mutation is "allowed" only
-- ever exists inside a function that also writes the matching ledger
-- row in the same transaction.
--
-- This applies regardless of calling role (service_role included) -
-- it's not an RLS/grant mechanism, it's a plain BEFORE UPDATE trigger,
-- so even a future bug in trusted server code cannot silently corrupt
-- a balance without going through the engine.
-- ============================================================================

create or replace function public.guard_wallets_balance_update()
returns trigger
language plpgsql
as $$
begin
  if current_setting('paxi.allow_balance_update', true) is distinct from 'on' then
    if new.balance_points is distinct from old.balance_points
      or new.balance_tokens is distinct from old.balance_tokens
      or new.balance_usdt is distinct from old.balance_usdt then
      raise exception 'Direct wallet balance updates are not allowed - use public.wallet_adjust_balance()';
    end if;
  end if;
  return new;
end;
$$;

create trigger trg_wallets_guard_balance_update
  before update on public.wallets
  for each row execute function public.guard_wallets_balance_update();

create or replace function public.guard_reward_pools_update()
returns trigger
language plpgsql
as $$
begin
  if current_setting('paxi.allow_pool_update', true) is distinct from 'on' then
    if new.total_distributed is distinct from old.total_distributed
      or new.total_allocated is distinct from old.total_allocated then
      raise exception 'Direct reward pool balance updates are not allowed - use public.reward_pool_deduct()';
    end if;
  end if;
  return new;
end;
$$;

create trigger trg_reward_pools_guard_update
  before update on public.reward_pools
  for each row execute function public.guard_reward_pools_update();

create or replace function public.guard_treasury_accounts_update()
returns trigger
language plpgsql
as $$
begin
  if current_setting('paxi.allow_treasury_update', true) is distinct from 'on' then
    if new.balance is distinct from old.balance then
      raise exception 'Direct treasury balance updates are not allowed - use public.treasury_adjust_balance()';
    end if;
  end if;
  return new;
end;
$$;

create trigger trg_treasury_accounts_guard_update
  before update on public.treasury_accounts
  for each row execute function public.guard_treasury_accounts_update();

create or replace function public.guard_user_inventory_update()
returns trigger
language plpgsql
as $$
begin
  if current_setting('paxi.allow_inventory_update', true) is distinct from 'on' then
    if new.quantity is distinct from old.quantity then
      raise exception 'Direct inventory quantity updates are not allowed - use public.inventory_adjust_quantity()';
    end if;
  end if;
  return new;
end;
$$;

create trigger trg_user_inventory_guard_update
  before update on public.user_inventory
  for each row execute function public.guard_user_inventory_update();

create or replace function public.guard_user_xp_update()
returns trigger
language plpgsql
as $$
begin
  if current_setting('paxi.allow_xp_update', true) is distinct from 'on' then
    if new.current_xp is distinct from old.current_xp then
      raise exception 'Direct XP updates are not allowed - use public.credit_xp()';
    end if;
  end if;
  return new;
end;
$$;

create trigger trg_user_xp_guard_update
  before update on public.user_xp
  for each row execute function public.guard_user_xp_update();
