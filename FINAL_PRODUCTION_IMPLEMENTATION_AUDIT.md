# PAXI Final Production Implementation Audit

**Audit date:** 22 August 2026  
**Live project:** `adgfjjrcsutmezzlovad` (Paxi season 0)  
**Method:** Source tracing, TypeScript and production build checks, non-destructive live authorization and schema checks, deployed-function inventory, and unauthenticated endpoint probes. No production balances, inventory, pools, or user data were altered for this audit.

## Status legend

| Status | Meaning |
|---|---|
| **PASS** | A source and/or live check produced evidence for the claimed contract. |
| **PARTIAL** | The server-authoritative path exists and was inspected, but a real authenticated transaction was not performed. |
| **BLOCKED** | Verification requires an external provider or a real Telegram/user session. |
| **NOT IMPLEMENTED** | No corresponding capability was found or an approved business rule is still needed. |

## Changes completed in this pass

| Area | Status | Evidence-backed result |
|---|---|---|
| Wallet activity | **PASS** | The Wallet page now reads the authenticated user's append-only ledger and deposit records through a read-only, user-scoped service. It does not create a new balance or accounting engine. |
| Deposit identity binding | **PASS** | The BSC verification function resolves the authenticated Supabase identity to the internal PAXI user before deposit, ledger, and notification operations. |
| Admin withdrawal review | **PASS** | The live `admin-review-withdrawal` function now rejects self-review at the server boundary. An unauthenticated probe was rejected before a state transition. |
| Legacy wallet helpers | **PASS** | Public execution was removed from the legacy server-only wallet and reward helper functions in the live database. |
| RLS execution plans | **PASS** | The confirmed per-row auth evaluation warnings were addressed with an additive RLS policy rewrite that preserves authorization semantics. |
| Browser-side reward credit | **PASS** | The reachable direct reward-credit flow was removed; rewards are rendered as settled server records rather than client-issued credits. |
| Type contracts | **PASS** | The frontend Supabase client is bound to types generated from the live schema; `pnpm run check` passes. |
| Build | **PASS** | `pnpm run check` and `pnpm run build` both pass. |
| Responsive auth fallback | **PASS** | Desktop and 375px-wide renders load with the expected Telegram guidance and no crash. |

## Critical remediation addendum — 22 August 2026

| Control | Status | Evidence |
|---|---|---|
| Legacy balance-helper execution and search paths | **PASS** | `add_balance(uuid,numeric,text)` and `deduct_balance(uuid,numeric,text)` remain service-role-only and now have `search_path = pg_catalog, public` in the live database via `20260822115000_harden_legacy_balance_helper_search_path.sql`. |
| Suspicious-activity flagging | **PASS** | `flag-suspicious-activity` was redeployed with a new `PAXI_INTERNAL_SECURITY_KEY` Edge secret. A schema-valid POST with no credential returned HTTP 401; the same request with an invalid internal key also returned HTTP 401. No flag was created. |
| VIP spin eligibility boundary | **PASS** | `spin-wheel-spin` was redeployed with platform JWT verification and a server-side query for an active, unexpired `vip_memberships` row before a VIP wheel RPC can be called. A no-auth VIP spin request returned HTTP 401 without an economic mutation. |
| Telegram `/balance` contract | **PASS** | `telegram-webhook` was redeployed so `/balance` resolves the Telegram-linked internal user, reads canonical `wallets.balance_points`, `wallets.balance_tokens`, and `wallets.balance_usdt`, then resolves an active, unexpired membership through `vip_memberships` and `vip_tiers`. |
| Browser economic mutation surface | **PASS** | The unused direct-write `adService.ts` and `adminService.ts` modules were removed after zero active imports were found. The remaining browser writes are limited to user session lifecycle and user-scoped notification preferences/read state. |
| Public data isolation | **PASS** | Fresh anonymous REST probes returned HTTP 200 with empty arrays for `wallets`, `wallet_transactions`, `reward_claims`, `deposits`, `withdrawal_requests`, `admin_users`, and `admin_sessions`. |
| Security-definer view | **PASS** | The unused `item_supply_status` view now has `security_invoker = true` through `20260822121000_harden_item_supply_status_view.sql`, removing the live security-advisor error for a definer view. |

