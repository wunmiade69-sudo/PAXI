# PAXI Pay — source review and proposed OpenCode plan

**Reviewed archive:** `paxi-launch-v2-task-admin-fixed.zip`  
**Review type:** static source/archive review. This is not a live penetration test and does not confirm the currently deployed Supabase project.

## Executive summary

PAXI has an existing Telegram Mini App, a sizeable admin console, in-app task and reward systems, a server-authoritative timed mining feature, and a carefully bounded BSC USDT deposit workflow. It should be extended incrementally, not rewritten.

The most urgent work is administrator security and credential hygiene. After that, improve task administration and player task discovery, add correct mining currency display, then introduce wallet linking and an AI assistant as separate, controlled capabilities.

## Existing capability inventory

### Telegram

- `@telegram-apps/sdk-react` is installed.
- `client/src/app/providers/TelegramProvider.tsx` initializes the Telegram SDK.
- `client/src/lib/telegram/telegramClient.ts` handles Mini App detection, raw init-data retrieval, safe-area variables, haptics, buttons, Telegram links, cloud storage, and locale.
- `supabase/functions/telegram-auth` and shared Telegram validation are present.
- `verify-telegram-task` uses Telegram `getChatMember` server-side to verify membership.

### BSC / wallet

- `bsc-deposit-info`, `bsc-deposit-claim`, and `verify-deposit` support the documented BSC-mainnet USDT flow.
- `admin-review-bsc-deposit` supports separate admin review.
- `BSC_DEPOSIT_IMPLEMENTATION.md` describes fixed-address, exact-amount claim binding, server-side receipt/Transfer log verification, confirmation checks, pending-only recording, and independent evidence review before credit.
- `BSC_CONFIGURATION_STATUS.md` says BSC secrets were configured, but the implementation and security documents still say the workflow has not passed all operational acceptance tests.
- No WalletConnect/Reown, wagmi, viem, or ethers integration was detected. `client/src/lib/blockchain` and `client/src/services/blockchain` are placeholders.

### Mining

- `mining-start` and `mining-claim` resolve the authenticated user and call database RPCs.
- Tier/rate/session data is read through `miningService.ts`.
- Admins can configure mining tiers in `MiningSection.tsx`.
- This is a timed PAXI rewards feature, not BSC block mining.
- `MiningDashboardPage.tsx` currently labels every non-points currency as PAXI, so a USDT session would be mislabeled. `getMiningStatistics()` sums points and tokens but does not separately total USDT.

### Tasks

- `TaskManagementSection.tsx` contains a task builder, reward/pool selection, filters, advanced options, Telegram target config, manual X/Reddit evidence configuration, and evidence review.
- `admin-tasks` supports only four requirement types: daily check-in, mining claim, Telegram membership, and manual social evidence. Its task frequency validation supports daily, weekly, and one-time.
- Player tasks are displayed in `TasksPage.tsx` under Daily, Weekly, and Community tabs.
- The current server task engine must remain authoritative; new task types require server verification and database changes.

### Admin / visuals / AI

- The live admin route uses `client/src/features/admin/pages/AdminDashboard.tsx`.
- Admin sections include users, treasury, withdrawals, BSC deposits, reward pools, mining, tasks, team, audit logs, settings, and more.
- The frontend also contains feature areas for achievements, ads, boosters, check-ins, dashboard, guilds, inventory, jackpot, leaderboard, lucky draw, marketplace, mystery boxes, notifications, profile, referrals, rewards, spins, VIP, and wallet. Treat these as existing project areas to inspect and preserve; a folder existing does not by itself prove that every screen is currently routed or production-ready. Trace `AppRouter.tsx` before changing a screen.
- PAXI styling is defined mainly in `client/src/styles/index.css`: dark/graphite surfaces, gold emphasis, violet secondary actions, IBM Plex Sans, Space Grotesk.
- `recharts` is a dependency, but no Recharts chart components were found in `client/src`.
- No AI provider client, AI Edge Function, or admin AI assistant was found.

## Findings that should be fixed before adding new capabilities

### High priority — admin sessions are not consistently tied to active admin status

`supabase/functions/admin-verify-session/index.ts` selects role information but does not select/check `admin_users.is_active`. Several other custom admin endpoints independently load `admin_sessions` and do not consistently enforce active admin status. A deactivated administrator may retain an unexpired session at some endpoints.

**Recommended fix:** a shared server-side validator must check session expiry, linked admin existence, `is_active=true`, and current role permissions on every privileged request. Deactivation should invalidate all sessions for that admin. Add tests that deactivate an admin while a session still exists and confirm every privileged endpoint rejects it.

### High priority — treasury review permissions are too broad

`supabase/functions/admin-review-withdrawal/index.ts` and `supabase/functions/admin-review-bsc-deposit/index.ts` accept `treasury.manage_pools` as an alternative to `treasury.approve_withdrawals`.

**Recommended fix:** pool management must not authorize withdrawal/deposit reviews. Use operation-specific permissions, including a dedicated deposit approval capability, with server-side tests.

