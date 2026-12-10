# PAXI Production-Readiness Audit

**Project:** Paxi season 0 (`adgfjjrcsutmezzlovad`)  
**Audit date:** 22 August 2026  
**Scope:** Telegram authentication, economic actions, Supabase security, schema contracts, performance, and pre-auth Telegram-compatible UI.  
**Evidence standard:** **PASS** requires a successful build plus a live-safe check or authenticated action. **PARTIAL** means code and/or live contracts were verified but the full user transaction was not. **BLOCKED** requires a real Telegram identity, administrator approval, or an external provider. **NOT TESTED** means no live mutation was made in the production project.

> This is an evidence-backed audit, not a claim that every feature is production-proven. No production wallet, reward pool, inventory, withdrawal, or user balance was intentionally modified during this pass.

## Executive result

The PAXI application is **Supabase-connected and materially hardened**, but it is **not yet appropriate to label fully production-proven**. The frontend now compiles against live generated database types; the live database contains the applied security and scheduler migrations; critical Edge Functions are active; anonymous requests cannot read protected ledger or administrator tables; and the former desktop password administrator route has since been retired in favor of Telegram-only role verification.

Two confirmed security defects were corrected: a reachable client-side reward-credit path was removed, and BSC deposit verification now resolves the authenticated Supabase identity to PAXI's internal user identity before it can mutate a deposit or ledger. Two least-privilege/performance fixes were also applied live: legacy wallet/reward helper functions are no longer executable by anonymous or regular authenticated callers, and three RLS policies were rewritten to avoid per-row `auth.uid()` evaluation.

The main remaining release blockers are external or live-user checks: a real Telegram Mini App authentication, a real BSC USDT deposit, a real rewarded-ad callback, administrator mutations in a controlled test account, and Telegram webhook registration/delivery. Supabase's advisor also continues to report configuration and database-maintenance findings described below.

## Evidence-backed verification matrix

| Area | Status | Evidence | Remaining proof or action |
|---|---|---|---|
| Production build and type check | **PASS** | `pnpm run check`, `pnpm run build`, and `git diff --check` completed successfully on 22 August 2026. | Monitor the 1.78 MB minified application chunk; it is a performance warning, not a build failure. |
| Frontend-to-schema contract | **PASS** | Live generated Supabase definitions are versioned in `client/src/lib/supabase/database.types.ts`; `supabaseClient` is typed with that schema and TypeScript passed. | Regenerate types whenever a migration changes frontend-readable contracts. |
| Protected REST reads | **PASS** | Anonymous REST probes returned zero rows from `wallets`, `wallet_transactions`, `reward_claims`, `deposits`, `withdrawal_requests`, `admin_users`, and `admin_sessions`. | Repeat after any RLS policy change. |
| Telegram init-data validation | **PARTIAL** | The client sends signed init data to `telegram-auth`; the Edge Function validates Telegram HMAC data server-side and creates the expected session model. | Open through `@PaxiWeb3Bot` with a real account and verify one successful session bootstrap plus refresh. |
| Telegram-only administrator authentication | **PARTIAL** | `admin-auth-password` has been retired and the active client no longer references it. `admin-auth` requires signed Telegram init data, JWT enforcement, and an active server-side administrator role; unauthenticated probes were rejected with HTTP 401. | Use the designated administrator account inside the PAXI Telegram Mini App, then reload the dashboard to validate session revalidation and one controlled read. |
| Admin authorization boundary | **PARTIAL** | Admin Edge Function transport uses an administrator session contract; unauthenticated protected function checks were rejected in prior live probes. | Verify every distinct privileged mutation against a real admin session without altering production business values. |
| Wallet/ledger client tamper resistance | **PASS** | Active client-source scan found no direct `insert`, `update`, `upsert`, or `delete` calls against core wallet, reward, inventory, XP, mining, deposit, or withdrawal tables. | Continue this scan during code review. |
| Reward history / claim safety | **PASS** | A reachable client-side reward mutation was removed. The rewards screen now renders immutable server-settled claim history instead of attempting to credit a reward from the browser. | Exercise a server-generated reward on a disposable account. |
| Legacy balance-helper privileges | **PASS** | Live migration `20260822010000_revoke_legacy_wallet_helper_execution.sql` revoked public execution of legacy server-only wallet/reward helpers; a live follow-up privilege query confirmed anonymous/authenticated access is absent. | Keep new financial helpers service-role only unless a reviewed RPC grant is required. |
| BSC deposit identity binding | **PARTIAL** | `verify-deposit` now maps the authenticated Supabase account to the internal PAXI user before deposit, ledger, or notification actions; revision is deployed live as function version 8. | Use one real test hash with the configured wallet/address and confirm a single corresponding ledger row and balance refresh. |
| Withdrawals | **PARTIAL** | A live `withdraw-request` Edge Function is active and source contracts are server-authoritative. | Confirm minimum amount, 10% fee, balance debit, admin review, and payout recording using a disposable account. |
| Free and VIP mining | **PARTIAL** | The live `mining-claim` function is active and client calls use server-side RPC/function paths. | Start and claim both mining modes with a test account, then reconcile ledger values to the expected rate. |
| Daily check-in, spin, Mystery Box, lucky draw, Marketplace, inventory, tasks, referrals, achievements | **PARTIAL** | Source routes and server-authoritative contracts are present; no direct core-economy writes remain in the client. | Perform one controlled authenticated action for each and verify exactly one ledger/inventory/reward result. |
| Ads and rewards | **BLOCKED** | The client/server reward-session path exists, but no provider postback or real Monetag completion was available in this audit. | Configure provider secrets and execute a real rewarded-ad completion. Do not treat display of an ad as a verified reward. |
| Guilds and Guild Wars | **PARTIAL** | Guild migrations, contribution/payout structures, scheduled due-settlement logic, and `paxi-alerts` are live. The due settlement path reuses the canonical payout mechanism. | Join/leave a Guild and settle a populated ended war in a controlled season; reconcile each payout and the shared prize pool. |
| VIP expiry and scheduled maintenance | **PARTIAL** | Live RPCs for VIP expiry and due-war settlement exist; the `paxi-telegram-alerts` job is active every 15 minutes and invokes the hardened `paxi-alerts` worker. | Test an actual expired membership and delivery retry behavior with a non-production recipient. |
| RLS policy performance | **PASS** | Live migration `20260822020000_rls_query_plan_hardening.sql` replaced three per-row `auth.uid()` policy checks with `(select auth.uid())`; the performance advisor subsequently reported zero `auth_rls_initplan` warnings. | Review future RLS policies with the same pattern. |
| Pre-auth desktop/mobile UI | **PASS** | The app rendered its Telegram access screen without a blank screen at desktop (1280×720) and mobile (375×812) viewports. | Verify native safe-area, Main Button, Back Button, haptic, and viewport behavior inside real Telegram on Android/iOS. |
| Telegram webhook | **BLOCKED** | The `telegram-webhook` Edge Function is deployed, but Telegram has not been proven to be forwarding messages to it. | Register the webhook and inspect `getWebhookInfo` after sending `/start`, `/help`, `/balance`, and `/app`. |

