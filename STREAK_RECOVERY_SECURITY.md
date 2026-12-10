# Streak recovery — server contract and approval gates

**Local implementation only. No live schema application, deployment, secret change, live test, balance change, or financial action is authorized or performed.** Historical migrations and ordinary paid-ad SQL accounting remain unchanged. The shared postback handler now routes disjoint purposes and redacts provider metadata. Existing uncommitted project work is preserved.

**Owner decision, December 3, 2026:** accept three **provider-qualified rewarded ad shows**, not proof of full-duration video watching. This supersedes the former full-view/HMAC-adapter design. Integration authorization is local only; recovery remains release-gated and default-off.

## Frontend contract (coordination)

Authenticated Edge Function: `streak-recovery`, POST JSON. Identity is resolved from the verified caller, never a request `userId`.

| Action | Required arguments | Behavior |
| --- | --- | --- |
| `status` | optional `attemptId` | Reads caller's attempt/progress; never starts an ad. Without ID returns latest attempt. |
| `start` | UUID `requestId` | Explicitly begins an eligible recovery, or returns the same request's attempt. A different request while one is pending returns `attempt_in_progress`; refresh status. |
| `start_ad` | `attemptId`, UUID `requestId` | Explicit launch of one ad. Reuse the request ID only for retrying this exact click. A verified click's retry must not create the next ad. |
| `complete` | `attemptId` | Atomically consumes exactly three distinct provider-qualified shows and restores continuity once. Never claims check-in rewards. |
| `cancel` | `attemptId` | Terminal cancellation; verified evidence stays bound to this attempt and cannot transfer. |

Successful response:

```ts
{
  available: boolean;
  attemptId: string | null;
  status: 'pending' | 'completed' | 'cancelled' | 'failed' | 'expired' | null;
  verifiedAds: number;
  requiredAds: 3;
  monthlyUsed: number;
  monthlyLimit: 4;
  monthlyRemaining: number;
  month: string; // YYYY-MM, UTC
  monthlyResetsAt: string; // next UTC month start
  eligible: boolean;
  reason: string;
  pendingAd: boolean;
  adStatus: 'pending' | 'verified' | 'consumed' | 'failed' | null;
  expiresAt: string | null;
  restoredStreakCount: number | null;
  ad: null | { trackingId: string; requestVar: string; zoneId: string; expiresAt: string };
}
```

Use `available && eligible` to enable starting recovery. Re-read server status after uncertainty. `start`, `start_ad`, `complete` return HTTP 503 / `provider_verification_unavailable` until verification is configured; status/cancel remain available. Other failures contain a stable `code`, not raw SQL details. Do not send browser completion flags, reward amounts, streak counts or user identity; they are not evidence. Never use the ordinary paid `ad-reward-session` API as recovery evidence.

`pendingAd` is always an explicit boolean derived from server rows, including after refresh. Require `pendingAd === false` before offering a new launch. A launch response itself has `available:true`, `eligible:true`, `status:'pending'`, `pendingAd:true`, `adStatus:'pending'`, `verifiedAds<3` and `monthlyUsed<4`; these fields are not relaxed for the client parser. `status` responses always have `ad:null`, never SDK launch instructions. Same-click `start_ad` retries after verification also return `ad:null`; a different request while verification is pending is rejected with `ad_in_progress`. `reason` is one of `eligible`, `streak_not_eligible`, `pending_verification`, `ready_to_complete`, `monthly_limit_reached`, `completed`, `cancelled`, `failed`, or `expired`. `monthlyRemaining = max(4 - monthlyUsed, 0)`; the month/reset values are computed in UTC independently of session timezone. A successful completion immediately returns `eligible:false`.

**No automatic ad sequence, callback-triggered next ad, ad-on-mount, auto-retry, or SDK-success-based progress.** Each next ad requires an explicit fresh user action, enabled only after server verification of the previous one. SDK errors/cancellation must not auto-retry: reconcile server status and offer explicit cancellation; a browser SDK result is not authoritative evidence either way. Server/provider failure, explicit cancellation and expiry are terminal. A user may intentionally start a new attempt using a new request ID, never reuse evidence from the former attempt. Poll status only with a bounded duration ending at server expiry; stop on failure/cancel/expiry/completion/unmount. Never replay an ad merely because an HTTP response was lost. A duplicate start-ad response can contain the same tracking ID; the UI must deduplicate SDK launches by tracking ID.

## Fixed server policy

