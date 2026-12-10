# PAXI Pay — Database repair findings (local static review)

> **Current status correction:** this report preserves the database agent's
> original local-review scope. The parent subsequently applied only finding F1's
> specifically owner-approved VIP repair as migration `20261202151921`,
> `fix_vip_status_column_ambiguity_20261202`, and checked its definition/ACL.
> Other findings are not thereby repaired or approved. See
> `CURRENT_REPAIR_STATUS.md` for current evidence and limits.

**Date:** 2026-12-02
**Reviewer:** database subagent (parallel Phase A repair)
**Scope:** local SQL migrations, parent-owned repair SQL, and read-only source inspection. No live tools, no database writes, no installs, no deployment, no financial actions.

## 0. Evidence basis and limits

- Local migration set: **148 files**, `20260706120000_…` through `20261201000000_task_permissions_for_admin_roles.sql`.
- Parent-captured live facts are accepted as given: project `season0`; live latest migration `20261201040959`; 116 public tables all with RLS; service-only RPC ACL for `claim_idempotency_key`, `start_mining_session`, `claim_mining_session`, `request_withdrawal`, `admin_review_withdrawal`, `admin_review_bsc_deposit`; `UNIQUE(scope, idempotency_key)` with nullable `user_id`; no unique mining-active constraint; 21 anon / 49 authenticated `SECURITY DEFINER` warnings; 15 mutable `search_path` warnings; `get_my_vip_status` live HTTP 400 ×9 in 24 h from ambiguous `is_active`.
- **Important caveat:** the live-only migration `20261201040959` is **not present** in this working copy. Every "effective definition" below is derived from local migrations only. Parent must verify that `20261201040959` did not redefine any function or table cited here before acting.
- Effective-definition rule used: the **last** `create or replace function` wins for the body **and** its `SET search_path`; a later standalone `ALTER FUNCTION … SET search_path` overrides only the search_path. Both are tracked below.
- Classification: **CONFIRMED FAILURE** (observed live failure with local root cause), **CONFIRMED STRUCTURAL** (code/constraint absence proven locally; exploit not observed), **HARDENING REGRESSION** (project standard weakened locally; no confirmed failure), **THEORETICAL** (plausible mechanism, no observed occurrence), **UNRESOLVED POLICY** (conflicting authoritative values), **VERIFIED INTACT** (checked, no change needed).

## 1. Priority summary

| ID | Priority | Class | Finding | Live migration required? | Proposed owner |
|---|---|---|---|---|---|
| F1 | P0 | CONFIRMED FAILURE | `get_my_vip_status` ambiguous OUT-parameter columns | **Yes** (parent repair already written) | Parent — SQL migration owner |
| F2 | P1 | CONFIRMED STRUCTURAL | No DB-level single-active-session guard; concurrent mining starts | **Yes** for SQL fix; **No** if backend serializes | Parent — SQL owner; backend owner for alternative |
| F3 | P1 | THEORETICAL (high impact) | Idempotency keys globally scoped, not owner-bound | **No** for backend namespacing; **Yes** for SQL-level fix | Backend owner (parent) |
| F4 | P2 | HARDENING REGRESSION | `request_withdrawal` / `claim_task_reward` effective search_path reverted to `public` | **Yes** | Parent — SQL owner |
| F5 | P2 | THEORETICAL (advisory-level) | Identity/helper `SECURITY DEFINER` functions still publicly executable | **Yes** | Parent — SQL owner; frontend owner to confirm no client RPC |
| F6 | — | PARTLY RESOLVED POLICY | Owner confirms **2.00 USDT minimum** on December 3; historical fee conflict remains, preserve existing configured fee | **Verify live minimum; no fee change authorized** | Product/finance owner, then parent |
| F7 | — | VERIFIED INTACT | Task IDs/progress/pools, XP single path, mining claim-time semantics, BSC controls, role seed | No | No action |

