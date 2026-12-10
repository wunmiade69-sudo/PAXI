# Guild feature review — settled client and prepared backend repair

Date: 2026-12-03. Branch: `phase-a`. **CODESETTLED: guild client; newly authorized backend source preparation and focused static checks. SQL remains unapplied/unexecuted; not deploy-ready acceptance.**

## Ownership and preservation

The completed client round changed only:

- `client/src/features/guilds/pages/GuildBoardPage.tsx`
- `client/src/features/guilds/services/guildService.ts`
- `tests/guild-review/{harness,page.test,service.test}.mjs`
- This report.

The existing uncommitted guild type/RAF fixes and create-response mapping were preserved. No router/shared/admin/AI/check-in/provider code, SQL, historical migrations, package declarations or lockfiles were edited in that completed client round. No dependencies were installed. No deployment, live MCP/database call, credentials access, balance change, reward claim/grant or financial transaction was performed. No PostgreSQL initialization was attempted. Existing typography sizes, colors, components and page structure remain; this is a behavior/error-state repair, not a redesign.

The subsequent, explicitly authorized **backend source-only** round added exactly these paths and updated this report:

- `supabase/repairs/guild_chat_and_campaign_repairs.sql`
- `tests/guild-review/backend/README.md`
- `tests/guild-review/backend/source-contracts.test.mjs`
- `tests/guild-review/backend/native-gate.sql`
- `tests/guild-review/backend/native-suite.sql`
- `tests/guild-review/backend/native-fixture.sql`
- `tests/guild-review/backend/native-chat-assertions.sql`
- `tests/guild-review/backend/native-vip-assertions.sql`
- `tests/guild-review/backend/native-guard-rejection.sql`
- `GUILD_FEATURE_REVIEW.md` (this file).

The settled client sources and old test suites were not edited or rerun. Both protected client SHA-256 values still match the prior settlement: page `2eee16f7797f79f0516843a554199764be4645ebcb780e9ad6ff16b3efcd077c`; service `4cf5d0b0ce3dab21630168dc24f85329969154a5b18bc44414f62ad9817cfb8d`. Historical migrations, other repairs, shared/AI/recovery/admin endpoints, `paxi-alerts`, package files and parent-maintained status reports remain untouched by this backend assignment. No SQL statement, SQL/financial transaction, native fixture, initialization, live DB/MCP call or deployment was executed.

## Actual connection trace

`client/src/app/router/AppRouter.tsx` lazily loads the named `GuildBoardPage` export at `/guilds`, nested under `AppShell`. The routed page is not a legacy alternate screen. It owns its React state; there is no separate guild query hook. It calls `guildService.ts`, which uses the existing shared Supabase client **directly via RPC**, not an invented guild Edge Function. Public avatar cosmetics remain an optional read through `getEquippedAvatarCosmetics`.

The page still invokes the existing `ensure_current_guild_war` on initial season/account load. That RPC may create/activate the server's **zero-prize** current-week window; it is not a client prize grant. Manual/realtime refreshes now read existing wars instead of repeatedly invoking this write. A failure there no longer prevents unrelated board/membership reads.

## Feature-by-feature status

“Connected” below means an existing client-to-source contract was traced. “Offline tested” means the actual service/component source ran against in-memory transport/hook doubles. **Every feature remains authenticated/backend acceptance-untested.** No mocked response proves a deployed RPC, RLS policy, race, payout or real Telegram behavior.

