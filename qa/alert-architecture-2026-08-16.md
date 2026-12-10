# PAXI Alert Architecture Findings — 2026-08-16

The live Paxi season 0 project is `adgfjjrcsutmezzlovad`. Supabase reports `pg_cron` version 1.6.4 and `pg_net` version 0.20.3 as available extensions, but the inventory indicates they are not currently installed. The project already has server-side `TELEGRAM_BOT_TOKEN`, Supabase service-role runtime variables, a verified administrator Telegram ID, and existing notification tables/functions.

The supported implementation is an idempotent Supabase Edge Function that reads expiring VIP memberships and mining-session milestones with the service role, sends a Telegram Bot API message server-side, records a deduplication key, and is invoked by a database schedule through `pg_cron` + `pg_net`. The bot token must remain server-side. A migration must install only the required extensions, create a deduplication table/function, and schedule the job without exposing credentials to the browser.

Sources: live Supabase MCP extension inventory saved at `/home/ubuntu/.mcp/tool-results/2026-08-16_05-18-23.767396804_supabase_list_extensions_b10e44ca.json`; local migration `supabase/migrations/20260736000000_automatic_notifications.sql`; local schemas `20260706120600_vip.sql` and `20260706120700_mining.sql`.