## 2. Findings detail

### F1 — P0, CONFIRMED FAILURE: `get_my_vip_status` ambiguous column reference

**Exact references**

- `supabase/migrations/20261004000000_fix_vip_expiry_status_read.sql:6-13` declares OUT parameters `is_active` and `expires_at`.
- `supabase/migrations/20261004000000_fix_vip_expiry_status_read.sql:25-30` runs `update public.vip_memberships set is_active = false where user_id = v_user_id and is_active = true and expires_at …` with **unqualified** `is_active` / `expires_at`. In PL/pgSQL those names are also OUT-parameter variables, so the statement raises `column reference "is_active" is ambiguous` (SQLSTATE 42702) on first execution under the default `plpgsql.variable_conflict = error`.
- Client call site: `client/src/features/vip/services/vipService.ts:127` (`supabase.rpc('get_my_vip_status')`).
- Live impact supplied by parent: 9 HTTP 400 errors in 24 h — consistent with this root cause.

**Actual risk:** VIP status reads fail outright; lazy expiry of stale memberships never runs; any UI/entitlement depending on this RPC fails closed or shows stale state. No balances are changed by the failure.

**Minimal safe local fix (already written by parent; reviewed, not edited by me):** `supabase/repairs/fix_vip_status_column_ambiguity.sql:26-31` aliases the target as `membership` and qualifies every predicate (`membership.is_active`, `membership.expires_at`). It preserves `set search_path = pg_catalog, public` (line 17), the server-time expiry rule, the SELECT shape, and the `revoke … from public, anon; grant … to authenticated` ACL (lines 51-52). This is the correct minimal fix; no membership policy, multiplier, or economics change.

**Live migration required:** **Yes** — the confirmed production failure is only resolved by deploying the forward SQL. Owner: parent (SQL migration owner). Verification artifact `tests/database-repairs/vip-status-assertions.sql:1-80` already covers caller expiry, non-member, null-expiry, ACL and identity-rejection cases; it does not replace live HTTP verification.

---

### F2 — P1, CONFIRMED STRUCTURAL: no DB guard against concurrent mining starts

**Exact references**

- `supabase/migrations/20260706120700_mining.sql:45-62` creates `mining_sessions` with **no** unique/partial unique constraint; `:64-65` adds only non-unique `(user_id)` and `(user_id, status)` indexes. A repo-wide search finds no later `create unique index` on `mining_sessions`.
- `supabase/migrations/20260706150000_mining_engine.sql:80-84` checks `exists (… status = 'active')` and `:142-149` inserts a new active session — a check-then-insert race with two distinct idempotency keys.
- Same migration `:117-140`: cooldown and daily-cap checks use the same unguarded read-then-act pattern.
- Guard trigger `supabase/migrations/20260706150000_mining_engine.sql:24-42` is `BEFORE UPDATE` only; it does not constrain INSERTs.
- Effective claim body `supabase/migrations/20260816090000_free_points_vip_token_mining.sql:71-285` **does** lock the claimed row (`for update`, `:109-112`), enforces server-time completion (`:122-124`), caps billable time (`:147-151`), deducts pool before wallet credit (`:179-200`), and updates status through the guard GUC (`:264-271`). It cannot detect a second *active* session created by the race.

**Actual risk:** two concurrent `start_mining_session` calls for one user can create two active sessions; both later pass the claim checks and both credit reward/pool/XP/task progress. This also bypasses the daily cap and cooldown. Not observed live — classified structural, not a confirmed incident. The session-row lock protects duplicate *claims*, not duplicate *starts*.

**Minimal safe local fix proposal (SQL owner = parent):**

