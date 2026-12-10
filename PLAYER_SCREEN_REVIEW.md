# PAXI player screen review

**Review date:** December 3, 2026  
**Branch:** `phase-a`; changes remain uncommitted and undeployed.  
**Handoff:** **CODE SETTLED for this scoped player review. This is not release approval.**

## Scope and evidence boundaries

- Reviewed the active imports and all **23 explicit player paths** in `client/src/app/router/AppRouter.tsx`, including the `/dashboard` alias, delegated `/checkin` and `/guilds`, and `/debug/status`. The player wildcard redirects to `/dashboard`; administrator routes are outside this matrix.
- Applied feature-local fixes only. Preserved prior uncommitted improvements, PAXI styling, server task progress, reward pools, prices, permissions, and backend economic authority. No shared UI/style/router/configuration, backend, SQL, or global query-provider changes were made by this review.
- Check-in/recovery, guild, admin, and separately owned AI work remain delegated. Read-only references to those surfaces do not claim ownership or acceptance of their changes.
- No production calls, MCP, secrets access, deployment, installation, PostgreSQL initialization, or actual monetary/reward operations were performed by this review. Test accounts, balances, responses, and failures below are explicit in-memory fixtures.
- **`authuntested` means authenticated player acceptance was not performed. It applies to every matrix row.** Source wiring, export existence, and isolated code execution are not proof of deployed contracts, RLS, browser rendering, or provider behavior.

### Evidence labels

| Label | Exact evidence | Limit |
| --- | --- | --- |
| `ROUTE` | `tests/player-screen-review/routes-and-source.test.mjs` parses the actual route table and checks lazy-import target exports. | Source inventory, not navigation in a browser. |
| `SYNTAX` | The same file transpiles each of the 31 changed TS/TSX sources with installed TypeScript and checks syntax diagnostics. | Not semantic typechecking, bundling, or execution of every branch. |
| `SERVICE` | `tests/player-screen-review/services.test.mjs` runs actual feature service/utility source in an isolated VM with explicit SDK/database mocks. | No SQL execution, authenticated transport, or deployed-response validation. |
| `STATE` | `tests/player-screen-review/screen-states.test.mjs` runs actual component render/effect/event code with a deterministic hook/JSX harness and mocked dependencies. | Not React DOM, a browser, accessibility certification, or responsive visual acceptance. |
| `FINANCIAL` | `tests/player-screen-review/financial-handlers.test.mjs` exercises actual handlers with synthetic confirmations, failures, and controlled timers. | No funds, actual grants, provider callbacks, or authoritative idempotency testing. |
| `SOURCE` | Local routed component, service, and relevant local backend-contract inspection. | Wiring observation only; not a passing runtime test. |

## Complete routed-screen matrix

Paths in the wiring column are relative to `client/src/features/` unless explicitly prefixed otherwise. Every row includes `ROUTE`; evidence listed separately is additional coverage, not a claim of equal-depth testing of all routes.

