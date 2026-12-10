# PAXI public-information admin AI — local implementation review

Review / official-document fetch date: **December 3, 2026**. Working copy: `/tmp/opencode/paxi-phase-a-20261202T090240Z/work`, branch `phase-a`. Extensive pre-existing uncommitted work is preserved. Nothing in this report establishes deployed-source parity.

## Current decision and acceptance boundary

**December 4 continuation:** see `MIGRATION_FOLLOWUP_20261204.md`. Local source now
avoids awaiting a stalled failed-provider body cancellation hook. Quota SQL adds
installation timeouts, a PostgreSQL 17+ gate, an API-exposure hint check, and atomic
effective client/service privilege rejection after arbitrary-default ACL cleanup.
The native runner includes inherited `service_role` contamination and installation
rollback checks; it has **not** executed SQL on the PRoot host. Earlier focused
totals below remain historical; current verification is attributed in the follow-up.
Read-only production catalogue/health inspection occurred in the parent task, but
no AI provider inference, quota installation, permission/key setup or deployment.

The owner expanded the completed absence audit into an **admin-only, public-information help + generic draft-template implementation**. Local code is now present. It is **default off, unenabled, undeployed and not operationally accepted**. This is not a private operations assistant, dashboard analyst, player chatbot or account-support agent.

The former absence finding was correct only at the **preimplementation December 3 baseline**: 519 scanned source files, zero detected AI integration indicators, zero declared AI SDKs; eight audit tests passed. It is **not** the current-source conclusion. The current inventory deliberately requires the actual bounded implementation; existing guild chat, Telegram command handling, dashboard counts, operational alerts and PAXI Shield remain ordinary non-AI interfaces. In particular, `paxi-alerts` has settlement/maintenance behavior and is not an assistant tool.

The only additional existing application path coordinated for integration was `client/src/features/admin/pages/AdminDashboard.tsx`. It received only the new section import, section-union member and menu entry gated by both dedicated capabilities. Dynamic boolean permission maps required no permission-schema/editor changes. No admin permission grants were added or applied. Other admin sections and shared session validation were not edited.

## Implemented scope and ownership

| Path | Local change |
| --- | --- |
| `client/src/features/admin/pages/AdminDashboard.tsx` | Minimal live admin-section import/type/menu wiring; both AI permissions required. This file already contained unrelated changes, which are preserved. |
| `client/src/features/admin/components/sections/AiAssistantSection.tsx` | New fixed-selection public-help panel, explicit Generate, configuration states, cancellation and mounted-only plaintext results. |
| `client/src/features/admin/services/adminAiService.ts` | New fixed-endpoint, fixed-request browser service, bounded parsing, safe errors, cancellation and 18s browser deadline. |
| `supabase/functions/admin-ai-public-help/index.ts` | New actual Edge handler: strict contract, current authorization, configuration gates, quota reservation, fixed Gemini REST request and safe bounded response. |
| `supabase/functions/_shared/adminAiPublicHelp.ts` | New public editorial facts, fixed prompt builder, configuration checks and bounded output/body parsing. |
| `supabase/repairs/admin_ai_public_help.sql` | New forward, approval-gated quota proposal only; **never applied or connected to a database**. No historical migration edits. |
| `tests/ai-review/` | Evolved inventory plus actual-handler, browser-service, component-lifecycle and SQL-source checks; isolated offline Vitest and Edge type-check configuration. |
| `AI_FEATURE_REVIEW.md` | This updated review replaces the obsolete current-absence conclusion and retains its dated baseline. |

All files remain uncommitted for parent review. No dependency, lockfile, shared router, shared session-validator, other admin section, player/guild screen, environment file or live configuration was changed by this implementation.

Exact owned test/harness paths:

