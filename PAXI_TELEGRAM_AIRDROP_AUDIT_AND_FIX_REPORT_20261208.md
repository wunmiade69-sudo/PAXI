# PAXI website, Telegram bot and airdrop-task audit — 8 December 2026

## Work completed in this source copy

1. **Telegram deep-link handoff**
   - The webhook now parses Telegram's `/start <payload>` and `/start@bot <payload>` command forms.
   - It recognizes only the existing referral-shaped `a_XXXXXXXX` payload (eight alphanumeric characters after the prefix).
   - For that known format, it resolves the bot's own username with Telegram `getMe` and offers a Main Mini App `startapp` link. The original payload is carried into Telegram's signed Mini App launch data.
   - The Telegram auth function normalizes the `a_` transport prefix only after validating Telegram's signed, fresh `initData`, then checks the code against the server-owned `referral_codes` table. Existing-user referral overwrite is not introduced. No referral reward is granted by opening a link.
   - Unknown payloads are not credited or treated as successful tasks.

2. **Splash route**
   - The dedicated `/splash` route now exits to `/dashboard` only when the auth store contains an authenticated status and bootstrap profile.
   - Otherwise it exits to `/auth`, rather than leaving a visitor on an empty screen or routing an unauthenticated visitor into the dashboard loading shell.

3. **Regression contracts**
   - Added two source-contract tests covering the signed referral handoff and splash route decision.
   - Both new tests pass when run directly under Node's built-in test runner (2/2).
- The broader frontend-contract suite was attempted with the available Node 22 runtime: 31/33 passed; two unrelated tests failed because that runtime could not load `.ts` modules through Node's ESM loader. The project's handoff expects a newer compatible Node toolchain. This is not reported as a clean full-suite pass.

## Important: what is not enabled or deployed

This is a source-level repair package. It has **not** been deployed to Supabase or the live website, and no Telegram webhook was changed remotely. The dependency installation/build could not run in this environment because the package manager download from registry.npmjs.org failed with a DNS/network error. The full TypeScript/build suite is therefore **not verified in this run**.

The archive's handoff explicitly says external Telegram-bot and website review tasks are behind `PAXI_EXTERNAL_TASK_REVIEW_ENABLED` and must remain disabled until isolated native database acceptance, private-evidence review, claims/permissions tests and rollback/concurrency checks are accepted. I have not bypassed that safety gate or enabled the flag. The production project and database have not been touched.

## Current task capability map from the included source

| Task type | Present implementation | Actual completion evidence | Remaining work |
|---|---|---|---|
| Telegram channel/group membership | Dedicated authenticated verifier calls Telegram `getChatMember`; checks the PAXI bot is an administrator; records completion through a server RPC | Live Telegram membership response plus server RPC | Real bot-admin/device smoke test and provider outage tests |
| X / Reddit | Screenshot evidence submission and admin review queue | Human approval of private submitted evidence | Optional OAuth integrations (X OAuth 2.0 PKCE; Reddit identity/subreddit scopes), token vault, state/PKCE, revocation, provider-specific policy and live tests |
| Telegram bot review | Admin task template and manual evidence flow exist | Screenshot submitted and admin reviewed; opening a bot alone is not proof | Keep disabled pending database acceptance; for reliable automation, require explicit integration with the target bot (signed callback/webhook or provider-owned event) and a verifiable action definition |
| Website review | Admin task template and manual evidence flow exist | Screenshot submitted and admin reviewed; website visit alone is not proof | Keep disabled pending database acceptance; add URL/domain reputation checks, safe browsing controls and optional first-party callback verification |
| Referral deep links | Existing server-owned referral code lookup and new `a_` payload handoff | Signed Telegram initData plus matching database referral code | Validate live bot username/Main Mini App configuration and test first-time vs existing-account flows |

## Airdrop-bot features still missing or needing acceptance

These are recommended product gaps, not features claimed to be implemented:

- **Task lifecycle:** draft, scheduled, active, paused, expired, capped, completed; per-user eligibility and clear task terms.
- **Proof model:** distinguish automatic provider verification, first-party signed callbacks and manual review. Never credit on a click, open, screenshot upload or client timer.
- **Idempotency and replay defence:** one unique completion per user/task/period; signed webhook validation; replay windows; duplicate-update handling; atomic claim/reward transaction.
- **Anti-abuse:** rate limits, referral self-invite prevention, device/account risk signals with privacy review, Sybil review, duplicate evidence detection and manual appeal path.
- **Reward transparency:** exact asset/unit, amount, cap, availability, eligibility, vesting/claim date, expiry, pool remaining and rejection reason. Do not mix PTS, PAXI and USDT into one unlabeled amount.
- **Operations:** admin audit trail, reviewer roles, two-person review for high-value campaigns, queue SLAs, provider health, alerting, rollback and incident playbook.
- **User trust:** task instructions, privacy notice, support/dispute route, anti-phishing warnings, no seed phrase/private key requests, and clear pending/approved/rejected states.
- **Campaign analytics:** unique starts, verified activation, completed tasks, retention and abuse/complaint rates; no raw initData, secrets or private proof in analytics.

## Telegram-specific release checks

- Configure and test the Main Mini App in BotFather. A normal bot `start` deep link and a Mini App `startapp` link are different entry paths.
- Register the webhook with a strong `secret_token`; the existing endpoint checks Telegram's `X-Telegram-Bot-Api-Secret-Token` header.
- Set the correct public app URL and ensure HTTPS, allowed origins, privacy/support details, bot commands and menu button.
- Test fresh and returning users, malformed/oversized payloads, expired/tampered initData, duplicate updates, unavailable Telegram API, bot removed from target channel, and wrong target chat.
- Keep provider secrets and reward authority on the server; never put service-role keys, bot tokens, provider secrets or signing keys in frontend variables.
- Complete Telegram policy review before marketing or monetization. Telegram's current Bot Platform terms require Telegram Stars for digital goods/services sold inside Telegram apps and contain TON-specific rules for cryptocurrency functionality, asset issuance, wallet connectivity and promotion. PAXI's BSC token/USDT and wallet features therefore create a material compatibility issue; do not assume they are exempt. Obtain a documented platform/legal review before public promotion or payment changes.

## External research references

- Telegram Bot deep linking: https://core.telegram.org/bots/features
- Telegram Mini App direct links and `startapp`: https://core.telegram.org/bots/webapps
- Telegram Bot API webhook and membership methods: https://core.telegram.org/bots/api
- Telegram Mini App developer terms: https://telegram.org/tos/bot-developers
- Telegram Stars payment requirements: https://core.telegram.org/bots/payments-stars
- X OAuth 2.0: https://docs.x.com/fundamentals/authentication/oauth-2-0/user-access-token
- Reddit OAuth API: https://www.reddit.com/dev/api/oauth/

## Release decision

**Source patch: completed. Live release: not completed.** Before production deployment, run the frozen-lockfile install, full TypeScript checks, Vitest suite, production build, Deno function checks, and an owner-authorized Telegram smoke test in the approved environment. Then deploy only the two changed Edge Functions and the frontend build through the existing controlled release procedure. Do not apply the archive's unrelated repair proposals or enable external-task review as part of this patch.
