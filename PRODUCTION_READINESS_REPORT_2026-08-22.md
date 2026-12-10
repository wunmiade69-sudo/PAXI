# PAXI Production Readiness Report

**Report date:** 22 August 2026  
**Live Supabase project:** `adgfjjrcsutmezzlovad` (Paxi Season 0)  
**Release decision:** **BLOCKED — do not represent the current build as production-ready until the external and authenticated release gates below have been completed.**

## Executive assessment

This pass retained the existing PAXI architecture: balances, wallet ledger entries, provider settlements, Guild War scores and payouts, deposits, withdrawals, roles, mutes, Telegram identity, and administrative approval are server-authoritative. The audit found no active client-side economic write path. Static type checking, a production build, and whitespace validation passed after the focused repair.[1] [2]

One confirmed user-facing defect was repaired. A free `mining_booster_spin_prize` record was intentionally active so a trusted Spin path can issue it, but the generic active-booster query also rendered it in the storefront. Choosing it reached the service-only purchase RPC, which correctly rejected a zero-value wallet debit. The app now excludes non-positive-priced boosters from purchasable catalogues, and the live RPC explicitly rejects reward-only purchases while preserving their Spin eligibility.[3] [4]

The readiness score is **61/100 evidence-weighted**. This score measures the observed code, build, and safe live-boundary evidence; it is **not** a launch approval. The release remains blocked because Telegram Mini App behavior, real BSC settlement, provider postbacks, real administrator review, and multi-account Guild flows have not been run with controlled production-safe test accounts.

| Readiness dimension | Weight | Evidence-based score | Reason |
|---|---:|---:|---|
| Code integrity and build health | 20 | 18 | TypeScript, production build, and whitespace checks passed; the initial application bundle is still large. |
| Server authority and access boundaries | 25 | 23 | Client economic-write scan, live function-grant checks, RLS probes, and Edge-auth tracing passed; only targeted active function hardening was performed. |
| Economy and transaction execution | 20 | 7 | Authoritative paths were traced, but no authenticated monetary/reward journey was executed. |
| Telegram and provider integrations | 15 | 4 | Server validation and unauthenticated rejection paths were observed; real Telegram, BSC, Monetag, and Adsgram behavior remains unobserved. |
| Guild, administrator, and operational workflow | 10 | 4 | Server boundaries and source paths were checked, but required multi-user/admin flows remain manual gates. |
| UX, mobile, and operational readiness | 10 | 5 | Unauthenticated responsive gates and data-backed states render; authenticated Telegram mobile, monitoring ownership, backup, and recovery evidence remain incomplete. |

## What changed in the final hardening pass

| Area | Status | Change and protected contract |
|---|---|---|
| Legacy Guild RPC access | **PASS** | `create_guild`, `join_guild`, `get_guild_messages`, and `post_guild_message` now deny anonymous execution and use `pg_catalog, public`; authenticated application calls remain permitted. |
| Guild War contributor analytics | **PARTIAL** | A bounded, read-only own-Guild RPC and dashboard card were added using canonical contribution events and War standings. No score, payout, or membership state is calculated or written in the browser. |
| Booster catalogue defect | **PASS** | Reward-only zero-priced boosters no longer render as purchasable offers or featured promotions. The authoritative purchase RPC now fails explicitly before attempting a wallet debit and is configured with a fixed safe search path. |
| Client authority audit | **PASS** | The active client’s direct writes are limited to session lifecycle and user-scoped notification acknowledgement/settings; no active client insertion, update, upsert, or deletion path was found for economic or privileged state. |
| Reward randomness audit | **PASS** | Browser randomness is limited to UX motion, callback names, and idempotency-key fallbacks. Spin outcomes are selected and settled server-side. |
| Production log classification | **PASS** | The sampled PostgREST timeout records were system-scoped and lacked PAXI request attribution. They were not treated as a reason to change application logic. |

## Requirement-by-requirement readiness matrix