## Final user-requested audit addendum — 22 August 2026

| Area | Status | Evidence-backed result |
|---|---|---|
| Browser authority | **PASS** | A final repository scan found no reachable browser-side insert, update, upsert, or delete path for wallet balances, wallet transactions, rewards, spin history, deposits, withdrawals, inventory, VIP memberships, or administrative role state. The only retained browser writes are user session lifecycle and user-scoped notification state. |
| Telegram identity trust | **PASS** | The browser sends raw Telegram init data to `telegram-auth`; the Edge Function derives the authenticated internal user only after server-side signature validation. Client-supplied Telegram IDs are not accepted as identity proof. |
| Telegram shell and fallback | **PARTIAL** | The provider traces Telegram ready/expand/theme/viewport/safe-area and native button controls. The unauthenticated player fallback was rendered at 320px and 1280px without blank/overflow regression, but actual iOS/Android Telegram runtime behavior still requires a real Mini App session. |
| Protected-route context | **PASS** | The fallback now preserves the locked destination for player, wallet, and spin routes, and uses the PAXI blue-route/gold-value marker pair in a desktop access rail without modifying application auth or player economics. |
| Spin rule disclosure | **PASS** | The Spin page now renders the active server configuration’s free-entry rule and daily spin limit rather than a generic hard-coded status. The deployed configuration was read-only checked as free entry with a two-spin daily cap. |
| Daily check-in | **PARTIAL** | The latest progressive check-in RPC locks the user row, derives streak/reward from server time, writes the settled reward record, and returns the authoritative reward snapshot. A real user claim remains required. |
| Lucky Draw | **PASS** | The deployed Edge Function resolves the caller from the JWT and delegates to canonical `enter_lucky_draw`; it no longer invokes legacy balance helpers that target obsolete user balance fields. |
| Monetag rewarded ads | **PARTIAL** | The active reward UI creates a server-owned session, opens the provider SDK, then refreshes only after server settlement. The postback function validates the provider token and the SQL settlement path is idempotent and ledger-backed. A real provider callback is still required. |
| Automatic interstitials | **PARTIAL** | The automatic-ad helpers are not imported by the live rewarded-ad UI. Their server path rejects unauthenticated callers; the first server status/arm call establishes the 40-minute eligibility window. No local timer or browser reward is fabricated. Provider/runtime verification remains required before enabling this path in the UI. |
| Generic administrator endpoint | **PASS** | The unused `admin-action` endpoint was redeployed as an explicit HTTP 410 `endpoint_retired` response. Active administrator auth uses the dedicated admin endpoints, so no reachable UI flow receives a false-success generic action response. |
| Final build and responsive check | **PASS** | A fresh `pnpm run check`, `pnpm run build`, and `git diff --check` passed. Root, wallet, spin, and admin routes rendered at 320px and 1280px without a blank page; authenticated gameplay still requires an actual user session. |

## Telegram callback correction — 22 August 2026

The supplied Telegram screenshot confirmed a webhook-routing defect rather than a Mini App rendering defect. The webhook previously treated `callback_query.message`—the original bot message—as a new user command. Because callback updates have no user `message.text`, both old **Guild Board** and **Wallet & VIP** buttons fell into the generic fallback and produced duplicate “Command received” replies.

The deployed `telegram-webhook` now handles callbacks before command parsing. New `/start`, `/app`, and `/menu` buttons use direct `web_app` destinations for `/`, `/guilds`, and `/wallet`; old callback buttons receive one route-specific Mini App button for compatibility; and `/mining` opens the mining route rather than the generic fallback. Deployment succeeded, and an unsigned endpoint probe still returned HTTP 401. A real user must press the new buttons in Telegram before live bot-output behavior is considered passed.

