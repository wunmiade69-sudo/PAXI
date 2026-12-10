# PAXI staged achievement board — implementation and acceptance checkpoint

## Release boundary

Local implementation only. No SQL applied, functions deployed, secrets changed,
frontend uploaded, commit/push performed, or delivered ZIP replaced for this work.
The December 3 security-only release remains the last completed production release.
Keep the owner-confirmed **2.00 USDT withdrawal minimum** and all existing economics.

## Implemented locally

- `/achievements`: responsive board, all/earned/next filters, saved progress,
  earned/collected/locked/verification/published-preview states, explicit refresh,
  preserved legacy catalogue, and streak/level navigation.
- Dashboard link; active admin dashboard now includes a settings-view-scoped,
  read-only Achievements section with programme rules, artwork, publication
  status and server aggregate counts when available. It cannot grant badges,
  edit counters, publish stages, attach rewards or reveal player identities.
- Task trail: **1 / 10 / 50 / 100** server-confirmed task-period completions.
- PTS explorer: **1,000 / 10,000 / 100,000 / 1,000,000** PTS from successfully
  claimed points-currency timed mining sessions, not balances or live timers.
- Session builder: **1 / 10 / 50 / 100** successfully claimed mining sessions.
- Four original, locally authored SVG badge designs, reused across tracks with
  clear track/threshold/tier labels: Foundation, Momentum, Distinction, Mastery.
- Model image generation was attempted twice and failed with insufficient
  account credits. No model-generated image was produced. SVGs are the fallback;
  do not call them successful image-model output or retry without a user request.
- Account-scoped query keys, owner-filtered progress reads, stale-account action
  guards, explicit error/retry feedback, no automatic reconciliation retries or
  focus/reconnect polling, and no inferred client-side unlocks.
- New `achievement-board` handler: authenticated reconciliation or a narrowly
  scoped `collect_badge` action. Caller identity comes only from verified auth;
  counter/amount/unlock/user-ID parameters are rejected.
- New `admin-achievements` handler: current active admin session and exact
  `settings.view`; only a bounded aggregate overview mode, no mutation mode.
- Both handlers require exact server-only
  `PAXI_STAGE_ACHIEVEMENTS_ENABLED=true`, default off.
- `supabase/repairs/stage_achievements_v1.sql`: **unapplied** guarded installation,
  inactive catalogue seed, reused canonical `user_achievements`, absolute
  historical server totals, per-owner advisory locks, monotonic UPSERTs, frozen
  recognition-only stage definitions, and service-role-only invoker routines.
- Cosmetic collection has a separate owner-row-locked, naturally idempotent
  routine. It does not call the legacy reward, wallet, pool or idempotency engine.
  Collecting never grants money, XP, inventory tokens, NFTs or on-chain assets.
- Final source review found that the legacy generic claim engine can also collect
  a null-reward achievement. The unapplied proposal now includes a sixth invoker
  routine and stage-only `claimed_at` trigger requiring the dedicated collection
  routine's transaction-local routing marker. This blocks legacy-route stage
  collection without replacing the legacy routine or changing non-stage claims.
  Native legacy-call rejection and full transaction rollback still need acceptance.

## Safety and counting semantics

Task records count once per canonical `(user_id, task_id, period_start)` completion.
Recurring task periods count individually. Pending/rejected evidence and browser
link opens do not count. Mining counts only persisted `claimed` sessions with a
claim timestamp and nonnegative earned amount. Only `points` currency contributes
to the PTS track. PAXI and USDT are not added to PTS. Historical retained records
are included when a player explicitly loads/refreshes the board; this is not a
bulk user backfill and does not invent deleted history.

An unlock timestamp is when the board recorded the milestone, not a reconstruction
of its historic qualifying instant. Existing unlocked/collected timestamps and
maximum progress are not reset. No deposits, purchases, wagers, referrals, ads,
urgency loops or competitive rankings are prerequisites for these new badges.

The existing generic achievement notifier may say "ready to claim" when a stage
first crosses from a stored locked row. Here that means **Collect badge**, a
recognition-only action. No shared notification/reward/claim routine was replaced.
New rows inserted already unlocked on historical reconciliation do not invoke the
existing UPDATE-only notification trigger; the board still shows them earned.

## Verification checkpoint

