# Backend authorization repair contract

This suite executes the real Edge handlers with dependency-free, network-disabled
query doubles imported from the existing Phase A helpers. It does not test live
Supabase, Postgres ACLs, Deno, financial settlement, or Telegram.

Run from the repository root with Node 22:

```sh
node --experimental-strip-types --experimental-vm-modules --test tests/backend-authorization/*.test.mjs
```

## Permission contract for frontend synchronization

- Withdrawal approve/reject/complete: `treasury.approve_withdrawals === true`.
  `treasury.view` is not additionally required for an explicitly entitled reviewer.
- BSC deposit approve/reject: the same existing explicit
  `treasury.approve_withdrawals === true` capability. Pool management never grants
  financial review. **No new deposit permission is introduced**, since the final
  checked-in role SQL contains no such grant. A dedicated deposit permission and
  seed/backfill policy need separate coordinated SQL/backend/frontend approval.
- BSC queue: `treasury.view === true` **or**
  `treasury.approve_withdrawals === true`; not `treasury.manage_pools` alone.
- Social evidence queue/previews: `tasks.view === true`.
- Social evidence approve/reject: `tasks.edit === true`; `settings` grants have no
  effect. Edit does not implicitly grant queue viewing when `tasks.view` is absent.
- Team invites still require `team_management.add_members`; role changes still
  require `team_management.assign_roles`. Role IDs must resolve to actual roles
  with valid boolean permission maps. The existing SQL-designated `Super Admin`
  role can grant top-level roles to other accounts; all other callers can only
  grant permission subsets and cannot alter an existing higher-capability or
  Super Admin account. No caller may change their own role, including self-demotion
  and UUID case variants. Frontend self-role controls should therefore be disabled.

Team role changes are conditionally written against the inspected target role.
This prevents a stale target-role read from silently overwriting a concurrent
assignment, but is **not** transactional authorization: permission/role/account
changes and audits are still separate statements. Role updates rely on Phase A's
per-request current-role validation; active-session/lifecycle helpers are unchanged.
The legacy backend email invite path is not expanded or re-enabled as a login
method by this repair.

## Verified request-validation and activation guards

- Email/password invitations return HTTP 410 (`email_invite_retired`) before any
  role lookup, account provisioning, or write; they are never treated as a login
  method or a role-assignment path.
- Telegram IDs must be a positive safe integer number or decimal digit string;
  invalid values return 400 (`invalid_telegram_id`) before role lookups or writes.
- `set_active` requires `team_management.remove_members`, resolves the target's
  current role, and applies the same `canAssignRole` authority check as role
  updates. A caller cannot deactivate or reactivate an administrator whose role
  is outside their authority, an unresolvable target role fails closed, the
  self-deactivation guard (including UUID case variants) remains, and the
  existing `Super Admin` role may still manage higher-authority accounts.
