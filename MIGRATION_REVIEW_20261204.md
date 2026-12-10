# PAXI migration review — December 4, 2026

## Follow-up source repairs (supersedes the original mismatch disposition)

The owner subsequently requested review/fixes of every pending proposal, including
AI, followed by safe deployments. Local guild/recovery compatibility repairs and
AI/stage/recovery privilege hardening are now prepared. The original inventory
below is retained as the **pre-fix read-only snapshot**, not the current-source
claim that the guild guard is unchanged or that recovery only has a multiline
anchor. See `MIGRATION_FOLLOWUP_20261204.md` for current inputs, verification and
release gates. **No new production SQL application or deployment occurred.**

- Guild admits exactly the original fingerprint or the separately reviewed live
  `post_guild_chat_message(uuid,text)` fingerprint; preservation snapshots the
  actual admitted hash. Other preflight/metadata/ACL/RLS guards are retained.
- Recovery now binds exact whole-body local/live baselines and unique lookup/lock
  anchors. A pre-DDL `paxi.approve_streak_recovery_cutover=reviewed-v1` guard makes
  manual-restore retirement explicit. This remains a **single coordinated
  cutover**, not a staged install; the guard does not prove operational acceptance.
- AI cannot hang awaiting failed-provider body cancellation. Its SQL checks
  bounded installation timeouts, PostgreSQL 17+, API-exposure hints and effective
  inherited client/service privileges before commit. Actual API settings require
  independent verification; a session setting alone is not gateway evidence.
- Stage and recovery new-object ACL guards remove arbitrary installer-default
  grants/options and reject inherited client execution/access. Global defaults,
  role memberships, old economic routines and historical migrations are untouched.
- External-task CHECK proposal remains narrowly scoped and unchanged; VIP remains
  already applied and excluded. No historical seed, balance reset or timestamp
  reconciliation is an application candidate.

None of the five proposals is natively accepted here. The continuation reconfirmed
the primary URL and no development branches. No approved native/staging host or
backup/restore verification is available; PRoot startup must not be retried, and
no branch charge has been approved. Installation/publication/activation remain
distinct where supported; recovery's retirement is inseparable from installation.

## Decision and scope

**Review completed; no migration applied in this review.** The owner selected
“Review all pending migrations” before selecting an application scope. Presentation
slides follow the agreed migration work and final ZIP; they are not a UI carousel.

Primary MCP was freshly confirmed as
`https://adgfjjrcsutmezzlovad.supabase.co` (**Paxi season 0**). The secondary
project was not queried or substituted. Production checks used migration history
and bounded read-only catalogue/function-definition SELECTs, not player records,
credentials, reward calls or financial operations. The first combined catalogue
query had a SQL syntax error and made no changes; smaller SELECTs succeeded.

Catalogue snapshot began at **2026-12-04 03:28:08 UTC**. Production reports
**PostgreSQL 17.6** and **150 migration history entries**. This is a point-in-time
compatibility review, not a backup, native acceptance run, clean security audit or
guarantee that production cannot change afterward.

Preserve the **2.00 USDT withdrawal minimum**, existing fees, balances, ledger
hashes, progress, reward pools and all current economics. No commit, push,
deployment, secret/role change or archive replacement occurred in this review.

## 1. Six repair files: five pending proposals, one already applied

All paths below are under `supabase/repairs/`. “Pending” does **not** mean approved
or safe to execute immediately. None of the five has native acceptance here.

| File | Live evidence | Risk and dependencies | Disposition |
| --- | --- | --- | --- |
| `stage_achievements_v1.sql` | All six v1 routines absent. Canonical achievement/task/mining columns exist; achievement progress RLS and existing update guard are enabled. | Recognition-only: 12 inactive seeds, six service-role invoker routines, two new guards and an index. Native thresholds, effective/inherited ACLs, notification compatibility, legacy-claim rollback and concurrency remain untested. Requires two matching disabled handlers. Index creation can block writes; assess size and maintenance window. | **Pending; recommended first isolated staging candidate.** Production publication/enablement separate. |
| `external_task_review_targets.sql` | Current validated provider CHECK is exactly `x` / `reddit`, matching the proposal's preflight. | Widens only that CHECK to include `telegram_bot` / `website`. Existing manual private evidence and independent review remain mandatory; opening a link is not proof. Test full review/claim, rollback and ACL/RLS. Matching `admin-tasks` capability must remain default off until accepted. | **Pending; second bounded staging candidate.** Schema compatibility is not workflow acceptance. |
| `admin_ai_public_help.sql` | Private schema and both quota RPCs absent. | Adds two private quota/lease tables and two service-only definer RPCs. Requires native default/inherited ACL, quotas, UTC rollover, rollback/concurrency tests; matching disabled handler; separately approved dedicated permissions and private provider/billing/audience/region setup. | **Pending; independent opt-in track.** No provider calls, grants or activation authorized by review. |
| `guild_chat_and_campaign_repairs.sql` | Private helper schema absent; membership policy is still self-referential. Six of seven expected trimmed routine-body hashes match; canonical chat-post hash does not. VIP routine still has the old reviewed body hash and contribution table has `contribution_points`, not `points`. | Alters membership RLS, delegates legacy chat methods and corrects VIP settlement column references. Settlement is financial even though rates/allocations are not redesigned. Exact body/policy/owner/ACL preflight plus native RLS, moderation, replay, settlement/rollback acceptance required. | **Pending, NOT INSTALLABLE AS WRITTEN against this snapshot.** Reconcile drift before approval; do not weaken/bypass preflight. |
| `streak_recovery_verified_ads.sql` | Three recovery tables and action/qualification/router RPCs absent. Current check-in has typed `v_restore` and idempotency anchor, but exact multiline branch is absent. | Installs recovery/router and replaces check-in/notice/manual-restore routines. Also retires manual restore immediately, before any later server-flag enablement. Requires coordinated SQL/handler/provider/device acceptance and explicit retirement decision. | **Pending, NOT INSTALLABLE AS WRITTEN against this snapshot.** Reconcile patch anchor and release sequencing before approval. |
| `fix_vip_status_column_ambiguity.sql` | History contains `20261202151921_fix_vip_status_column_ambiguity_20261202`. Live predicates are qualified; anon EXECUTE false, authenticated true; `search_path=pg_catalog, public`. | Existing separately approved repair. Reapplying is unnecessary and could overwrite later work. Catalogue verification does not establish real authenticated VIP behavior. | **Already applied; exclude from new application scope.** Retain file as historical repair evidence. |

