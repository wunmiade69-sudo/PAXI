-- ============================================================================
-- PAXI - Points -> PAXI Token Conversion
--
-- Lets a user convert their Points balance into PAXI (currency_type
-- 'tokens') at an admin-configurable rate, default 10,000 points = 1 PAXI.
-- Single-row config table (like withdrawal_config's per-currency rows)
-- so admin can change the rate later without a migration.
-- ============================================================================

create table public.points_conversion_config (
  id uuid primary key default gen_random_uuid(),
  rate_points_per_paxi numeric(30, 8) not null check (rate_points_per_paxi > 0),
  min_points_per_conversion numeric(30, 8) not null default 10000 check (min_points_per_conversion > 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_points_conversion_config_updated_at
  before update on public.points_conversion_config
  for each row execute function public.set_updated_at();

alter table public.points_conversion_config enable row level security;

create policy "active conversion rate is readable by authenticated users"
  on public.points_conversion_config for select
  to authenticated
  using (is_active = true);

insert into public.points_conversion_config (rate_points_per_paxi, min_points_per_conversion, is_active)
values (10000, 10000, true);

-- ----------------------------------------------------------------------------
-- convert_points_to_paxi
-- ----------------------------------------------------------------------------
create or replace function public.convert_points_to_paxi(
  p_user_id uuid,
  p_points_amount numeric,
  p_idempotency_key text
)
returns table (points_converted numeric, paxi_credited numeric, rate_used numeric)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_claim_id uuid;
  v_existing jsonb;
  v_config public.points_conversion_config;
  v_paxi_amount numeric;
begin
  if p_points_amount <= 0 then
    raise exception 'Amount must be positive.';
  end if;

  v_claim_id := public.claim_idempotency_key('points_conversion', p_idempotency_key, p_user_id);
  if v_claim_id is null then
    v_existing := public.get_idempotent_result('points_conversion', p_idempotency_key);
    if v_existing is null then
      raise exception 'Conversion % is already being processed', p_idempotency_key;
    end if;
    return query select
      (v_existing ->> 'points_converted')::numeric,
      (v_existing ->> 'paxi_credited')::numeric,
      (v_existing ->> 'rate_used')::numeric;
    return;
  end if;

  select * into v_config
  from public.points_conversion_config
  where is_active = true
  order by created_at desc
  limit 1
  for update;

  if not found then
    raise exception 'Points conversion is not currently available.';
  end if;
  if p_points_amount < v_config.min_points_per_conversion then
    raise exception 'Minimum conversion is % points.', v_config.min_points_per_conversion;
  end if;

  v_paxi_amount := round(p_points_amount / v_config.rate_points_per_paxi, 8);
  if v_paxi_amount <= 0 then
    raise exception 'Amount too small to convert to any PAXI.';
  end if;

  perform public.wallet_adjust_balance(
    p_user_id, 'points', 'debit', p_points_amount,
    'points_conversion', v_claim_id, 'Converted to PAXI', p_idempotency_key || ':points_debit'
  );
  perform public.wallet_adjust_balance(
    p_user_id, 'tokens', 'credit', v_paxi_amount,
    'points_conversion', v_claim_id, 'Converted from Points', p_idempotency_key || ':tokens_credit'
  );

  update public.idempotency_keys
  set result = jsonb_build_object(
    'points_converted', p_points_amount,
    'paxi_credited', v_paxi_amount,
    'rate_used', v_config.rate_points_per_paxi
  )
  where id = v_claim_id;

  return query select p_points_amount, v_paxi_amount, v_config.rate_points_per_paxi;
end;
$$;

revoke execute on function public.convert_points_to_paxi(uuid, numeric, text) from public;
grant execute on function public.convert_points_to_paxi(uuid, numeric, text) to service_role;