| Player route | Actual screen and source/service wiring | This review's change or ownership boundary | Offline evidence | Authenticated acceptance still required |
| --- | --- | --- | --- | --- |
| `/` | `dashboard/pages/DashboardPage.tsx`; auth-store bootstrap supplies profile/wallet/XP/check-in/tasks/session; `useClaimMining` calls mining service; dashboard includes ad, promotion, guild, and recovery components. | Removed invented 10,000-XP denominator, minimum-five task count, computed check-in reward preview, and fixed task-reward copy. Zero tasks is not completion. Notification/level links now navigate. Uses existing currency-specific mining utility. Recovery components untouched. | `STATE`: identity links/unknown XP and daily-progress props; `SYNTAX`; remaining dashboard orchestration `SOURCE`. | `authuntested`: real bootstrap unavailable states, mining claim, links, promos, ads, and mobile layout. Bootstrap fallback blocker below remains. |
| `/dashboard` | Same `DashboardPage` import and wiring as `/`. | Explicit alias retained; no duplicate screen or route rewrite. | `ROUTE`; same component evidence as `/`. | `authuntested`: direct-link/alias navigation and shell lifecycle. |
| `/mining` | `mining/pages/MiningDashboardPage.tsx` → `hooks/useMining.ts` → `services/miningService.ts`; reads `mining_sessions`/`mining_config`; existing `mining-start`/`mining-claim` functions own writes. | Separates session/tier/history failure from empty/loading; retry controls; unknown start conditions do not offer start. A known session remains usable if only tier loading fails. Session/rate/history currency labels use existing utility. No rate or claim-economics edits. | `STATE`: session error, tier error, known active session with tier error; `SYNTAX`/`SOURCE`. | `authuntested`: session ownership, countdown/claim, repeated/concurrent requests, VIP/rate snapshots, account switching. |
| `/checkin` | `checkins/pages/CheckInPage.tsx` → `hooks/useCheckin.ts` → `services/checkinService.ts`; `user_checkins`, `checkin_config`, `checkin-claim`; separately owned recovery service/components. | **Delegated; no check-in/recovery edits or repeated suites here.** Account-owned cache keys classified below. | `SOURCE`/`ROUTE` only in this suite. Recovery evidence remains with its owner and `STREAK_RECOVERY_SECURITY.md`. | `authuntested`: ordinary claim, UTC streak transitions, recovery eligibility/continuity/quota/provider verification; recovery remains default-off pending its gates. |
| `/tasks` | `tasks/pages/TasksPage.tsx` → `hooks/useTasks.ts` → `services/taskService.ts`; tasks merged with RLS-scoped `user_task_progress`/`social_task_evidence`; existing claim, Telegram verification, and social evidence handlers retained. | Narrow-screen row stacking, long-text containment, scrollable tabs, safe optional social-target label. No task progress/reward-pool or verification redesign. | `SOURCE` assertions preserve progress/claim/Telegram/evidence handler imports and layout classes; `SYNTAX`. No new task-claim integration test. | `authuntested`: daily/weekly/community progress, pending/rejected evidence, Telegram membership, claim ownership/replay, long-content mobile rendering. |
| `/achievements` | `achievements/pages/AchievementsPage.tsx` → `hooks/useAchievements.ts` → `services/achievementService.ts`; `achievements` + `user_achievements`; `achievement-claim` function. | Failed query now has unavailable/retry instead of successful-empty presentation. Claim semantics unchanged. | `STATE`: failed versus empty query and refetch; `SYNTAX`/`SOURCE`. | `authuntested`: achievement progress, claim ownership/idempotency, account-switch cache isolation. |
| `/level` | `dashboard/pages/LevelProgressPage.tsx` → `hooks/useLevelProgress.ts` → `services/xpService.ts`; `user_xp`, public `levels_config`, `user_level_ups`. | Progress/history error states and independent retry; no perpetual loader for an errored progress query or false empty history. No XP threshold changes. | `STATE`: both errors and refetch; `SYNTAX`/`SOURCE`. | `authuntested`: configured thresholds, level history, last-level behavior, account switching. |
| `/notifications` | `notifications/pages/NotificationsPage.tsx` → `components/NotificationList.tsx` → `services/notificationService.ts`; `user_notifications` with read updates. | Semantic row buttons, read/pending disabled states, concurrent-control lock, no endless load when profile is absent. Existing RLS/update authority preserved. | `STATE`: read confirmation, pending controls, absent-profile behavior; `SYNTAX`/`SOURCE`. | `authuntested`: two-account RLS, read-all persistence, unread state, keyboard/screen-reader and long-text layout. |
| `/wallet` | `wallet/pages/WalletPage.tsx`; bootstrap wallet; `walletHistoryService.ts`, `withdrawService.ts`, `pointsConversionService.ts`; `bsc-deposit-info`, `bsc-deposit-claim`, `verify-deposit`, `withdraw-request`, `convert-points`. | Validates deposit address/confirmation instructions and strict boolean success; awaits clipboard outcome. Withdrawal/conversion/deposit confirmations survive a later refresh failure with check-before-repeat guidance. Requires withdrawal confirmation row and finite positive conversion credit. Removed unsupported protection/freshness assurances and hardcoded fee-policy copy; fixed deposit-history loader reference. Economics unchanged. | `FINANCIAL`: withdrawal/conversion/deposit refresh failure, string-success rejection, malformed instructions, failed/pending clipboard; `SERVICE`: withdrawal/credit confirmations; `SYNTAX`/`SOURCE`. | `authuntested`: bound exact-amount claims, controlled receipt/confirmation/replay and independent review, zero-credit rejection, withdrawal approval/refund/fees, conversion locks and real history. No actual-funds test was performed. |
| `/rewards` | `rewards/pages/RewardsPage.tsx` → `services/rewardsService.ts`; RLS-scoped `reward_claims` joined to reward configuration; bootstrap XP and route links. | Removed auth-ID/public-profile-ID mismatch filter in favor of existing profile-scoped RLS; read errors propagate; `tokens` displays as PAXI; source labels retained without pretending unknown sources are referrals. Replaced fabricated full XP bar with `/level` link. | `SERVICE`: query construction, error propagation, token/source mapping; `STATE`: failed history, no false XP bar, level link; `SYNTAX`. | `authuntested`: actual two-account RLS and identity mapping, reward history joins, currency/item/XP rendering and navigation. |
| `/spin-wheel` | `spins/pages/SpinWheelPage.tsx` → `services/spinService.ts`; segment/config/last-spin reads and `spin-wheel-spin`; new `utils/wheelRotation.ts` controls presentation only. | Validates returned reward identity/type; repeat spins land at the correct cumulative angle. Reduced motion avoids animation frames; ticket-configured wheels no longer say free. Unknown board result shows server outcome without falsely landing segment zero; refresh failure retains confirmed result. Retry added. | `SERVICE`: response checks and repeated rotation for 3/7/8/12 segments; `FINANCIAL`: reduced motion/changed board/failed wallet refresh; `SYNTAX`. | `authuntested`: real ticket consumption, cooldown/daily limits, replay/concurrency, authoritative reward match, animated/reduced-motion browser rendering. |
| `/marketplace` | `marketplace/pages/MarketplacePage.tsx` → `services/marketplaceService.ts`; `marketplace_items` and `buy-marketplace-item`; existing page read/mutation state model retained. | Only service confirmation validation added: direct purchase row/row-array must contain an ID. Existing catalogue unavailable and committed-refresh-failed handling was inspected, not newly attributed to this review. | `SERVICE`: valid/missing/malformed confirmation, server error, no caller identity in mutation body; page behavior `SOURCE`; `SYNTAX` for service. | `authuntested`: real inventory/wallet update, server price/stock/quantity limits, duplicate submission, stale catalogue and responsive cards. |
| `/referral` | `referrals/pages/ReferralPage.tsx` → `services/referralService.ts`; `get_my_referral_status`, `referral_codes`, milestone config/claims; existing Telegram share/link and clipboard helpers. | Independent failure flags/retry; failed history is not zero referrals and does not calculate milestone progress from an invented zero. Profile-ID effect dependency avoids full-bootstrap refresh churn. | `STATE`: failed history suppresses milestone calculation and false-empty copy; `SYNTAX`/`SOURCE`. | `authuntested`: real code/deep-link binding, sharing/clipboard in Telegram, confirmed/pending invitations and server milestone eligibility. |
| `/mystery-boxes` | `mystery-boxes/pages/MysteryBoxPage.tsx` → `services/mysteryBoxService.ts`; owned `user_inventory`, active `mystery_box_config`, key ownership, `open-mystery-box`. | Inventory/config/key failures propagate; unavailable/retry is distinct from no boxes. Missing opening confirmation rejected. Removed outer card click duplication; explicit open control remains. Confirmed reward survives account/inventory refresh failure. | `SERVICE`: each read failure and opening row; `FINANCIAL`: explicit control/committed reward with refresh failures; `SYNTAX`. | `authuntested`: actual box/key debit, ownership, server reward grant, duplicate/concurrent opens, reveal/disposal/mobile behavior. |
| `/jackpot` | `jackpot/pages/JackpotPage.tsx` → `services/jackpotService.ts`; reads `jackpot_pools`/`jackpot_winners`; existing feature links retained. | Pool/winner failure no longer looks like no active pool/no winners; retry and bounded large-number presentation. No fabricated entry action or payout change. | `STATE`: failed read/retry, not empty; `SYNTAX`/`SOURCE`. | `authuntested`: actual pool/winner data, linked entry surfaces, long amounts and mobile rendering; payout/settlement evidence separate. |
| `/lucky-draw` | `lucky-draw/pages/LuckyDrawPage.tsx` → `services/luckyDrawService.ts`; events/prizes/current-profile entries; summary/standings RPCs; existing `TicketBundlesCard`/`ticketBundleService.ts` handle credits/bundles. | Distinguishes absent event/entry from failed reads; prize/standings/entry failures visible with retry. Blocks expired draws and unknown saved totals for wallet/credit entry. PAXI token labels fixed; misleading dollar aggregate removed. Persisted-entry re-read required before displaying new total; refresh failure does not undo confirmation. Bundle component/service unchanged. | `SERVICE`: event/summary/profile/entry/prize/standings failures and empty distinctions; `FINANCIAL`: token labels, no mixed aggregate, ended/unknown-total blocks, committed/uncertain follow-up behavior; `SYNTAX`. | `authuntested`: wallet/credit debit, entry cap/ownership/idempotency, bundle inventory, expiry races, standings/privacy, mixed prize currencies and settlement. |
| `/inventory` | `inventory/pages/InventoryPage.tsx` → `services/inventoryService.ts`; owned inventory + `get_my_equipped_cosmetics`; `equip-cosmetic`/`unequip-cosmetic`. | Load failure offers retry without asserting empty ownership; equip controls lock while an equip action is pending. Service economics/ownership unchanged. | `STATE`: failed load/retry versus empty; control locking `SOURCE`; `SYNTAX`. | `authuntested`: owned/unowned equip, slot exclusivity, server update and cross-screen cosmetic refresh, keyboard/mobile rendering. |
| `/profile` | `profile/pages/ProfilePage.tsx`; bootstrap identity; inventory, mining statistics, wallet transactions/deposits/withdrawal reads; delegated guild contributor card. | Profile-detail failure/retry replaces false-empty equipment/activity/history text; account/inventory navigation uses Links. Displays existing mining service's separate PTS/PAXI/USDT recent-session totals and bounds; fixes supported badge/type/null handling. Does not change mining service or guild card. | `STATE`: detail error and semantic links; `SYNTAX`/`SOURCE`. | `authuntested`: real equipment/avatar, recent-session totals, history/RLS, account links, admin-entry visibility, narrow screens and bootstrap fallback behavior. |
| `/vip` | `vip/pages/VipPage.tsx` → `services/vipService.ts`; `vip_tiers`, `get_my_vip_status`, `get_vip_tier_availability`, `purchase-vip`. | Pricing/status/availability failure is unavailable/retry; purchase needs membership confirmation. Locks competing purchases; refreshes membership/availability/bootstrap without reporting a committed purchase as failed. Repairs existing crest gradient reference. No tier pricing/cap changes. | `STATE`: failed data/retry; `SERVICE`: membership envelope; `FINANCIAL`: refresh calls, committed status and crest reference; `SYNTAX`. | `authuntested`: actual tier/expiry/capacity/extension, insufficient funds, simultaneous capacity claims and mining/XP effects. |
| `/boosters` | `boosters/pages/BoostersPage.tsx` → `services/boosterService.ts`; `boosters` catalogue and `purchase-booster`. | Catalogue error/retry; purchase requires confirmed booster row. Locks competing controls; preserves confirmed purchase across refresh failure. No multiplier, duration, price, or activation-rule changes. | `STATE`: failed catalogue/retry; `SERVICE`: booster confirmation; `FINANCIAL`: pending lock and committed-refresh failure; `SYNTAX`. | `authuntested`: actual debit/activation/expiry, stacking/limits, live balance and catalogue/filter layout. |
| `/leaderboard` | `leaderboard/pages/LeaderboardPage.tsx` → `services/leaderboardService.ts`; `get_leaderboard`/`get_my_leaderboard_rank`, equipped cosmetics lookup. | Clears prior metric entries/rank before load; failed metric switch cannot relabel stale data. Unavailable/retry added. Service untouched by this review. | `STATE`: successful XP then failed PAXI switch clears old rank/entries; `SYNTAX`/`SOURCE`. | `authuntested`: actual metric totals/rank/privacy, cosmetics, metric-switch races and mobile rendering. |
| `/guilds` | `guilds/pages/GuildBoardPage.tsx` → `services/guildService.ts`; guild board/membership/war/chat/member/moderation RPCs. | **Delegated; no guild edits or repeated guild suites here.** Source import/export included to avoid omitting this player route. | `SOURCE`/`ROUTE`; substantive evidence and open SQL/ACL gates belong to `GUILD_FEATURE_REVIEW.md` and the guild owner. | `authuntested`: authorized two-account membership/chat/moderation/war and native SQL/RLS/races. No implied guild-backend acceptance. |
| `/debug/status` | `client/src/app/pages/FoundationStatusPage.tsx`; diagnostic bootstrap and admin-store snapshot with navigation links. | Read-only inspection; no changes or new diagnostic features. Existing diagnostic text is not evidence that its claimed pipeline actually passed. | `SOURCE`/`ROUTE` only. | `authuntested`: authenticated visibility/content, no sensitive unintended exposure, links and real unavailable snapshots. |