| Category | Status | Evidence and limits |
|---|---|---|
| Telegram authentication and identity | **PARTIAL** | The browser forwards raw init data to the authentication function; server-side validation derives the internal identity. A genuine Telegram Mini App launch, reopen, and logout/session restoration test is still required. |
| Telegram shell: viewport, safe areas, theme, back/main buttons, haptics, cloud storage | **PARTIAL** | The active bridge exposes these Telegram capabilities and the UI uses supported haptic methods. Actual Android/iOS behavior has not been observed in Telegram. |
| Home dashboard and contributor card | **PARTIAL** | The dashboard card uses a server-derived, own-Guild read RPC and includes honest loading/error/empty data handling. A real member must verify populated, zero-contribution, and multi-contributor states. |
| Notifications | **PASS** | The routed notification list uses live user-scoped data and implements skeleton, retryable error, and empty states. Browser changes are confined to the caller’s read-state/settings through RLS. |
| Guild Board and Guild Chat | **PARTIAL** | The previously confirmed username and ambiguous-ID RPC defects were repaired; chat, roles, mutes, unread UI, and member-directory data are server-derived. Realtime delivery, moderation, badges, and unread-state behavior need controlled multi-user proof. |
| Guild War scoring and settlement | **PARTIAL** | Contribution ledger and existing settlement logic remain unchanged. Contributor display is read-only. A controlled ended-War settlement and retry have not been performed. |
| Wallet activity and BSC explorer | **PASS** | Filters operate on user-scoped, immutable records. Explorer links are shown only for a valid supported transaction reference. This does not prove a real deposit settlement. |
| BSC USDT deposit verification | **PARTIAL** | The Edge path validates caller identity and handles chain destination/contract/confirmation/duplicate conditions server-side. One small real BSC test deposit and duplicate-hash attempt are required. |
| Withdrawal and administrative review | **PARTIAL** | The approved minimum/fee/server workflow and self-review block were traced. One request plus review by a separate authorized administrator is mandatory. |
| Spin, check-in, mining, tasks, mystery boxes, Lucky Draw, marketplace, VIP | **PARTIAL** | Server-authoritative handlers and idempotency paths were inspected. Do not mark any user transaction as passed until the corresponding manual action, ledger result, and reload state are observed. |
| Monetag and Adsgram rewards | **BLOCKED** | No provider callback/postback or real reward session was completed in this pass. The UI cannot be treated as reward-verified merely because an SDK launches. |
| Webhook and Telegram bot commands | **PARTIAL** | Webhook security and endpoint routing were probed safely; real `/start`, `/help`, `/balance`, `/app`, Guild, Wallet, and Mining button behavior remains a Telegram-only manual gate. |
| Administrative access and configuration | **BLOCKED** | Dedicated role checks exist, but an authorized desktop admin login, persisted refresh, and a non-destructive settings action have not been observed in this pass. |
| Mobile/responsive UX | **PARTIAL** | Unauthenticated 320px/375px/1280px protected-route gates render without a blank page. Authenticated content requires in-app device tests at 320px, 375px, and 430px. |
| Bundle performance | **PARTIAL** | Build passes and deferred route chunks exist, but the shared initial JavaScript remains approximately **289.06 kB gzip**. This is a performance follow-up, not a verified runtime failure. |
| Monitoring, backup, and recovery | **BLOCKED** | No documented assigned operator, test restore, provider alert ownership, or verified disaster-recovery exercise was produced in this pass. |

## Automated and safe live checks completed

| Check | Result | Evidence |
|---|---|---|
| TypeScript | **PASS** | `pnpm run check` completed after the final repair. |
| Production build | **PASS** | `pnpm run build` completed after the final repair; Vite reported the existing large shared-chunk warning. |
| Whitespace validation | **PASS** | `git diff --check` completed without errors. |
| Anonymous economic-function access | **PASS** | Sampled critical RPCs remain service-role-only; anonymous and authenticated direct execute grants are absent. |
| Public-schema shadowing prerequisite | **PASS** | Sampled roles do not have `CREATE` in `public`; broad changes to every legacy function were intentionally avoided. |
| Booster repair live verification | **PASS** | `purchase_booster(uuid,uuid,text)` is security-definer, has `search_path=pg_catalog, public`, permits only `service_role`, and contains the reward-only guard. |
| Live mutation restraint | **PASS** | No balance, reward, inventory, withdrawal, pool, or Guild War settlement was created merely for audit purposes. |

## Confirmed failures and known risks

| Item | Status | Impact and handling |
|---|---|---|
| Zero-priced Spin reward in Booster Store | **REPAIRED** | The storefront could offer an impossible purchase and produce an `amount must be positive` rejection. The record remains available only to its intended reward flow. |
| PostgREST timeout events | **NOT ATTRIBUTED** | The observed records were system-scoped without a PAXI route or user. Monitor provider logs; do not claim an application fix. |
| Large initial shared bundle | **OPEN** | It can slow first load on constrained mobile networks. Treat dependency-level chunking and measured Telegram-device load time as a post-gate performance task. |
| Provider reward verification | **BLOCKED** | A provider SDK display is not proof of settlement. Require exact session/postback/ledger evidence before enabling or promoting rewarded flow. |
| Exposed-secret history risk | **OPEN** | Any credential ever pasted into chat, screenshots, source history, or non-secret local files must be treated as compromised and rotated. Do not store values in this repository or browser variables. |
| Password protection warning | **OPEN** | Enable leaked-password protection in Supabase before launch, then record the configuration owner and date. |

## Required credentials and configuration ownership

