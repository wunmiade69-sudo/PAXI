# PAXI selected interactive upgrades — December 4, 2026

**PAXI is a product of Adegoke Technologies Limited.**

## Scope and release boundary

The owner selected the **recommended three**, not all seven suggested features:
personalized next actions, dismissible/replayable onboarding and a task status
timeline. These changes are local/uncommitted on `phase-a`, based on HEAD
`7a4c7352cc7f4e26d087d34f63b6b38195772f7c`. They join the coordinated release
candidate; they do not establish readiness to deploy the other pending proposals.
No production deployment, SQL, provider call, permission/secret change or financial
operation is part of this implementation.

Existing balances, ledger/progress rows, pools, task IDs, fees and the **2.00 USDT
withdrawal minimum** are untouched. There are no new rewards, automatic claims,
ad sequences, notification subscriptions or guild/chat changes.

## UI/data decisions

- Retain ink `#0f0d1b`, surface `#17142a`, paper `#f5f3fa`, mist `#9c97b8`, gold
  `#f2b84b` and violet `#8b7cf6`; existing IBM Plex Sans body and restrained Space
  Grotesk headings. No dependency or global-style change.
- Dashboard: left-aligned inline guide followed by a compact list of up to three
  next actions, not another reward-game hero. Guidance stays optional; there is
  no modal overlay, automatic scrolling tour, countdown-to-entitlement or motion.
- Profile: the same guide starts collapsed with **Replay tutorial**.
- Tasks: native expandable status journeys on existing cards, with an explicitly
  labelled refresh control. Deep links select the right frequency and highlight/
  open the named task. Browser Back/Forward retains URL-based tab selection.
- New guide and refresh controls have 44px minimum targets. Use existing keyboard
  focus rules, native buttons/links/details, semantic ordered lists and restrained
  status announcements. Feedback renders as escaped text, never HTML.

## Implemented contracts

### Your next move

`client/src/features/dashboard/components/NextMoves.tsx` uses owner-keyed task
queries for daily/weekly/community and the existing **read-only**
`getAchievements(ownerId)` catalogue/progress reader. It never calls
`getAchievementBoard()` or reconciles/unlocks anything on dashboard mount.

`nextMoves.ts` selects one useful task, then a recorded uncollected achievement,
then a recorded active mining session or neutral check-in/wallet navigation,
capped at three. Claimed and wrong-owner progress are excluded. Completed-task
copy still requires server claim checks; evidence approval never means completion
or payment. Mining navigation does not inspect the clock or announce eligibility.

Loading and read failures are labelled. Failed query snapshots are excluded rather
than reused as actionable success. Optional bootstrap failures do not become
confirmed inactive mining or missed check-ins. Refresh is an explicit, duplicate-
guarded read operation; it refreshes suggestions and the bootstrap snapshot.
No polling or focus-triggered refresh is introduced by this feature.

### Getting started

`client/src/features/onboarding/GettingStarted.tsx` presents four informational
steps: dashboard, timed in-app mining, task verification, and separate currencies/
on-chain status. Previous/Next, Dismiss, Finish and Replay are ordinary user actions.
Rapid/batched Next clicks are clamped to the final step. No tour step records
task completion or gives a reward. Opening an exploratory
link does not mark the guide finished; unfinished step position is not persisted.

`guidePreference.ts` stores only `hidden` at `paxi:guide:v1:<profile-id>` on the
current device. It does not store credentials, balances or evidence. Account
changes synchronously remount guide state. Storage errors are contained, with
account-specific in-memory dismissal and a session-only warning. Preference sync
between devices is deliberately out of scope; this is not an authorization store.

### Task activity/status

`client/src/features/tasks/components/TaskTimeline.tsx` describes the current
snapshot and latest evidence attempt, **not a full historical audit log**:

- Available catalogue task.
- Evidence absent, upload prepared/not finalized, or submission recorded.
- Pending review, evidence approved or changes requested; no fabricated review
  timestamp or assertion that a reviewer has started work.
- Server-recorded completion, with `completedAt` only if supplied.
- Server-recorded reward claim, with `claimedAt` only if supplied.

Non-manual tasks omit screenshot/admin-review stages. Supplied submission,
completion and claim timestamps are shown in UTC; malformed dates are omitted.
Review notes already exposed by the player evidence contract are displayed as
text on approved/rejected evidence. No private upload URL or reviewer identity
is added. Upload preparation no longer disables retry as though it were pending
review; approved evidence waits for completion refresh rather than offering a
misleading new screenshot submission.

`taskService.ts` now keeps the **first/newest** evidence row instead of letting
older rows overwrite it. Equal submission timestamps have deterministic descending
ID ordering. Owner-filtered hook reads add `user_id` filters and defensively omit
mismatched owner responses; RLS remains the actual security boundary. The optional
no-owner service API is retained for the existing RLS-scoped bootstrap path.
These changes create no new database query permissions or schema objects.

Task query keys now include the owner; unauthenticated/ownerless reads are disabled.
Evidence submission invalidates all three supported frequency prefixes rather
than community only. Existing verification, evidence, and claim handlers remain
server-authoritative and unchanged. Daily/weekly period filtering remains the
existing client **display** mirror; the server still resolves real periods for
mutations, so stale device clocks/loaded snapshots are never claim authorization.

## Verification record

Offline final verification completed; this is **not live deployment acceptance**.
The restart interrupted the first TypeScript command with an empty log and no
confirmed exit code. No surviving test/compiler process remained after restart.
That attempt is **not counted as passed**.

