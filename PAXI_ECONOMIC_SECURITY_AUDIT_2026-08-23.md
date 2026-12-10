# PAXI Economic Security Audit — 23 August 2026

## Scope and method

This source-backed audit reviewed the highest-risk PAXI economic and privileged workflows without reading player balances, ledger rows, screenshots, or other customer data. It examined the shared authenticated-user resolver, withdrawal request and review functions, deposit verification, mining start and claim functions, Spin settlement, task claims, the Watch Ads settlement boundary, and production catalog metadata for canonical economic routines.

The review intentionally distinguishes **verified deployment boundaries** from **controlled acceptance tests**. A source or schema check can establish that a client cannot directly call an economic routine; it cannot demonstrate a real provider callback, blockchain transfer, Telegram interaction, or administrator workflow without purpose-built test identities and harmless test assets.

## Verified findings

| Area | Observed control | Status |
|---|---|---|
| Canonical balance changes | `wallet_adjust_balance` locks the wallet row, rejects a negative balance, writes a transaction ledger record atomically, and applies an idempotency key. Its executable grant is restricted to `service_role`. | Verified in source and production catalog. |
| Withdrawal separation of duties | Requests and reviews use server-side authenticated identity. The review path is distinct from the requester and remains an administrator-controlled settlement boundary. | Verified in source; controlled two-identity test remains required. |
| Deposit authority | Deposit verification binds the caller, validates the supplied transaction before confirmation, and routes credit through the server-side confirmation path. | Verified in source; controlled BSC cases remain required. |
| Mining, Spin, and task rewards | The examined functions resolve the authenticated user server-side, use server-created idempotency material, and route outcomes through controlled reward/claim routines. | Verified in source; controlled reward-path tests remain required. |
| Watch Ads | The client starts and observes a caller-owned server session; only the protected provider postback path may settle a reward. The visual card has no wallet or ledger write path. | Verified in source; real provider callback remains required. |
| Security-definer routine lookup | Production catalog review found fourteen elevated economic routines using `search_path=public`. A configuration-only migration standardized all fifteen inspected routines to `pg_catalog, public`. | Deployed and re-audited. |

## Applied hardening

The migration `20260823060000_harden_economic_definer_search_paths.sql` changes only runtime configuration for the following canonical routines: wallet adjustment, XP credit, inventory adjustment, treasury adjustment, pool deduction, reward grant, mining start/claim, Spin, task claim, marketplace purchase, mystery box opening, deposit credit, and withdrawal review. The existing withdrawal request routine was included for uniformity.

> No balance, reward, inventory, pool, user record, task, deposit, withdrawal, or ledger entry was changed by this audit or its search-path hardening migration.

## Outstanding controlled acceptance gates

| Priority | Controlled test | Why it remains external |
|---|---|---|
| P0 | Real valued and non-valued Monetag callbacks, delayed confirmation, and the 16th-ad denial | Requires a provider-controlled session and must not create unobserved production rewards. |
| P0 | Valid, wrong-recipient, low-confirmation, and duplicate BSC deposit cases | Requires harmless real chain transactions and reconciliation against canonical ledger records. |
| P0 | Two-identity withdrawal request/review including self-review denial | Requires controlled administrator and player accounts plus a non-production asset amount. |
| P1 | Mining, Spin, task, Lucky Draw, marketplace, and mystery-box idempotency retries | Requires disposable authenticated accounts and reconciliation of canonical ledgers/inventory. |
| P1 | Telegram membership, screenshot evidence, and independent administrator approval/rejection paths | Requires a bot-admin target, separate test identities, and non-sensitive evidence. |

## Next audit tranche

The next source review should cover Lucky Draw settlement, Guild War and VIP campaign settlement, referral milestone issuance, event multipliers, reward-pool funding/distribution, administrator mutation handlers, and the associated RLS/privilege surface. The existing E2E matrix should remain the release gate for external-provider and multi-identity cases.
