# PAXI Pay — bounded Phase A handover

> **Historical Phase A snapshot, superseded by `CURRENT_REPAIR_STATUS.md`.**
> The installation, test, live-access and migration restrictions/results below
> describe the initial delivery, not the current integrated repair. In particular,
> dependencies were subsequently installed with approval, the real toolchain
> passed, and one specifically approved VIP function repair was applied live.
> Do not use this historical snapshot as the current deployment or acceptance record.

**Date:** 2026-12-02

**Status:** implemented in an isolated local copy; mock regressions pass. **Not production-accepted or deployed.**

## Scope and safety

This delivery covers the approved **Phase A only**, not every item in the broader Phase 1 implementation brief: a protected baseline/backup, explicit public environment configuration, removal of raw diagnostic collection, corrected typecheck coverage, shared active-admin session validation, account/session lifecycle handling, and logout audit attribution.

- Working copy: `/tmp/opencode/paxi-phase-a-20261202T090240Z/work`, branch `phase-a`.
- Sanitized baseline commit: `7a4c7352cc7f4e26d087d34f63b6b38195772f7c`. Implementation changes are intentionally **uncommitted** for review. No Git remote is configured; nothing was pushed.
- Original source: `/data/data/com.termux/files/home/paxi-review`. All **752 files** still match the original aggregate SHA-256: `dbbb869fa39d42bd9ca20301436b2c409cb8bb042f95fb68d65a6c1091b62216`. The original still has no Git metadata.
- Protected sanitized backup: `/tmp/opencode/paxi-phase-a-20261202T090240Z/sanitized-source-backup.tar.gz`.
- Backup manifest: `/tmp/opencode/paxi-phase-a-20261202T090240Z/backup-manifest.json`. The archive hash and all **736** members were reverified. The manifest records **16** exclusions and two redactions made **before** backup/baseline creation. Directories are private (`0700`); backup and manifest are `0600`.
- No dependency installation, live project access, SQL execution, migrations, secret changes, deployment, transactions, financial approvals, payouts, settlements, or balance changes occurred. Documentation fetches and isolated mocks are not live application verification.

## What changed

### Admin sessions and lifecycle

- `supabase/functions/_shared/adminSession.ts` is the shared authorization-state resolver. It validates token input, requires a current linked account with `is_active === true`, checks exclusive expiry and account identity, requires a current role, and validates boolean permission maps. Missing records, malformed authorization data, and database errors fail closed. Null permissions grant no actions. Selected fields and returned data exclude bearer tokens, IP addresses, and user agents.
- All **31** existing session-consuming handlers below now use this resolver. `admin-auth` also revalidates after inserting a session and attempts to delete a rejected new session without returning its token. Login diagnostics no longer print raw database errors. Existing operation-specific permission rules are preserved; they are **not all corrected by Phase A**.
- `supabase/functions/_shared/adminSessionLifecycle.ts` disables an account before deleting its sessions, clears stale sessions before reactivation, validates the returned account update, and reports errors without undoing deactivation. `admin-team` preserves the existing permission/self-deactivation checks, including UUID letter-case variants.
- `admin-logout` captures actor/session IDs through DELETE-returning instead of querying an already-deleted token. Repeated logout is harmless. The response adds `auditLogged`; failed audit insertion leaves the session revoked and returns `auditLogged: false`. Audit delivery is **not atomic** with deletion.
- `admin-dashboard-summary` uses the existing shared Supabase client factory instead of a duplicate factory.

**Concurrency limit:** account updates, session revocation, and audit writes remain separate database statements. Validation blocks subsequent requests while the account is inactive, but does not cancel already-authorized requests or serialize concurrent login/deactivation/reactivation. Full transactional guarantees require separately approved database work.

### Explicit environment and diagnostic handling

