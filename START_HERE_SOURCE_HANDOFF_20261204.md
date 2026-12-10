# PAXI complete source handoff — December 4, 2026

**PAXI is a product of Adegoke Technologies Limited.**

## What this package is

This ZIP contains the current working source, including uncommitted player/admin
improvements, original achievement SVG artwork, Supabase functions, historical
migrations, five prepared repair proposals, tests, lockfile and handoff documents.
It is a **source handoff**, not an installed database, deployed frontend, database
backup or production-readiness certificate. Current work is based on branch
`phase-a`, HEAD `7a4c7352cc7f4e26d087d34f63b6b38195772f7c`; the ZIP includes
working-copy changes, not just committed HEAD.

The new December 4 ZIP is separate from the delivered December 3 ZIP. Earlier
archives must not be silently replaced. No production deployment or migration was
performed to create this handoff.

Read this file before older setup/readiness documents. Some legacy files, notably
`README_FINAL.md`, contain obsolete launch-ready claims, blanket `db push`/function
deployment instructions and retired password-admin setup advice. **Do not use those
instructions for the current production project.** Keep them as historical context;
the current security/deployment boundaries below take precedence.

## Included and intentionally excluded

- Included: current client/server/shared source, public assets, dependency manifest
  and lockfile, Supabase source/config/historical migrations/repair proposals,
  offline/native test fixtures and project documentation. `.env.example` is a
  blank public-configuration template, not real credentials.
- Excluded: `.git`, installed dependencies, generated `dist`/build output, local
  environment/credential files, caches, logs, private runtime configuration and
  database data. Do not restore a deleted tracked file from HEAD merely to pack it.
- The included file manifest records individual SHA-256 hashes. A separate ZIP
  checksum identifies the archive; neither is evidence of live SQL/provider tests.
- Detailed verification logs remain in the original environment outside the
  worktree at `../verify-logs/migration-followup-20261204/`. Only selected sanitized
  evidence is copied under `HANDOFF_EVIDENCE/`; native tests remain NOT RUN.

## Current state

Confirmed production project: **Paxi season 0 / `adgfjjrcsutmezzlovad`**.
Never substitute `rhwankvrigszdttyydsd`. The last completed deployment from this
task is the earlier **32 existing security-only Edge Functions**, documented in
`SECURITY_DEPLOYMENT_20261203.md`. New achievement, AI, recovery and external-task
proposals are **unapplied/default off**, not part of that completed release.

Owner selected **achievements first** with existing isolated staging. The staging
project/environment was not identified. Production application therefore remains
held; repeated deployment requests did not create native acceptance or a verified
backup/restore point.

Preserve balances, ledger history, pools, progress, credentials and current fees.
The confirmed withdrawal minimum is **2.00 USDT**. No economics change is authorized
by this archive. Browser actions/timers/SDK promises never prove rewards, mining
claims, task completion, streak restoration or on-chain settlement.

## Latest completed verification

| Check | Result |
| --- | --- |
| Application and Node TypeScript | Exit 0 |
| Recursive Node tests | **43 files / 613 passed**, no failures/cancellations/skips |
| Separate AI client tests | **2 files / 22 passed** |
| Scoped AI and achievement Edge TypeScript | Exit 0 |
| AI native-runner offline helper tests | **8 passed**; no database startup |
| Recovery Python AST and both exact fixture baselines | PASS; no SQL executed |
| Follow-up preservation audit | PASS; 906 baseline files, 887 unchanged, 19 intended modifications, 5 additions, no missing/unexpected files |

These checks passed before this handoff was added; the ZIP's manifest separately
verifies packaged bytes. No source tests are rerun just to package documentation.
Earlier full client tests (**320 passed**), synthetic Chromium (**21 cases / 32
screenshots**) and the 71-artifact build remain historical evidence. They do not
establish live authenticated/provider/device operation. Interrupted/failed earlier
attempts remain disclosed in the detailed reports.

## What remains — ordered release work

1. **Identify and approve isolated staging.** Supply an existing approved native
   PostgreSQL 17+ or staging project through a secure connection workflow. No
   production testing, credential copying, secondary-project substitution or
   unapproved paid branch creation. Do not retry refused PostgreSQL startup under
   this PRoot host.