### Guild drift detail

`post_guild_chat_message(uuid,text)`:

- Proposal expects trimmed `prosrc` MD5 **`81a6e6a1b96284701c6fd34aadd816cf`**.
- Live trimmed-body MD5 is **`f0988c94f064d321dc8ec214a05aeff7`**.
- Live body is compacted to one line. Both live and local bodies have
  whitespace-removed MD5 **`1fc0bf881a36dfaddc8ca963d5d206eb`**.
- This supports a formatting explanation, but whitespace-stripped hashes are
  diagnostic only, not a safe SQL semantic-equivalence or authorization proof.
  The exact preflight still deliberately refuses it. No expected hash was edited.
- The other six inspected hashes match the proposal: caller resolver, membership
  helper, canonical chat reader, both legacy chat RPCs and VIP settlement.
- Existing guild policies, columns, owner and RLS were inspected, but the complete
  one-shot preflight/effective-role inheritance was **not executed**.

### Recovery drift and sequencing detail

The live check-in branch is stored on one line:

```sql
select * into v_restore from public.admin_streak_restores where user_id = p_user_id and effective_date = v_yesterday order by created_at desc limit 1;
```

The proposal requires a different exact multiline substring. Its `DO` block would
raise `Unrecognized perform_checkin definition`; the enclosing transaction should
roll back earlier statements, but that rollback has not been natively tested.
Do not run it in production merely to demonstrate the refusal.

The current file also replaces `admin_restore_user_streak` with a rejection in the
same installation transaction. A disabled recovery Edge flag does **not** defer
that retirement or defer the check-in change. A safe rollout must resolve this
coupling explicitly: either a separately reviewed staged installation/activation
design, or a coordinated replacement window only after acceptance. Never leave
the bypass active after enabling replacement recovery, and never retire it early
without an explicit operational decision.

Required policy remains **3 distinct provider-qualified rewarded shows** and
**at most 4 successful recoveries per UTC calendar month**, not SDK success or
full-duration-video proof. Seven-day eligibility/expiry rules also need acceptance.
The matching `monetag-postback` handler requires the new router **even when
recovery is disabled**. SQL/router acceptance precedes callback deployment;
ordinary paid-ad settlement and failure isolation must remain intact.

## 2. Historical migration directory is not a pending deployment queue

There are **148 local migration files**, versus **150 live history entries**:

- **83 local versions** match a live version; **65 do not**. Timestamp mismatch
  is not evidence that the feature is missing.
- **140 local names** have an exact name match in production history. That is
  history evidence only, not proof of byte-identical SQL or current definitions.
- Eight local names lack an exact name match. Seven have related, differently
  named production entries below; these are reconciliation candidates, not an
  assertion of interchangeable SQL. The remaining reward-restoration seed is
  not recorded under its local name and is unsafe to replay blindly.
- Ten live names lack an exact local-name counterpart, listed below. Historical
  timestamps in names/versions are identifiers; some old local versions are not
  valid calendar dates. Do not generate new migration IDs by copying that pattern.