- `client/src/config/publicEnv.ts` supplies pure, shared validation. `client/src/config/env.ts` no longer contains production fallbacks.
- `client/src/main.tsx` validates configuration before dynamically loading application providers/backend clients. Configuration failures render field-only, text-only setup guidance.
- `vite.config.ts` validates explicit targets before normal dev/build startup and prints only the environment and validated host. The no-backend exception requires both Vitest's test mode and its test-process marker; choosing `--mode test` alone does not bypass validation.
- Removed `client/public/__manus__/debug-collector.js`, the raw Vite log-writing collector/endpoint, and Manus runtime injection. React, Tailwind, JSX-location tooling, and the storage proxy remain. The now-unused runtime dependency is still declared to avoid dependency/lockfile churn.
- `.gitignore` additionally excludes environment variants, `.manus-logs/`, and `.mcp-*.json`; `.env.example` remains trackable.

Required browser values, supplied explicitly through owner-approved build/dev configuration:

| Variable | Requirement |
| --- | --- |
| `VITE_APP_ENV` | `development`, `staging`, or `production`; production is rejected on the normal dev server |
| `VITE_SUPABASE_URL` | HTTPS backend origin, or HTTP loopback for local development |
| `VITE_SUPABASE_ANON_KEY` | Public `sb_publishable_*` key or compatible legacy JWT declaring `role: anon`; never a privileged key |
| `VITE_API_BASE_URL` | Same origin as Supabase, exactly `/functions/v1` (optional terminal slash is normalized) |
| `VITE_TELEGRAM_BOT_USERNAME` | Public bot username, without `@` |

`.env.example` is intentionally incomplete, local-only, and contains no usable key. Missing values now block startup/build instead of silently targeting production. Development/staging reject the known production hostname, including case and terminal-dot variants. **Unknown/custom production domains still require owner classification.** Key checking validates public-key shape/claims, not authenticity, project ownership, connectivity, or deployed gateway compatibility. Never put any server secret in any `VITE_*` variable.

No new server secrets are required. Existing Edge configuration remains server-only: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `TELEGRAM_BOT_TOKEN`, and optional `TELEGRAM_INITDATA_MAX_AGE_SECONDS`. The unchanged optional storage proxy retains its existing server configuration.

### Typecheck and regression tooling

- `package.json`: `check` explicitly checks `tsconfig.app.json` and `tsconfig.node.json`; added `test:phase-a`.
- `tsconfig.app.json`: includes the real `client/src` tree and corrects aliases; `@assets/*` mirrors Vite's `attached_assets/*` target. Existing strictness is retained.
- `tsconfig.node.json`: additionally includes `server` and `shared`. This improves coverage; it does **not** establish that existing application code is type-clean.
- New dependency-free tests: `tests/phase-a/admin-session.test.mjs`, `admin-endpoints.test.mjs`, `admin-lifecycle.test.mjs`, `public-env.test.mjs`, `tooling.test.mjs`, and `helpers.mjs` (all under `tests/phase-a/`).

## Verification actually performed

Verified using Node **v22.23.5**:

```sh
node --experimental-strip-types --experimental-vm-modules --test tests/phase-a/*.test.mjs
```

Final suite: **82 tests passed, 0 failed**. A final run also used `--test-reporter=spec` for concise output. The Node TypeScript-stripping/VM warnings are expected experimental-runtime warnings.

Coverage includes:

- Six denial states across each of 31 handlers (**186 mocked requests**): inactive, expired, missing account, missing role, missing session, and database error. These assert HTTP 401 and no downstream privileged table access, mutation, or RPC.
- Current permissions, strict expiry, malformed input/data, permission changes without cached authority, and centralized handler inventory.
- Deactivation/reactivation ordering, target validation, update/revocation failures and exceptions, self-deactivation, login revalidation/cleanup, and a valid login returning fresh permissions.
- Logout actor/session attribution, duplicate logout, deletion failure, and audit failure/exception after successful deletion.
- Public environment rejection/normalization, non-production target protection, privileged-key rejection, field-only diagnostics, Vite preflight, collector removal, and typecheck configuration coverage.

The query doubles implement no network; Edge VM `fetch` and unexpected RPC calls throw. These tests execute real helper/handler code against mocks, **not** Supabase/PostgREST, Telegram authentication, Deno, or a browser/device. Type stripping is **not a TypeScript typecheck**.

Additional checks: `git diff --check` passed; source and local Git-history secret-format scans found no non-fixture candidates. One explicitly synthetic negative-test key string is isolated in `public-env.test.mjs`. Scans are heuristic, not proof that all secrets are absent. Dependency declarations, package-manager configuration, `pnpm-lock.yaml`, all SQL/migrations, and existing financial/task/mining implementation beyond the admin validation replacement remain unchanged. No migration was created or applied.

