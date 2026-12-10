-- PAXI production-hardening audit: retain existing routine behavior while
-- preventing caller-controlled search-path resolution in canonical economic
-- security-definer routines. Grants and function bodies are intentionally
-- unchanged by this additive configuration-only migration.

alter function public.wallet_adjust_balance(
  uuid, public.currency_type, public.ledger_direction, numeric, text, uuid, text, text
) set search_path = pg_catalog, public;

alter function public.credit_xp(
  uuid, numeric, text, uuid, text
) set search_path = pg_catalog, public;

alter function public.inventory_adjust_quantity(
  uuid, uuid, public.ledger_direction, numeric, text, uuid, text
) set search_path = pg_catalog, public;

alter function public.treasury_adjust_balance(
  uuid, public.ledger_direction, numeric, text, uuid, uuid, text
) set search_path = pg_catalog, public;

alter function public.reward_pool_deduct(
  uuid, numeric, text, uuid, uuid, text
) set search_path = pg_catalog, public;

alter function public.grant_reward(
  uuid, uuid, uuid, text, uuid, text
) set search_path = pg_catalog, public;

alter function public.start_mining_session(
  uuid, text
) set search_path = pg_catalog, public;

alter function public.claim_mining_session(
  uuid, uuid, text
) set search_path = pg_catalog, public;

alter function public.spin_wheel_spin(
  uuid, public.spin_wheel_type, text
) set search_path = pg_catalog, public;

alter function public.claim_task_reward(
  uuid, uuid, text
) set search_path = pg_catalog, public;

alter function public.buy_marketplace_item(
  uuid, uuid, integer, text
) set search_path = pg_catalog, public;

alter function public.open_mystery_box(
  uuid, uuid, text
) set search_path = pg_catalog, public;

alter function public.confirm_deposit_and_credit(
  uuid, public.currency_type, numeric, text, text, text, text, integer
) set search_path = pg_catalog, public;

alter function public.admin_review_withdrawal(
  uuid, uuid, text, text, text
) set search_path = pg_catalog, public;