## Guild Chat and leadership controls — 22 August 2026

| Control | Status | Evidence |
|---|---|---|
| Member-only chat history and posting | **PASS** | New `get_guild_chat_messages` and `post_guild_chat_message` RPCs resolve `auth.uid()`, verify guild membership, limit messages to 500 characters, and return sender data through member-safe projections. |
| Realtime and unread state | **PARTIAL** | The chat UI subscribes to guild message inserts, re-fetches authoritative history, marks the conversation read, and displays a server-computed unread indicator. A two-user live delivery test remains manual. |
| Member directory and leadership controls | **PASS** | The interface uses server-projected member data. Leader-only role changes; leader/officer deletion, muting, and kicking; and leader/officer announcements are enforced by fixed-search-path `SECURITY DEFINER` RPCs. |
| Anonymous RPC denial | **PASS** | `20260822133000_lock_down_guild_chat_function_execution.sql` revoked default `PUBLIC`/`anon` execution for every Guild Chat RPC. A post-migration production query confirmed `anon_execute=false` and `authenticated_execute=true` for all eleven chat, membership, and moderation functions. |
| Guild data RLS | **PASS** | Live verification confirmed RLS is enabled for `guilds`, `guild_members`, `guild_messages`, and `guild_announcements`. |
| Responsive gate safety | **PASS** | The Guild route rendered without blank-screen or overflow regressions at 320px and 1280px. Authenticated Chat, Members, and leadership flows still require a real Telegram-linked guild account. |

The Guild War settlement path was not replaced. The current completion migration remains the source of truth for contribution-based, idempotent war rewards; this release adds member communication and moderation only, preserving the approved economy.

## Guild Board live-query and identity-indicator repair — 22 August 2026

The supplied Telegram error reports traced to two live RPC defects. `get_guild_chat_messages` still projected the retired `u.username` field even though the canonical `public.users` identity column is `telegram_username`. Separately, `post_guild_chat_message` declares `RETURNS TABLE(id ...)` and still used `select * into v_user from public.users where id = v_user_id`; the unqualified `id` collided with the PL/pgSQL output variable. The bounded PostgreSQL log scan recorded both exact errors before remediation.

`20260822142000_fix_guild_board_runtime_queries.sql` replaces the active Board initializer, Board query, and chat-history projection with alias-qualified SQL and the canonical Telegram username. `20260822143000_fix_guild_chat_post_id_ambiguity.sql` replaces the chat-post lookup with `public.users as usr where usr.id = v_user_id`, while retaining membership validation, the server-side mute check, advisory lock, three-second throttle, server-derived sender identity, and the 500-character limit. `20260822144000_lock_down_guild_board_read_function_execution.sql` removes anonymous execution from the two remaining Board reads; it does not modify Guild War scoring, prize settlement, wallet logic, or roles.

The Members roster now reuses the exact compact Leader/Officer badge component from Guild Chat. The muted-chat marker is not client-owned: it derives a memoized active-mute lookup only from the authenticated member-directory RPC's server-projected `muted_until` value, and displays an accessible muted icon/label and expiry tooltip for existing sender messages. A regular member remains unbadged unless muted.

The final read-only live audit returned one Board row, found no `u.username` reference anywhere in ordinary `public` function bodies, found no unqualified `where id` pattern in the seven targeted Guild functions, and confirmed `anon_execute=false` plus `authenticated_execute=true` for all seven. The short post-deployment PostgreSQL log window contained no new instance of either reported error. Fresh `pnpm run check`, `pnpm run build`, `git diff --check`, active-source scanning, and 375px/1280px Guild-route renders passed; the screenshots reached the expected authentication gate rather than an authenticated Guild room. A real leader/officer/member Telegram test remains required for multi-user chat, realtime, role badges, mute visibility, and post-mute posting rejection.

