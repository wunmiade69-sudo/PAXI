

## Current task administration and USDT pool upload repair
- [x] Trace the task-creation permission failure from the admin sidebar and client transport to the server-authoritative `admin-tasks` permission check.
- [x] Add dedicated `tasks.view` / `tasks.edit` role permissions without weakening authentication; update existing Super Admin, Admin, and Treasury Manager role defaults through an additive migration.
- [x] Keep task creation atomic across the task row and Telegram/social target rows through `admin_upsert_task_atomic`.
- [x] Make reward-pool currency matching case-safe while preserving active-pool and season compatibility checks.
- [x] Simplify the builder by auto-selecting the only matching active pool, adding refresh guidance, and showing a clear missing-pool recovery message.
- [x] Add `ADMIN_TASK_UPLOAD_GUIDE.md` for pool funding, task creation, target links, activation, permissions, and troubleshooting.
- [x] Validate source changes with 48 Vitest tests, TypeScript check, production build, and `git diff --check`.
- [ ] Deploy the updated `admin-tasks` Edge Function and complete an authorized Telegram admin smoke test after the owner updates the packaged source/deployment.