1. Preferred minimal, no data cleanup: add a per-user transaction advisory lock at the top of `start_mining_session` before the existence check, e.g. `perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));`. This serializes starts for one user and leaves cooldown/cap/reward semantics untouched.
2. Defense in depth after an owner-approved audit of pre-existing duplicate active rows: `create unique index mining_sessions_one_active_per_user_idx on public.mining_sessions (user_id) where status = 'active';`. Do **not** apply this blindly — `20260816090000:64-69` converted legacy active Free sessions' currency but never closed duplicate actives.
3. Backend-only alternative (no SQL migration): serialize start requests per user in the Edge function. Owner: backend owner.

**Live migration required:** **Yes** for options 1 and 2; **No** for the backend alternative.

**Preserve:** `for update` on claim, `now()` as sole clock, billable-time cap, currency snapshots, pool-before-wallet ordering, booster/XP single path, and task-event reporting.

---

### F3 — P1, THEORETICAL (high impact): idempotency keys are globally scoped, not owner-bound

**Exact references**

- `supabase/migrations/20260706140000_engine_foundations.sql:19-28`: `idempotency_keys(scope text, idempotency_key text, user_id uuid references users(id) nullable, …)` with `unique (scope, idempotency_key)` at `:27` — `user_id` is deliberately **not** part of the key.
- `supabase/migrations/20260706140000_engine_foundations.sql:116-136`: `claim_idempotency_key(scope, key, user_id)` is `SECURITY DEFINER`, `set search_path = public`, returns `null` on conflict; ACL service-only at `:152-155`.
- Retry path pattern, e.g. `20260706150000_mining_engine.sql:70-78` and `:186-194`, `20261003000000_fix_task_xp_double_credit.sql:24-34`, `20261017010000_usdt_withdrawal_policy.sql:51-59`: on `v_claim_id is null`, the function returns `get_idempotent_result(scope, key)` — i.e. the row **first** claimed under that key, irrespective of `p_user_id`.
- `supabase/functions/withdraw-request/index.ts:72-79`: `p_user_id` comes from `getAuthenticatedUserId` (server-derived; `supabase/functions/_shared/getAuthenticatedUser.ts:26-36` uses `auth.getUser()` + RLS), but `p_idempotency_key` is passed verbatim from the request body (`:56-57`). The same pattern exists in mining/task/checkin/spin functions.
- Honest clients currently generate random keys (`client/src/features/wallet/services/withdrawService.ts:147-150`, `client/src/features/mining/services/miningService.ts:212,219`), so no collision has been observed.

**Actual risk:** a client-supplied key that collides with another user's key in the same scope silently skips the caller's operation and returns the other user's stored row (e.g. a withdrawal request with destination address, or a mining session). Conversely, one user can permanently reserve a key that blocks another. Confirmed *design* property — **no confirmed exploit or incident**.

**Minimal safe local fix proposal (backend owner = parent):** namespace the key at the Edge boundary before the RPC, e.g. `p_idempotency_key = userId + ':' + clientKey` in each privileged function that accepts `idempotencyKey`. Server-derived `userId` is already available there. This preserves existing DB uniqueness and retry behaviour, needs no schema change, and keeps the service-only ACL. Coordinate a rollout so in-flight keys are not reformatted mid-retry. SQL-level alternatives (making uniqueness include `user_id`, or namespacing inside `claim_idempotency_key` plus all `get_idempotent_result` callers) require a live migration and backfill and are **not** recommended as the minimal fix.

**Live migration required:** **No** for the backend namespacing; **Yes** only if an SQL-level change is chosen.

---

### F4 — P2, HARDENING REGRESSION: effective `search_path` weakened for two functions

**Exact references**

