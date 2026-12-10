# PAXI Launch-Gate Checklist

## How to use this checklist

Run the gates in order. Record the date, device, Telegram account, environment, result, and evidence for every test. A gate is **passed** only when the expected server-side state and the visible UI state agree. Do not use database edits, service-role calls, fabricated provider callbacks, or synthetic transactions to force a pass.

> **Value-bearing boundary:** Real task completion, XP credit, achievement rewards, ad rewards, spins, deposits, withdrawals, ticket purchases, prize settlement, or referral rewards require an explicitly named test account and explicit authorization for the exact permitted state changes.

## Gate 0 — Freeze and prepare the release candidate

- [ ] Confirm the deployed domain is `paxilaunch-lpegalf7.manus.space` and the Telegram Main Mini App opens the same release candidate.
- [ ] Confirm the production Supabase project is the intended PAXI Season 0 project.
- [ ] Confirm all production secrets are present server-side and that no bot token, BSC credential, provider token, or service-role key appears in client bundles, logs, screenshots, or support messages.
- [ ] Capture the release version, migration list, Edge Function versions, and current database backup/restore position.
- [ ] Run type checking, production build, whitespace validation, and the existing unit-test suite. Stop if any fails.
- [ ] Freeze reward, pool, VIP, draw, withdrawal, and deposit configuration while acceptance testing is in progress.

## Gate 1 — Telegram authentication and device coverage

- [ ] Test first launch from Telegram on iPhone Safari-hosted Mini App, Telegram iOS, Telegram Android, and Telegram Desktop.
- [ ] Confirm the Telegram identity is created or linked from signed Telegram launch data, not from a browser-supplied Telegram ID.
- [ ] Confirm repeat launch restores the same canonical PAXI profile and does not create a duplicate user.
- [ ] Confirm the loading state resolves to the app, and that authentication failures show a friendly recovery message rather than a raw error or blank screen.
- [ ] Confirm Telegram Back Button, Main Button, haptic feedback, theme colors, and viewport handling do not break navigation or content height.
- [ ] Confirm the desktop fallback is available only where intended and does not bypass Telegram identity protections.

## Gate 2 — Task verification and exactly 50 XP

Use one fresh, named Telegram/PAXI test account. Obtain explicit authorization before performing the value-bearing steps.

- [ ] Confirm the active task is `telegram_official_page`, one-time membership, targeting Paxi official, and displayed as **50 XP**.
- [ ] Tap **Join** and confirm Telegram opens the configured target through the native Telegram bridge.
- [ ] Join the target chat, return to PAXI, and tap **Verify**.
- [ ] Confirm verification succeeds only when the PAXI bot is an administrator and the player is actually a member.
- [ ] Confirm a successful verification records task completion but does not claim XP automatically.
- [ ] Tap **Claim** exactly once and confirm the canonical XP ledger records **exactly +50 XP**.
- [ ] Confirm there is no wallet, USDT, BSC, ad, Spin, or duplicate XP side effect.
- [ ] Refresh, repeat the claim attempt, and confirm the task remains claimed and XP does not increase again.
- [ ] Confirm any related achievement progress is server-derived and idempotent.
- [ ] Test failure paths using real conditions: not a member, unavailable Telegram, missing authentication, and bot not administrator. Confirm Spanish, French, and English users see friendly localized guidance instead of raw codes.

## Gate 3 — Daily check-in, free mining, VIP mining, and XP/achievement integrity

- [ ] Complete a daily check-in with an authorized test account and confirm the configured points reward appears once in the balance and ledger.
- [ ] Verify the next-check-in countdown and timezone display, including around UTC day boundaries.
- [ ] Start and claim a free mining session; confirm the configured free-point rate accrues server-side, is visible in history, and cannot be claimed twice.
- [ ] Test the separate VIP mining path with an authorized VIP test account; confirm VIP mining credits the main token according to the configured tier and duration, not free points.
- [ ] Confirm session timestamps, rates, elapsed-time calculations, caps, and idempotency are consistent between dashboard, history, and ledger.
- [ ] Confirm XP and achievement records are created only by canonical server procedures and cannot be changed from browser developer tools.

