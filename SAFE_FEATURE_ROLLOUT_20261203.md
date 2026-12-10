# PAXI AI, recovery and financial repairs — safe rollout checkpoint

## Outcome and authority

**December 4 source follow-up:** `MIGRATION_FOLLOWUP_20261204.md` supersedes earlier
guild/recovery source-mismatch notes. Exact reviewed live fingerprints/anchors and
explicit pre-DDL recovery-cutover approval are now prepared, along with new-object
default/inherited ACL safeguards and an AI failed-provider cleanup fix. These do
not establish native acceptance or a staged recovery installation. The absent
approved test host, backup/restore evidence and provider/device gates still hold;
no new application/deployment, paid branch or alternate project was used.

Owner requested safe deployment of these three held areas on December 3, 2026.
**No new production deployment, SQL application, role grant, secret change or
financial operation has occurred in this follow-up.** The prior 32-function
security release remains the last completed release; see
`SECURITY_DEPLOYMENT_20261203.md`. General deployment authorization does not
replace SQL/provider/financial acceptance. Preserve the **2.00 USDT withdrawal
minimum**, current fees and all existing balances/ledgers/progress.

## New read-only findings before the server restart

- Primary MCP confirmed `https://adgfjjrcsutmezzlovad.supabase.co` (Paxi season 0).
  The separate `rhwankvrigszdttyydsd` project was not substituted.
- Security, performance and health advisor coverage was complete; known
  findings remain. This is not a clean-health assertion.
- No Supabase development branches existed. `create_branch` for
  `paxi-safe-repairs-20261203` was **refused**, requesting a cost confirmation ID.
  Discovery did not expose the requested `get_cost` or `confirm_cost` tools.
  **No branch was created and no cost was approved.** Do not invent a cost or ID,
  bypass confirmation, or use production as the test environment.
- Catalog inspection again found no `admin_ai_private` schema or
  `streak_recovery_attempts` table.
- `reward_pools.total_allocated` and `total_distributed`, and
  `reward_pool_transactions.amount`, are `numeric(30,8)`.
- Live `trg_reward_pools_guard_update` rejects changes to allocation/distribution
  unless the trusted transaction sets `paxi.allow_pool_update=on`. The captured
  deployed `admin-reward-pools` still uses direct read/add/update and separate
  ledger/audit writes. That direct update is incompatible with the inspected
  guard. **No successful top-up was attempted, and no operational repair is
  claimed.** Disabling the trigger is not a safe fix.
- Ledger `created_by` references **`public.users(id)`**, not `admin_users(id)`;
  `pool_id` references reward pools. Append-only/hash triggers exist. The
  inspected hash trigger uses an unqualified dynamic table lookup, so an empty
  RPC search path cannot be assumed compatible. Preserve/test those triggers
  and hashes instead of suppressing them or rewriting history.

These are pre-restart observations, not a post-restart drift guarantee.
MCP tools briefly disappeared at restart and subsequently returned. Reconfirm
target/source/catalog drift before any later release. Never inspect/log real
admin session tokens to create positive test sessions.

## Work prepared locally

New files:

- `tests/ai-review/native-fixture.sql`: synthetic admin IDs and deliberately
  over-permissive installer defaults, including an inheriting test role.
- `tests/ai-review/run-postgres.py`: starts only its own fresh, socket-only
  native PostgreSQL cluster; clears inherited PostgreSQL connection variables;
  refuses this host's unsafe PRoot startup and optimized Python; retains logs
  and stops only its owned server. It cannot attach a supplied remote database.
- `tests/ai-review/test_native_runner.py`: offline helper/safety regressions,
  **not SQL execution**.

The native runner loads the **exact** AI quota proposal, inserting only its
explicit approval setting inside the synthetic install transaction. It is
intended to test approval/installer-role rejection, atomic installation rollback,
conflicting reinstall rejection, effective and actual client ACL denials,
inherited unexpected defaults, forced/no-policy RLS, service-only RPCs, subject
and lease ownership, release replay/no-refund behavior, four fixed quota limits,
prior-minute reset, seeded prior-UTC-day isolation/retention, expired leases,
transaction/injected-write rollback and eight-connection reservation races.

**Native result here: BLOCKED, exit 1, before directory creation or SQL.** The
existing PRoot prohibition was respected, not retried/bypassed after the restart.
Earlier server restarts do not prove a SQL defect or establish their cause.
Python parsing passed. Initial helper test run: 6 passed / 1 failed because its
approval-line count also counted a comment in the proposal; the test now counts
exact standalone lines. Final changed-input helper run: **8/8 passed, exit 0**,
including refusal of optimized Python before initialization. Evidence:
`../verify-logs/safe-feature-rollout-20261203/ai-runner-helpers-final.json`.
Repository `git diff --check` and an explicit whitespace scan of all six owned
tracked/untracked files passed. Do not count helper passes as native database
acceptance. Existing application/security suites were not replayed because no
application, handler or repair SQL was changed.

On an approved stable **native Linux / PostgreSQL 17+** host, with the binaries
already installed and an existing writable private temporary parent:

```sh
python3 -m unittest discover -s tests/ai-review -p 'test_native_runner.py' -v
PAXI_PG_BIN=/usr/lib/postgresql/17/bin PAXI_PG_TMPDIR=/tmp/opencode python3 -u tests/ai-review/run-postgres.py
PAXI_PG_BIN=/usr/lib/postgresql/17/bin PAXI_PG_TMPDIR=/tmp/opencode python3 -u tests/streak-recovery/run-postgres.py
```

