-- PAXI Production Launch Migration
-- Sets withdrawal policy ($5 minimum, 10% fee) and global treasury/deposit configuration.
-- ============================================================================

do $$
begin
  -- 1. Ensure USDT withdrawal config exists with $5 min and 10% fee
  insert into public.withdrawal_config (
    currency, min_amount, max_amount, daily_limit,
    fee_percentage, fee_flat, cooldown_minutes, requires_admin_approval, is_active
  ) values (
    'usdt', 5.00, 10000.00, 50000.00,
    10.000, 0.00, 0, true, true
  )
  on conflict (currency) do update
  set min_amount = 5.00,
      fee_percentage = 10.000,
      fee_flat = 0.00,
      requires_admin_approval = true,
      is_active = true,
      updated_at = now();

  -- Also ensure points and tokens withdrawal configs are seeded or active if needed
  insert into public.withdrawal_config (
    currency, min_amount, max_amount, daily_limit,
    fee_percentage, fee_flat, cooldown_minutes, requires_admin_approval, is_active
  ) values (
    'tokens', 10.00, 100000.00, 1000000.00,
    5.000, 0.00, 0, true, true
  )
  on conflict (currency) do update
  set min_amount = 10.00,
      fee_percentage = 5.000,
      is_active = true,
      updated_at = now();

  -- 2. Seed global wallet/deposit addresses in global_config
  insert into public.global_config (key, value, description)
  values (
    'wallet_usdt_address',
    '{"address": "0x71C25865E87D700D6CD66B7215FF5D4803738092"}'::jsonb,
    'Official PAXI BEP-20 USDT deposit address'
  )
  on conflict (key) do update
  set value = '{"address": "0x71C25865E87D700D6CD66B7215FF5D4803738092"}'::jsonb,
      updated_at = now();

  insert into public.global_config (key, value, description)
  values (
    'wallet_paxi_address',
    '{"address": "0x71C25865E87D700D6CD66B7215FF5D4803738092"}'::jsonb,
    'Official PAXI token deposit address'
  )
  on conflict (key) do update
  set value = '{"address": "0x71C25865E87D700D6CD66B7215FF5D4803738092"}'::jsonb,
      updated_at = now();

  insert into public.global_config (key, value, description)
  values (
    'treasury_address',
    '{"address": "0x71C25865E87D700D6CD66B7215FF5D4803738092"}'::jsonb,
    'PAXI treasury wallet address'
  )
  on conflict (key) do update
  set value = '{"address": "0x71C25865E87D700D6CD66B7215FF5D4803738092"}'::jsonb,
      updated_at = now();

end $$;