2. **Accept the achievement migration first.** Run
   `tests/achievements/NATIVE_ACCEPTANCE.md` against canonical schema/real triggers,
   including thresholds, effective/default/inherited ACLs, RLS, legacy-claim denial,
   complete idempotency rollback and concurrency. Review fresh production metadata,
   maintenance locks and a verified backup/restore point before selective apply.
   Start with 12 inactive catalogue rows and both handlers disabled. Publication
   and `PAXI_STAGE_ACHIEVEMENTS_ENABLED=true` require separate acceptance.
3. **Accept other proposals separately; do not bulk-apply `supabase/repairs/`.**
   - External manual-review tasks: native provider CHECK/rollback plus private evidence,
     independent review, claim and permissions acceptance for X, Reddit, Telegram bot,
     website, LinkedIn, Facebook, TikTok and YouTube. Keep
     `PAXI_EXTERNAL_TASK_REVIEW_ENABLED` off until accepted; opening destinations is
     not completion evidence.
   - Guild: both exact body baselines, real RLS/moderation/ACLs, VIP settlement,
     rollback/replay/concurrency; no redesign of ordinary-War economic policies.
   - AI: native quota/UTC/concurrency/ACL/rollback, dedicated `ai_assistant.view/ask`
     assignment, private provider key, verified billing/audience/region eligibility
     and real provider/output acceptance. Fixed public help/generic templates only;
     no private context/free text/tools/mutations/retries/paid fallback. Default off.
   - Recovery: both local/live native baselines, exactly three provider-qualified
     shows, four successful recoveries per UTC month, replay/race/rollback and real
     Monetag/device acceptance. Installation **immediately retires manual restore**;
     explicit coordinated-cutover approval is required. Accept/install the router
     before deploying matching `monetag-postback`, even with recovery disabled.
     No paid-settlement fallback on router failure and no automatic ad sequence.
4. **Do not replay historical migrations.** VIP ambiguity repair is already applied.
   Timestamp/name differences are not proof of missing SQL. Never blindly replay
   reward-restoration seeds, old balance resets, blanket push/include-all/history
   repair, or an older bootstrap definition over the live version.
5. **Resolve remaining financial/backend findings with separate scoped repairs.**
   Atomic/idempotent pool top-up, mining-start races, owner-bound legacy idempotency,
   conversion concurrency, guild funding/season policy, mixed-currency Lucky Draw
   totals, advisor findings and historical `paxi-alerts` 503s remain open. No UI fix
   or new badge routine is a remedy for those accounting issues.
6. **Complete live acceptance and hosting setup.** Confirm production frontend
   hosting/upload destination, explicit public configuration and build identity.
   Use designated player/admin accounts for real authorization/account-isolation
   checks; test physical Telegram, Monetag callbacks/qualification and all-format
   autoplay teardown/no-loop behavior. Resolve Telegram crypto/digital-goods/Ads/
   prize/incentivized-task compatibility before promotion. Current synthetic `dist`
   is excluded and is not a production upload package.
7. **Final release and presentation.** Selectively deploy accepted slices with
   preserved JWT settings, fresh source/catalogue checks, postconditions/monitoring
   and tested rollback/hold procedures. Create a new release archive reflecting
   actual deployments afterward, then prepare the requested presentation slides.

## Primary handoff documents

- `MIGRATION_FOLLOWUP_20261204.md`: exact fixes, final results, five-proposal status
  and release sequence; `MIGRATION_REVIEW_20261204.md`: historical reconciliation.
- `CURRENT_REPAIR_STATUS.md`: integrated checkpoint and retained evidence history.
- `ACHIEVEMENT_BOARD_HANDOFF_20261204.md` and
  `tests/achievements/NATIVE_ACCEPTANCE.md`: selected first migration.
- `AI_OWNER_SETUP.md`, `AI_FEATURE_REVIEW.md`, `STREAK_RECOVERY_SECURITY.md` and
  `SAFE_FEATURE_ROLLOUT_20261203.md`: sensitive release gates.
- `SECURITY_DEPLOYMENT_20261203.md`: what was actually deployed previously.

Install dependencies from `pnpm-lock.yaml` using the project's compatible toolchain
and frozen-lockfile mode. Configure only public frontend values from `.env.example`
for an owner-approved non-production environment first. Never put service-role,
bot, provider or wallet secrets in `VITE_` variables or source. Do not run SQL or
deployment commands simply because this archive contains their source files.