Do not run the native commands again under PRoot. Both suites use new synthetic
clusters, not a hosted branch or production. A native fixture pass still does
not prove live role membership/schema compatibility, real provider behavior,
real wall-clock rollover or authenticated device operation.

## Isolated staging prerequisite

Create an isolated staging branch through the **confirmed project's Supabase
Dashboard**, after reviewing/approving its displayed costs. Leave **Include
production data off**. Do not connect GitHub auto-deployment, push this checkout,
merge a branch, or bulk-deploy migrations as a workaround. Branch schemas are
rebuilt from migration history, not guaranteed to mirror all live catalog drift;
compare actual definitions, ACLs, triggers, extensions and enum types again.
Audit copied jobs/webhooks/functions before running tests so staging cannot
send real messages, payouts or callbacks. Use separate provider test secrets
and synthetic/designated accounts; never copy real balances or session tokens.

Relevant documentation accessed December 3, 2026:
[Supabase branching](https://supabase.com/docs/guides/deployment/branching).
It documents branch isolation, data-less defaults, copied settings/functions,
migration-derived schemas and automatic production deployment on merge.

## Three independent release tracks

### 1. AI — quota first, provider off until accepted

1. Complete native quota tests and review actual staging/live effective ACLs,
   RLS, role memberships, UTC boundary behavior and failure/rollback handling.
2. Apply only the reviewed quota migration with explicit install approval,
   inspect created objects/grants, then deploy its matching handler **disabled**.
3. Grant only the separately approved dedicated AI view/ask permissions to
   designated eligible admin roles. Prove active/inactive/expired and
   view-only/non-AI-role denials plus an authenticated positive operation.
4. Owner provisions the provider key privately in Edge secrets and independently
   verifies billing-disabled/free-tier/audience/region acknowledgments. No paid
   fallback, account data, free text or operational tools may be added.
5. Verify a controlled fixed public-help request, quota use and sanitized output
   before explicit activation. See `AI_OWNER_SETUP.md` for exact secret names.

### 2. Recovery — coordinated SQL/router/provider/check-in release

1. Complete native recovery/ACL/concurrency/check-in tests and deployed-definition
   compatibility checks. Confirm fixed **3 distinct provider-qualified rewarded
   shows / maximum 4 successful recoveries per UTC calendar month**. This is not
   proof of full-duration video watching. Retain historical restore/audit rows.
2. Review/accept the seven-day eligibility and expiry rules and manual-bypass
   retirement. Do not leave a second bypass after enabling the replacement, or
   retire the old operation before the replacement is accepted.
3. SQL/router first; verify ordinary paid-ad settlement is unchanged. Deploy the
   matching callback handler only after its router exists, even when recovery
   is disabled: there is intentionally no fallback on missing router/errors.
4. Configure private provider test postbacks and validate real `ymid`, zone,
   placement, valued/non-valued/retry/cancel/expiry cases; SDK success is not
   evidence. Verify no auto-next-ad/loop and no recovery monetary/XP credit.
5. Complete authenticated/Telegram acceptance and then explicitly enable the
   coordinated replacement/retirement. See `STREAK_RECOVERY_SECURITY.md`.

### 3. Financial repairs — pool top-up is the first bounded candidate

**Atomic top-up RPC/client changes are not yet implemented or accepted.** Next:

1. Design a service-only transaction that rechecks active session/current pool
   edit permission, locks the pool, and atomically updates allocation plus one
   append-only ledger entry and one audit record through existing guards.
2. Bind a persistent request UUID to admin, pool, currency and exact amount.
   Exact retries must return the original outcome; conflicting payload reuse
   must fail. Keep numeric precision server-side; never add balances in JS.
3. Resolve `created_by` to the verified **public user** identity. Preserve
   distribution/remaining-funds semantics, trigger/hash/search-path behavior,
   and all currency/economic rules. Do not treat allocation as an on-chain
   transfer or treasury deposit.
4. Prove independent-session increments, same-request replay, different-payload
   rejection, authorization/deactivation, precision/overflow checks, and full
   rollback when ledger or audit insertion fails. Validate ledger-chain
   behavior with other writers; do not claim system-wide hash serialization
   from a pool-only lock.
5. Coordinate handler and production-client request-ID compatibility, compare
   captured live business logic, then release only this tested slice. Never
   deploy the broader local handler over newer live logic by accident.

Mining-start races, owner-bound idempotency across other operations, conversion
concurrency and guild policies need **separate** repairs/test scopes; a pool
fix must not be presented as resolving them. For each financial rollout capture
pre/post definitions and manifests, canary the matched handler, verify authorized
positive and denial paths, monitor sanitized logs, and prepare a scoped rollback.
Do not delete ledger/audit history or blindly revert to unsafe writers on failure.

## Immediate unblock

The next prerequisite is an owner-created **isolated staging environment** with
its cost reviewed, plus a stable native test host. Connect staging separately
without repointing or overwriting the existing production/secondary MCP setup.
Keep provider keys out of chat. The delivered Downloads ZIP predates these new
test/checkpoint files and has not been silently replaced.