| Feature / interaction | Actual existing connection and authority | This round's evidence / remaining limit |
| --- | --- | --- |
| Board / ranking / search | `get_guild_board(season,20)`, server contribution ordering | Connected; offline tested loading, failures, malformed data, current-account isolation and out-of-order refresh. Search only filters the returned top 20, not all guilds; this is not pagination or a global directory. |
| Own guild / membership / role | `get_my_guild(season)` | Connected; strict row/role/season validation, unknown membership disables create/join. Corrected the TS projection: this RPC does not return `total_contribution`. No local role is promoted to authorization. |
| Creation | `create_guild`; SQL transaction inserts guild, debits canonical wallet by 1,000 PTS and inserts leader membership | Connected; offline tested validation, normalization, duplicate-click lock, response confirmation, draft preservation, wallet **read** refresh and separate post-success refresh errors. No real debit or fee acceptance was executed. A lost response is uncertain, not proof of failure; UI instructs refresh before trying again. |
| Join | `join_guild(guildId)`; server checks membership, guild state and capacity under a guild row lock | Connected; offline tested row acknowledgement, server denial and double clicks. Board projection omits `status`/`member_limit`, so full/paused availability remains a server decision; no invented availability field or local membership grant was added. |
| Leave | `leave_guild(guildId)` | Connected for non-leaders; offline tested boolean acknowledgement and room clearing after confirmation. Leaders remain blocked, now with honest guidance that transfer is unavailable in this app. |
| Leadership transfer / guild disband / edit guild | No corresponding control or callable contract found in this client/service trace | **Not implemented**, not silently claimed to work. No new endpoint or client-only transfer added. |
| Chat reads / post | `get_guild_chat_messages`, `post_guild_chat_message` | Connected; offline tested normalized limits/body, room-scoped responses, saved failed draft, no automatic resend, explicit uncertainty, confirmed-row deduplication and stale account/unmount rejection. Newer SQL has member/mute/3-second rate checks; SQL behavior is not executed evidence. Latest 80 messages are requested; no older-message pagination exists. |
| Realtime chat | `guild_messages` `postgres_changes` filtered by guild ID; historical publication setup exists | Connected in source; offline tested channel filter, status changes, cleanup and membership/role refresh. UI says connected only after `SUBSCRIBED`, otherwise offers manual refresh. **Actual subscription/RLS/soft-delete delivery is unverified and has the policy risk below.** |
| Unread / mark-read / browser title | `get_guild_chat_unread_count`, `mark_guild_chat_read` | Connected; offline tested explicit true acknowledgement and re-reading current unread instead of forcing zero. Jump badge counts actual new message IDs, not refresh events; deleting newest message no longer fabricates an arrival. Real browser hidden-title/scroll behavior is not DOM-tested. |
| Roster / search / role filter / profile panel | `list_guild_members`; selected profile reconciled to newly fetched rows | Connected; offline tested role visibility and removal of stale selected members. `is_active` is the server's recent-login heuristic (five minutes), **not realtime online presence**. No independent presence service exists. |
| Officer/member role change | `set_guild_member_role` | Connected; leader-only UI and server RPC, never local role assignment. Offline tested allowed response shape, denial and no optimistic role success. Self/leader targets are excluded from client controls. Leadership transfer is expressly not supported by this RPC. |
| Mute/unmute | `mute_guild_member(...,60)`, `unmute_guild_member` | Connected; duration validation and timestamp/boolean acknowledgements offline tested. Leader-only controls mirror newer RPC policy; active mute dates choose the mute/unmute action. Legacy bypass risk below means client tests cannot establish complete moderation security. |
| Remove member | `kick_guild_member` | Connected; leader-only controls; target/boolean acknowledgement and error handling offline tested at service boundary. Newer SQL clears membership/mutes/read state and writes moderation audit; SQL atomicity is unexecuted. |
| Remove message | `delete_guild_message` | Connected; leader/officer UI, soft-delete boolean acknowledgement offline tested. Mutation refreshes authoritative data; no fake deletion on a failed/null response. Legacy-read bypass remains open below. |
| Updates / announcement publishing | `get_guild_announcements`, `create_guild_announcement` | Connected; leader-only publish, length validation and row confirmation. Offline tested global error visibility and confirmed publish plus failed refresh as distinct outcomes; no accidental repeated publish. No edit/delete-announcement contract is offered. |
| Wars / history / score / prize pool display | `get_guild_wars`; canonical `guild_war_scores` rows | Connected; offline tested data validation, unavailable-vs-empty, scheduled opening date and selecting one current war ID instead of mixing older active scores. SQL date-only boundaries are formatted in UTC to avoid previous-day display. Active rank remains unset when server returns null; no rank or prize is fabricated. Displayed pool is configured `prize_pool_tokens`, **not proof of funding**. |
| Contribution analytics | `get_my_guild_war_contributors`; also consumed by `dashboard/components/GuildWarContributorCard.tsx` | Existing read-only service retained; finite bounded limits and response failure tests, plus scoped consumer typecheck. The separate dashboard component was inspected but not edited or accepted in a real account. Contribution scores are only server-derived; no client contribution credits were introduced. |
| Ordinary War settlement / payouts | `paxi-alerts` -> `settle_due_guild_wars` -> `settle_guild_war_prizes` | Source-connected service-role path, **not called or runtime tested** in this round. Newer definition replaces the obsolete historical settlement, uses configured tokens and wallet ledger with payout-row idempotency. Funding-policy gate below remains open. There is no player payout/claim button on `/guilds`. |
| VIP campaigns / dedicated pools | Existing `admin-guild-vip-campaigns`, `guild_vip_campaigns`, `settle_due_guild_vip_campaigns`; scheduled after ordinary wars by `paxi-alerts` | **No `/guilds` campaign/pool management UI**. Admin-owned integration inspected read-only, not edited, invoked or accepted. Dedicated pool debit logic exists in source, but the wrong-column defect below blocks a working claim. No simulated campaign/pool success or grant was added. |
| Guild invitations / accept invite / share invite | No guild invite RPC/table/player control found by client/function/migration trace | **Not implemented** in this feature. Existing administrator invitations/referral links are not guild invites. No fabricated invite support or successful share control was added. |

