# PAXI Production Completion Sprint Report

## Executive summary

This sprint made three additive production changes while preserving the existing PAXI UI/UX and avoiding duplicate wallet, reward, inventory, or payout engines. The live Supabase project is `Paxi season 0` (`adgfjjrcsutmezzlovad`). The production build passes, the new database RPCs are present in the live project, the existing Supabase cron job is active, and the revised Edge Functions deploy successfully.

The application should **not** yet be described as fully end-to-end verified. Several features are connected at the code and database-contract level but still require an authenticated live-user test or external configuration before they can be marked operational.

## Work completed in this sprint

| Change | Implementation | Evidence |
|---|---|---|
| Scheduled maintenance | Added `expire_vip_memberships(timestamptz)` and `settle_due_guild_wars()` in `supabase/migrations/20260822000000_production_completion.sql` | Both RPCs were found in the live `public` schema after migration application |
| Guild Wars settlement hardening | Replaced the obsolete payout references with the live Guild Wars score/contribution tables and canonical `wallet_adjust_balance` ledger, using the existing payout row as the idempotency boundary | Migration applied successfully; function is service-role-only and retry-safe by payout key |
| VIP expiry | Expired memberships are transitioned to `is_active = false` using server time while preserving historical membership rows | RPC exists in the live database and is called by the existing alert worker |
| Scheduler integration | The existing `paxi-alerts` worker now runs VIP expiry and due Guild Wars settlement before notification delivery | Live `cron.job` query confirmed `paxi-telegram-alerts`, schedule `*/15 * * * *`, `active = true` |
| Secret Codes item rewards | Admin creation now supports currency or an active inventory item and quantity, reusing `reward_config` and the existing reward engine | Revised `admin-secret-codes` deployed; invalid-input smoke test returned the expected 400 response |
| Referral admin rewards | Admin milestone editing now supports currency rewards, existing item rewards, optional bonus rewards, and existing VIP-trial fields | Revised `admin-referrals` deployed; invalid-input smoke test returned the expected 400 response |
| Alert retry safety | Notification failures release the delivery claim so the next scheduled run can retry instead of permanently suppressing the alert | Implemented in `paxi-alerts` source and redeployed |
| Frontend compatibility | Secret Codes and Referrals screens were extended without replacing their established layout, colors, navigation, or component language | `pnpm run build` passed |

## Overall connection status

| Connection layer | Status | Meaning |
|---|---|---|
| Frontend Supabase client | Connected | The frontend imports the configured Supabase client and feature services issue real database/RPC/Edge Function calls rather than local mock repositories |
| Supabase database schema | Connected | The live project contains the relevant application tables, RLS policies, RPCs, triggers, and the newly applied production-completion functions |
| Supabase Edge Functions | Connected at deployment level | The relevant functions are deployed and reachable; authenticated business success still requires a valid user/admin session and configured secrets |
| Supabase scheduled execution | Connected | The live `paxi-telegram-alerts` cron job is active every 15 minutes |
| Telegram bot webhook | Not externally confirmed | The handler exists, but Telegram must be shown to have the webhook URL registered and delivering updates |
| Ad-provider confirmation | Partially connected | The client SDK path and server reward session exist, but a successful live Monetag/Adsgram provider confirmation has not been demonstrated |
| Admin privileged mutations | Partially connected | Protected Edge Function contracts and session checks exist, but a successful authenticated browser mutation has not been recorded for every section |

## Feature status by product area

The status labels below distinguish **connected** from **proven in a real authenticated transaction**.