```text
tests/ai-review/ai-handler.test.mjs
tests/ai-review/ai-inventory.test.mjs
tests/ai-review/ai-panel.test.tsx
tests/ai-review/ai-service.test.ts
tests/ai-review/ai-sql-source.test.mjs
tests/ai-review/edge-runtime.d.ts
tests/ai-review/handler-fixture.mjs
tests/ai-review/inventory.mjs
tests/ai-review/tsconfig.edge.json
tests/ai-review/vitest.config.ts
```

### Public-only contract

- POST body is exactly `sessionToken` plus `action: status`, or `sessionToken`, `action: explain | draft_template` and one fixed `topic`. Unknown fields, invalid enums, arrays, malformed JSON and oversized bodies fail before any provider call. Inputs are capped at 2,048 bytes; session tokens at 512 characters.
- Topics: `general_navigation`, `mining_help`, `checkin_help`, `task_help`, `guild_help`, `support_help`. Drafts are generic support-reply templates, not task/announcement publication or individualized replies.
- Static editorial facts were derived only from public-facing route/screen concepts: `AppRouter.tsx`, the Mining/Check-in/Tasks screens and the public Guilds surface. They contain no reward values, operational acceptance claims, live state, account details, recovery promises, fees or payouts. Source version: `public-ui-help-2026-12-03-v1`.
- The server expands enums to fixed strings. **No browser text, identifiers, tokens, wallet information, evidence, logs, database content, caller context or metadata goes into the provider body.** The provider key is only an authentication header. The admin ID is used only by the internal durable quota RPC.
- No history, freeform prompts, attachments, submitted URLs, arbitrary functions/endpoints, model selection, tools, search, grounding, SQL, database broker or mutations exist in the assistant contract.

### Authorization and runtime behavior

1. Every status/generation request calls the existing `_shared/adminSession.ts` validator. It checks the current active account, session expiry and current boolean permissions. The handler requires **both** `ai_assistant.view` and `ai_assistant.ask`; broad dashboard/settings permissions never substitute. There are no approved private sources, so even AI-only permissions expose only the fixed public material.
2. The browser uses the dedicated permissions only for visibility and controls, never as server authority. No default role receives either capability.
3. The model is the single literal allowlisted `gemini-3.5-flash-lite`. REST endpoint is fixed to `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent`. Authentication uses `x-goog-api-key`, never query-string auth. Redirects are rejected. No SDK, tool registration, paid fallback or retry path was added. REST/model grounding: [G1], [G2].
4. Provider fetch **and body consumption** are subject to one 12s abort deadline. Bodies are capped at 16,384 bytes; output at 512 configured tokens and 4,000 characters. Non-STOP, malformed, empty, safety-blocked, tool/thought/grounding/citation-bearing, HTML/link and oversized output fails closed. Raw provider/database/request errors are neither returned nor logged.
5. Disabled/unconfigured/quota-failed requests do not invoke the provider. 429/5xx, network failure, timeouts and malformed output return stable generic codes without fabricated content or automatic retries. A finish-RPC failure suppresses otherwise valid text.
6. Results carry server `generatedAt`, a static-source label/version, `advisory: true` and `manualReviewRequired: true`. The UI renders text in a plain `<pre>`, not HTML/Markdown/link rendering. No generated text is auto-saved, published, persisted to storage or sent to any other application action.
7. A synchronous pending-request ref guards repeat clicks before rerender. Request generations, store subscriptions, expiry handling, abort signals and unmount cleanup reject cancelled/old-session/old-request responses. Cancelling locally cannot guarantee remote processing stopped and may still consume quota; the UI says so.

## Default-off configuration and owner eligibility gate

All following are **server-only identifier names**, not configured values. No secret/environment contents were inspected or changed.

