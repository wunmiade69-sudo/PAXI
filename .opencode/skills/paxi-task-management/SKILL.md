---
name: "PAXI Task Management"
description: "Improve PAXI's task builder, reward-pool selection, evidence review, permission-aware admin controls, and player task discovery."
---

# PAXI task management skill

## Current task engine contract

- Player page: `client/src/features/tasks/pages/TasksPage.tsx`.
- Admin editor: `client/src/features/admin/components/sections/TaskManagementSection.tsx` (large component; split carefully).
- Admin API: `supabase/functions/admin-tasks` and `supabase/functions/admin-social-task-evidence`.
- Supported server requirement types: `daily_checkin`, `mining_claim`, `telegram_membership`, `manual_social_evidence`.
- Supported frequencies in admin API: `daily`, `weekly`, `one_time`.
- Telegram membership is verified through Telegram Bot API server-side. X/Reddit evidence uses uploaded screenshot and manual admin review.

## Rules for adding task types

- Do not add front-end-only task types or fake completion buttons.
- Every new requirement type needs a server-side verifier/event, auth/ownership checks, idempotency, atomic progress recording, reward-pool and season validation, auditability and tests.
- External social network actions require an approved API/verification design or must remain explicitly labelled manual review; do not claim to auto-verify from a browser link or screenshot.
- Never trust browser-supplied completion, user ID, amount, reward, pool balance, or task owner.

## Admin builder UX

- Respect `tasks.view` for catalogue access and `tasks.edit` for all create/edit/activate/deactivate/review actions.
- Include a guided builder, action templates, player preview, grouped fields, reward/pool eligibility and funding warnings, draft/cancel states, duplicate-safe workflow, filters, search, sort, and accessible feedback.
- Evidence review should use task permissions, show the exact evidence/task context, require reviewer note where policy needs it, and audit reviewer/action/result.
- Keep backend permission checks even when controls are hidden in the UI.
- Preserve task IDs, user progress, claim rows and reward ledgers. Do not hard-delete or recreate tasks to edit them.

## Player task UX

- Keep daily/weekly/community grouping and improve status filters (available, in progress, ready to claim, claimed) only where values come from reliable server state.
- Each card should show title, clear action, reward, verification method, progress/status, and the next allowed action.
- Give explicit Telegram membership and social evidence instructions; display pending/rejected/approved states and safe resubmission paths.
- Use mobile-first cards and strong loading/empty/error states. Never display inactive tasks as available.