Never paste or ship the following values in source code, browser-visible variables, screenshots, or generated source archives. Store server-only values as Supabase/hosting secrets and record only the owner, rotation date, and non-sensitive identifier in an internal operations register.

| Capability | Required configuration | Where it belongs | Release proof required |
|---|---|---|---|
| Telegram auth and webhook | Bot token, webhook secret, Mini App URL | Supabase Edge secrets and Telegram Bot settings | `getWebhookInfo` clean; live command and Mini App launch evidence |
| BSC USDT deposits | RPC/provider API key, expected chain, contract address, treasury destination, confirmations | Server-only Edge secrets/configuration | One small valid deposit, duplicate hash, wrong recipient/contract, and low-confirmation cases |
| Monetag/Adsgram | Zone or block identifiers plus postback/verification secret | Public zone/block only where provider requires it; all verification secrets server-only | One settled rewarded session and one dismissed/failed no-reward case |
| Withdrawals | Authorized reviewers and operational payout destination/process | Server-side role mapping and private operational runbook | Two-authorized-account review with self-review rejection |
| Scheduled operations | Scheduler service account/internal key and alert destination | Server-only secret store and scheduler configuration | Recorded successful dry-run/log entry without unintended economic effects |

## Exact manual release sequence

Run the following in order with disposable Telegram accounts, a disposable wallet, and the minimum safe values. Record before/after balances, server request IDs, transaction hashes, timestamps, and screenshots. Do not use service-role credentials in a browser or manually alter ledger rows.

1. **Telegram bootstrap:** Open `@PaxiWeb3Bot`, use `/app`, verify no blank screen, identity stability after background/reopen, Telegram safe areas/theme, and Back Button navigation on Android and iOS.
2. **Bot routes:** Send `/start`, `/help`, `/balance`, `/app`, and `/mining`. From a fresh `/app` message test **Guild Board** and **Wallet & VIP**. Verify each button opens the intended Mini App route and does not add generic duplicate replies.
3. **Core rewards:** On a disposable account test check-in, free mining, eligible VIP mining, normal Spin, Mystery Box sufficient/insufficient balance paths, Lucky Draw, marketplace, inventory equip/unequip, and a same-key retry where supported. After each, refresh and reconcile immutable ledger/history.
4. **Ads:** Configure provider values only in the permitted secret/public locations. Complete one reward, then dismiss/fail one. Confirm exactly one server settlement, 100 points only if that is still the configured server amount, and a daily limit transition without client-only credit.
5. **Deposit:** Send one small supported BSC USDT deposit to the configured destination. Submit the hash once, repeat it, and exercise wrong recipient/contract/low-confirmation cases with controlled harmless transactions. Confirm only the valid confirmed deposit appears once in the ledger.
6. **Withdrawal:** Request an amount above the configured minimum. Verify displayed fee/net against server result. Review with a different authorized administrator; attempt self-review and verify rejection. Reconcile the resulting immutable records.
7. **Guild:** Use at least leader, officer, and member test accounts. Test create/join/leave, Chat realtime, unread badge/title behavior, mute/delete/kick, role changes, forbidden regular-member actions, roster profile data, contributor standings, and a controlled completed-War settlement plus retry.
8. **Admin:** Use the approved administrator identity to log in, refresh, load dashboard settings, perform one non-destructive configuration save, and confirm an unauthorized identity cannot access the same action.
9. **Operations:** Verify scheduler execution/log evidence, assign monitoring and backup/restore owners, rotate previously exposed credentials, enable leaked-password protection, and record incident/rollback contacts.

The detailed evidence fields and pass conditions are maintained in [the end-to-end matrix](./E2E_TEST_MATRIX.md) and [manual procedures](./MANUAL_PRODUCTION_TEST_PROCEDURES.md).

## Deferred or backend-design requirements

The following are deliberately **not** presented as released functionality: a Genesis limited-supply collection, 2x referral and 2x ticket event semantics, full social/reaction/file features for Guild Chat, governance/treasury capabilities, and per-member historical analytics beyond the released own-Guild current-War contributor read model. Each requires approved rules, server-side persistence/authority, and a separate delivery.

## Final conclusion

The final code and live-boundary evidence support a **controlled closed-beta release only after the listed manual gates pass**. The app is **not yet ready for an unrestricted production launch** because crucial real-world flows remain untested. No test status in this report should be upgraded without saving the observed request, settled server record, and refreshed client evidence.

## References

[1]: ./client/src/features/spins/services/spinService.ts "Server-authoritative Spin client service"
[2]: ./supabase/functions/spin-wheel-spin/index.ts "Server-authoritative Spin Edge Function"
[3]: ./client/src/features/boosters/services/boosterService.ts "Purchasable booster catalogue service"
[4]: ./supabase/migrations/20260822153000_guard_reward_only_booster_purchase.sql "Reward-only booster purchase guard"
