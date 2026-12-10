# Stage achievement native acceptance — NOT RUN

This is a release-gating checklist, not evidence of a successful database test.
Use only an owner-approved, isolated, stable **native PostgreSQL 17+** database
with the canonical PAXI schema, actual grants/RLS and triggers. Do not point a
fixture runner at production, invent credentials or retry startup under PRoot.
Do not use another Supabase project as a silent substitute for Paxi season 0.

## Installation and visibility

1. Snapshot `pg_get_functiondef`, triggers, grants, RLS policies and the relevant
   schema. Reconcile against `supabase/repairs/stage_achievements_v1.sql` before
   approving execution. The local old `config.toml` Postgres 15 default is not
   an accepted staging host; this feature does not silently upgrade that config.
2. Without `SET paxi.stage_achievements_approved='on'`, installation must fail with
   no new routines, catalogue rows or indexes. Unknown existing v1 routines and
   reserved-code conflicts must abort rather than replace prior work.
3. After explicit isolated-host approval, install and confirm **12 inactive rows**
   with null reward config and pool, intact existing catalogue, RLS and guards.
4. `anon` and `authenticated` must have no effective EXECUTE on any of the six
   new routines (test effective/inherited ACL, not just explicit revokes), no
   INSERT/UPDATE on user achievements and no cross-owner SELECT. `service_role`
    must have only the already-authorized table access needed for invoker calls.
    Inject arbitrary installer-default EXECUTE/grant-option contamination in the
    isolated fixture: installation must clear it on exactly the six new routines,
    leave global defaults intact and reject/roll back inherited client exposure.
5. Confirm both Edge handlers return `rollout_disabled` until the exact new flag
   is `true`. Anonymous player, expired/inactive admin, and missing settings-view
   privilege must be rejected even when the flag is enabled.

## Staging-only publication

After installation acceptance, an explicitly authorized database operator may
publish in an isolated staging transaction using the exact fixed catalogue:

```sql
begin;
update public.achievements a set is_active = true
from public.stage_achievement_definitions_v1() d
where a.code = d.code and a.category = 'stage_v1'
  and a.requirement_type = d.requirement_type
  and a.requirement_value = d.requirement_value
  and a.reward_config_id is null and a.reward_pool_id is null;
-- Verify exactly 12 intended rows and no monetary configurations before commit.
commit;
```

This is not permission to execute that SQL in production. A future production
publication needs its own owner approval, backups, compatibility checks and
controlled acceptance. There is intentionally no browser publication control.

## Progress, replay and concurrency matrix

Create synthetic A/B users and canonical server fixtures, not browser writes.
Run all threshold cases against the installed routines; Edge VM/source tests
cannot establish native SQL semantics or effective RLS.

| Case | Required result |
| --- | --- |
| Task totals 0, 1, 9, 10, 49, 50, 99, 100 | Exact stage boundaries; one completion per unique task-period row |
| PTS totals 999.99999999, 1000, 9999.99999999, 10000, 99999.99999999, 100000, 999999.99999999, 1000000 | No premature unlock or rounding up; progress truncates to canonical four-decimal storage before capping |
| Claimed session totals 0, 1, 9, 10, 49, 50, 99, 100 | Exact once-per-session boundaries |
| Active/cancelled/unclaimed sessions and pending task evidence | Zero qualifying effect |
| Positive PAXI and USDT sessions | Session-count effect only, never added to mined PTS |
| Wallet deposits, conversions, wagers, ads and purchases | No contribution to new milestones |
| Historical retained completed periods/claimed sessions | Counted on first reconciliation without monetary backfill |
| Repeated identical refresh 20 times | Identical progress/unlock times; no duplicate canonical owner/achievement row |
| 20 simultaneous refreshes for A, then A and B | No unique violation, overcount or cross-owner row; compare exact expected maxima |
| Interleaved completion commit and refresh | Later refresh reaches the correct total without regression or double increment |
| 20 concurrent collections of one earned badge | Same canonical A row and original claimed timestamp; one actual state transition |
| B tries A's progress-row ID or achievement ID before B qualifies | Rejected, never returns A's row or timestamp |
| Retry collection after a lost response | Same owner's existing collected row, no new monetary/idempotency engine write |
| Legacy `achievement-claim` route / `claim_achievement_reward` on a new stage, both when the new flag is enabled and disabled | Stage-only trigger rejects claimed timestamp changes without the dedicated collection marker; transaction rolls back its generic idempotency insert and all side effects; existing non-stage claims remain unchanged |
| Collection before unlock/inactive/non-stage/monetary achievement | Rejected without mutation |
| Stage definition change/rename/delete/attached reward or pool | Guard rejects identity, threshold and monetary changes; unrelated legacy catalogue editing unchanged |
| Existing achievements and financial state | Compare before/after balances, pools, XP, inventory, append-only ledger hashes, legacy progress/timestamps and engine function definitions: unchanged |
| Notifications | No duplicate UPDATE-trigger notifications on repeated reconciliation; historical insert-unlocks remain visible on the board even without an UPDATE notification |
| Disable the new server flag | No new reconciliation/collection; saved rows and earned timestamps remain intact |

Check rollback of a deliberately failed transaction, both guard-GUC restorations,
statement timeouts, deadlocks, query plans and latency on realistic indexed data.
Confirm no raw database errors, credentials or individual player identities leak
through the aggregate admin endpoint. Then run real authenticated player/admin
flows and physical Telegram Android/iOS WebView checks before release acceptance.
