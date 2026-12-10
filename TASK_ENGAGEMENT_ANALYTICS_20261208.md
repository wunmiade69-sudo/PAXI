# PAXI Task Engagement Analytics — 8 December 2026

## What is recorded

The new analytics flow records a privacy-minimized task funnel:

- **Viewed:** an authenticated task card entered the visible viewport (once per user/task per 12 hours).
- **Started:** a user tapped the task's destination, verification or in-app action (rapid duplicate taps are throttled; maximum 25 recorded starts per user/task per 24 hours).
- **Evidence submitted:** recorded by a database trigger when the authoritative screenshot record enters `pending`.
- **Evidence approved/rejected:** recorded by a database trigger when an administrator changes a pending evidence record to a terminal review state.
- **Completed:** recorded from a transition of the server-owned `user_task_progress.completed_at` field.
- **Reward claimed:** recorded from the server-owned `claimed_at` transition.

The admin report displays a 30-day summary by task/provider: views, starts/attempts, unique attempting PAXI accounts, evidence submissions, approvals, rejections, completions and reward claims. The SQL reporting function returns aggregate counts only, not account IDs.

## Valuable operational data stored

Each event stores only an event key, internal PAXI task ID, internal PAXI user ID, event type, constrained source, provider label and timestamp. This is enough to calculate the task funnel and detect large drop-offs without maintaining a second user profile.

The events table deliberately does **not** store IP addresses, user-agent/device fingerprints, Telegram `initData`, external social account credentials, private screenshot URLs or screenshot contents. Screenshot evidence continues to live in the existing private `paxi-task-evidence` bucket and remains governed by the existing review flow.

## Security and reward separation

- The tracking Edge Function requires a valid Supabase user JWT and derives the user ID from the authenticated session; the client cannot submit a user ID.
- The tracking endpoint only accepts `viewed` and `started`. It cannot change task progress, approve evidence or issue rewards.
- Evidence/review/completion/claim events originate from database triggers on authoritative records.
- Events table access is revoked from `anon` and `authenticated`; event writes and aggregate reads are limited to `service_role`-owned database functions called from authenticated/authorized Edge Functions.
- Analytics are informational only and never participate in task eligibility or reward calculations.

## Deployment order

1. Apply `supabase/migrations/20261208090000_task_engagement_analytics.sql` in an isolated staging branch/database.
2. Check migration status, RLS/security advisors, trigger behavior, event deduplication and throttle behavior.
3. Deploy `supabase/functions/track-task-engagement/index.ts` with JWT verification enabled.
4. Deploy the updated `admin-tasks` function containing the `analytics` mode.
5. Deploy the frontend build.
6. Smoke-test a test account from view -> start -> evidence submission -> review decision -> completion -> reward claim, and verify analytics counts without creating rewards through analytics.
7. Only then schedule production release under the owner-approved deployment process.

This source patch has not applied the migration or deployed Edge Functions/frontend to the live PAXI project.