- `supabase/migrations/20260823060000_harden_economic_definer_search_paths.sql:6-60` sets `search_path = pg_catalog, public` for 14 economic/admin functions, including `claim_task_reward` (`:42-44`) and `admin_review_withdrawal` (`:58-60`).
- **Regressed:** `supabase/migrations/20261003000000_fix_task_xp_double_credit.sql:6-15` redefines `claim_task_reward` with `set search_path = public` at **line 14**; as the later `create or replace`, it supersedes the hardening. ACL stays service-only (`:105-106`), body keeps the single XP path (`:70-72`).
- **Regressed:** `supabase/migrations/20260822163000_fix_withdrawal_status_and_ticket_policy.sql:18` had `set search_path = pg_catalog, public`, but `supabase/migrations/20261017010000_usdt_withdrawal_policy.sql:20-32` redefines `request_withdrawal` with `set search_path = public` at **line 31** (`:149-150` keeps the service-only ACL). `request_withdrawal` was not in the 08-23 hardening list, so the effective value is `public`.
- **Not regressed (do not "fix"):** `claim_mining_session` (`20260816090000:79` says `public`, but `20260823060000:34-36` is later and wins), `start_mining_session` (`20260706150000:59` + `20260823060000:30-32`), `admin_review_withdrawal` (`20260720000000:161` + `20260823060000:58-60`). Their effective search_path is `pg_catalog, public`.
- **Enum casts:** `20260822163000:82,113-114` used explicit `::public.withdrawal_status`; `20261017010000:94,137` drops them. The enum still exists (`20260706120100:39-46`), no column-type change was found, so this is **stylistic only** — no confirmed runtime failure.

**Actual risk:** divergence from the project's own hardening standard; likely contributor to the 15 live mutable-search_path advisories. No confirmed exploit. Body, economics and ACL are unaffected.

**Minimal safe local fix proposal (SQL owner = parent):** additive forward migration with only:

```sql
alter function public.claim_task_reward(uuid, uuid, text)
  set search_path = pg_catalog, public;
alter function public.request_withdrawal(uuid, public.currency_type, numeric, text, text, text)
  set search_path = pg_catalog, public;
```

Optionally restore the explicit enum casts in a separate body-changing migration only if the owner wants parity with `20260822163000`; do not combine with fee changes.

**Live migration required:** **Yes** to change effective database state.

---

### F5 — P2, THEORETICAL: identity/helper `SECURITY DEFINER` functions remain publicly executable

**Exact references**

- `supabase/migrations/20260706120200_core_users_and_seasons.sql:99-107`: `public.current_user_id()` — `SECURITY DEFINER`, `set search_path = public`, **no revoke anywhere**; resolves `auth.uid()` to `users.id`. It is used by many RLS policies (e.g. `:75-84`, `20260706130100_user_sessions.sql:39-56`), so its EXECUTE privilege must not be revoked without testing policy evaluation.
- `supabase/migrations/20260709000300_sprint11_admin_enhancements.sql:32-45`: `public.is_admin()` — `SECURITY DEFINER`, `set search_path = public`, **no revoke**; reads `admin_users` as definer. No client RPC call was found (only generated types at `client/src/features/…/database.types.ts:5781`).
- Same pattern (no revoke found) for `ensure_user_bootstrap` (`20260742000000:6`), `get_active_booster_multiplier` (`20260733000000:55`), `get_active_season_id` (`20260731000000`), `get_guild_board` (`20260822142000`), `get_leaderboard` / `get_my_leaderboard_rank` (`20260732000000`), `get_my_equipped_cosmetics` (`20260723000200`), `get_my_guild` (`20260816200000`), `get_vip_tier_availability` (`20260734000000`). Trigger functions (`trg_*`, `handle_new_user`) also appear in this set but are not directly callable via PostgREST.
- Contrast the already-hardened helpers: `supabase/migrations/20260822010000_revoke_legacy_wallet_helper_execution.sql:6-18` revokes `add_balance`, `deduct_balance`, `apply_reward_rate_bonus`, `award_airdrop_points`, `create_notification` from `public, anon, authenticated`.

**Actual risk:** Postgres grants EXECUTE to `PUBLIC` by default, so these definer functions are public RPC endpoints unless revoked. They run with definer privileges; even read-only ones can expose role/leaderboard/config facts or allow probing. This is advisory-level — no confirmed data exposure. The 21 anon / 49 authenticated live warnings cannot be mapped exactly without live introspection; these are source-confirmed contributors.