## Embedded ad surface (not an additional route)

`ads/services/adRewardService.ts` supplies the dashboard's rewarded session/status calls and the shared shell's ordinary-ad status/claim calls. This review added optional response validation only to ordinary `automatic-interstitial` status/claim:

- `nextEligibleAt` must be a nonblank parseable timestamp.
- Status `remainingMs` must be an actual finite nonnegative number, not a numeric string, negative, `NaN`, or infinity.
- Claim `granted` must be an actual boolean. In particular, `{ granted: 'false' }` rejects rather than becoming truthy permission to show an ad.
- SDK/HTTP errors propagate; no local eligible timer, server cooldown override, reward amount, provider integration, or `AppShell` lifecycle code was changed.

`SERVICE` covers malformed and accepted status/claim responses and error propagation. Rewarded-session payload validation was not broadened. Authenticated provider behavior, actual ordinary-ad cooldown ownership, verified reward callbacks, and consent/lifecycle acceptance remain untested here; use the respective owners' evidence without combining historical suite totals.

## Unresolved release blockers and classified risks

### 1. Account-owned React Query cache keys lack account isolation

This is a **confirmed source-level cache-isolation gap**, not a demonstrated authenticated data leak. Each key below stores caller-owned data but has no public-profile/auth/account identifier. Existing server RLS does not by itself isolate an already populated client cache.

