# Owner setup — bounded PAXI admin AI

**December 3, 2026: AI prepared locally, not enabled or deployed.** Scoped access to confirmed **Paxi season 0 / `adgfjjrcsutmezzlovad`** is restored. The separate 32-function admin-security release is deployed; see `SECURITY_DEPLOYMENT_20261203.md`. Live inspection found no AI quota tables. AI SQL/native/provider/configuration gates remain unmet; deployment authorization does not override them. Do not paste secrets into chat.

## Activation order

**December 4 follow-up:** `MIGRATION_FOLLOWUP_20261204.md` records the nonblocking
failed-provider cleanup fix and new quota-installation timeout/effective-privilege
checks. Native fixtures now include inherited service-role contamination with
atomic installation rejection. These are prepared/offline checks, not completed
SQL or provider acceptance. Do not enable the feature or assign broad permissions
merely because the source regressions pass; no key/role/secret was provisioned.

Follow-up preparation and staging blocker: `SAFE_FEATURE_ROLLOUT_20261203.md`.
Native quota fixtures now exist in `tests/ai-review/`; their execution is
**blocked before SQL on this PRoot host**, not accepted. No activation gate is
cleared by the new offline runner-helper tests.

1. Target and scoped access were confirmed as `adgfjjrcsutmezzlovad` (Paxi season 0). Reconfirm before any later AI deployment; another listed project is not an interchangeable destination.
2. Inspect the current schema/functions/health and validate the **unapplied** `supabase/repairs/admin_ai_public_help.sql` proposal in native PostgreSQL, including ACL/RLS, concurrency, UTC rollover, rollback and quotas. Review its explicit approval guard before application; do not bulk-apply unrelated repairs.
3. Deploy the matching `admin-ai-public-help` handler after quota acceptance. Grant `ai_assistant.view` and `ai_assistant.ask` only to eligible administrator roles; broad admin permissions are not substitutes.
4. Privately provision `PAXI_ADMIN_AI_API_KEY` in the chosen project's **Edge Function secrets**. No `VITE_` key, client key, chat message or source-file secret is appropriate.
5. Read the source register and actual-client eligibility constraints in `AI_FEATURE_REVIEW.md`. Only if independently true, provision each server-only acknowledgment below as `true`:
   - `PAXI_ADMIN_AI_ACK_FREE_TIER_DATA_USE`
   - `PAXI_ADMIN_AI_ACK_BILLING_DISABLED`
   - `PAXI_ADMIN_AI_ACK_CLIENT_AUDIENCE_18_PLUS_BUSINESS`
   - `PAXI_ADMIN_AI_ACK_CLIENT_REGIONS_FREE_TIER_ELIGIBLE`
6. Only after those prerequisites, set `PAXI_ADMIN_AI_ENABLED=true`. These are attestations, not automatic compliance/billing checks. Leave off if unresolved; no paid fallback exists.
7. With an eligible admin session, refresh AI status and explicitly generate one fixed public help topic. Verify provider compatibility, safe output, quota use and denial behavior. A ready status alone is not connectivity evidence.

## What it can do

Explain six fixed public topics or draft generic support templates. It has no free text, account data, operational analysis, SQL, tools, settings changes, task publication or wallet actions. All output is unsaved and requires manual review. Adding the provider key alone is intentionally insufficient.

## Release limitations

No new permission assignment, quota migration, secret change, provider request or AI deployment was performed in this follow-up. The Mini App production configuration and upload destination also remain unverified. Preserve existing financial economics and the owner-confirmed **2.00 USDT** withdrawal minimum.