The later restart occurred after browser r4 passed **34 synthetic cases** and
`interactive-final-r1` TypeScript checks completed successfully. Vitest had a
start/inventory but no completed result and no surviving process after restart;
that interrupted phase is not counted as passed. A subsequent bounded guide-step
fix has its own rapid-click browser regression and fresh r5/r2 evidence prefixes.
Previously completed results and all failed attempts remain preserved. Native SQL
and live acceptance remain NOT RUN regardless of these offline results.

### Final results

| Check | Result | Evidence |
|---|---|---|
| App and Node TypeScript compilation | PASS, exit 0; no input drift | `interactive-final-r2-check-result.json` |
| Client tests | PASS, **46 files / 364 tests**; no relevant drift (handoff Markdown only) | `interactive-final-r2-vitest-result.json` and log |
| Recursive Node tests | PASS, **43 files / 613 tests**; no input drift | `interactive-node-r3-node-result.json`, inventory and log |
| Synthetic component/browser checks | PASS, **35 cases** at 320/390/1280px; no client-source drift or application exceptions | `browser-r5.log`; `/tmp/opencode/paxi-interactive-upgrades-browser-lmBrI7/report.json` |
| Separate frontend/server build | PASS; no source drift; existing repository `dist` unchanged | `build-candidate-result.json`; `/tmp/opencode/paxi-interactive-build-3q44vkef/` |

The first recursive Node attempt passed 612/613 tests: the isolated Profile
fixture rejected the newly imported guide. Its explicit presentation stub now
asserts owner scope and collapsed replay mode, retaining every previous assertion.
The entire recursive Node suite then passed under the new r3 prefix. No production
code changed for this fixture fix; successful app/client/browser checks were not
repeated. Both attempts remain recorded in `attempt-history.md`.

Final r5 screenshots inspected: `dashboard-320.png`, `tasks-rejected-320.png`,
`guide-currencies-320.png` and `quota-storage-profile-390.png`. Browser acceptance
includes rapid/batched guide Next clicks, native keyboard timeline toggling,
account-switch isolation, explicit refresh, deep links, all seven snapshot states,
escaped feedback, and blocked/full-storage remounts. These are synthetic service
responses, not real account, backend, provider or physical-device acceptance.

The build uses an explicit non-production `.invalid` backend and the Node network
guard. It **must not be uploaded to production** and is excluded from the ZIP.
AI-specific/Edge/native SQL checks were not rerun for these frontend-only changes;
their earlier scoped evidence and outstanding gates remain as documented in the
migration follow-up, not newly accepted here.

Preservation baseline and run evidence:
`../verify-logs/interactive-upgrades-20261204/`. Baseline covers 911 existing source
files and retains all pre-existing uncommitted work. Browser runner:
`scripts/interactive-upgrades-browser.mjs`, using explicitly synthetic account/
service responses and blocking external application requests. It does not create
authenticated accounts or accept backend RLS, real review/claim/provider behavior,
Telegram WebView, safe areas, or physical-device compatibility.

## Remaining coordinated release gates

1. Offline compilation/regressions, synthetic UI checks and build are complete.
   Review the fresh source package and its preservation evidence before staging;
   none of these results approves production rollout.
2. Identify the owner-approved existing isolated staging environment and a verified
   backup/restore point. Native PostgreSQL 17+ tests remain NOT RUN; do not retry
   refused PRoot database startup, substitute production/another project, replay
   old migrations or create a paid branch without approval.
3. Accept achievements first as selected; then independently accept each pending
   repair/provider track. Recovery installation still retires manual restore in
   one coordinated transaction; a shared frontend release does not remove that
   operational prerequisite. AI remains admin-only/default-off with its existing
   fixed-public-help, quota/ACL/provider acceptance boundaries.
4. Resolve existing financial/backend and platform-policy findings. Run approved
   real player/admin account-switch, task upload/review/claim, Telegram and ad
   lifecycle acceptance. UI checks are not evidence of concurrency or settlement.
5. Confirm frontend hosting, public config and exact release-build identity before
   selectively deploying accepted slices together. No synthetic build may be
   uploaded as production; no bulk SQL push or blanket function deployment.

## Refreshed source handoff

The refreshed package is named
`PAXI-complete-source-20261204-interactive-upgrades.zip`, with a matching `.sha256`
sidecar, in `/sdcard/Download/` and the workspace sibling `deliverables/` folder.
It contains the complete working source, this handoff, a per-file
`PACKAGE_MANIFEST.json` and `HANDOFF_EVIDENCE/` reports. It does not contain a
database backup, credentials/runtime env files, dependencies or build output.
Read this file first; older handoff/build instructions describe earlier snapshots
and do not override current release holds.

`final-preservation-audit.json` compares against the 911-file baseline: eight
intended existing-file edits (including the Profile test fixture), fourteen new
files, no baseline deletions, and 903 baseline files byte-identical. Previous
December 3 and December 4 archive copies retain their original bytes/checksums.
The packager verifies archive integrity, every entry against its packaged bytes,
current source hashes and the Download copy. The archive's final checksum is in
its sidecar and external `source-package-result.json`, avoiding a self-referential
checksum inside the archive.

The earlier delivered December 3 and December 4 ZIPs predate these three upgrades
and remain intact. They are not silently replaced by this new delivery.
See `MIGRATION_FOLLOWUP_20261204.md`, `CURRENT_REPAIR_STATUS.md` and
`START_HERE_SOURCE_HANDOFF_20261204.md` for retained release holds/history.
