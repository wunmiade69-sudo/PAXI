# PAXI Production-Readiness Scope

This document captures the user-supplied requirements received on 23 August 2026. It is a **scope and constraint record**, not an implementation-completion claim.

## Non-Negotiable Constraints

All balance changes, rewards, Guild War scoring and settlement, wallet/ledger accounting, VIP eligibility, task rewards, draw results, moderation, roles, mutes, Telegram identity, RLS, authenticated RPCs, and Edge Function authorization remain server-authoritative. The implementation must not create fake activities, fabricated notifications, invented rewards, demo balances, fake online states, or browser-selected economic outcomes. Any database change must be audited first, reuse canonical structures where practical, and remain backward-compatible.

## Guild Product Direction

The Guild feature should become a compact, mobile-first social/community product rather than an operations dashboard. The requested hierarchy includes a natural Guild header; un-clipped Overview, War, Chat, and Members navigation; real Guild activity; a competitive but data-backed War view; compact member rows and sheets; consistent SVG icons; deliberate empty, loading, and human-readable error states; and Telegram safe-area and keyboard-safe behavior.

Guild Chat must retain its server-authoritative role, mute, deletion, persistence, unread, and realtime behavior. Desired presentation improvements include left/right message alignment, selective leader/officer badges, date separators, muted/system states only where backed by persisted data, a lock-safe composer, pagination, unread jump behavior, and permission-aware message actions. Reply UI must not be fabricated if the message schema has no reply relationship.

## Production Operations Direction

The requested audit covers task management and manual verification; safe media support; booster events; notifications; Lucky Draw controls and history; operation-oriented admin settings; audited administrator actions; friendly insufficient-balance states; Wallet, Home, Spin, VIP, Guild, and transaction UX; and a repository-wide scan for client-authoritative economic logic.

Time-based notifications and automatic settlements require a separately assessed, durable scheduling approach; they must not be presented as completed solely through frontend work. External-provider, BSC, real Telegram multi-account, and real-time verification remain explicit acceptance gates.

## Verified Pre-Audit Context

At audit start, the current Guild implementation already includes authenticated server calls, realtime subscription cleanup, roles and mutes from server data, chronological chat, unread counting, member search/role filtering, message retry, and shared public equipped-cosmetic rendering. It should be refined rather than rebuilt. The current app also already has administrator service modules for numerous economic/configuration areas; whether each requested admin workflow is complete requires source and live-contract inspection.

## Administrator and Automation Audit Findings

| Surface | Verified current capability | Confirmed boundary / implementation priority |
|---|---|---|
| Administrator session | The active `/admin/dashboard` route requires Telegram-admin mode plus a current server-verified `sessionToken`. Most privileged clients use the shared authenticated function transport. | The legacy global-settings client duplicates the transport. Consolidate it onto the shared client to make the `{ sessionToken, mode }` contract uniform and prevent drift; retain session revalidation and never fall back to a password flow. |
| Tasks | Players can read active tasks, see server-owned progress, and claim through an idempotent Edge Function. | The administrator catalogue supports audited daily/weekly requirements plus constrained one-time Telegram and manual X/Reddit evidence tasks. Telegram membership and screenshot submission never complete a task in the browser or release a reward; only protected server paths may do so. |
| Manual task evidence | X/Reddit proofs are operationally reviewed screenshots rather than automatic social-network verification. | Evidence is limited to private JPEG/PNG/WebP files under 5 MB with signed upload/finalization validation, RLS, and short-lived authorized previews. A distinct active administrator must approve or reject; an approval alone may advance canonical task progress. A server-only final-decision trigger creates a private in-app notice but cannot alter the decision, task, claim, reward, or media access. This does not create a general public-media pipeline or prove an external action automatically. |
| Events | The admin Events function supports audited list/create/enable actions for XP, mining, spin-luck, and general-reward multiplier events. | Referral and ticket effect types are not wired. Recurrence and automatic start/end treatment need scheduler-backed server work before being offered as operations controls. |
| Notifications | Admins can create draft broadcasts, send immediately to all or active VIP users, and manage the in-app ticker. | Scheduled sends, delivery analytics, read states, and automatic lifecycle messages need durable scheduled execution and provider-aware verification. |
| Lucky Draw | Admins can manage ticket bundles and create/edit/activate draws. Player purchases are server-authoritative. | Ticket-credit redemption is now a separate atomic, server-only entry path; the browser no longer fabricates entries or reports a network failure as success. Entry inspection, winner selection, immutable draw history, and participant outcomes still require a separate operational audit. |
| Reward Pool reporting | Administrators may inspect one authorized pool ledger and request a CSV using date, direction, and recipient filters. | Filters are validated and executed only in the JWT-gated server path after administrator-session and `reward_pools.view` checks. Recipient search uses only immutable payout links; historic unlinked entries are never attributed by inference. The reporting path cannot fund pools, grant rewards, alter recipients, or change wallet balances. |

> **Priority decision:** The next implementation slice is safe client consolidation plus Guild product refinement. Scheduler-dependent notifications, media ingestion, task moderation, and draw settlement remain explicit server-design phases rather than implied frontend promises.

## Implemented Client Refinements in This Pass

