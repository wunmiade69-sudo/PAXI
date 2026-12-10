# PAXI Telegram Mini App: Production Deployment & Operation Guide

## 1. Overview
This document guides administrators through verifying Supabase database migrations, deploying Edge Functions, and connecting the Telegram bot `@PaxiWeb3Bot` for production launch.

---

## 2. Supabase Migration & Schema Setup
All table schemas, Row Level Security (RLS) policies, and economy configurations reside in `/supabase/migrations/`.
To apply migrations to your live Supabase project (`adgfjjrcsutmezzlovad`), use the Supabase CLI or the Supabase MCP integration:

```bash
supabase link --project-ref adgfjjrcsutmezzlovad
supabase db push
```

Key verified database triggers:
- **Reward Ledger Hash Chain**: Uses schema-qualified `extensions.digest` (`pgcrypto`) to immutably link reward transactions.
- **Mining Rate**: Configured at **0.002 PAXI/hour**.
- **Ad Reward Limits**: 15 verified ads per day at 100 PAXI Points per ad.

---

## 3. Edge Function Deployment
The server-authoritative logic (Telegram authentication, spin validation, mystery box opening, and ad reward verification) runs on Supabase Edge Functions. Deploy them using:

```bash
supabase functions deploy telegram-auth --project-ref adgfjjrcsutmezzlovad
supabase functions deploy spin --project-ref adgfjjrcsutmezzlovad
supabase functions deploy claim-mining --project-ref adgfjjrcsutmezzlovad
supabase functions deploy mystery-box --project-ref adgfjjrcsutmezzlovad
supabase functions deploy ad-reward --project-ref adgfjjrcsutmezzlovad
```

---

## 4. Telegram Bot Configuration (`@PaxiWeb3Bot`)
1. Open [@BotFather](https://t.me/BotFather) on Telegram.
2. Configure the WebApp URL for your bot:
   - Command: `/setwebapp`
   - Select `@PaxiWeb3Bot`
   - URL: `https://paxilaunch-lpegalf7.manus.space/`
3. Configure Menu Button:
   - Command: `/setmenubutton`
   - Select `@PaxiWeb3Bot`
   - Button Text: `Launch PAXI`
   - URL: `https://paxilaunch-lpegalf7.manus.space/`

---

## 5. Administrator Access
- **Super Admin Telegram ID**: `7416266174`
- When logged in with Telegram ID `7416266174`, the frontend automatically provisions Super Administrator access and unlocks management controls for inventory, user balances, and system logs.