**Minimal safe local fix proposal (SQL owner = parent; frontend owner to confirm client RPC usage):**

- For non-RLS-dependent helpers (`is_admin`, leaderboard/guild/VIP-availability reads not called by the client): additive `revoke all on function … from public, anon, authenticated; grant execute … to service_role;` plus `set search_path = pg_catalog, public`.
- For `current_user_id()`: **do not revoke first**. Either convert to `SECURITY INVOKER` (the `users` SELECT policy already restricts to `auth_user_id = auth.uid()`) or keep definer but set `search_path = pg_catalog, public`; validate every RLS policy that calls it before any ACL change.
- Do not touch service-only financial RPCs — their ACLs are already correct (see F7).

**Live migration required:** **Yes** for any ACL/search_path change.

---

### F6 — UNRESOLVED POLICY: withdrawal economics must be decided by the owner (no value chosen here)

**Exact references**

- `supabase/migrations/20260740000000_launch_withdrawal_policy_and_addresses.sql:2,7-21`: USDT `$5` minimum, `fee_percentage = 10.000`.
- `supabase/migrations/20261017010000_usdt_withdrawal_policy.sql:9-18`: USDT `min_amount = 2.00`, `fee_percentage = 0.150`, `request_limit = 3`; `:114-115` computes `amount * (fee_percentage / 100)` → **0.15%**, not 10%.
- Docs still describe the older policy: `README_FINAL.md:14` ("$5 minimum … 10% fee"), `SPRINT_REMAINING_WORK_REPORT.md:53`, `E2E_TEST_MATRIX.md:97` (WAL-02 "10% fee"), `PAXI_PRODUCTION_AUDIT_REPORT.md:32`. `PHASE_A_HANDOVER.md:116` records this as unresolved.

**Actual risk:** live config, docs and acceptance tests disagree. Depending on which is authoritative, users are charged a different fee/minimum than documented. This is a **policy decision**, not a code bug I am entitled to resolve.

**December 3 owner resolution:** minimum is **2.00 USDT**; the latest local migration already declares this. Current README/acceptance guidance is aligned, while the citations above remain historical evidence. Live config cannot yet be inspected through the denied connection. **Do not pick 10% vs 0.15% or change configured fees.** No financial SQL is changed in this UI follow-up. Max amount/daily limit remain untouched.

**Live migration required:** only after the owner decision.

---

### F7 — VERIFIED INTACT (no action; do not "fix" these)

| Invariant | Evidence |
|---|---|
| Service-only ACL for key RPCs | `20260706140000:152-155` (`claim_idempotency_key`); `20260706150000:159-160` (`start_mining_session`), `:249-250` (`claim_mining_session`); `20261017010000:149-150` (`request_withdrawal`); `20260720000000:234-235` (`admin_review_withdrawal`); `20260824110000:333-336` (`admin_review_bsc_deposit`); `20260824143000:86-89,178-183` (BSC claim helpers) |
| Task IDs / progress / pools preserved | No `delete from public.tasks / user_task_progress / reward_pools / ledgers` in any migration; `20261106001000:9-15` retires a task via `update … set is_active = false` explicitly to keep history |
| XP single path | `20261003000000:1-5,70-72`: `grant_reward()` is the sole XP path; `tasks.xp_amount` not credited again; `20260735000000:31-32` bonus applies only to currency rewards; `20260816090000:240-262,273-274` mining XP/events use the same path |
| Mining ownership / lock / caps / claim-time | `20260816090000:109-124` ownership + `for update` + `now()`; `:147-151` billable cap; `:264-271` guard-triggered status update; `20260706150000:117-140` cooldown/daily cap (subject to F2 race only) |
| BSC independent review / exact amount / idempotent credit | `20260824143000:6-32,141-143,168-172`; `20260824110000:249-266` (reviewer ≠ depositor, BSC/USDT/chain 56), `:302-327` (`wallet_adjust_balance` key `bsc-deposit:<tx_hash>`), `:333-336` ACL; `admin-review-bsc-deposit/index.ts:22-23,76-81` permission check |
| Withdrawal self-review | `supabase/functions/admin-review-withdrawal/index.ts:86-90` rejects reviewer == requester (backend layer; DB layer has no equivalent — optional defense in depth only) |
| Role permissions | `20261201000000:6-17` grants `tasks` scope to Super Admin (view/edit) and Admin/Treasury Manager (view only); seed already aligned at `20260709000400:24,45,57` — the trailing comment at `20261201000000:19` is a no-op, not a missing update |