## Gate 4 — Monetag rewarded ads

- [ ] Confirm the Monetag zone, SDK, postback URL, callback token, and provider identifiers are configured for production on the provider side and server side.
- [ ] Use a controlled real provider impression with an authorized test account; do not call the postback endpoint manually unless the provider explicitly authorizes that test method.
- [ ] Confirm the client shows bounded verification progress and exits to a clear success or failure state; it must not remain indefinitely on “verifying.”
- [ ] Confirm only a valid provider callback with matching token, zone, session identifier, impression event, and valued result can settle the reward.
- [ ] Confirm cooldown, daily-limit, invalid-token, wrong-zone, duplicate, non-valued, and timeout outcomes are terminal and do not grant points.
- [ ] Confirm one valued callback settles one session exactly once and increments the daily ad counter accurately.
- [ ] Reconcile the ledger, balance, ad counter, and UI after refresh. Do not credit a reward if the provider callback is absent.

## Gate 5 — BSC deposit manual-review queue

- [ ] Confirm the configured network is BNB Smart Chain only, with the fixed receiving address and BSC USDT contract stored server-side.
- [ ] Create a server-issued exact-amount claim, submit a real BSC transaction hash from an authorized test wallet, and confirm the receipt verifier checks chain, success, confirmations, contract, recipient, event amount, block, and replay status.
- [ ] Confirm successful on-chain detection creates a **pending** review row and shows: “Deposit detected. Your BSC transaction has been submitted for verification. Your balance will update after approval.”
- [ ] Confirm the balance does **not** increase while pending.
- [ ] Have an authorized administrator review the pending record and required evidence. Confirm a single authorized approval atomically credits the verified on-chain amount and marks the transaction approved.
- [ ] Confirm rejection leaves the balance unchanged and records an immutable rejection outcome.
- [ ] Test duplicate hash, wrong recipient, wrong token, wrong amount, reverted transaction, insufficient confirmations, historic transaction, and concurrent approval cases. Stop on any balance or ledger mismatch.
- [ ] Confirm no other chain, client-supplied amount, client-supplied recipient, or submitted hash alone can credit funds.

## Gate 6 — Wallet, withdrawal, and treasury protection

- [ ] Submit a withdrawal with an authorized test account and confirm validation, minimums, balance reservation, status, and audit record are correct.
- [ ] Confirm an administrator can approve, reject, or cancel only through protected controls and that each transition is authorized and audited.
- [ ] Confirm rejected or cancelled withdrawals release or preserve balances exactly according to the configured state machine, with no double release.
- [ ] Confirm approved payouts cannot be approved twice and that concurrent administrator requests are idempotent.
- [ ] Confirm wallet formatting does not show misleading precision, NaN, negative balances, or stale values after refresh.
- [ ] Do not send a real external payout until the complete internal ledger and approval workflow has passed with explicit authorization.

## Gate 7 — Marketplace, inventory, cosmetics, mystery boxes, boosters, and VIP

- [ ] Buy an authorized low-value marketplace item and confirm balance debit, inventory entry, receipt, and transaction history are atomic.
- [ ] Equip and unequip the item; confirm the profile, home dashboard, leaderboard, guild roster, and any referral identity surfaces reconcile to the same equipped state.
- [ ] Attempt a mystery-box purchase with insufficient balance and confirm a clear non-destructive message; the balance and inventory must remain unchanged.
- [ ] Complete an authorized mystery-box purchase and confirm one valid item grant, transaction record, animation completion, and refresh-safe result.
- [ ] Test VIP purchase, one-month expiry, tier access, mining rate, expiry countdown, and renewal behavior with an authorized test account.
- [ ] Confirm admin inventory, pricing, reward-pool, and VIP controls are protected, auditable, and reflected in the player catalog without stale cached values.

## Gate 8 — Lucky Draw, tickets, leaderboard, and settlement