## Corrections applied during this audit

| Finding | Correction | Verification |
|---|---|---|
| Browser-reachable reward credit logic | Removed the client-side reward-credit action and retained server-settled reward-history rendering. | Core-economy direct-write scan returned no matching mutations. |
| Deposit credits using the wrong identity domain | Updated `verify-deposit` to resolve the caller's internal PAXI user from the authenticated Supabase identity before any state transition or notification. | Function redeployed and listed as active, version 8. |
| Public execution on legacy financial helpers | Added a least-privilege migration that revokes anonymous/authenticated execution. | Live privilege re-check confirmed those legacy helpers are not publicly callable. |
| RLS policy query-plan warnings | Rewrote the three flagged policies with a query-stable `auth.uid()` subselect. | Live performance advisor now reports zero `auth_rls_initplan` findings. |
| Frontend schema drift risk | Generated live database types and bound the Supabase client to them. | TypeScript check completed successfully. |

## Live platform findings not resolved in code

| Finding | Severity | Audit status | Required owner action |
|---|---:|---|---|
| Leaked-password protection is disabled in Supabase Auth | Security advisor error | **BLOCKED** | Enable leaked-password protection in Supabase Authentication settings before public rollout. |
| Database extension remains installed in the `public` schema | Security advisor warning | **REVIEW REQUIRED** | Assess and move it only with a migration plan that confirms dependent SQL will remain operational. |
| SECURITY DEFINER views / functions require ongoing review | Security advisor warning and info findings | **PARTIAL** | Audit each remaining public grant and set a fixed `search_path` where appropriate. Do not bulk-change these without dependency tests. |
| 89 unindexed foreign-key findings and 75 unused-index findings | Performance advisor info | **REVIEW REQUIRED** | Add indexes only for measured query paths; do not blindly create or drop indexes from advisor counts alone. |
| Large browser bundle | Build warning | **PARTIAL** | Code-split infrequently used admin and game routes before high-scale launch. |

## Manual release gate

The following actions must be marked successful before declaring PAXI fully production-ready:

1. Authenticate a real Telegram account inside the Mini App, close/reopen the app, and verify the same PAXI identity and balance persist.
2. Perform one controlled low-value BSC USDT deposit and reconcile BscScan transaction, `deposits` status, `wallet_transactions` entry, and displayed balance.
3. Complete a real rewarded Monetag/Adsgram advertisement and verify one reward session, one ledger effect, and the 15-per-day limit.
4. Run an authenticated check-in, free mining claim, VIP mining claim, spin, Mystery Box, Marketplace purchase/equip, withdrawal request, and Guild action using a disposable test user.
5. Register the Telegram webhook, send the command set, inspect `getWebhookInfo`, and confirm no delivery errors.
6. Enable Supabase leaked-password protection and re-run the security advisor.

## Evidence files

The audit used the project source, live Supabase connector results, the current Edge Function inventory, `E2E_TEST_MATRIX.md`, `PRODUCTION_CONFIGURATION.md`, and the following local verification outputs retained in the workspace:

- Live RLS policy/privilege checks under `/home/ubuntu/.mcp/tool-results/` dated 22 August 2026.
- Live security and performance advisor results under `/home/ubuntu/.mcp/tool-results/` dated 22 August 2026.
- Production build and type-check output under `/home/ubuntu/terminal_full_output/2026-08-22_10-25-17_523119_13100.txt`.