The Guild Board now uses a denser mobile operations treatment for overview, War status, roster, activity, and Chat while retaining existing server-derived memberships, roles, moderation, standings, realtime, unread behavior, and message ordering. The Chat surface improves channel context and composing-state clarity without introducing fabricated typing, presence, replies, or message state.

Administrator global settings now use the shared authenticated administrator transport, so its `sessionToken` and `mode` contract matches other privileged actions. The user-facing settings error state now explains missing or expired administrator sessions instead of failing silently. This does not bypass Telegram-admin authorization, role revalidation, or session validation.

Lucky Draw ticket selection now exposes the server-provided PTS balance and presents insufficient-balance or entry-limit responses as actionable recovery guidance. Ticket issuance, wallet debiting, participation limits, and draw settlement remain entirely server-authoritative. Administrator access, Guild, Lucky Draw, and Event protected-route shells now declare their operational context rather than using generic account language.

| Requirement area | Delivered in this pass | Still a server-design or real-account gate |
|---|---|---|
| Guild product UI | Mobile-first overview, War, roster, activity, Chat, and operational access language refinements. | Verify Guild Chat and War behavior with multiple Telegram users and a real active season. |
| Administrator access | Shared session-aware settings transport and actionable error state. | Validate all administrator mutations with an authorized Telegram account; task authoring and media workflows require a dedicated server scope. |
| Lucky Draw | Live PTS balance visibility and recovery-first purchase feedback. | Verify an actual ticket purchase, entry cap, draw settlement, and winner history against the live backend. |
| Events and notifications | Existing controls were audited; no misleading scheduler UI was added. | Scheduled broadcasts, recurring events, lifecycle messages, delivery analytics, and automatic settlement require durable scheduler-backed server design. |

## Lucky Draw, Task Administration, and Promotion Update — 23 August 2026

| Area | Verified implementation | Boundary and remaining acceptance gate |
|---|---|---|
| Lucky Draw entry recording | The paid-entry client accepts only a canonical persisted entry response, refetches the entry after confirmation, uses the event’s actual entry currency for its balance explanation, and shows an in-place confirmation state. A separate JWT-protected `lucky-draw-ticket-entry` endpoint invokes the deployed atomic ticket-credit entry RPC; it locks and consumes credits server-side before upserting the draw entry. | A disposable Telegram account must verify paid entry and ticket-credit entry each produce one cumulative `lucky_draw_entries` row, with one corresponding authoritative debit/credit outcome and no duplicate on retry. |
| Daily and weekly tasks | `admin-tasks` version 1 is active with JWT enforcement. It requires the existing server-validated administrator session plus `settings.view`/`settings.edit`, exposes only server-emitted requirement types, validates active reward configurations and currency-matched active pools, and audit-logs create/update/activation actions. | An authorized Telegram administrator must create, edit, deactivate, and reactivate a controlled task, then verify player progress comes only from a real check-in or mining claim and that the reward claim remains idempotent. |
| Managed Home promotions | A `home_promotion_banner` configuration surface now accepts only a structured active campaign, a `/manus-storage/` image URL, safe alt text, and an allowlisted internal destination. The configuration endpoint validates this server-side and audit-logs it; the dashboard hides invalid, inactive, or absent campaigns. | An authorized Telegram administrator must publish one approved genuine PAXI campaign and verify its mobile render, destination, inactive state, and audit record. No partner or offer data was fabricated. |

> **Operating guardrail:** Time-based campaign scheduling, automatic draw settlement, and scheduled notifications remain out of scope for this pass and require durable server scheduling rather than a browser timer or administrative polling interface.

## Telegram Tasks and Guild/VIP Campaign Update — 23 August 2026

| Area | Verified implementation | Boundary and remaining acceptance gate |
|---|---|---|
| Telegram community task | A one-time task may now identify one administrator-configured Telegram chat target and public join route. Task authoring and player verification resolve the configured bot/target relationship; player verification accepts only a valid Bot API member state before the service-only task procedure may complete the matching task. | The PAXI bot must be administrator in the target chat/channel. An administrator must create a controlled task and a disposable member/non-member pair must prove valid completion, invalid target, bot-access, and denial paths before launch. |
| Guild/VIP contributor campaign | A new protected campaign controller links one already funded reward pool to one scheduled or active Guild War. After canonical War settlement, the existing protected maintenance worker calls a service-only campaign settlement that selects active VIP members with canonical immutable contribution evidence for that War. | The campaign does not alter base Guild War prizes. A controlled ended War, funded non-production pool, qualifying/non-qualifying members, ledger, audit, pool consumption, and retry behavior must be reconciled before use with a real treasury. |
| Manual social evidence tasks | The owner approved screenshot submission followed by administrator confirmation instead of connected-account OAuth. Screenshots remain untrusted until an authorized review decision. | One-time X/Reddit tasks use private, upload-validated evidence and service-only independent approval. Controlled player/reviewer acceptance tests, review procedures, retention policy, and future OAuth automation remain explicit launch gates. |

## Delivery Standard

Before each release, run type and production-build checks, source-integrity scans, responsive route checks, and applicable server/RPC/Edge Function audits. Final reporting must identify source files, migrations, server changes, security effects, realtime effects, mobile UX improvements, validations performed, and real-account/provider tests that remain unresolved.
