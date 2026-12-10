# Migration compatibility follow-up — December 4, 2026

These are offline source checks, not a SQL interpreter or native acceptance.
The two `live-*-body.sql` files are **non-executable body snapshots** read from
confirmed `adgfjjrcsutmezzlovad` using bounded read-only catalogue SELECTs on
December 4. They contain no player rows or credentials. Leading/trailing
whitespace is omitted, matching the existing `btrim(prosrc)` fingerprint rule.

The guild proposal accepts exactly the original repository fingerprint or the
separately reviewed one-line live fingerprint for that ONE canonical routine.
All other metadata/ACL/RLS/preflight checks remain mandatory. Preservation checks
snapshot the actual admitted hash; they must not mistake the live variant for a
canonical function modification. Whitespace normalization is not authorization.

Recovery retains one coordinated installation/cutover transaction. It does NOT
implement a staged-install capability. It now refuses all DDL unless the operator
explicitly supplies `paxi.approve_streak_recovery_cutover=reviewed-v1` inside the
transaction after acceptance and a manual-restore retirement decision. Its whole
check-in body must match one of the two inspected baselines, with exactly one
lookup anchor and exactly one lock insertion anchor. Unknown drift fails closed.
The same guard also checks the reviewed manual-restore and notice baselines.

On an approved **stable native PostgreSQL 17+** host ONLY, the existing recovery
runner must pass separately with `PAXI_STREAK_CHECKIN_BASELINE=local` (default)
and `PAXI_STREAK_CHECKIN_BASELINE=reviewed_live`. Both use a fresh synthetic
socket-only cluster and insert only synthetic test-owner cutover approval.
Neither has been run on this PRoot host; do not retry its refused startup.
The guild native suite also needs acceptance of the exact live-body variant and
rejection/rollback of unreviewed drift before any release.

No provider calls, production SQL application, activation, role grants, secret
changes or deployment are authorized or proven by these snapshots/tests.