| Source | Account-owned key(s) | Why account-owned |
| --- | --- | --- |
| `client/src/features/mining/hooks/useMining.ts:11–27` | `['mining', 'active-session']`, `['mining', 'history']` | Current caller's mining session/history. |
| `client/src/features/tasks/hooks/useTasks.ts:6–13` | `['tasks', frequency]` for daily/weekly/one-time | Result includes caller progress and evidence, not merely the shared task definitions. |
| `client/src/features/achievements/hooks/useAchievements.ts:5–12` | `['achievements']` | Result merges caller's `user_achievements` progress. |
| `client/src/features/dashboard/hooks/useLevelProgress.ts:4–19` | `['xp', 'level-progress']`, `['xp', 'level-up-history']` | Caller XP and level-up history, even though thresholds are shared. |
| `client/src/features/checkins/hooks/useCheckin.ts:10–26` | `['checkins', 'today']`, `['checkins', 'history']` | Caller check-in rows; delegated owner. |

**Not account-owned findings:** `['mining', 'tiers']` and `['checkins', 'reward-table']` are shared configuration. Do not mechanically add caller identity to every configuration query.

`client/src/app/providers/QueryProvider.tsx:13–23` creates a singleton QueryClient with a 30-second default stale time. Inspection found no `clear`/`removeQueries`/`cancelQueries` account-transition handling or account-keyed QueryProvider remount in the searched client source. The possible stale-account display must be assessed with a real account-switch test and an owner-approved isolation/in-flight response design. **No query hooks or shared QueryProvider settings were changed here, per parent direction.**