- Exactly **3** slots, each with a distinct server-issued UUID tracking ID used as Monetag's per-show `ymid`. Qualification binds the stored public user, recovery attempt, provider, configured main/sub-zone, placement and slot; one pending launch at a time. No invented provider transaction ID is required or accepted.
- At most **4 successful recoveries per UTC calendar month**, measured at completion under the same per-user transaction lock. Not a rolling 30-day cap; no config knob lowers the ad count or raises the cap.
- One pending attempt per user; UUID request IDs for start/launch retries; one consumption/restore/audit per attempt. Concurrent calls/callbacks serialize through a user advisory transaction lock plus attempt/ad row locks and uniqueness constraints.
- Only genuinely broken streaks are eligible: latest check-in was 2–7 UTC days ago, no yesterday/today continuity already present, no existing restore for yesterday, and the source check-in has not previously been recovered. The seven-day eligibility window is a conservative product default requiring owner sign-off.
- Attempt expiry: 30 minutes or next UTC midnight, whichever comes first. Individual ad: 5 minutes or attempt expiry. Failure/cancel/expiry never auto-starts another attempt/ad.
- Recovery writes continuity metadata only, not a rewarded `user_checkins` row, wallet credit, XP, ad reward, task event, or reward-pool mutation. A later normal authenticated check-in performs the existing economics.
- Arbitrary manual administrator restoration is retired (HTTP 410), and the existing SQL RPC raises instead of bypassing evidence. Historical admin restore rows/audit records remain intact and continue to supply historical continuity/notice. This deliberate operational change needs owner approval.
- New tables have RLS enabled, no anon/authenticated access and service-role-only RPC grants. New RPCs are invoker functions, not public security-definer privilege escalators.

## Provider qualification, disjoint routing and release gate

The existing GET `monetag-postback` authenticates `token` against server-only `MONETAG_POSTBACK_TOKEN`, validates UUID `ymid` and main zone `11102556`, and invokes exactly one service-only SQL router, `process_monetag_postback`. The router resolves recovery ownership and attempt from the persisted tracking row; URL user/attempt/completion claims are not authority. A recovery ID, including terminal/disabled IDs, **never falls back to ordinary paid-ad settlement**. An ID present in both purposes fails closed. Unknown/ordinary IDs follow the original `complete_monetag_reward_session` function, whose reward/pool/task logic is not rewritten.

Recovery qualifies only `event_type=impression`, `reward_event_type=valued`, stored `request_var=paxi_streak_recovery` and `sub_zone_id=11102556`, with matching main zone. Missing evidence, click-only events, ordinary placement, popup-prefixed placement, different sub-zone and automatic `request_var=auto` do not qualify. A matching explicit `non_valued` impression terminates the recovery attempt; a click does not terminate it. Impression/click/retry events sharing the same tracking ID cannot create another show. Cancelled/failed/expired evidence cannot transfer. The callback can arrive before or after SDK resolution; only server status advances progress, never SDK success.

Provider metadata persisted for the ordinary path is allowlisted and bounded: canonical `ymid`, main/sub-zone, placement, event/reward types, optional numeric Telegram ID and estimated price. Authentication token, unknown parameters, unsafe placement characters and values containing the token are omitted. No raw RPC exceptions/query strings are logged or returned. Provider infrastructure/reverse-proxy query logging must also redact `token`; application sanitization alone cannot attest infrastructure logs.

The former handler copied all query parameters into `provider_event`. Historical rows/logs may therefore contain postback tokens. No live records were inspected or modified here; owner-controlled historical redaction/secret-rotation review is a separate approval-gated action, not something this forward handler fix can attest.

`streak-recovery` progress and the SQL router's recovery branch require `STREAK_RECOVERY_VERIFICATION_ENABLED=true` **and** a `MONETAG_POSTBACK_TOKEN` of at least 32 characters. With missing/disabled configuration, API start/launch/complete returns 503 and recovery callbacks cannot progress; ordinary callbacks still use their existing token-authenticated semantics. Nothing in this change sets environment values. **Do not enable until the release checklist is completed.** The unsupported `streak-recovery-postback` HMAC endpoint is retired with HTTP 410 under every configuration; its verifier/secret route has been removed. It is not an alternative provider integration.

### Primary evidence (accessed December 3, 2026)

No publication dates were visible; the date above is the access date. Monetag documents secure server-confirmed reward qualification with an authenticated postback and one reward per unique per-show `ymid`. That is not a full-duration-video guarantee:

