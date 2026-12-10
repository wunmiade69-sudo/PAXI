# Guild backend repair — source preparation, not deployment

Date: 2026-12-03. **Native SQL is UNEXECUTED / BLOCKED under the documented PRoot environment.** Nothing here bootstraps PostgreSQL, applies SQL automatically, connects to Supabase, installs dependencies or authorizes a release. Do not run the native fixtures in the current environment or against a hosted/shared database.

## Scope and files

- `supabase/repairs/guild_chat_and_campaign_repairs.sql`: one guarded forward-repair statement; not a historical migration edit.
- `source-contracts.test.mjs`: offline text extraction, latest-source fingerprints, exact helper/wrapper contracts, byte-exact VIP token replacement and preservation checks. **Not a PostgreSQL parser/interpreter and not runtime RLS/ACL evidence.**
- `native-gate.sql`: shared disposable-local gates, invoker-only assertion helpers, pre-repair owner/ACL/body/RLS snapshots.
- `native-suite.sql`: gated rollback-only driver; includes the repair, seed and assertions.
- `native-fixture.sql`: real-schema auth/profile/guild/message seeds; actual-role anonymous, outsider, unmapped-user, spoofing and permission denials. No mocked identity resolver.
- `native-chat-assertions.sql`: real membership/RLS, legacy result shape/limits/projection, moderation audit, soft deletion, mute expiry and both cross-RPC throttle directions.
- `native-vip-assertions.sql`: real dedicated-pool/wallet-ledger scenarios, existing allocation arithmetic/rounding/remainder, VIP expiry boundary, war scope, no-eligible cancellation, unfinished war, replay, inactive/empty pool failures.
- `native-guard-rejection.sql`: separate rollback-only driver showing intended all-or-nothing rejection for unreviewed canonical body and unexpected VIP execution grant. **These intended outcomes have not been executed.**

The client files and completed 62/62 evidence are retained unchanged. Backend source-test counts must not be described as additional native SQL passes or blended into the historical client run.

## Source baseline actually inspected

December 4 follow-up: bounded read-only production catalogue review separately
captured the compact live canonical chat-poster body. The proposal now permits
that ONE exact reviewed fingerprint (`f0988c94f064d321dc8ec214a05aeff7`) alongside
the original local fingerprint, without whitespace normalization or relaxation of
other guards. It snapshots the actual admitted hash for untouched-body assertions.
See `tests/migration-review/README.md` and `MIGRATION_FOLLOWUP_20261204.md`.
The statements below about an unverified deployed catalogue describe the original
December 3 source review; current native/gateway/runtime acceptance is still absent.
Run the native positive/preservation/negative protocols on separately provisioned
disposable databases with EACH exact baseline; do not modify the production body
or the native expected assertions simply to make a run pass.

| Surface | Effective repository source / ACL override |
| --- | --- |
| Guild/member/message shape, legacy five-column reader and composite poster | `20260816200000_guilds_and_wars.sql` |
| Recursive member read policy; soft-delete message policy; member-role resolver | `20260822130000_guild_chat_and_moderation.sql` |
| Newer-chat PUBLIC/anon revocations | `20260822133000_lock_down_guild_chat_function_execution.sql` and subsequent definitions |
| Moderation audit/mute/kick implementations and grants | `20260822135000_fix_guild_chat_query_ambiguity.sql` |
| Latest canonical chat reader | `20260822142000_fix_guild_board_runtime_queries.sql` |
| Latest canonical chat poster | `20260822143000_fix_guild_chat_post_id_ambiguity.sql` |
| Legacy fixed search paths and authenticated grants | `20260822152000_harden_legacy_guild_rpc_execution.sql` |
| Canonical contribution column and source evidence | `20260816210000_guild_war_contributions.sql` |
| VIP campaign settlement and service-role ACL | `20260823010000_telegram_tasks_and_guild_vip_campaigns.sql` |
| Profile resolver body, then fixed path | `20260706120200_core_users_and_seasons.sql`, `20260823080000_harden_lucky_draw_caller_binding.sql` |

All names above are under `supabase/migrations/`. The source test also searches later migration filenames for new definitions of these seven functions: later drift fails rather than silently retaining an obsolete fingerprint. No deployed catalog, grants, ownership or exposed-schema configuration has been verified. The existing `paxi-alerts` settlement caller was inspected only and is untouched.

## Repair design and strict install assumptions