## Product-quality and Guild reliability pass — 22 August 2026

| Area | Status | Evidence-backed result |
|---|---|---|
| Guild admin success feedback | **PASS** | The reported `Z.success is not a function` was traced to an unsupported client haptic convenience call that ran after a Guild action completed. It now uses the supported Telegram success-notification method, without changing the underlying authorised RPC, Guild role rules, moderation action, or economy. |
| Guild roster and profile presentation | **PASS** | The roster now supports client-side name/username search and server-projected role filtering. Tapping a member opens a read-only profile panel sourced only from the member-directory projection: identity, role, contribution, join date, and active mute state. |
| Guild Chat continuity | **PASS** | The client renders the authoritative message set in chronological order with date separators and accessible precise times. It preserves reading position, offers a new-message jump control, and retains a failed draft for explicit retry through the same server-authoritative post RPC. |
| Wallet activity presentation | **PASS** | The Wallet page now filters the existing authenticated user's immutable activity records locally and exposes a BSC explorer action only for a valid supported network/hash record. It does not modify wallet balances, deposits, withdrawals, or verification logic. |
| Guild discovery | **PASS** | Home now includes a direct Guild Board action. The active app router already registers `/guilds` under the secure player shell; no navigation destination was removed. |
| Route loading | **PARTIAL** | Feature routes now build as deferred route chunks behind a compact shell fallback. The route split is present in the production bundle, but the main shell chunk remains above the configured warning threshold; a later dependency-level chunking pass would be needed before treating bundle size as fully resolved. |
| Static and protected-route checks | **PASS** | A fresh TypeScript check, production build, and whitespace scan passed. The Guild, Wallet, and Home routes rendered without crash at 375px, reaching the intended Telegram authentication gate in the unauthenticated preview. Recent logs contained no new error from this pass; older Monetag scheduling warnings predate the authenticated automatic-ad guard. |

The authenticated Guild, Wallet, and Dashboard interfaces were not visually or transactionally exercised in this pass because the preview does not hold a real Telegram-linked user session. Manual verification therefore remains required for leader/officer management feedback, read-only member profile data, chat retry/scroll behavior, Wallet filters, explorer links, and the Home-to-Guild action. No client-controlled role, mute, reward, rate, pool, wallet, or ledger logic was added.

## Guild Chat unread visual badge — 22 August 2026

The existing Chat tab’s server-derived unread count remains unchanged. When a user is reading older messages and a newly observed authoritative message arrives, the Chat feed now displays a high-contrast, counted **new messages** badge with an accessible announcement and a **Jump to latest** action. The count and badge clear only when the user returns to the latest message, either by scrolling to the bottom or activating the badge. TypeScript, production build, whitespace, source scans, and a 375px Guild-route render passed. A two-account Telegram test remains required to observe a realtime insert while one account is deliberately scrolled up.

The user-initiated badge action now scrolls to the latest message smoothly. Automatic list initialization and automatic latest-message updates remain immediate, preventing delayed content placement, while the interactive animation falls back to an instant movement for users who request reduced motion.

While visible, the unread badge now uses a restrained 2.6-second motion-safe pulse, reinforced by its existing status ripple. Both visual effects are suppressed for users who request reduced motion; the count, accessible announcement, and latest-message action remain unchanged.

When the Guild Board is open and the browser tab becomes hidden, the page title now displays the existing server-derived Guild Chat unread count in the form **(N) PAXI**. The title restores to **PAXI** when the tab is visible again, when the server unread count becomes zero, or when the Guild Board unmounts. This notification only reflects the existing authenticated Guild Chat unread RPC; it does not create a client-owned unread count or alter read-state behavior.

## Feature and security matrix