## Demonstrated client repairs

- Error/status feedback is above the tabs, so moderation and announcement failures are no longer invisible when those tabs are open.
- Null/false/malformed write responses no longer become successful leave/read/moderation/creation messages. Missing read payloads no longer become an empty board or “not in a guild.” Existing RPC signatures are preserved.
- Create/join/send/moderation actions have a synchronous per-scope duplicate-submit guard. Account/season changes, unmounts and late/out-of-order responses cannot repopulate old rooms or refresh another account's wallet.
- Data refresh disables mutation controls without destroying an already-mounted chat scroll container. Drafts/selected member state are cleared on membership/account changes; selected profiles reconcile with returned roster rows.
- Successful server writes and subsequent read failures are reported separately. No mutation is automatically retried.
- No local balance debit/credit, authority override, permission grant, score contribution or prize settlement was introduced.

## Backend findings reported to parent — original source findings

These are source-level findings, **not live catalog verification**. Deployed definitions/ACL may differ. Findings 1–3 subsequently received narrow backend source-preparation ownership; the guarded additive file below is prepared but **not applied**, so runtime risk is not claimed resolved. Findings 4–5 remain explicit owner decisions. Native PostgreSQL regression and separate release authorization are still required.

1. **Membership RLS self-reference / likely recursion.** `supabase/migrations/20260822130000_guild_chat_and_moderation.sql:84–92` defines `guild_members_member_read` using an inner query on the same protected `guild_members` relation. No subsequent migration replacement was found. Direct membership reads and chat realtime RLS predicates can encounter recursive-policy failure. Definer RPC reads are distinct; mock RPC success does not validate the policy. An additive replacement is now prepared below; native execution remains blocked/unrun here.
2. **Legacy moderation/privacy bypass.** `supabase/migrations/20260816200000_guilds_and_wars.sql:362–417` defines legacy `get_guild_messages` without `is_deleted` filtering and legacy `post_guild_message` without the newer mute/advisory-lock/rate-limit logic. `supabase/migrations/20260822152000_harden_legacy_guild_rpc_execution.sql:19–22` still grants both to `authenticated`. Their safer search path/authentication requirement does **not** make them equivalent to newer chat rules. A caller can bypass the repaired UI by invoking the legacy functions. Do not claim complete chat moderation/privacy until backend ownership addresses this.
3. **VIP settlement references a missing column.** `supabase/migrations/20260823010000_telegram_tasks_and_guild_vip_campaigns.sql:189–223` sums `gce.points`; canonical `guild_contribution_events` in `20260816210000_guild_war_contributions.sql:5–15` defines `contribution_points`, not `points`. No later column rename/redefinition was found. The `paxi-alerts` call at `supabase/functions/paxi-alerts/index.ts:153` can fail when an eligible campaign reaches that code path. The shared alert handler/admin files were not edited.
4. **Ordinary War prize funding is not tied to a dedicated pool.** Latest ordinary settlement in `supabase/migrations/20260822000000_production_completion.sql:100–181` uses `prize_pool_tokens` then credits `wallet_adjust_balance`, without the dedicated `reward_pool_deduct` mechanism used by VIP campaigns. The zero-prize automatic window does not spend, but nonzero configured prizes need owner-confirmed funding/economics review. Do not silently retrofit or change payout amounts/splits in the client.
5. **Cross-season membership/product mismatch.** `20260816200000_guilds_and_wars.sql:34,170–205,234–235,279–280` enforces one guild per user globally while `get_my_guild` is season-filtered. A member of an older season can appear guildless in the current-season screen yet be rejected on create/join. There is no supported client transfer workaround; product/backend policy must decide the intended behavior.

