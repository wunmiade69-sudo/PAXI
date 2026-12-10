# Verified live Paxi season 0 contracts — 2026-08-16

Project: `Paxi season 0`
Project ref: `adgfjjrcsutmezzlovad`
Status: `ACTIVE_HEALTHY`
Region: `eu-west-1`

## Schema findings

The live `public` schema contains real administrative and player tables including `users`, `admin_users`, `admin_roles`, `admin_permissions`, `admin_sessions`, `global_config`, `admin_broadcasts`, `audit_logs`, `wallets`, and `vip_memberships`.

There is currently no `syndicates`, `syndicate_members`, `guild_wars`, `guild_war_scores`, or equivalent Guild table in the live table inventory. Guild functionality therefore requires an additive migration and must not be claimed as live until that migration and its RLS policies are applied.

## Relevant verified columns

`users`: `id uuid`, `auth_user_id uuid nullable`, `telegram_id bigint unique`, Telegram profile fields, ban fields, login timestamps, and timestamps.

`admin_users`: `id uuid`, `user_id uuid`, `role_id uuid`, `is_active boolean default true`, `created_at`, optional `created_by`, optional `admin_password_hash`, `last_login_at`, `password_reset_required`, and optional `email`.

`admin_roles`: `id uuid`, `name`, `description`, `permissions jsonb`, and timestamps.

`admin_permissions`: `id uuid`, `role_id uuid`, `section`, `action`, `is_allowed`, and timestamps.

`admin_sessions`: `id uuid`, `admin_user_id uuid`, `session_token`, `expires_at`, optional IP/user agent, and `created_at`.

`global_config`: `id uuid`, unique-looking `key`, `value jsonb`, optional description, `updated_at`, and optional `updated_by`.

`admin_broadcasts`: `id uuid`, optional `admin_user_id`, `audience`, `title`, `body`, optional `scheduled_at`, optional `sent_at`, `status` default `draft`, optional `metadata`, and `created_at`.

`audit_logs`: `id uuid`, actor type/id, action, entity type/id, before/after JSONB, optional IP/user agent, and `created_at`.

`wallets`: `id uuid`, `user_id uuid`, numeric `balance_points`, `balance_tokens`, `balance_usdt`, and timestamps.

`vip_memberships`: `id uuid`, `user_id`, `vip_tier_id`, start/expiry timestamps, active/auto-renew booleans, optional payment references, and `created_at`.

## Implementation constraints

The current Guild client is provisional because it directly expects a nonexistent `syndicates` table and contains provisional fallbacks. It must be replaced or held behind a real migration/RLS contract before release.

A successful TypeScript/Vite build is not evidence that the Admin Dashboard works end to end. The Admin Dashboard requires an authorized admin session and verified Supabase responses for reads and writes.

The existing PAXI visual system is locked: preserve colors, layout, navigation conventions, and Telegram-native behavior.


## Subsequent verified changes

The additive Guild migrations are now applied to the live project. The verified live objects include `guild_contribution_events`, `ensure_current_guild_war`, `record_guild_contribution`, `sync_guild_contribution_from_wallet_tx`, and the `trg_wallet_transactions_guild_contribution` trigger. This makes contribution accrual real for eligible point-credit wallet transactions; it does not by itself implement weekly prize settlement.

The live Telegram administrator `7416266174` is active under the `Super Admin` role. An additive permission migration has now added view/manage permissions for all existing dashboard sections, including events, airdrop, boosters, secret codes, notifications, PAXI Shield, and emergency controls. The permission payload still requires an actual authenticated admin login test in the frontend.

## Verification status

A clean production build has passed after the Admin service URL normalization, Admin route-boundary repair, Guild Wars contribution migration, and Guild active-week initialization. The deployed admin summary endpoint rejects unauthenticated requests with HTTP 401. Authenticated dashboard writes, Guild membership mutations, and weekly prize settlement remain separate verification items.

## Truthful release boundary

The current code and database are materially more complete than the earlier checkpoint, but the Admin Dashboard and Guild system must not be described as fully operational until authenticated reads and writes have been exercised and observed. The existing visual system remains locked.
