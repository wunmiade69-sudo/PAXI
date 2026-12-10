---
name: "PAXI Project Safety"
description: "Safely inspect and modify the existing PAXI Pay React, Supabase, Telegram, and financial-reward codebase without damaging production."
---

# PAXI project safety rules

Use this skill for every PAXI repo task. Read the repo's `PAXI_CODE_REVIEW_AND_OPENCODE_PLAN.md` if present.

- Inspect active routes/imports before editing; do not assume files named `*Complete`, `*Page`, or old root entrypoints are live.
- Run `git status --short --branch` first. Preserve user changes. Never `reset --hard`, `clean -fd`, force checkout, or rewrite history.
- Make focused patches, not whole-file rewrites. Avoid unrelated dependency upgrades and lockfile churn.
- Supabase auth, RLS, Edge Functions, SQL migrations, tasks, balances, wallet ledger, payouts, mining claims, and reward pools are security/financial surfaces. Check server-side authorization, RLS, idempotency, atomicity, ownership, and audit records.
- Browser code is untrusted. Never make the browser authoritative for user identity, reward amounts, account roles, task completion, chain/network claims, confirmations, or wallet balance.
- Never reveal or log credentials. Keep service role/secret keys, bot tokens, AI provider keys, RPC credentials, WalletConnect secrets, and wallet signing material server-side. Redact secret-bearing output.
- Do not deploy functions, apply production migrations, edit Supabase secrets, change live balances, approve deposits, complete withdrawals, or send transactions without a distinct explicit owner authorization.
- Add tests for every authorization or financial state change. Report commands actually run and do not claim unrun tests passed.
