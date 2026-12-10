# PAXI selective security deployment — December 3, 2026

## Outcome

**32 existing Edge Functions deployed and source-verified** to **Paxi season 0**, `https://adgfjjrcsutmezzlovad.supabase.co`. Final source snapshot: **2026-12-03 19:16:56 UTC**. The owner requested review, comparison with the newer deployment, and safe deployment of necessary changes. This is an admin-security release, **not** acceptance or deployment of the entire local upgrade.

No frontend upload, SQL/migration/ACL application, secret change, role grant, provider request, balance adjustment, pool funding, withdrawal or deposit review was performed. No commit or push was made. Preserve the owner-confirmed **2.00 USDT withdrawal minimum**, existing fees and other economics; withdrawal configuration was not changed.

## Comparison and selected scope

Scoped access was restored to the confirmed project; `rhwankvrigszdttyydsd` was not used. Inspection covered 116 public RLS-enabled tables, 66 deployed functions, all three advisor categories, migration catalogue, relevant schema/foreign keys/role maps, logs, and 125 function definitions with execution privileges. No admin-table client policies or client-role RLS bypass were found. Task-role migration `20261201040959` and earlier caller-bound, anon-revoked VIP repair `20261202151921` were confirmed live.

The release adds current active-admin/expiry/account/role checks and permission resolution, narrower financial-review authorization (pool management alone no longer authorizes review), task-domain evidence permissions, team assignment/lifecycle protections, post-issuance session validation and actor-before-delete logout auditing. Existing explicit `treasury.approve_withdrawals` remains the financial-review contract; no new deposit-specific permission or role grant was introduced.

- **26 functions:** prepared local security entrypoints.
- **Six functions:** captured live entrypoint plus session-validator substitution only: `admin-airdrop`, `admin-tasks`, `admin-reward-pools`, `admin-vip-tiers`, `admin-legacy-config`, `admin-points-conversion`. This preserves newer deployed task-save/RPC logic and excludes unrelated local business-rule proposals.
- Every upload preserves its existing JWT setting, CORS dependency, service client and Telegram validator where present. Existing wildcard CORS was not represented as fixed.
- Each selected function increased by exactly one version. All **34 other functions** retained their ID, version and JWT setting; total remains **66**, with no unexpected new function. Full source equality was additionally checked for the five captured held endpoints.

## Verification actually performed

| Check | Result / boundary |
| --- | --- |
| Guarded recursive offline Node suite | **533/533 passed**; earlier unguarded fixture failure retained |
| Isolated staged security suite | **116/116 passed**, including inactive/expired/missing-account/role denials, lifecycle and authorization cases using offline doubles |
| Canary | `admin-verify-session` **v19 → v20**; four source files equal staged payload; missing/fake/method/preflight checked |
| Exact published bundles | **32/32 ACTIVE**, versions +1, every published file SHA-256 and original JWT flags match manifest |
| Live denial/HTTP checks | **126 release probes**, plus four canary probes; all 30 fake-token session consumers return **401 / invalid_session**; 32 method checks return 405 and 32 preflights return 200 |
| Missing-field reconciliation | Generic probe initially flagged two 401s because it expected 400 everywhere. Captured pre-release source confirms dashboard `missing_session` and referrals `invalid_session` already use 401; the other 30 return 400. No handler changed to satisfy the checker. |
| Release logs | **131 function-edge events**, **no 5xx rows** in bounded **19:08:00–19:17:11 UTC** query; short window/possible ingestion delay, not long-term health guarantee |
| Post-release advisors | Security/performance/health coverage **complete**; findings remain, not a clean bill of health |

Fake-token logout was deliberately not invoked because that path issues a delete; logout received missing-field/method/preflight checks only. Login received the same safe checks, not real Telegram authentication. No real admin account was deactivated, role changed or session obtained. Native Deno checks and native SQL fixtures were not run. Fake-token denial alone cannot establish positive admin operation or rule out all database errors; authenticated positive and device/provider acceptance remain outstanding.

## Held changes and unresolved risks

- **Frontend:** spin reveal/countdowns/no-repeat rewarded ads/task/pool guidance and account-isolation improvements remain local. `dist` is a synthetic-backend verification package, **not** a production upload. Hosting destination and production public configuration remain unconfirmed.
- **AI:** handler and quota SQL remain undeployed/unapplied; no AI tables found live. Native ACL/RLS/quota/concurrency/UTC/rollback acceptance, dedicated permissions, private provider key, eligibility acknowledgments and live provider verification remain required. No private operational context, free text, tools, mutations or paid fallback is approved.
- **Recovery:** no recovery tables found live; provider/native acceptance is missing. `admin-streak-restore` remains **v1**, unchanged, along with its active-admin-checking RPC. Legacy manual restoration does **not** meet the requested three-distinct-provider-view/four-successful-recoveries-per-UTC-month policy. Retirement without an accepted replacement was withheld; this remains an explicit policy gap, not a delivered recovery feature.
- `monetag-postback` **v19**, `telegram-webhook` **v16**, retired `admin-action`/`admin-auth-password` **v20** remain unchanged.
- Pool top-up is still separate balance/ledger/audit writes; session checks and UI locks do not make it atomic. Mining-start races, owner-bound idempotency, conversion-create concurrency, guild funding/membership policy and mixed-currency Lucky Draw aggregation remain open.
- Two pre-existing `paxi-alerts` **503s** appeared in the earlier 24-hour review; that function was not changed or diagnosed by this release.
- Remaining advisor groups include 21 anon-executable and 49 authenticated-executable definer findings, 15 mutable search paths, disabled leaked-password protection, public `pg_trgm`, two RLS-initplan findings and indexing findings. These require object-specific review: client-required helpers and trigger-returning routines must not be blindly revoked. References: [definer checks](https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable), [search paths](https://supabase.com/docs/guides/database/database-linter?lint=0011_function_search_path_mutable), [password protection](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection).

## Exact release evidence and rollback

Evidence root: `/tmp/opencode/paxi-phase-a-20261202T090240Z/verify-logs/live-deploy-review-20261203/`.

- `before/<slug>/bundle.json`: original files, metadata and JWT setting; `local.diff` records comparison.
- `payloads.json`: exact 32 uploads. **Do not deploy every file in `stage/`**; it contains extra local files for the offline harness.
- `release-manifest.json` / `deployed-manifest.json`: per-file SHA-256, payload hash, variants, before/after versions and published bundle hash.
- `functions-after.json`, `after/<slug>/bundle.json`: retrieved published source; `health-after.json`: full advisor/log results.
- `canary-result.json`, `negative-probes-summary.json`: canary and transcript-derived HTTP summary, not a raw probe archive.
- `node-tests-guarded.log`, `stage-security-tests.log`: passing test output; failed earlier output preserved.

Rollback is **prepared, not executed**. If a regression is confirmed, pause and obtain explicit approval for the affected scope: reverting restores known security weaknesses. Confirm target/current source/version have not drifted; reconstruct that function's upload from `before/<slug>/bundle.json`, preserving every file and original JWT flag (derive entrypoint from captured files, not obsolete temporary absolute path). Redeploy only the approved bundle, retrieve/compare every file and rerun safe denial/method/CORS checks. Redeploy creates a new version, not a version-number reset. No database rollback is needed because no SQL was applied. Never blanket-deploy the checkout or synthetic `dist` as rollback.