| Requirement | Status | Notes |
|---|---|---|
| Telegram Mini App init-data validation | **PARTIAL** | HMAC validation and server-side user/session bootstrap were traced. A full proof requires a real Telegram Mini App launch. |
| Telegram session lifecycle, theme, safe areas, haptics, Back/Main buttons | **PARTIAL** | The bridge implementation is present, player fallback preserves destination context at 320px and 1280px, and no visible blank-screen regression was found. Telegram runtime behavior requires an in-app session. |
| Free and VIP mining | **PARTIAL** | Server-authoritative flows and distinct rates were traced. Claim completion must be tested with an authenticated test account. |
| BSC USDT deposits | **PARTIAL** | Hash, duplicate, contract, network, destination, and confirmation checks are server-side; verify with a small real test deposit. |
| Withdrawals | **PARTIAL** | Fees, minimum logic, reservation/review flow, role check, and new self-approval block were traced. Test submission and second-admin review manually. |
| Spin Wheel / Lucky Draw / Mystery Boxes | **PARTIAL** | Spin configuration, ticket/cost debit, server RNG, reward grant, cooldown, daily limit, and idempotency were traced. VIP spins now also require an active, unexpired membership at the deployed Edge Function boundary. A real eligible and non-eligible user test is still required. |
| Check-in, tasks, referrals, XP, achievements | **PARTIAL** | Existing backend-driven flows were traced; no authorized live user mutation was made. |
| Marketplace, inventory, equip/unequip | **PARTIAL** | Existing server and RLS contracts were traced; test purchase and ownership enforcement manually. |
| VIP purchase, expiry, benefits | **PARTIAL** | Server-time expiry and scheduled processing exist; test one non-admin upgrade and expiry boundary. |
| Guilds and Guild Wars | **PARTIAL** | Schema, contribution ledger, settlement RPC, and scheduler integration exist; test membership and a controlled settlement. |
| Admin roles and admin settings | **PARTIAL** | Edge-function role checks and admin authentication were traced; a live authenticated admin smoke test remains required. |
| Telegram webhook and bot notifications | **PARTIAL** | The webhook is registered to the Supabase function, Telegram reported zero pending updates and no delivery error, unsigned requests return HTTP 401, and a synthetic `/help` update returned HTTP 200. `/balance` was corrected to canonical records but must be tested from a real Telegram account without synthetic outbound messages. |
| Monetag / Adsgram rewarded ads | **PARTIAL** | Monetag’s active client flow is server-settled and postback-token protected; automatic interstitial helpers are presently inactive. A configured provider zone/block and real postback/reward session remain required. |
| Genesis limited-supply collection | **NOT IMPLEMENTED** | Existing catalog/inventory support is present, but no approved collection, cap, pricing, or release rules were supplied. |
| 2x referral / 2x ticket event semantics | **NOT IMPLEMENTED** | The event model exists, but the business behavior and stack/expiry rules still require approval. |

## Verification limits and launch observations

The critical direct client reward mutation, legacy public wallet-helper execution, mutable helper search paths, unauthenticated suspicious-activity write, unguarded VIP-spin boundary, advisor-reported security-definer view, dormant local automatic-ad timing, and false-success generic administrator endpoint were remediated or retired. A refreshed live security-advisor report contains no error-level `security_definer_view` finding; leaked-password protection remains a warning that must be enabled in Supabase before launch. The project still retains non-destructive and external release gates: perform a real Telegram `/balance` command, a disposable-account check-in/mining/VIP/free-spin adversarial test, a small BSC USDT deposit, a duplicate-hash attempt, a two-person withdrawal review, and a real provider rewarded-ad confirmation. Rotate credentials that were ever placed in chat, source history, screenshots, or local unencrypted files.

The production bundle remains approximately **380 kB gzip** plus the platform runtime. This is a measured performance concern, not a correctness failure. The current build pipeline emits a monolithic application chunk, so route-level lazy imports did not generate a real payload reduction and were not retained as a misleading no-op change.

## Guild diagnosis and professionalization pass — 22 August 2026