Other limits: `get_guild_wars` limits joined rows rather than distinct windows, so a large season may truncate history. Active rank is only a persisted nullable projection; the contributor RPC computes a different read-only live ranking. No code here silently reconciles payout/ranking policy. The old `20260816220000_guild_wars_settlement.sql` hard-coded/obsolete settlement is superseded by `20260822000000_production_completion.sql`; it is not falsely reported as the effective latest implementation.

## Authorized backend source preparation — CODESETTLED, not native SQL acceptance

The effective latest source definitions, policies, result contracts, identity mapping and ACL statements were re-inspected before writing. The inspected source inventory and full install assumptions are in `tests/guild-review/backend/README.md`. The `supabase`, `supabase-postgres-best-practices` and PAXI safety skills were loaded. Only public official documentation was consulted; no project API, credentials, live catalog or MCP was accessed.

The prepared repair is deliberately limited to:

1. **Recursive member RLS:** create one narrow, stable `guild_chat_private.is_current_user_guild_member(uuid)` SECURITY DEFINER boolean lookup with fixed `pg_catalog, pg_temp` path, fully qualified data references and server-side `current_user_id()` resolution. No caller-user-ID argument. Strip default PUBLIC/anon/service/other non-owner execution and grant authenticated only schema USAGE/helper EXECUTE. Alter only the existing membership policy predicate. Keep table grants, ownership, RLS flags and the existing soft-delete message policy unchanged; no broad query is converted to definer access.
2. **Legacy RPC parity:** preserve reader signature, default 50/cap 100, descending order and five-column output; delegate to the latest `get_guild_chat_messages`. Preserve poster signature and the full `public.guild_messages` composite; delegate **once** to latest `post_guild_chat_message`, then return only that inserted ID/guild/server-resolved author. This reuses membership, mute, advisory lock, shared three-second throttle and soft-delete rules, without duplicate business logic or audit writes. The legacy reader intentionally changes unauthorized empty results into the canonical membership/authentication denial.
3. **VIP wrong column:** require the reviewed body and replace exactly five `gce.points` tokens with `gce.contribution_points` in its installed definition. Static checks verify the corrected body is otherwise byte-identical. Allocation, splits, rounding, remaining-pool debit, prize/eligibility/time-window logic, ledger keys, authorship/audit and service-only execution are not redesigned.

**Guarded-install assumptions, not verified deployed facts:** the installer must already own the seven inspected functions/three tables and bypass RLS. Function bodies/signatures/defaults/security/search paths/planner defaults, existing execution ACL boundaries, policy sets/predicates/roles, message composite and contribution column must match the reviewed baseline. Unsafe raw client data grants also reject. No ownership/grant changes are made to existing objects to force installation. Existing function OIDs/owners/ACLs are checked after replacement. All preflight checks precede DDL in a single one-shot `DO`; an existing helper schema or unreviewed drift rejects instead of being overwritten. Gateway exposure and serialized deployment must still be independently verified. Even legitimate installed formatting/ownership/default-grant differences require review, not removal of guards.

**Prepared native fixtures remain UNEXECUTED.** They contain disposable-local name/host/acknowledgement gates and rollback-only drivers. They cover real-role member/outsider/unmapped/anon permissions, helper spoofing, native RLS reads, legacy shapes/equivalence, mutes/expiry, soft deletion/audit, both sequential cross-RPC throttle directions, VIP service permission/allocation/rounding/replay/eligibility/pool failures, and fail-closed body/ACL drift. They do not substitute mocks for actual SQL helpers. Native parsing/catalog deparser compatibility, execution, genuine two-session races, downstream-failure atomicity and actual HTTP/realtime acceptance are **pending**. No native pass is claimed from source-text checks.