The parent separately reported the auth-store async refresh-generation/current-profile/returned-owner fix with **9/9 actual-store/offline transport tests**. That evidence is parent-reported, not executed in this review and not added to 103. Its stated scope does not resolve these query keys or the fallback semantics below.

### 2. Bootstrap converts unavailable optional reads to success-shaped values

`client/src/features/auth/services/bootstrapService.ts:17–30,50–84` catches optional loader failures and returns:

- An `unavailable-wallet-${profile.id}` wallet with all balances `'0'` and a new `updatedAt`.
- Zero XP/level 1, inactive VIP, empty inventory, null session/check-in/season, and empty tasks/ad events.
- The ad-event read also discards its response error and returns an empty array when data is absent.

This preserves launch continuity but does not expose a per-resource unavailable marker in the bootstrap contract. Dashboard/wallet/profile and other bootstrap-derived surfaces can therefore still present unknown data as zero/empty/inactive. `refreshBootstrap()` can resolve despite an underlying optional failure, so feature handlers that correctly distinguish a **rejected** refresh cannot detect every incomplete refresh. **This is not fixed by the feature-local changes in this report.** An auth/bootstrap owner decision and explicit read-status contract are needed; no auth/bootstrap edits were made here.

### 3. Withdrawal policy remains unresolved; economics intentionally unchanged

