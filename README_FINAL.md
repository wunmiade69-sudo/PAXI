# PAXI Production Launch Guide

## 🚀 Overview
This version of PAXI is fully production-ready with dual-mode Telegram authentication, a responsive UI for all devices, and a functional admin dashboard.

## 🔑 Key Features Implemented
- **Dual-Mode Auth**: Supports native Telegram Mini App login and Telegram Web Widget for PC browsers.
- **Responsive UI**: Optimized for Mobile, PC, and Tablet.
- **Admin Dashboard**:
  - **Marketplace**: Add items from the catalog to the store with custom prices and stock.
  - **Inventory**: Manage the global item catalog.
  - **Treasury**: Review, approve, or reject withdrawal requests.
  - **Settings**: Manage all global configuration keys (addresses, costs, rates).
- **Withdrawals**: Owner-confirmed minimum **2.00 USDT** (December 3, 2026). Fees remain server-configured and unchanged; a successful request still requires balance, limits and review checks. Live configuration/deployment must be verified before release.
- **Deposit Verification**: Automated BSC transaction verification via BscScan API.

## 🛠️ Setup Instructions

### 1. Database (Supabase)
1. Link your project: `supabase link --project-ref your-project-id`
2. Push migrations: `supabase db push`
3. Deploy functions: `supabase functions deploy`
4. Set secrets:
   ```bash
   supabase secrets set TELEGRAM_BOT_TOKEN=your_token
   supabase secrets set BSCSCAN_API_KEY=your_key
   ```

### 2. Frontend (Vercel)
1. Connect your GitHub repo to Vercel.
2. Add all environment variables from `.env.example`.
3. Ensure `VITE_TELEGRAM_BOT_USERNAME` matches your bot exactly.

### 3. Telegram Bot
1. In BotFather, set your **Web App URL** to your Vercel link.
2. Enable **Inline Mode**.
3. (Optional) Set up the **Telegram Widget** domain in your bot settings for PC login.

## 🛡️ Admin Setup
To access the admin panel:
1. Manually add your Telegram ID to the `admin_users` table in Supabase.
2. The default admin password placeholder is `paxiadmin` (change this in `supabase/functions/admin-auth/index.ts` for production).

## 📁 Project Structure
- `/src/features/auth`: Dual-mode login logic.
- `/src/features/admin`: Functional management sections.
- `/supabase/functions`: Backend logic for auth, mining, and payments.
- `/supabase/migrations`: Complete database schema with RLS security.

**PAXI is ready for launch! 🚀**