| Product area | Current status | Remaining proof or configuration |
|---|---|---|
| Telegram authentication and user bootstrap | Partially verified | Test a first-time Telegram user and a returning user inside Telegram, including session persistence |
| Telegram Back Button, Main Button, haptics, theme colors, and viewport | Implemented in the frontend contract | Verify on Android Telegram, iOS Telegram, and Telegram Desktop; Chrome is not equivalent to Telegram runtime |
| Wallet reads and canonical ledger | Connected | Complete a live balance-changing test for each currency and verify immediate UI refresh |
| Free mining | Connected at contract level | Authenticated start/claim test must confirm 300 points/hour and no PAXI token credit |
| VIP mining | Connected at contract level | Authenticated tier purchase/start/claim/expiry test must confirm the approved tier rates and expiry behavior |
| Daily check-in | Connected at contract level | Complete a live claim test and verify the progressive reward and duplicate-day rejection |
| Referral validation and milestone reward engine | Connected | Complete an onboarding validation test for currency, item, and VIP-trial milestone cases |
| Marketplace purchase/sale and inventory | Connected at contract level | Complete a live buy, sell, equip, unequip, and insufficient-balance test |
| Mystery boxes | Connected at contract level | Complete a live sufficient-balance and insufficient-balance test; confirm item/currency ledger entries |
| Spin wheel, lucky draw, and ticket bundles | Connected at contract level | Complete live purchase and reward-credit tests; provider-independent randomness still needs a controlled QA run |
| Tasks, achievements, boosters, leaderboard, events, and airdrop points | Connected at source/schema level | Verify each claim path with an authenticated test account and confirm ledger/audit rows |
| Monetag and Adsgram | Partially working | Configure the real IDs/secrets and capture a successful rewarded-ad callback plus daily counter increment |
| BSC USDT deposits | Partially working | Submit a real supported transaction hash and verify chain, recipient, amount, confirmation, duplicate rejection, and balance update |
| Withdrawals | Connected at contract level | Verify minimum withdrawal, 10% fee, admin approval/rejection, refund, and completion notification with a controlled test account |
| Admin authentication | Partially working | The route boundary, session persistence, and bcrypt path exist, but the browser login must be retested against the current deployed function and database row |
| Admin settings, broadcasts, inventory, rewards, and claims | Partially working | Require a successful authenticated admin session before privileged mutations can be verified |
| Secret Codes | Improved and deployed | Verify an admin-created item code from creation through one user redemption and inventory grant |
| Referral milestone administration | Improved and deployed | Verify saving existing milestone 50/100 semantics and a new item or VIP-trial milestone from the dashboard |
| Guild creation/join/leave/chat | Connected at RPC level | Complete authenticated membership mutations and chat posting/read tests |
| Guild Wars leaderboard | Connected at RPC level | Populate a controlled ended war and verify rank/prize-pool values in the frontend |
| Guild Wars prize settlement | Implemented and scheduled | Verify a controlled ended war produces one payout per eligible contributor, credits the token ledger once, and remains unchanged on retry |
| VIP expiry notifications | Implemented and scheduled | Set a controlled near-expiry membership and verify the in-app notification; Telegram delivery requires the bot webhook/token configuration |
| Telegram command webhook | Handler deployed | Register the webhook with Telegram and verify `/start`, `/help`, `/balance`, `/app`, and callback behavior |
| Genesis limited-supply collection | Not implemented as a separate product concept | Requires approved item names, supply caps, pricing, and release rules before implementation |
| Referral multiplier event | Not implemented | Requires the approved semantic for whether 2x applies to direct rewards, milestone rewards, or both |
| Ticket multiplier event | Not implemented | Requires the approved semantic for ticket drops, purchased bundles, or both |
| APM, uptime monitoring, backup, and disaster recovery | Platform-level only | Add the chosen operational provider and documented backup/restore runbook before launch claims |

## Security notes

The new scheduled RPCs are revoked from `public`, `anon`, and `authenticated` and granted only to `service_role`. The alert worker remains protected by its private alert key. Admin Edge Functions require a non-expired admin session and permission section checks. Guild settlement credits the canonical ledger with a deterministic idempotency key and creates the payout row before crediting the wallet.

The service-role key, Telegram bot token, BscScan key, and any alert key should be treated as compromised if they have been pasted into chat, source files, browser logs, or screenshots. Rotate those credentials in Supabase and Telegram before public launch, then store them only as server-side secrets. Never place them in `VITE_*` variables or commit them to the repository.

## Release decision

The correct release classification is **production-connected, partially end-to-end verified**. The application has real frontend/backend wiring and live database infrastructure, but the remaining authenticated transaction tests and external Telegram/ad configuration are launch blockers. The next safe step is the controlled QA matrix in `E2E_TEST_MATRIX.md`, using a disposable test account and small test amounts rather than production funds.
