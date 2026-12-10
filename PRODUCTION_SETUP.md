# PAXI Production Setup Guide

## Overview
This guide covers all the steps needed to set up PAXI for production deployment, including environment configuration, database setup, and feature enablement.

---

## 1. Environment Variables Setup

### Step 1: Create `.env` file
Copy the `.env.example` file to `.env`:
```bash
cp .env.example .env
```

### Step 2: Fill in Required Variables

#### Supabase Configuration
```env
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key-here
VITE_API_BASE_URL=https://your-project.supabase.co/functions/v1
```
Get these from your Supabase project settings.

#### Telegram Configuration
```env
VITE_TELEGRAM_BOT_USERNAME=YourBotUsername
```
Create a bot with [@BotFather](https://t.me/botfather) on Telegram.

**Do not put the bot token in `.env`/`VITE_TELEGRAM_BOT_TOKEN`.** Any
`VITE_`-prefixed variable is bundled into the client-side JavaScript and
visible to anyone who opens dev tools. The token is only ever needed
server-side, to validate `initData` signatures. Set it as an Edge
Function secret instead:
```bash
supabase secrets set TELEGRAM_BOT_TOKEN=your-bot-token-here
```

#### Blockchain Configuration
```env
VITE_BSC_CHAIN_ID=56
VITE_BSC_RPC_URL=https://bsc-dataseed1.binance.org:443
```

#### Wallet Addresses (Critical)
```env
# USDT Deposit Address (your BSC wallet)
VITE_USDT_DEPOSIT_ADDRESS=0x1234567890abcdef1234567890abcdef12345678

# PAXI Token Deposit Address (your BSC wallet)
VITE_PAXI_DEPOSIT_ADDRESS=0xabcdef1234567890abcdef1234567890abcdef12

# Treasury Wallet Address (main reward pool)
VITE_TREASURY_ADDRESS=0xtreasury1234567890abcdef1234567890abcdef
```

#### Game Configuration
```env
# Spin Wheel
VITE_SPIN_WHEEL_ENABLED=true
VITE_SPIN_WHEEL_COST_POINTS=100
VITE_SPIN_WHEEL_COST_TOKENS=1

# Mystery Boxes
VITE_MYSTERY_BOX_ENABLED=true
VITE_MYSTERY_BOX_COST_POINTS=50

# Lucky Draw
VITE_LUCKY_DRAW_ENABLED=true
VITE_LUCKY_DRAW_COST_POINTS=200

# Jackpot
VITE_JACKPOT_ENABLED=true
VITE_JACKPOT_POOL_PERCENTAGE=5
```

#### Mining Configuration
```env
VITE_MINING_ENABLED=true
VITE_MINING_BASE_RATE=10
VITE_MINING_SESSION_DURATION_MINUTES=60
VITE_MINING_COOLDOWN_MINUTES=5
```

#### Admin Configuration
Admin access is fully server-side: who's an admin lives in the
`admin_users` table (keyed to `users.id`, never in client env vars), and
the password is verified in Postgres via the `verify_admin_password`
RPC (pgcrypto bcrypt) - it is never sent to or stored in the client
bundle. To grant admin access, insert the user into `admin_roles` /
`admin_users` and set their hash:
```sql
update public.admin_users
set admin_password_hash = crypt('the-real-password', gen_salt('bf'))
where id = '<admin-user-id>';
```

#### Feature Flags
```env
VITE_FEATURE_REFERRAL_SYSTEM=true
VITE_FEATURE_VIP_TIERS=true
VITE_FEATURE_MARKETPLACE=true
VITE_FEATURE_ACHIEVEMENTS=true
VITE_FEATURE_NOTIFICATIONS=true
```

#### App Environment
```env
VITE_APP_ENV=production
VITE_APP_VERSION=1.0.0
VITE_MAINTENANCE_MODE=false
```

---

## 2. Database Setup

### Step 1: Apply Migrations
Using Supabase CLI:
```bash
supabase db push
```

Or manually run SQL files in order:
1. `supabase/migrations/20260706120000_extensions_and_helpers.sql`
2. `supabase/migrations/20260706120100_enums.sql`
3. Continue in numerical order...

### Step 2: Seed Admin Users
Connect to your Supabase database and run:
```sql
-- First, create a regular user
INSERT INTO public.users (id, telegram_id, username, first_name, is_premium)
VALUES ('user-uuid-here', 123456789, 'admin_username', 'Admin', false);

-- Then create an admin user linked to that user
INSERT INTO public.admin_users (user_id, role_id, is_active)
SELECT u.id, ar.id, true
FROM public.users u
CROSS JOIN public.admin_roles ar
WHERE u.telegram_id = 123456789 AND ar.name = 'Super Admin';
```

### Step 3: Initialize Non-Deposit Global Settings
```sql
-- PAXI Deposit Address
INSERT INTO public.global_config (key, value, description)
VALUES ('wallet_paxi_address', '{"address": "0x..."}', 'PAXI token deposit address for BSC network');

-- Treasury Address
INSERT INTO public.global_config (key, value, description)
VALUES ('treasury_address', '{"address": "0x..."}', 'Main treasury wallet for reward pools');

-- Spin Wheel Costs
INSERT INTO public.global_config (key, value, description)
VALUES ('spin_wheel_costs', '{"points": 100, "tokens": 1}', 'Cost in points and tokens per spin');

-- Mystery Box Costs
INSERT INTO public.global_config (key, value, description)
VALUES ('mystery_box_costs', '{"points": 50}', 'Cost in points to open a mystery box');
```

---

## 3. Admin Panel Access

### Accessing the Admin Panel
1. Navigate to `/admin` route in the app
2. You will be prompted to authenticate with Telegram
3. If your Telegram ID is in the `admin_users` table, you'll be granted access
4. The deployed administrator session and RBAC checks determine access; no documented default administrator password should be used or retained.

### Admin Features Available
- **Settings Management**: Update permitted game and operational configurations; the BSC USDT recipient is server-managed and not editable in Settings
- **Treasury Management**: Monitor reward pools and pending withdrawals
- **User Management**: View user profiles and manage access
- **Mining Configuration**: Adjust mining rates and session durations
- **Marketplace Management**: Manage items and cosmetics
- **Emergency Controls**: Enable/disable features via feature flags

---

## 4. Wallet & Deposit Configuration

### BSC USDT deposit recipient and review policy

PAXI accepts BSC mainnet (chain ID 56) and the configured BEP-20 USDT contract only. The one fixed USDT receiving address is an **Edge Function secret** named `BSC_DEPOSIT_ADDRESS`; its matching RPC URL, BscScan key, chain ID, token contract, and confirmation requirement are also Edge Function secrets. Do not store any BSC verification value in `VITE_*`, browser configuration, `.env` files committed to source control, or `public.global_config`. The old `wallet_usdt_address` setting is historic only and the protected legacy writer rejects edits to it.

The Wallet requests a public display value from the authenticated `bsc-deposit-info` endpoint and posts only a BSC transaction hash to `verify-deposit`. A receipt that passes BSC/USDT/recipient/confirmation checks becomes `awaiting_confirmations` or `pending`; it does **not** increase the user’s USDT balance. A distinct authorized administrator must review independent external ownership evidence and either approve exactly one atomic server-calculated credit or reject with no balance impact.

### Testing deposits

Do not send funds merely to test the UI. Use `E2E_DEPOSIT_TESTS.md` to plan the controlled sequence. Any action that submits a real hash, makes a review decision, or changes a wallet balance requires explicit current written authorization naming the test amount, target account, reviewer, and expected financial impact. After an approved controlled test, reconcile the Wallet lifecycle, administrator queue, immutable review event, canonical wallet transaction, and before/after balance.

---

## 5. Game Features Configuration

### Spin Wheel
```env
VITE_SPIN_WHEEL_ENABLED=true
VITE_SPIN_WHEEL_COST_POINTS=100
VITE_SPIN_WHEEL_COST_TOKENS=1
```
Update costs via Admin → Settings → Game Configuration

### Mystery Boxes
```env
VITE_MYSTERY_BOX_ENABLED=true
VITE_MYSTERY_BOX_COST_POINTS=50
```

### Lucky Draw
```env
VITE_LUCKY_DRAW_ENABLED=true
VITE_LUCKY_DRAW_COST_POINTS=200
```

### Mining
```env
VITE_MINING_ENABLED=true
VITE_MINING_BASE_RATE=10
VITE_MINING_SESSION_DURATION_MINUTES=60
VITE_MINING_COOLDOWN_MINUTES=5
```

---

## 6. Deployment Checklist

- [ ] All `.env` variables filled with production values
- [ ] Database migrations applied successfully
- [ ] Admin user created and verified
- [ ] Global settings initialized in database
- [ ] Wallet addresses verified and tested
- [ ] All game features enabled/disabled as needed
- [ ] Feature flags configured
- [ ] Telegram bot token verified
- [ ] Supabase RLS policies reviewed
- [ ] Edge Functions deployed
- [ ] Monitoring and logging configured
- [ ] Backup strategy in place
- [ ] Security audit completed

---

## 7. Monitoring & Maintenance

### Key Metrics to Monitor
- User registration rate
- Active mining sessions
- Reward pool balance
- Transaction success rate
- Admin action audit logs

### Regular Maintenance Tasks
1. **Weekly**: Review admin audit logs
2. **Monthly**: Verify wallet balances and treasury status
3. **Monthly**: Review and adjust game costs based on economy
4. **Quarterly**: Security audit of RLS policies

---

## 8. Troubleshooting

### Users can't deposit
- Verify deposit address in Admin → Settings
- Ensure address is correct on BSC network
- Check that address has sufficient balance

### Spin Wheel not working
- Check `VITE_SPIN_WHEEL_ENABLED=true` in `.env`
- Verify user has sufficient points
- Check Edge Function logs for errors

### Admin login failing
- Verify Telegram ID is in `admin_users` table
- Check that `is_active = true`
- Verify admin password is correct
- Check Telegram bot token is valid

---

## 9. Support & Documentation

For more information, see:
- `README_SPRINT14.md` - Technical architecture
- `supabase/migrations/` - Database schema
- `supabase/functions/` - Edge Function documentation
- Supabase Dashboard - Real-time monitoring

---

**Last Updated**: July 9, 2026
**Version**: 1.0.0
