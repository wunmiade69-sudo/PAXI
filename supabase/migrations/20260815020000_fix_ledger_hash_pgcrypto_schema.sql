-- PAXI production repair: pgcrypto is installed in the `extensions` schema.
-- Keep the existing append-only hash-chain behavior while resolving digest()
-- explicitly under the restricted public search path used by reward engines.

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
  v_payload := (to_jsonb(new) - 'previous_hash' - 'current_hash')::text;

  new.current_hash := encode(
    extensions.digest(coalesce(new.previous_hash, 'genesis') || v_payload, 'sha256'),
    'hex'
  );

  return new;
end;
$$;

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
          extensions.digest(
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
