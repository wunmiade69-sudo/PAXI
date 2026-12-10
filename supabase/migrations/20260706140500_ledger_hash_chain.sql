-- ============================================================================
-- PAXI Sprint 3 addendum - Ledger Hash Chain
--
-- Adds a blockchain-style hash chain to every append-only ledger table
-- the Sprint 3 engines write to. Each row stores:
--   chain_seq       - strictly increasing per-table sequence (the
--                     definitive ordering; NOT created_at, which isn't
--                     guaranteed strictly monotonic under concurrency)
--   previous_hash   - the current_hash of the prior row in this table's
--                     chain (null only for the very first / genesis row)
--   current_hash    - sha256(previous_hash || <this row's other columns
--                     as canonical jsonb>)
--
-- Editing, deleting, or reordering any historical row breaks the chain
-- from that point forward - verify_ledger_chain() below detects exactly
-- that. This is purely a tamper-evidence layer; it changes no business
-- logic and requires no changes to the engine functions from Part 3/4,
-- since these columns are populated automatically by trigger on INSERT.
-- ============================================================================

create or replace function public.compute_ledger_hash()
returns trigger
language plpgsql
as $$
declare
  v_previous_hash text;
  v_payload text;
begin
  execute format('select current_hash from %I order by chain_seq desc limit 1', tg_table_name)
  into v_previous_hash;

  new.previous_hash := v_previous_hash;

  -- Canonical content = every column except the hash columns themselves
  -- (a hash can't sanely include its own output), as stable jsonb text.
  v_payload := (to_jsonb(new) - 'previous_hash' - 'current_hash')::text;

  new.current_hash := encode(
    digest(coalesce(new.previous_hash, 'genesis') || v_payload, 'sha256'),
    'hex'
  );

  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- verify_ledger_chain(table_name)
-- Recomputes each row's expected hash from its actual current content
-- and compares it to what's stored, AND checks that each row's
-- previous_hash matches the prior row's current_hash. A row fails
-- is_valid if either check disagrees - content was altered, or the
-- chain was broken (a row deleted/reordered/inserted out of band).
-- service_role only - intended for admin/ops tooling in a later sprint.
-- ----------------------------------------------------------------------------
create or replace function public.verify_ledger_chain(p_table_name text)
returns table (chain_seq bigint, is_valid boolean)
language plpgsql
security definer
set search_path = public
as $$
begin
  return query execute format($f$
    select
      t.chain_seq,
      (
        t.current_hash = encode(
          digest(
            coalesce(t.previous_hash, 'genesis')
              || (to_jsonb(t) - 'previous_hash' - 'current_hash')::text,
            'sha256'
          ),
          'hex'
        )
        and t.previous_hash is not distinct from lag(t.current_hash) over (order by t.chain_seq)
      ) as is_valid
    from %I t
    order by t.chain_seq
  $f$, p_table_name);
end;
$$;

revoke execute on function public.verify_ledger_chain(text) from public;
grant execute on function public.verify_ledger_chain(text) to service_role;

-- ----------------------------------------------------------------------------
-- Attach chain columns + trigger to each ledger table.
-- ----------------------------------------------------------------------------
do $$
declare
  v_table text;
begin
  foreach v_table in array array[
    'wallet_transactions',
    'inventory_transactions',
    'reward_pool_transactions',
    'treasury_transactions',
    'user_xp_transactions',
    'reward_claims'
  ]
  loop
    execute format('alter table public.%I add column chain_seq bigint generated always as identity', v_table);
    execute format('alter table public.%I add column previous_hash text', v_table);
    execute format('alter table public.%I add column current_hash text not null default %L', v_table, '');
    execute format('alter table public.%I alter column current_hash drop default', v_table);
    execute format('create unique index idx_%s_chain_seq on public.%I (chain_seq)', v_table, v_table);
    execute format(
      'create trigger trg_%s_compute_hash before insert on public.%I for each row execute function public.compute_ledger_hash()',
      v_table, v_table
    );
  end loop;
end;
$$;