The Guild Board now adds a server-backed command brief for the authenticated member, preserves leaderboard rank while enabling Guild-name/tag search, identifies the user’s own Guild in the season board, surfaces active or scheduled War readiness data, highlights the user’s standing in War lists, and displays the latest leader announcement inside Chat. No Guild reward formula, prize pool, membership permission, wallet, RLS policy, or moderation rule changed.

The focused diagnosis passed TypeScript, production build, whitespace, source-boundary, responsive-gate, live function-grant, and bounded PostgreSQL log checks. The live function audit found no obsolete `u.username` projection, denied anonymous execution, and retained authenticated execution for every audited Guild RPC. The bounded 24-hour PostgreSQL scan found no matching Guild, ambiguous-identifier, obsolete-username, or permission-denied error. `GUILD_FEATURE_CAPABILITY_REGISTER.md` records the released server-backed features and the social/governance/treasury capabilities that require a new backend design rather than a client-only placeholder.

## Guild War contributor standings — 22 August 2026

The Home dashboard now includes a responsive Guild War contributor section for authenticated members. It presents the member’s active Guild, current War status, Guild rank and aggregate score, the signed-in member’s contribution and position, and the current top contributors. The display calls the read-only `get_my_guild_war_contributors` RPC, which derives all points from the canonical `guild_contribution_events` ledger and existing War standings; it does not calculate scores, issue rewards, or write any Guild data in the browser.

Live verification confirmed that the RPC is authenticated-only, rejects anonymous execution, uses `pg_catalog, public` as its configured search path, and returns the sampled member’s canonical active-War row (rank 1, 200 contribution points) under a temporary authenticated request identity. TypeScript, production build, whitespace, responsive dashboard/Guild route renders, and browser/development log review passed. A real Telegram-linked Guild member still needs to validate the populated card, zero-contribution state, and a multi-member rank ordering in the live interface.

## Final production-hardening audit closeout — 22 August 2026

| Area | Status | Evidence-backed result |
|---|---|---|
| Runtime-log attribution | **PASS** | The sampled PostgREST timeout records were system-scoped and did not identify a PAXI route, user, or application error. No application behavior was changed from that infrastructure-only evidence. |
| Economic client-write audit | **PASS** | A fresh active-source scan found direct client changes only for session lifecycle and user-scoped notification read/settings state; no direct wallet, reward, inventory, deposit, withdrawal, role, mute, or War mutation path was found. |
| Browser randomness audit | **PASS** | Client randomness is restricted to animation, callback names, and idempotency-key fallbacks. The active Spin client invokes the server first and maps the server-returned outcome. |
| Reward-only booster catalogue repair | **PASS** | An active zero-priced `mining_booster_spin_prize` was confirmed to be a Spin-only reward, but the generic booster catalogue could render it as a purchase. The client now excludes non-positive-price offers from store and featured presentation. Live migration `20260822153000_guard_reward_only_booster_purchase.sql` adds an explicit authoritative rejection before any wallet debit and sets `purchase_booster(uuid,uuid,text)` to `pg_catalog, public`; live verification confirms only `service_role` can execute it. Spin reward eligibility and every configured booster price remain unchanged. |
| Core economic RPC privilege sample | **PASS** | The sampled wallet, deposit-credit, Spin, mystery-box, reward, and booster RPCs are security-definer and service-role-only. The public schema is not creatable by anonymous/authenticated/PUBLIC roles, so broad unreviewed search-path rewrites were intentionally avoided. |
| Final static validation | **PASS** | `pnpm run check`, `pnpm run build`, and `git diff --check` passed. Vite reports the existing large shared bundle at 289.06 kB gzip; treat this as a measured performance follow-up rather than a correctness failure. |

The full requirement-by-requirement release disposition, external credentials/configuration checklist, exact manual gates, and evidence-weighted 61/100 readiness score are in `PRODUCTION_READINESS_REPORT_2026-08-22.md`. The release decision remains **BLOCKED** pending real Telegram, BSC, provider, administrative, and multi-user Guild proof.