- [ ] Confirm the configured ticket price and currency are visible and consistent across purchase, balance, and entry views.
- [ ] Buy tickets with an authorized test account and confirm the ticket balance and draw entries increment exactly once.
- [ ] Confirm insufficient-balance recovery leaves funds and entries unchanged.
- [ ] Confirm the top-10 projection is read-only, correctly ranked, and does not expose unauthorized player data.
- [ ] Confirm the active draw has a funded, correctly mapped prize pool and configured ranks: 10, 3, 3, 1.5, and 0.5 USDT where intended.
- [ ] Run settlement only with explicit owner authorization. Confirm weighted winner selection, pool locking, canonical reward grants, ledger entries, draw closure, and idempotent retry behavior.
- [ ] Reconcile every winner payout against the pool distribution and ensure no prize is credited twice.

## Gate 9 — Referrals, guilds, events, and admin operations

- [ ] Create a referral through a Telegram Main Mini App `startapp` link on iPhone and Android; confirm the signed referral attribution is stored once.
- [ ] Confirm a referred user remains pending until the required qualifying actions are completed, then becomes verified exactly once.
- [ ] Test referral milestone qualification and server-owned reward mapping without inventing or manually inserting reward data.
- [ ] Test guild creation/joining, leader/officer permissions, chat moderation, muted-member indicators, unread badge, and smooth unread navigation.
- [ ] Confirm Guild War weekly rankings and prize-pool settlement are sequenced, authorized, auditable, and idempotent. Run real settlement only with explicit authorization.
- [ ] Test event activation, expiry, applicable rate effects, and admin audit records.
- [ ] Test administrator login, role checks, broadcast controls, announcement ticker management, reward pools, inventory, deposits, withdrawals, settings, emergency controls, and audit views.
- [ ] Confirm an ordinary player receives a clear denial and cannot invoke or replay administrator mutations.

## Gate 10 — UI, accessibility, performance, and error states

- [ ] Verify every protected route has a loading skeleton, empty state, retry state, offline/API-failure state, and maintenance-state presentation where applicable.
- [ ] Test 320–375px mobile widths, tablet, desktop, Telegram iOS, Telegram Android, and Telegram Desktop without horizontal overflow or enlarged viewport artifacts.
- [ ] Check keyboard focus, visible focus rings, button labels, form errors, color contrast, reduced-motion behavior, and screen-reader names for critical actions.
- [ ] Confirm no raw backend codes, stack traces, secrets, or internal identifiers are shown to players.
- [ ] Measure the production bundle and confirm route lazy-loading remains effective. Investigate any large-chunk warning that materially delays Telegram startup.
- [ ] Review browser console and network logs after a clean session; classify every error as expected, fixed, or accepted with an owner and reason.

## Gate 11 — Security, operations, and recovery

- [ ] Review RLS policies, security-definer procedures, Edge Function authentication, admin RBAC, idempotency keys, replay checks, and search-path hardening.
- [ ] Confirm service-role credentials and provider secrets are never shipped to the browser or exposed in logs.
- [ ] Confirm rate limits, cooldowns, daily limits, and audit trails exist for rewards, ads, tasks, spins, deposits, withdrawals, and admin mutations.
- [ ] Confirm webhook alerts, provider monitoring, error logging, and operational ownership are configured.
- [ ] Perform a backup and restore rehearsal in a non-production environment, recording recovery time and data-integrity checks.
- [ ] Define incident contacts, freeze procedures, reward rollback policy, and the process for disabling a faulty provider or task without changing historic ledger rows.

## Gate 12 — Final release sign-off

- [ ] Attach evidence for every passed gate: account/device, timestamp, expected result, observed result, and relevant immutable record IDs with private values redacted.
- [ ] Resolve every failed or inconclusive gate; do not label a manual, provider, financial, or settlement test as passed from source inspection alone.
- [ ] Obtain owner approval for production reward configuration, provider activation, deposit/withdrawal operation, and any real payout or settlement.
- [ ] Save a final checkpoint only after the release checklist, security review, and recovery plan are complete.
- [ ] Publish the final release and perform one clean Telegram launch smoke test against the published domain.

## Suggested acceptance record

| Gate | Tester | Account/device | Date/time UTC | Result | Evidence | Follow-up |
|---|---|---|---|---|---|---|
|  |  |  |  |  |  |  |
|  |  |  |  |  |  |  |
|  |  |  |  |  |  |  |