Local sources conflict: `README_FINAL.md:14` describes a $5 minimum and 10% fee; `supabase/migrations/20260740000000_launch_withdrawal_policy_and_addresses.sql` sets the older policy; `supabase/migrations/20261017010000_usdt_withdrawal_policy.sql:9–18,114–115` sets a 2.00 minimum and `0.150 / 100`, i.e. 0.15%, with a three-request limit. This is local source history, **not a claim about the deployed policy**. See `DATABASE_REPAIR_FINDINGS.md`, F6.

The wallet guide now directs players to the current configuration/server calculation instead of selecting a policy. Product/finance ownership, aligned authoritative configuration/docs/tests, and separately authorized non-production acceptance remain required. No fee, minimum, limit, price, SQL, or balance value changed in this review.

### 4. Lucky Draw mixed-currency aggregate remains in SQL

`supabase/migrations/20260823092000_lucky_draw_settlement_controls.sql`, `get_lucky_draw_event_summary`, sums amounts from unlike configured prize currencies. The UI no longer presents that number as a dollar prize pool; it points to currency-specific prize tiers. The service still carries the local summary field and SQL is untouched. Do not reuse that aggregate as USD or any single-currency value without a separately approved contract change. Settlement/funding and deployed configuration remain unverified.

### 5. Runtime and release gates remain open

1. Final integrated semantic typecheck/build and cross-agent verification belong to the verification owner. This review's syntax checks are not substitutes, and this agent did not rerun unchanged historical suites or the integrated build.
2. Deployed function/schema response shapes, authenticated profile-ID mapping, RLS/ACLs, owner binding, idempotency, and concurrent monetary/reward mutations require explicit authorization in a non-production environment. Local service mocks only establish frontend handling of specified fixtures.
3. Browser/Telegram authenticated navigation, real provider callbacks, clipboard permissions, assistive-technology behavior, and responsive visual acceptance remain `authuntested`. No screenshot or browser acceptance is claimed by this review.
4. Native PostgreSQL execution is blocked before SQL under the existing PRoot environment. Do not retry initialization or use production/MCP as a workaround. Guild/recovery SQL/ACL/replay/quota/race gates remain with their owners.
5. Release remains closed/default-off where already gated. CODE SETTLED is a source handoff, not permission to deploy, enable providers/recovery, change policy, or transact.

## Executed focused verification

The final combined command was executed before this documentation handoff:

```sh
node --test tests/player-screen-review/*.test.mjs
```

**Result: 103 tests, 103 passed, 0 failed, 0 skipped.**

| File | Passing checks | Coverage type |
| --- | ---: | --- |
| `tests/player-screen-review/services.test.mjs` | 36 | Actual service/utility code with explicit in-memory transports; ordinary ads, confirmation envelopes, conversions, reward reads, draw/box reads, spins/rotation. |
| `tests/player-screen-review/screen-states.test.mjs` | 17 | Actual component code with deterministic hook/JSX harness; unavailable/empty/loading, retry, semantic controls/links, stale metric and fabricated-progress checks. |
| `tests/player-screen-review/financial-handlers.test.mjs` | 17 | Actual handler code with synthetic mutations; committed-versus-refresh outcomes, input/clipboard states, pending locks, changed board/reduced motion. |
| `tests/player-screen-review/routes-and-source.test.mjs` | 33 | 31 per-source syntax checks, one complete route/export inventory check, one task source/layout check. |
| **Total** | **103** | These are unique checks in this focused suite only. |

`tests/player-screen-review/helpers.mjs` provides explicit import allowlisting, throwing network fallback, SDK mocks, and the non-DOM harness. The `import.meta.env` transform supplies a test environment only; it does not rewrite feature business logic. No dependency was installed. Earlier individual test attempts are superseded by the final combined passing run above; historical baseline/parent/delegated results are not added into this total.

## Exact changed-file manifest and preservation check

Reconciled against pre-edit feature hashes in `/tmp/opencode/paxi-phase-a-20261202T090240Z/player-screen-before.json`: **all 30 existing source files below differ from that baseline; `wheelRotation.ts` is new; no manifest source is missing or unchanged.** This baseline includes pre-existing uncommitted work, so repository-wide `git diff` is not a correct attribution list.