- [Rewarded Interstitial](https://docs.monetag.com/docs/ad-formats/rewarded-interstitial/): SDK resolution includes early close and does not distinguish it from full viewing; check provider reward qualification.
- [Macro Reference](https://docs.monetag.com/docs/postbacks/macroses/): impression/click/retry repeat the same `ymid`; it is caller-supplied per show. No separate provider transaction-ID/full-completion macro is documented. `ymid` and `request_var` are inserted without URL encoding; UUIDs and `paxi_streak_recovery` use only the documented safe character set. Interstitial placement is unchanged; popup placement is prefixed; automatic ads report `auto`.
- [Postback configuration and authentication](https://docs.monetag.com/docs/postbacks/configuration/): authenticate secret-bearing server postbacks, use unique per-show `ymid`, and deduplicate retries. This is the approved provider-qualified-show model, not an assertion that Monetag lacks secure reward verification.

## SQL and deployment approval checklist

**December 4 source follow-up:** see `MIGRATION_FOLLOWUP_20261204.md` and
`tests/migration-review/README.md`. Bounded read-only production catalogue review
captured exact check-in/manual-restore/notice bodies and metadata. The proposal now
admits only the reviewed local/live whole-body fingerprints, unique replacement
anchors and trusted-owner/path preconditions. It refuses ANY DDL without explicit
`paxi.approve_streak_recovery_cutover=reviewed-v1`. This guards a **coordinated
installation/retirement transaction**, not a deferred manual-restore retirement.
Native tests must pass for both check-in baselines, contaminated default/inherited
ACLs, rollback of replaced routines and all existing quota/replay/race cases.
The notice fixture uses authenticated access rather than inventing service access;
accounting-tail assertions require present anchors. None has executed native SQL
here; no PRoot startup retry or production application was attempted.

1. Review `supabase/repairs/streak_recovery_verified_ads.sql` against read-only **actual deployed** schema/functions/ACLs. Only repository SQL was inspected; deployed state is not attested.
2. Repair runs transactionally and checks the inspected `perform_checkin(uuid,text)` continuity branch before modifying it, leaving reward/pool/XP/booster/task logic unchanged. Unknown deployed definitions abort. The repair is forward-only and intentionally not an automatically reapplicable migration.
3. CLI was unavailable (`No matching Supabase CLI binary package found for linux-arm64`), so this is an explicit approval-gated repair file, not invented migration history. Have the owner integrate it into the approved migration workflow after review. Install the reviewed router SQL **before** deploying the updated shared postback handler; a missing router intentionally returns retry/500, never a speculative paid fallback.
4. Approve the fixed 3/4 policy, seven-day eligibility window, 30/5-minute expiries, and removal of arbitrary admin bypass.
5. The owner approved provider-qualified rewarded shows locally on December 3, 2026. Separately validate real Monetag token authentication, UUID `ymid` correlation, canonical main/sub-zone/placement fields, valued/non-valued behavior and retry/deduplication in staging. No provider settings, secrets or live callbacks have been exercised here.
6. Separately approve SQL application and deployment of `streak-recovery`, updated `monetag-postback`, the retired HTTP-410 `streak-recovery-postback`, and the retired `admin-streak-restore` handler. Keep JWT verification on the authenticated API; the existing provider GET endpoint uses its secret-token authentication. No shared `config.toml` changes were made. Admin bypass retirement remains local/review-gated; history/audit rows are retained.
7. Run staging acceptance for authenticated identity, real provider success/failure, unavailable provider, cancellation/expiry, no ad loops, retries and concurrent callbacks, UTC month boundaries, check-in/recovery ordering, no double reward, and unchanged paid-ad/check-in economics. Monitor only sanitized metadata; never log callback secrets or signatures.

**Coordinated release order:** separately approved SQL-first installation and validation (including ordinary settlement/ACLs) → updated shared callback handler deployment while recovery remains disabled → provider macro configuration/validation → separately approved recovery gate enablement. The new handler calls the router even when recovery is disabled; deploying it before the SQL repair interrupts ordinary ad settlement. Missing router/SQL errors deliberately return retry/500, with **no ordinary-RPC fallback**. Required recovery macros include UUID `{ymid}`, main `{zone_id}`, `{sub_zone_id}`, `{request_var}`, `{event_type}` and `{reward_event_type}`. Never paste the configured secret-bearing URL into source, test output or logs.

## Local evidence and limitations

Tests are contained in `tests/streak-recovery/`. Disposable fixtures are synthetic and do not contact Supabase. Existing parent VIP/Chromium jobs were not rerun. No new dependencies are required.

- `node --experimental-strip-types --experimental-vm-modules --test tests/streak-recovery/*.test.mjs`: **14 passed, 0 failed, 0 cancelled, 0 skipped**, current provider-qualified policy. Actual TypeScript handlers/helpers execute with identity/database transport stubs: token auth, default-off gate, UUID/zone rejection, allowlisted token-free metadata, alias compatibility, ignored browser identity/evidence, exactly one router/no paid fallback, sanitized RPC error/exception handling, retired HMAC path, retired admin mutation, and unchanged explicit metadata passthrough. This replaces the old 10-test HMAC-policy result; no stub is presented as database/provider proof.
- `python3 -c "import ast,pathlib; ast.parse(pathlib.Path('tests/streak-recovery/run-postgres.py').read_text())"`: **PASS**, final Python runner syntax.
- Scoped `git diff --check` across recovery/admin-retirement SQL/handlers/tests/report **plus** `monetag-postback`, `_shared/monetagPostback.ts` and `_shared/streakRecoveryGate.ts`: **PASS**. A separate whitespace scan included **13 owned tracked/untracked files: PASS**. Neither is an SQL execution test.
- Disposable PostgreSQL initialization has been interrupted by server restarts **before any SQL assertions ran**. `/dev/shm` was inspected; no existing private usable cluster was attached. It has the same backing filesystem as `/tmp/opencode` here. A fresh `/dev/shm` attempt explicitly failed bind-mount path creation with `Permission denied`; precreating only the new owned empty cluster directory got past that stage. The next retained log stopped during `initdb` shared-buffer probing, not SQL execution. The cause of host restarts is not established. Diagnostic paths include `/dev/shm/paxi-streak-regression-pj1rq0ls` and `/dev/shm/paxi-streak-regression-7dk1m8a3`; unrelated directories were not removed.
- `run-postgres.py` now logs each subprocess to retained named files, permits an explicitly selected `PAXI_PG_TMPDIR`, precreates a fresh private empty cluster, uses reduced-memory settings and bounded timeouts, and kills only owned subprocess descendants (not a potentially harness-wide process group). It never attaches an existing database. SQL fixtures use the exact reviewed check-in and ordinary paid-ad function bodies with synthetic supporting tables/economic dependency stand-ins. Saved assertions cover 0/1/2/3 shows, wrong/missing placement/subzone, normal/recovery separation/collision, terminal states, actual role-denial calls, UTC quota boundaries, unchanged accounting source, typed ordinary consecutive-day continuity, and retained historical admin continuity/audit. The runner contains multi-connection start/launch/callback/consume/check-in races. **Until a run completes, SQL validity, ACL enforcement and races are not execution-proven.** Even a fixture pass would not establish real provider integration or full deployed economic dependencies.
- Final current-policy disposable run, `PAXI_PG_TMPDIR=/dev/shm python3 -u tests/streak-recovery/run-postgres.py`: **CANCELLED by server restart, NOT PASSED**, shell `sh_23b199b5f001gfR6ayBmlIz49C`. PostgreSQL 17.12 initialization with 1MB shared buffers again stopped during probing; no SQL fixture, repair, ACL assertion or race ran. Retained named logs: `/dev/shm/paxi-streak-regression-7pk_uwb9/{runner.log,command-1.stdout.log,command-1.stderr.log}`. This is diagnostic evidence of an incomplete initialization, not proof of a PostgreSQL/SQL defect or the cause of the host restart.
- Safety preflight now refuses additional PRoot initialization before creating a directory. `python3 -u tests/streak-recovery/run-postgres.py` after that guard: **exit 1 / BLOCKED**, no cluster created and no SQL executed. Do not bypass/retry on this host. Ready-to-run fixtures require a **stable native PostgreSQL 17+ environment** for the outstanding SQL/ACL/replay/month-boundary/continuity/rollback/race acceptance gate. No production Supabase or existing database was attached.

Final fast suite command: `node --experimental-strip-types --experimental-vm-modules --test tests/streak-recovery/*.test.mjs`. Do not treat source/regex inspection, cancelled jobs, or failed/unfinished initialization as proof of database behavior. Owner approval must not rely on an uncompleted runner.