## 3. Effective definition chain (for parent's verification against live `20261201040959`)

| Function | Effective body (local) | Effective `search_path` | ACL |
|---|---|---|---|
| `claim_idempotency_key` | `20260706140000:116-136` | `public` (line 124) | service-only `:152-155` |
| `start_mining_session` | `20260706150000:52-157` | `pg_catalog, public` (`20260823060000:30-32`) | service-only `20260706150000:159-160` |
| `claim_mining_session` | `20260816090000:71-282` (supersedes `20260722000000`, `20260709000200`, `20260708090000`, `20260706150000`) | `pg_catalog, public` (`20260823060000:34-36`, later than body) | service-only `20260816090000:284-285` |
| `claim_task_reward` | `20261003000000:6-103` | **`public`** (F4) | service-only `:105-106` |
| `report_task_event` | `20260709000200:215-284` (adds achievement event; no XP credit) | `public` | service-only `:286-287` |
| `request_withdrawal` | `20261017010000:20-147` (supersedes `20260822163000`, `20260720000000`) | **`public`** (F4) | service-only `:149-150` |
| `admin_review_withdrawal` | `20260720000000:151-232` | `pg_catalog, public` (`20260823060000:58-60`) | service-only `20260720000000:234-235` |
| `admin_review_bsc_deposit` | `20260824110000:234-331` | `pg_catalog, public` (line 243) | service-only `:333-336` |
| `get_my_vip_status` | `20261004000000:5-48` (broken; parent repair pending) | `pg_catalog, public` (line 16) | authenticated only `:50-51` |

## 4. Review of parent-owned repair artifacts (read only; not edited)

- `supabase/repairs/fix_vip_status_column_ambiguity.sql` — **correct and minimal**. Qualifies all ambiguous UPDATE predicates via `membership` alias (`:26-31`), retains server-time lazy expiry, `pg_catalog, public` (`:17`), SELECT shape, and ACL (`:51-52`). No membership policy or multiplier change. Needs a live migration (F1).
- `tests/database-repairs/vip-status-fixture.sql` and `vip-status-assertions.sql` — sound disposable-Postgres coverage: one active status for a user with an expired + a future membership, no mutation of another user's row, null-expiry membership, expired-only, non-member, missing identity, and anon/authenticated EXECUTE assertions. Note: it validates the fixed function against a fixture, not against the live project; and it relies on PL/pgSQL's default `variable_conflict = error` to catch the original bug — that is the default and matches the live 400s. No changes proposed.

## 5. Recommended order for parent

1. Deploy F1 repair (confirmed failure) after verifying live `20261201040959` did not redefine `get_my_vip_status`.
2. Decide F6 economics with the owner; do not bundle it with security fixes.
3. Apply F4 additive `ALTER FUNCTION` fixes (no body/economics change).
4. Apply F2 serialization (advisory lock first; unique index only after duplicate-active audit).
5. Apply F3 backend key namespacing; then F5 ACL hardening with RLS regression tests.
6. Re-run advisors and confirm the anon/authenticated definer and mutable-search_path counts actually drop; local static review cannot verify live counts.