The only additional existing feature files found changed since that snapshot were delegated `guilds/pages/GuildBoardPage.tsx`, `guilds/services/guildService.ts`, and parent-owned `auth/components/AuthGate.tsx`; none is attributed to this review. Other repository-wide changes/new files remain with their respective owners. Existing mining utility/service, task service, wallet-history service, shared presentation/state, check-in/recovery, and other pre-edit improvements were preserved rather than counted as new work here.

### 31 feature source files

```text
client/src/features/achievements/pages/AchievementsPage.tsx
client/src/features/ads/services/adRewardService.ts
client/src/features/boosters/pages/BoostersPage.tsx
client/src/features/boosters/services/boosterService.ts
client/src/features/dashboard/components/DailyProgressCard.tsx
client/src/features/dashboard/components/UserProfileCard.tsx
client/src/features/dashboard/pages/DashboardPage.tsx
client/src/features/dashboard/pages/LevelProgressPage.tsx
client/src/features/inventory/pages/InventoryPage.tsx
client/src/features/jackpot/pages/JackpotPage.tsx
client/src/features/leaderboard/pages/LeaderboardPage.tsx
client/src/features/lucky-draw/pages/LuckyDrawPage.tsx
client/src/features/lucky-draw/services/luckyDrawService.ts
client/src/features/marketplace/services/marketplaceService.ts
client/src/features/mining/pages/MiningDashboardPage.tsx
client/src/features/mystery-boxes/pages/MysteryBoxPage.tsx
client/src/features/mystery-boxes/services/mysteryBoxService.ts
client/src/features/notifications/components/NotificationList.tsx
client/src/features/profile/pages/ProfilePage.tsx
client/src/features/referrals/pages/ReferralPage.tsx
client/src/features/rewards/pages/RewardsPage.tsx
client/src/features/rewards/services/rewardsService.ts
client/src/features/spins/pages/SpinWheelPage.tsx
client/src/features/spins/services/spinService.ts
client/src/features/spins/utils/wheelRotation.ts
client/src/features/tasks/pages/TasksPage.tsx
client/src/features/vip/pages/VipPage.tsx
client/src/features/vip/services/vipService.ts
client/src/features/wallet/pages/WalletPage.tsx
client/src/features/wallet/services/pointsConversionService.ts
client/src/features/wallet/services/withdrawService.ts
```

### Five new test/helper files and this report

```text
tests/player-screen-review/helpers.mjs
tests/player-screen-review/services.test.mjs
tests/player-screen-review/screen-states.test.mjs
tests/player-screen-review/financial-handlers.test.mjs
tests/player-screen-review/routes-and-source.test.mjs
PLAYER_SCREEN_REVIEW.md
```

Scoped source diff/whitespace review passed (`git diff --check` on the 31-source manifest). No commit, staging, deployment, shared-cache configuration change, or out-of-scope cleanup is part of this handoff.

## Parent integration after this scoped handoff

The findings above preserve the review-time state; the following are **parent-owned follow-ups**, not additions to the 31-file manifest or the 103-test result:

- `QueryProvider.tsx` now creates an account-scoped cache and keys its subtree by authenticated profile. Committed scope changes cancel/clear retired clients; same-account refreshes preserve the cache and existing defaults. Actual QueryClient/deterministic-hook tests passed **7/7** at `13:49:55` UTC. Real React DOM/account-switch acceptance is still outstanding.
- Optional bootstrap read failures now expose `unavailableResources`. A route-dependency guard inside the actual player shell withholds affected page data/actions, supplies an explicit unavailable/manual-retry state, and retains navigation/attribution and independently loaded pages. Confirmed zero/empty/inactive results remain distinguishable from failures. Ad-event error/missing-payload handling and raw-error logging were corrected. An owner-confirmed wallet refresh clears only its wallet marker. Stored fallback shapes remain for compatibility; consumers added later must honor the marker or the gate.
- Parent-focused evidence: gate/helper/shell offline SSR **27/27**, retry handler/offline hooks **3/3**, actual-store refresh lifecycle **11/11**, bootstrap service/offline transports **14/14**. These overlap final discovery and are not added to this review's 103. Final integrated typecheck/test/build and authenticated/SQL/provider acceptance remain separate gates.
- The dashboard countdown now links to canonical `/checkin`; its targeted route-inventory regression passed **1/1**.

Withdrawal policy, the Lucky Draw SQL aggregate, funding/settlement semantics and the native PostgreSQL/provider/device acceptance limits remain unchanged and unresolved.
