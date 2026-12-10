-- PAXI Reward Pool ledger filters
-- Design reminder: reads remain server-authorized through admin-reward-pools;
-- this RPC is executable only by the service role and never exposes the payout
-- ledger to browser clients or regular authenticated users.

create or replace function public.admin_list_reward_pool_ledger(
  p_pool_id uuid,
  p_direction text default null,
  p_date_from timestamptz default null,
  p_date_to timestamptz default null,
  p_recipient_search text default null,
  p_offset integer default 0,
  p_limit integer default 250
)
returns table(
  transaction_id uuid,
  direction text,
  amount numeric,
  reference_type text,
  reference_id text,
  created_at timestamptz,
  reward_claim_id uuid,
  recipient_user_id uuid,
  recipient_name text,
  recipient_username text,
  total_count bigint
)
language sql
security definer
set search_path = pg_catalog, public
as $$
  with filtered as (
    select
      pool_tx.id as transaction_id,
      pool_tx.direction::text as direction,
      pool_tx.amount,
      pool_tx.reference_type,
      pool_tx.reference_id::text as reference_id,
      pool_tx.created_at,
      payout.reward_claim_id,
      payout.recipient_user_id,
      nullif(concat_ws(' ', recipient.first_name, recipient.last_name), '') as recipient_name,
      recipient.telegram_username as recipient_username
    from public.reward_pool_transactions as pool_tx
    left join public.reward_pool_payout_ledger as payout
      on payout.pool_transaction_id = pool_tx.id
    left join public.users as recipient
      on recipient.id = payout.recipient_user_id
    where pool_tx.pool_id = p_pool_id
      and (p_direction is null or pool_tx.direction::text = p_direction)
      and (p_date_from is null or pool_tx.created_at >= p_date_from)
      and (p_date_to is null or pool_tx.created_at < p_date_to)
      and (
        p_recipient_search is null
        or payout.recipient_user_id::text ilike '%' || p_recipient_search || '%'
        or coalesce(recipient.telegram_username, '') ilike '%' || p_recipient_search || '%'
        or coalesce(concat_ws(' ', recipient.first_name, recipient.last_name), '') ilike '%' || p_recipient_search || '%'
      )
  )
  select
    filtered.*,
    count(*) over () as total_count
  from filtered
  order by filtered.created_at desc, filtered.transaction_id desc
  offset greatest(coalesce(p_offset, 0), 0)
  limit least(greatest(coalesce(p_limit, 250), 1), 500);
$$;

revoke all on function public.admin_list_reward_pool_ledger(uuid, text, timestamptz, timestamptz, text, integer, integer) from public, anon, authenticated;
grant execute on function public.admin_list_reward_pool_ledger(uuid, text, timestamptz, timestamptz, text, integer, integer) to service_role;