1. **RLS:** a new, non-exposed `guild_chat_private.is_current_user_guild_member(uuid)` returns only the caller's membership boolean. It accepts a guild ID, never a caller/user ID; it resolves `public.current_user_id()` inside a narrowly scoped, stable SECURITY DEFINER lookup. All data references are qualified; its fixed path is `pg_catalog, pg_temp`. Its owner must already bypass RLS. No ownership or RLS flag is changed. Only the existing `guild_members_member_read` predicate is altered; the soft-delete message policy remains intact.
2. **Helper permissions:** strip PUBLIC/anon/service-role execution and any installation-specific default grants; grant only authenticated schema USAGE and helper EXECUTE (plus the owner's inherent rights). Authenticated gets no schema CREATE. `guild_chat_member_role` remains internal and is not made player-callable. The new schema must stay outside the API's exposed-schema list; the installer checks the session setting when available, but that is not proof of gateway configuration. The release owner must verify the actual setting separately.
3. **Legacy compatibility:** keep reader arguments/default 50/cap 100, descending order and `(id,guild_id,user_id,body,created_at)` output. Delegate to the latest canonical reader, including soft deletion. **Intentional security change:** a nonmember/unmapped caller now receives the canonical membership/authentication exception instead of the old empty reader result. Preserve `post_guild_message(uuid,text) returns public.guild_messages`, including all three added deletion fields. Call the canonical poster exactly once and read back only its inserted ID/guild/server-resolved author. No duplicate insert/throttle/mute engine or new audit writer is introduced.
4. **VIP:** require the reviewed original body and exactly five `gce.points` occurrences. Obtain its installed definition with `pg_get_functiondef`, replace only those tokens with `gce.contribution_points`, and check the corrected body hash. No allocation, ordering, split, pool total/debit, eligibility, time window, prize, wallet ledger, replay key or service-role grant change. No settlement RPC is called by the installer.
5. **Fail closed:** require the inspected function bodies, signatures/results/defaults/names/languages/security flags/search paths/default planner attributes; expected owner; existing enabled non-forced RLS; known message composite and contribution column; exact two policy roles/predicates and no extra policies; expected player/internal/service execution boundaries. Reject unsafe raw client data grants rather than silently editing them. All preflight checks precede DDL. Check existing function OIDs/owners/ACLs afterwards, and ensure untouched canonical bodies have not changed. MD5 fingerprints detect drift, not adversarial authenticity.
6. **Installer role:** must be the *existing* owner of the seven functions and three inspected tables and already have superuser/BYPASSRLS capability. The repair never reassigns ownership. A legitimate differently owned or re-formatted installation also rejects; inspect and separately review an adapted repair, **never weaken guards just to make it run**. Legacy/current chat may retain an already-existing service-role grant; the repair does not add one. Unexpected VIP authenticated/anon/PUBLIC execution rejects. Hosted default table grants (for example, retained TRUNCATE) can likewise reject; any additional ACL remediation requires its own reviewed authorization.
7. **Application:** one-shot, single `DO` statement; it rejects an existing `guild_chat_private` schema rather than overwriting/replaying it. No external `BEGIN`/`COMMIT` is needed for the repair statement. Coordinate a serialized schema-change window: it is not a substitute for deployment locking or future drift monitoring. The native drivers use an outer rollback-only transaction solely for future disposable tests.

## Offline source verification (the only executable test authorized here)

From the repository root:

```sh
NODE_OPTIONS=--require=./scripts/offline-network-guard.cjs node --test tests/guild-review/backend/*.test.mjs
```

This test imports only Node built-ins and reads local source files. It does not spawn a database, execute SQL, access credentials, call MCP, import the live Supabase client, or rerun the settled client suites. Consult `GUILD_FEATURE_REVIEW.md` for the actual last result and whitespace/source-check commands.

## Pending native acceptance — instructions only, NOT run here

After native PostgreSQL is independently available and a separate authorization is obtained, provision a **fully migrated, disposable local database** named `guild_repair_test_*` with actual Supabase `auth.uid()`, `anon`, `authenticated`, `service_role`, and the reviewed un-repaired catalog. Database initialization/migration replay is deliberately not automated here. Required existing ledger/pool/provisioning engines must be real, not replaced with stubs. No pre-existing active VIP campaign is allowed. Fixed fixture UUID/name collisions abort, never upsert over unrelated data.

The gate requires a local Unix socket or loopback server and an explicit acknowledgement. This is a safety tripwire, not proof that a local port is not a production tunnel: the operator must independently verify the target is disposable and not forwarded to a hosted/shared database. **Do not invoke these commands during the current PRoot-blocked/source-only task.** Future examples, using only a known local database name:

```sh
psql -X --dbname=guild_repair_test_review --set=guild_native_acceptance=I_ACCEPT_DISPOSABLE_LOCAL_ONLY --file=tests/guild-review/backend/native-suite.sql
psql -X --dbname=guild_repair_test_review --set=guild_native_acceptance=I_ACCEPT_DISPOSABLE_LOCAL_ONLY --file=tests/guild-review/backend/native-guard-rejection.sql
```

Both drivers roll back all fixture/repair changes. An error stops the positive driver; connection close rolls back. Expected rejection cases use savepoints and verify the raised SQLSTATE. Keep actual exit codes and full local transcripts. Reaching a printed message without reviewing assertions is not deployed acceptance. Authenticated fixtures set both common JWT claim settings and deliberately use distinct auth/profile IDs. No ordinary War prize is set or settled; test VIP allocations are isolated fixture values, not chosen product economics.

Additional native acceptance still required beyond the prepared sequential fixtures:

- Two-session concurrency using independently committed **disposable** chat seeds: same guild/profile simultaneously calls one legacy and one canonical poster within three seconds. Exactly one insert may commit; the other must wait for the same advisory lock and then fail the throttle. Repeat with caller order swapped; confirm unrelated profiles are not unnecessarily serialized. This protocol is not an executed race test, and the rollback-only seed in one session is not visible to another.
- Unexpected policy set/predicate, owner, metadata/defaults, contribution shape, default function/schema ACL, existing-helper-schema, canonical helper and deployed-definition drift rejection; verify there is no partial installation. Check real data API exposed schemas and actual gateway role switching.
- Native source-baseline/guard deparser compatibility on the intended PostgreSQL version; current tests do **not** parse SQL or prove that catalog deparsing will pass the guard.
- Real authenticated HTTP RPC and realtime allow/deny behavior (including kicked users and soft deletion), not just SQL role switching; independently authorized browser/Telegram acceptance.
- Service-only dedicated-pool failure rollback under an injected downstream failure and genuine concurrent settlement/replay; prepared sequential scenarios do not establish all race/atomicity properties.

**Release remains closed.** Ordinary War funding policy, global-versus-season membership, invitations, transfer and pool UI are not addressed. The parent verifier must wait for the new backend **source** CODESETTLED signal before source integration, and must not interpret that signal or static passes as native SQL settlement, deployment approval or runtime acceptance.