| Identifier | Required owner meaning before enabling |
| --- | --- |
| `PAXI_ADMIN_AI_ENABLED` | Exactly `true`; otherwise the feature remains disabled. |
| `PAXI_ADMIN_AI_API_KEY` | Dedicated owner-controlled key for the intended billing-disabled free-tier project; never `VITE_*`, browser storage, source or logs. |
| `PAXI_ADMIN_AI_ACK_FREE_TIER_DATA_USE` | Exactly `true`: the owner accepts applicable unpaid-service data handling; only static public information may be sent. |
| `PAXI_ADMIN_AI_ACK_BILLING_DISABLED` | Exactly `true`: the owner has independently confirmed billing is disabled for the actual project/key. |
| `PAXI_ADMIN_AI_ACK_CLIENT_AUDIENCE_18_PLUS_BUSINESS` | Exactly `true`: the owner has assessed the **actual API client**, its intended and likely audience, adult eligibility and professional/business use. This is not just an operator-age check. |
| `PAXI_ADMIN_AI_ACK_CLIENT_REGIONS_FREE_TIER_ELIGIBLE` | Exactly `true`: the owner has assessed all regions in which the actual client is available and confirmed unpaid-service eligibility. |

**These are operational attestations, not automatic legal/billing verification or a free-cost guarantee.** An admin section embedded in a Telegram Mini App does not itself prove the actual client qualifies. Terms effective **March 23, 2026** address both adult API users and clients intended for, or foreseeably used by, minors. They limit use to professional/business purposes and require **Paid Services** for client availability in the **EEA, Switzerland and UK** [G3]. Those paid-only regional conditions are incompatible with this billing-disabled free-tier design. If actual audience/availability cannot satisfy the owner review, leave the feature disabled; this code does not implement age assurance, geofencing or paid-mode substitution.

The fetched model/pricing documents list Standard free-tier input/output and product-improvement use [G1], [G4]. This does not establish this project's free-tier access, billing state, quota availability, current charges or compliance. No live provider call, Google account inspection or billing verification occurred. The model is not configurable, there is no paid fallback, and local quotas bound feature attempts—not money or other project consumers.

`status: ready` means only that configuration/key/attestation checks passed for that request. It is not provider connectivity, billing, legal, SQL-installation or end-to-end readiness. Each Generate must still pass authorization and durable quota reservation. A missing reserve RPC deliberately blocks inference.

## Durable quotas: SQL proposal, not native acceptance

`supabase/repairs/admin_ai_public_help.sql` is a forward-only transaction with a deliberate custom-setting approval guard. It fails unless a separately authorized operator deliberately inserts the documented transaction-local approval setting. It creates a new private schema and fails on name collisions rather than assuming existing objects are trustworthy. It is **not installed**.

- Private `usage_buckets` and `leases` tables have enabled + forced RLS and no client policies. Schema/table privileges are revoked from PUBLIC, anon, authenticated and service_role; clients cannot inspect quota rows directly.
- Only the two reviewed public RPCs are granted EXECUTE to `service_role`; PUBLIC/anon/authenticated EXECUTE is explicitly revoked. SECURITY DEFINER functions use an empty pinned search path and qualified object names. Execution requires a separately reviewed trusted DB owner with BYPASSRLS. No admin-role capability, default grant or financial schema is changed. Function ACL guidance: [S2].
- Parent review identified arbitrary installer-default ACLs as a risk beyond stock roles. The proposal now enumerates actual schema/table/function ACL entries using `aclexplode` with `acldefault` fallback, revokes **every non-owner grantee** on exactly these five new objects (including grant options), then grants only the two service-role EXECUTE entries. Catalog postconditions reject any remaining non-owner schema/table ACL, unexpected function grantee/privilege/grant option or missing service grant. Global default privileges and unrelated objects are untouched. Role membership, trusted owner/superuser rights and effective privileges still require native review.
- One fixed global transaction advisory lock serializes reserve and finish. Day/minute checks, counter increments and lease insertion are designed to commit or roll back together. Limits are literal constants: **10 attempts/admin/UTC day; 50 globally/UTC day; 1/admin/UTC minute; 5 globally/UTC minute; 1 active/admin; 2 active globally**. Minute windows are fixed UTC buckets, not sliding windows.
- Leases last **45 seconds**, exceeding the 12s provider deadline. The handler rejects malformed or too-short reservations. Completed responses release only the lease; day/minute budgets are never refunded. Unknown network/timeout/cancel outcomes retain their lease until expiry. No retry is scheduled.
- Stored content is limited to quota subject UUIDs, day/minute counts, lease UUIDs and expiry timestamps. No prompt, output, provider key, session token, evidence or account context is stored. Expired leases and buckets older than the current UTC date minus two days are pruned on subsequent reservation attempts; no background maintenance was installed. Provider-side handling remains governed separately by the unpaid-service terms.