| Local name without exact history-name match | Related live history / assessment |
| --- | --- |
| `restore_core_reward_configuration` (`20260743000000`) | No same-name entry. **Hold / do not apply as a generic repair.** Contrary to its preservation comment, lines 21–27 overwrite existing reward currency, amount and activation on conflict. It also links historical token-based mining/check-in rewards; current progressive PTS policy must not be reset. Requires separate economic approval and a newly scoped design if any actual gap exists. |
| `fix_withdrawal_status_and_ticket_policy` | `20260822162706_fix_withdrawal_status_enum_cast`; local combined scope and live scope require comparison. Do not replay old policy SQL. |
| `lucky_draw_settlement_controls` | `20260823192544_harden_lucky_draw_settlement_controls`; compare definitions, not just names. |
| `attach_supplied_cosmetic_artwork` | `20260823025022_attach_verified_supplied_cosmetic_artwork`; do not overwrite existing artwork assignments. |
| `enforce_monthly_vip_memberships` | `20261102110841_enforce_monthly_vip_memberships_retry_20261102`; no new membership rewrite authorized. |
| `bsc_exact_amount_claims` | `20260824141823_bsc_exact_amount_claims_v2`; preserve later exact-amount/time-binding controls. |
| `usdt_withdrawal_policy` | `20261017043412_usdt_withdrawal_policy_2_min_015_fee_3_requests`; preserve current fees and owner-confirmed 2.00 USDT minimum, not a new economics decision. |
| `enforce_season0_monthly_vip_memberships` | `20261102110917_enforce_season0_monthly_vip_memberships_20261102`; no replay/backfill authorized. |

Other live-only names among the ten unmatched names:

- `20261004190736_fix_monetag_request_label_trim`.
- `20261017043110_reset_all_usdt_balances_via_ledger` — **historical only; never
  replay a balance reset as migration reconciliation**.
- `20261202151921_fix_vip_status_column_ambiguity_20261202` — already applied.

The latest live entry is
`20261203235329_ensure_existing_user_bootstrap`. The same name exists locally
under `20260742000000`; this review observed the live entry and did not apply it.
Do not downgrade/reinstall that routine from the older local file simply because
its timestamp is absent from live history.

**Do not run a blanket remote `db push`, include-all, history repair, reset,
historical seed replay or branch merge.** Do not mark timestamps applied simply
to silence tooling. A later authorized reconciliation must compare actual
definitions and recorded statements, preserve historical files/evidence and
capture reviewed forward migrations without replaying business operations.

## 3. Open repairs that are not ready migration files

These are not implemented/accepted by any of the five pending proposals:

- Atomic, persistently request-idempotent reward-pool top-up with correct actor
  identity, existing pool/ledger guards, audit insertion and full rollback.
- Mining-start serialization and a separately audited single-active constraint.
- Owner-bound legacy idempotency across reward/financial operations and a safe
  in-flight retry transition; new cosmetic collection does not fix those engines.
- Conversion initial-create concurrency, guild ordinary-War funding/season
  policies, and mixed-currency Lucky Draw aggregation.
- Broader function ACL/search-path advisor findings. Do not revoke identity/RLS
  helper access or change definer modes without dependency and native tests.

No new SQL for these areas was silently authored or applied during inventory.

## 4. Recommended staged order and approvals

1. Owner selects tracks and supplies an approved **isolated stable native
   PostgreSQL 17+ / staging host**. No production data, live callbacks, payouts,
   jobs, session-token copying or paid branch creation without approval. The
   earlier PRoot startup refusal and unavailable billing confirmation still stand.
2. **Achievements first**, unpublished/default off; run the full native matrix in
   `tests/achievements/NATIVE_ACCEPTANCE.md`, including generic-claim rejection
   with rollback of its idempotency insert and unchanged non-stage claims.
3. **External task CHECK** independently, then matching disabled handler and full
   designated-player/independent-review/claim acceptance.
4. **Guild** after exact drift reconciliation and native RLS/moderation/settlement
   acceptance; **AI** independently after quota/ACL/provider-eligibility gates.
   Neither is a prerequisite for achievements or external tasks.
5. **Recovery last as a coordinated release**, only after patch-anchor/retirement
   sequencing is resolved and native/router/provider/device gates pass.
6. For each selected production change: separate explicit approval, fresh target
   and catalogue drift check, confirmed backup/restore point and rollback/hold
   plan, exact reviewed forward SQL, postconditions, matching disabled handlers,
   controlled acceptance and monitoring. Publishing/enabling is a separate step.
7. Prepare and verify the **final source ZIP after the agreed migration work**;
   preserve the existing delivered archive until deliberate replacement. A source
   ZIP is not a database backup. Create the presentation slides afterward.

No track is labelled production-ready merely because its offline tests pass.
No application is authorized by this report.

## Documentation consulted

Official living documentation accessed **December 4, 2026**:

- [Supabase migration tracking and sync errors](https://supabase.com/docs/guides/deployment/database-migrations):
  versions are compared against migration history; history repair is not SQL
  application or rollback. Used to explain why bulk replay/history edits are unsafe.
- [Supabase changelog](https://supabase.com/changelog.md): reviewed CLI v3 hosted
  confirmation (**November 4, 2026**), branch-merge permission change
  (**November 16, 2026**) and Data API exposure changes (**April 28, 2026**).
  No CLI/SDK/database upgrade or branch merge performed.
- [Supabase monitoring and debugging](https://supabase.com/docs/guides/monitoring-and-debugging):
  consulted after the read-only query syntax error. No production outage or
  repaired live behavior inferred from that query correction.