**Not run:** `pnpm check`, existing Vitest suite (`pnpm test`), or `pnpm build`: `node_modules`, TypeScript, Vitest, and Vite are absent, and installation was not authorized. Deno checks, database queries/ACL verification, authenticated endpoint acceptance, browser/device testing, production checks, and financial acceptance were not performed.

## Exact handler inventory

Each entry is `supabase/functions/<name>/index.ts`:

```text
admin-airdrop                 admin-audit-logs          admin-boosters
admin-dashboard-summary       admin-events              admin-guild-vip-campaigns
admin-items                   admin-jackpot             admin-legacy-config
admin-list-bsc-deposits        admin-list-withdrawals    admin-lucky-draw
admin-marketplace-pricing      admin-mining-config       admin-points-conversion
admin-referrals               admin-review-bsc-deposit  admin-review-withdrawal
admin-reward-pools            admin-secret-codes        admin-social-task-evidence
admin-spin-rewards            admin-streak-restore      admin-tasks
admin-team                    admin-treasury            admin-users
admin-verify-session          admin-vip-tiers           flag-suspicious-activity
send-admin-broadcast
```

Additional changed handlers: `supabase/functions/admin-auth/index.ts` and `supabase/functions/admin-logout/index.ts`. All other changed/new/deleted paths are explicitly named above; this document is also new. The QA token redaction is already in the sanitized baseline, so it does **not** appear as a Phase A diff.

## Required acceptance and separate approvals

Before release, obtain separate approval for dependency installation and controlled non-production acceptance, then:

1. Run `pnpm check`, `pnpm test`, and `pnpm build` with explicit non-production configuration. Resolve/report actual failures without weakening checks. Run Deno/Edge validation with the project's real runtime.
2. Verify the shared PostgREST relationship query and DELETE/UPDATE-returning behavior against the intended schema and effective ACLs. Confirm stored permissions match the boolean-map contract. No schema change is included here.
3. With designated test admins, verify a valid session, deactivate a different admin with an existing session, confirm session deletion and rejection across the handler inventory, reactivate, and require a fresh login. Verify operation-specific role behavior separately.
4. Verify logout actor/session IDs in the audit record, harmless repeat logout, and failure behavior in a controlled fault-injection environment. Do not mistake separate writes for transactional audit delivery.
5. Check ordinary browser and Telegram Android/iOS/Desktop startup, invalid-configuration guidance, and absence of collector requests/files. Inspect network metadata without recording credentials or init data.
6. Complete the separately authorized existing financial acceptance gates before enabling financial use. This delivery neither executes those flows nor changes their acceptance status.

**Credential owner action:** the original QA report still contains two token-shaped values because the original is untouched. If either was real, verify/revoke/regenerate it securely with BotFather and update the corresponding server secret through the normal owner-controlled workflow. Do not paste values into chat or Git. No rotation occurred. Earlier Git history could not be audited because the original archive has none.

**Deferred security/product work:** role hierarchy/assignability; dedicated treasury/deposit review permissions (including the existing pool-management alternative); task evidence permissions and view/edit UX; retired email-invite UX; owner-bound idempotency; concurrent mining starts; identity-domain RLS and helper ACL review; and withdrawal enum/search-path regressions. These require later approved work, not implicit continuation. Withdrawal fee semantics remain unresolved (documented 10% versus the latest local SQL's `0.150 / 100`, i.e. 0.15%); no economic value was changed. Mining display, wallet-linking scope, AI provider/privacy/cost, and broader UX remain deferred.

## Rollback

There is no live deployment/database change to roll back. Preserve the uncommitted diff **and new files** before any local rollback. To inspect the original sanitized baseline, use the protected archive or baseline commit in a separate private directory; do not overwrite this working copy or the untouched original. The baseline intentionally retains the pre-fix security defects and must not be deployed as a security fix. A future deployed rollback requires its own review/authorization; do not restore revoked sessions, re-enable accounts, or alter financial records as a source rollback shortcut.