The parent verifier must await this new backend **source** CODESETTLED signal before integrating this assignment. This marker settles local source ownership only; it is not native SQL settlement, application of the repair or release approval. Ordinary War funding policy and global-versus-season membership remain unchanged owner decisions; no invitations, transfer or pool UI were added.

## Executed verification and limits

### New backend static checks (executed in this backend round)

```sh
NODE_OPTIONS=--require=./scripts/offline-network-guard.cjs node --test tests/guild-review/backend/*.test.mjs
```

**Latest result: exit 0, 20 tests, 20 passed, 0 failed/cancelled/skipped.** This is local source extraction/fingerprints, exact helper/wrapper and surgical VIP replacement contracts, fixture include/gating/coverage checks, protected client hashes and whitespace checks (including the new untracked repair/backend files). It is **not** a SQL parser, catalog inspection, executed helper/RLS/ACL test or runtime payout result. The first run had 18/19 passing: an overbroad test regex mistook `TRUNCATE` inside a privilege-check string for an SQL statement. That test was corrected; a subsequent 19/19 pass was followed by the latest 20/20 pass with the untracked-file whitespace check. No SQL was run in any attempt.

`git diff --check -- supabase/repairs/guild_chat_and_campaign_repairs.sql tests/guild-review/backend GUILD_FEATURE_REVIEW.md` exited **0**. `git diff --exit-code -- supabase/migrations` exited **0**, and scoped status showed no migration changes. Git alone does not check untracked-file contents; the new source suite performs that repair/backend whitespace check explicitly. Scoped status confirmed branch `phase-a`; the pre-existing client modifications remain present, with their prior hashes verified rather than discarded.

### Retained completed client verification (not rerun)

Latest guild source run:

```sh
NODE_OPTIONS=--require=./scripts/offline-network-guard.cjs node --experimental-strip-types --experimental-vm-modules --test tests/guild-review/*.test.mjs
```

**Exit 0: 62 tests, 62 passed, 0 failed/cancelled/skipped.** This is 31 component/hook-closure tests and 31 service/transport tests. These are new focused tests, not the unchanged historical 129-Vitest/266-Node suites, and must not be added into a claimed settled full-suite total without fresh discovery/integration. An earlier first run failed due to a missing `Fragment` export in the new harness; that harness defect was fixed. The subsequent 59-test pass was superseded by the latest 62-test source run.

The first app-wide `pnpm exec tsc --noEmit -p tsconfig.app.json --pretty false` exited 2: it exposed guild nullable/war-status typing issues (fixed), and parent-owned `AppShell.adLifecycle.test.tsx` possibly-undefined callback diagnostics. That file was left untouched. After the guild fixes, a TypeScript compiler-API check loaded the real `tsconfig.app.json`, created the complete program, and filtered **pre-emit** diagnostics to `features/guilds/**` plus its `GuildWarContributorCard.tsx` consumer: **exit 0, diagnosticCount 0**. This is scoped typecheck evidence, not a claim that the earlier full-app command passed. Parent's final verifier owns current whole-app integration.

No unchanged old full test suite/build was rerun. No authenticated browser, React DOM, physical Telegram WebView, real realtime transport, database policy/ACL test, PostgreSQL race test, provider test or payout test was performed by either guild round. PostgreSQL remains **BLOCKED under the documented PRoot environment**, not passed; no remote database was attached as a workaround. Offline doubles validate client behavior/contracts, not deployed backend support. No current-Supabase client API implementation was added. The original client review used repository contracts offline; the backend source-preparation round additionally consulted public official documentation, not live project services.

**Release remains closed** pending native acceptance and separately authorized application of the three prepared fixes, owner decisions for the remaining findings, stable native PostgreSQL execution, separately authorized non-production authenticated acceptance (including negative/role/membership/mute/soft-delete/replay cases), Telegram/browser/device checks, schema review and explicit deployment approval.