### High priority — team role assignment has no visible hierarchy guard

`supabase/functions/admin-team/index.ts` accepts caller-provided `roleId` in invite and role-update flows. The function checks broad team permissions but does not demonstrate an assignable-role hierarchy or stop a caller from assigning a higher privilege role.

**Recommended fix:** enforce role hierarchy and role allowlisting server-side; prevent self-escalation and assignment above the caller's authority. Only the designated top-level role should grant top-level permissions.

### High priority — social task evidence uses the wrong permission area

`supabase/functions/admin-social-task-evidence/index.ts` checks `settings.view/edit`, whereas task configuration checks `tasks.view/edit` and the Admin Dashboard exposes the Tasks section with `tasks.view`.

**Recommended fix:** make evidence listing require `tasks.view` and evidence review require `tasks.edit`, consistent with the task module.

### Medium priority — logout audit lookup occurs after session deletion

`supabase/functions/admin-logout/index.ts` deletes the session and then attempts to query the same token to obtain the actor for the audit record. That lookup will normally find no row, so the logout event is not reliably logged.

**Recommended fix:** read the admin actor before deletion or use one atomic database function that captures the actor, invalidates the session, and appends the audit event.

### Medium priority — task UI does not match view/edit roles

`TaskManagementSection.tsx` does not use `useAdminStore`/`hasPermission` to gate create/edit/activate/evidence-review controls. The `admin-tasks` backend has `tasks.edit` checks, so the server guard is present for its operations, but the UI gives view-only users controls that will fail. Evidence review has the separate permission mismatch described above.

**Recommended fix:** keep backend authorization as the boundary and add frontend permission-aware read-only states for clarity.

### Medium priority — retired email/password admin login is still offered

`TeamManagementSection.tsx` still offers email/password invitations. `supabase/functions/admin-auth-password/index.ts` explicitly returns HTTP 410; current `admin-auth` uses validated Telegram init data.

**Recommended fix:** remove the misleading email/password mode or implement a complete, supported email auth provisioning/login flow. Do not simply re-enable the retired endpoint.

### Medium priority — local builds can silently target production

`client/src/config/env.ts` has production project defaults when Vite public env values are missing. This can cause a local build to speak to the production backend unexpectedly.

**Recommended fix:** make deployment target explicit; local/staging builds should fail closed or use an explicitly configured non-production project. Retain only public publishable frontend values in the client.

### Medium priority — mining currency display is incomplete

The model and admin config support `points`, `tokens`, and `usdt`. `MiningDashboardPage.tsx` renders only `PTS` for points and `PAXI` for everything else. `getMiningStatistics()` only totals points and tokens.

**Recommended fix:** render a currency-specific label and track USDT as a separate total; never sum unlike currencies.

### Credential hygiene — token-looking strings in a QA report

`qa/PAXI_Launch_Readiness_Review.md` contains two strings matching the Telegram bot token format. The static scan cannot prove whether they are currently valid, but they must be treated as exposed until verified.

**Recommended fix:** redact the values in the file and any Git history. If either string is a real active bot token, revoke/regenerate it through BotFather and update the matching Supabase Edge Function secret using a secure owner-controlled workflow. Do not place the value in an OpenCode prompt or commit.

## BSC acceptance status

The source documents explicitly say the deposit architecture is implemented but not operationally accepted for production deposits. The required gates include authenticated claim/display, historic-hash temporal rejection, controlled receipt/confirmation testing, independent-review testing, rejection-with-zero-credit testing, replay protection, and RPC-provider monitoring. A static source review cannot complete these tests or verify current live secrets.

## Suggested implementation order

1. **Security:** active admin session enforcement, role hierarchy, treasury permissions, task evidence permission, logout audit, email-login mismatch, env safety, token redaction/rotation process.
2. **Task UX:** split the large task management component, add a guided wizard and preview, permission-aware actions, evidence queue, player status filters and cleaner cards. Keep currently supported task types only.
3. **Mining:** correct USDT display and aggregation; build admin/user metrics only from reliable server data.
4. **Visual analytics:** reuse PAXI colors/fonts and existing Recharts dependency if suitable; add mobile layouts and honest empty/loading states.
5. **Telegram/Web3:** wallet connection and signature-based wallet linking, after agreeing whether the feature needs address association, token reads, or transaction signing. Do not alter existing BSC deposit settlement.
6. **Admin AI assistant:** read-only insights and drafts via fixed, permission-checked server tools. No AI-triggered payout, balance credit, task activation, or financial change.
7. **Acceptance:** run project checks and controlled testnet/production-safe tests only with explicit authorization; do not deploy.

## Review limitations

- The archive does not include `.git` metadata, so the branch, uncommitted changes, and commit history could not be inspected.
- The archive does not include installed `node_modules`; tests/build were not run as part of this static review.
- The review did not connect to the user's Supabase project or Telegram bot and did not inspect live secret values, live database state, or deployed function versions.