**BLOCKED:** native PostgreSQL parsing/execution, ACL/RLS behavior, UTC rollover, rollback and multi-session concurrency acceptance. PRoot limitations remain unresolved by design; no `initdb` retry, database attachment, MCP connection or schema application was attempted. Source assertions and mocked RPC results are not database acceptance. Before any enablement, the parent/owner must separately authorize and run native concurrency/denial/rollback/UTC/ACL tests and review service-only function exposure.

## Official source register

All sources below were fetched directly from official public documentation on **December 3, 2026**. Ordinary URL/source labels are used here, not unresolvable parent citation markers. No provider API inference request was made. A previously attempted search integration returned HTTP 402; direct official document fetches succeeded. The table records the actual requested URLs without inferring unreported redirect destinations.

| Ref | Source URL / observed date detail |
| --- | --- |
| G1 | https://aistudio.google.com/docs/models/gemini-3.5-flash-lite — stable model code and Standard free-tier listing; page identifies its model update as **July 2026**. |
| G2 | https://ai.google.dev/api/generate-content — stateless generateContent REST request/response contract. Publication date not specified in the fetched page. |
| G3 | https://ai.google.dev/gemini-api/terms — **effective March 23, 2026**; actual client audience, business use, regional availability and unpaid-service handling. |
| G4 | https://ai.google.dev/gemini-api/docs/pricing — free-tier/data-improvement distinctions; not project-specific billing evidence. |
| G5 | https://ai.google.dev/gemini-api/docs/text-generation — fetched for API context; its newer/stateful examples do not change the fixed model or introduce history into this implementation. |
| S1 | https://supabase.com/changelog.md — reviewed for relevant breaking changes; no Supabase SDK/dependency upgrade was made. |
| S2 | https://supabase.com/docs/guides/database/functions.md — function security/EXECUTE/search-path guidance. Publication date not specified in the fetched page. |

## Focused offline verification

Test fixtures use only synthetic identities, session tokens and keys. The actual Edge handler is loaded in an isolated VM with the **real shared session validator and real public prompt/output helper**; only Supabase I/O, provider fetch and clocks/timers are controlled. The outbound test independently specifies the exact expected static request for all **12** action/topic combinations and verifies there are no identifier/token/context values in that body.

Coverage includes inactive/expired/malformed sessions, current/revoked permissions, dashboard/settings-only denial, every missing configuration acknowledgment, status-without-generation, unknown/injection/context/URL/model/tool fields, absent/denied/malformed quota RPC, reserve-before-provider ordering, safe 429/5xx/network/malformed/safety/output failures, fetch and stalled-body deadlines, cancellation, finish failure and no retry/fallback/logging.

The browser tests execute the real service with synthetic fetch and the **real panel callbacks/effects** with a small deterministic React-hook harness. They cover explicit Generate, fixed selections, disabled/configuration/error handling, repeat clicks before rerender, cancel, stale cancelled response versus a newer request, unmount, session swap/loss, permission revocation, expiry and late status replies. This is not a DOM/browser/Telegram screen acceptance test.

### Final focused results — December 3, 2026

All commands below ran in the working copy shown above. No dependency installation or environment/secret reads were required. The browser test workers explicitly assert that the offline network guard is active before replacing fetch with a synthetic double.