**December 4 migration follow-up:** SQL now also checks a trusted non-client
BYPASSRLS installer, clears arbitrary installer-default EXECUTE/grant-option
contamination on exactly the six new routines, regrants service execution and
rejects inherited browser execution atomically. No global defaults or existing
engine ACLs are rewritten. `MIGRATION_FOLLOWUP_20261204.md` records new attributable
checks; the older r4 source/input hashes below are historical and do not certify
the changed SQL. `tests/achievements/NATIVE_ACCEPTANCE.md` remains **NOT RUN** and
now explicitly requires contaminated-default/inherited-role rejection and rollback.

- Initial focused client run: 2 files / 35 tests passed. Later hook/collection
  changes require the final verification below; do not treat that run as final.
- Initial type check found an unsupported Vitest matcher; corrected to the
  installed version's standard assertions.
- Initial Edge/SQL-source run: 27/28 passed; one VM cross-realm assertion failed,
  not the handler. Assertion normalized; final rerun pending at this checkpoint.
- The following TypeScript run was interrupted by a harness restart and was not
  accepted as a pass.
- Native PostgreSQL 17+ execution, effective ACL/RLS tests, real concurrency and
  real authenticated Telegram/device acceptance remain **NOT RUN / release held**.
  Do not start PostgreSQL under the previously refused PRoot environment.

### Final offline results — December 4

| Check | Result and attributable evidence |
| --- | --- |
| App and Node TypeScript | `achievements-final-r2`: exit 0; unchanged relevant inputs retained, not replayed for SQL/docs-only changes. |
| Full client Vitest | `achievements-final-r2`: **39 files / 320 tests passed**, exit 0. |
| Recursive Node suites | `achievements-final-r4`: **42 files / 604 tests passed**, exit 0; includes the final sixth-routine/legacy-collection guard. |
| Separate AI Vitest | `achievements-final-r4`: **2 files / 22 tests passed**, exit 0; not silently omitted or counted twice. |
| Scoped AI Edge compilation | `achievements-final-r4`: exit 0. |
| Scoped achievement Edge compilation | `node --require ./scripts/offline-network-guard.cjs node_modules/typescript/bin/tsc -p tests/achievements/tsconfig.edge.json`: exit 0; compilation, not native runtime acceptance. |
| Synthetic achievement browser suite | **21/21 cases**, 320/390/1280px, **32 screenshots**; no reported runtime errors, external requests or current source mismatch. Seven representative player/admin screenshots opened and inspected. |
| Separate offline build | Vite and server esbuild exit 0; **70 public artifacts + 1 server artifact**; zero recorded build-time source drift; repository `dist` and both delivered ZIP copies preserved. |

Verification records are in
`/tmp/opencode/paxi-phase-a-20261202T090240Z/verify-logs/`:

```sh
node scripts/verify-phase-a.mjs --only=check,vitest,node --prefix=achievements-final-r2 --owners-settled
node scripts/verify-phase-a.mjs --only=node,ai-vitest,ai-edge --prefix=achievements-final-r4 --owners-settled
```

The r2 command did **not** pass overall: its Node phase stopped at **600 passed /
2 failed** from stale endpoint inventory and old achievement-page fixture
expectations. Only those two tests were reconciled, preserving authorization and
error assertions. Focused corrected files passed **55/55**. Then r3 passed
**603 Node tests** before the final legacy-route guard was added; r4 supersedes
that backend result with **604**, not an additional unique test total. Every r4
phase reports zero input drift and a shared input SHA-256
`573d2f44f5870ca7fd6804b57744cf17dae38e5d103bf0d35f1850b71ef4d67e`.
Retained r2 client/typecheck input SHA-256:
`06d1707ef74f23eb64a1f381cd62c96b677fa990dcc30f936e02176f0f918b03`.

Retain r1's unfinished evidence: TypeScript passed; Vitest was interrupted after
120 seconds with SIGTERM/143 and has no accepted final result. Resume correctly
refused unfinished evidence; a new prefix was used. Initial browser lazy-image
failure is preserved at `/tmp/opencode/paxi-achievements-browser-uU5KbP/failure.json`;
the runner makes images eager **only in its synthetic fixture**.