| Exact command | Observed result |
| --- | --- |
| `node --require ./scripts/offline-network-guard.cjs --experimental-strip-types --experimental-vm-modules --test tests/ai-review/*.test.mjs` | **Exit 0; 22 passed, 0 failed/cancelled/skipped.** 12 real-handler tests, 8 evolved inventory/route tests and 2 SQL/ACL source tests. All 12 action/topic outbound combinations are independently checked within the handler test. |
| `NODE_OPTIONS=--require=./scripts/offline-network-guard.cjs node ./node_modules/vitest/vitest.mjs run --config tests/ai-review/vitest.config.ts` | **Exit 0; 2 files, 22 passed:** 14 real-panel callback/effect tests and 8 real-service tests. |
| `node --require ./scripts/offline-network-guard.cjs ./node_modules/typescript/bin/tsc --noEmit -p tsconfig.app.json` | **Exit 0**, no diagnostics. |
| `node --require ./scripts/offline-network-guard.cjs ./node_modules/typescript/bin/tsc --noEmit -p tsconfig.node.json` | **Exit 0**, no diagnostics. |
| `node --require ./scripts/offline-network-guard.cjs ./node_modules/typescript/bin/tsc -p tests/ai-review/tsconfig.edge.json` | **Exit 0**, no diagnostics. Uses the installed Supabase types and a narrow Deno type shim; not actual Edge-runtime/provider acceptance. |

**44 focused tests passed in the final runs.** Earlier eight-test audit-only evidence is historical, not extra implementation acceptance. The inventory tests now positively require the feature and its permission gates; the obsolete current-absence assertions have been removed.

The final SQL-source test covers non-stock default grantees and grant-option contamination with explicitly illustrative negative ACL fixtures. It verifies the actual proposal's general non-owner cleanup/postcondition source structure. These fixtures are **not a SQL interpreter or native effective-privilege test**. Missing/unavailable/denied/malformed quota and finish failures are independently exercised through the actual handler; all denied reserve cases show **zero provider calls**.

During iteration, the network guard correctly blocked Vite's default localhost DNS probe before any tests started. The isolated test config now uses an explicit loopback host without requiring a backend. A stalled-stream test initially signalled readiness on stream prefetch rather than on the handler read; its zero-prefetch fixture was corrected. The final runs above pass with no network allowance or skipped tests.

`git diff --check -- client/src/features/admin/pages/AdminDashboard.tsx` exited 0. A broader whole-file whitespace scan correctly identified the pre-existing trailing space on the dashboard's `type AdminSection =` line; it was deliberately not normalized. New/owned AI files are checked separately, rather than claiming unrelated pre-existing formatting was changed or repaired.

Full unrelated regression suites, rendered browser/Telegram acceptance, native PostgreSQL and live provider requests were not run. The parent final verifier retains responsibility for the full combined changeset after the AI/guild CODESETTLED signals.

## Remaining approval gates

1. Parent code/security review of this uncommitted changeset and fixed public editorial facts.
2. Separate owner assessment of actual API-client audience, business use, available regions, unpaid-service data handling and independently checked billing-disabled project/key. Leave off if any condition is unresolved.
3. Separate approval and native PostgreSQL acceptance/application of the forward quota proposal; the feature must fail closed until it is installed and tested.
4. Explicit dedicated permission assignment to eligible roles by an authorized owner; no assignment was made here.
5. Separately authorized non-production provider compatibility/output/safety and browser/Telegram lifecycle acceptance. All current provider responses are mocks, never live connectivity evidence.
6. Separate secret provisioning, enablement and deployment approvals. None is implied by local implementation or CODESETTLED.

No secrets were inspected/changed, no dependencies installed, no live provider inference/MCP/database connection made, no grants applied, no deployment performed, and no financial/account operation executed. Official public documentation fetches are not provider inference calls. Other agents' work is preserved but not certified by this review.