Browser report:
`/tmp/opencode/paxi-achievements-browser-hVScQ7/report.json`, SHA-256
`3a6ff401780f7f30accf6701eb2f7104ccb530f07bc38d59a5257ee7f227482b`.
Build report:
`/tmp/opencode/paxi-achievements-build-jjbxx_8l/build-report.json`, SHA-256
`7e2fe900487b589bd4a951e6f9227908a779ae8fb01479012ec0dfb56c6f287f`.
Build target was deliberately `.invalid`, not production. The later guard changed
SQL/source tests, not frontend build inputs; final preservation audit distinguishes
those expected changes from application/artifact drift.

The existing delivered ZIP remains **1,993,299 bytes**, SHA-256
`ff40cffb9eca3d72b19a7d55bc008ae32da7652b437f18351ef5f291b025d23e`.
It predates this work and is not a live database backup. The owner's latest order
is migration review/selection and agreed work first, final ZIP next, presentation
slides afterward. See `MIGRATION_REVIEW_20261204.md` for the fresh read-only live
inventory: stage routines are absent; no new SQL was applied.

See `scripts/achievements-browser.mjs` for explicitly synthetic presentation
tests. None of these results establishes native SQL/RLS/ACL/concurrency, live
authenticated player/admin, actual provider or physical Telegram acceptance.

Final preservation evidence is recorded separately as
`verify-logs/achievements-final-audit.json` under the parent work directory. Its
scope compares the 885-file pre-achievement baseline, accepted test input maps,
browser source/runner hashes, all separate build artifacts, retained repository
`dist`, delivered ZIP copies and current documentation. Expected existing-file
changes are the six intended application files, two narrowly reconciled Node
tests and this round's integrated checkpoint. Expected post-build SQL/test/docs
changes are recorded explicitly; they are not frontend build-input changes.

## Research and design rationale

Official sources read on **December 4, 2026**:

- W3C, *Understanding SC 4.1.3 Status Messages*, page updated **October 4, 2026**:
  https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html
  Use programmatic status/error feedback without moving focus; do not make the
  board excessively chatty. Applied to refresh, verification and collection.
- W3C, *Understanding SC 2.5.8 Target Size (Minimum)*, page updated
  **November 16, 2026**:
  https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html
  Minimum criterion is 24 CSS px with exceptions; this board uses at least
  44px-high primary controls as a more comfortable mobile design choice.
- Supabase, *Database functions*, undated living documentation:
  https://supabase.com/docs/guides/database/functions
  Prefer invoker security, pin search paths and revoke default public EXECUTE.
  Applied to every new routine; no broad client grants or RLS replacement.
- Supabase changelog index: https://supabase.com/changelog
  Reviewed current entries, including **April 28, 2026** Data API exposure changes
  and **November 4, 2026** CLI v3 local-default/hosted-change confirmation changes.
  No CLI upgrade, hosted schema change, new public table or new dependency was
  needed. Existing owner-scoped tables remain the read path.

The search integration returned HTTP 402, so research used direct official pages.
An attempted non-existent W3C progress-indicator URL returned 404 and was not used.
No engagement uplift, retention rate, popularity ranking or behavioural outcome
is claimed. Stage thresholds beyond the requested examples are product-design
choices, not empirically validated "optimal" targets. Native user testing and
feedback are still necessary before calling the design fully accessible.

## Next acceptance/release gates

1. Local type checks, client/Node/AI tests, scoped Edge compilation and offline
   responsive browser/build checks are complete as recorded above; retain their
   input hashes and failures. Do not replay unchanged checks for documentation.
2. Obtain an owner-created, isolated stable native PostgreSQL 17+ host and verify
   schema/trigger/ACL compatibility before executing the guarded repair there.
3. Execute threshold, replay, concurrency, cross-owner, RLS/ACL, zero-financial-
   effect, existing-progress preservation and notification acceptance.
4. Deploy only the two matching new handlers in approved staging while disabled;
   publish all 12 canonical rows only after acceptance. Never bulk-deploy.
5. After separate production approval, repeat compatibility/backup checks,
   install unpublished rows/routines, deploy the two disabled matching handlers,
   run controlled acceptance, then separately publish and enable.
6. Confirm actual frontend hosting/build identity/public config before uploading.
   Finish real player/admin and physical Telegram acceptance. Local screenshots
   and a `.invalid` build are not a production release.
7. Rollback/hold first disables the new server flag, preserving catalogue,
   progress and recorded unlocks; the player sees saved records/previews and
   collection is blocked. Do not delete achievement history or reset balances.
