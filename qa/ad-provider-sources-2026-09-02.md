# Ad provider source notes — 2026-09-02

## Monetag official sources

- Rewarded Interstitial: https://docs.monetag.com/docs/ad-formats/rewarded-interstitial/
  - Monetag describes Rewarded Interstitial as a full-screen ad shown after a qualifying user action in a Telegram Mini App.
  - The user must watch the full ad to receive the reward; users who skip it do not receive the reward.
  - The integration must handle reward logic after the ad completes, based on the callback or SDK event, and may disable reward when skipped or interrupted.

- Search results also identified these official pages for the current server-confirmed flow:
  - Frontend Callback: https://docs.monetag.com/docs/postbacks/frontend/
  - Postback Configuration: https://docs.monetag.com/docs/postbacks/configuration/
  - Postback Troubleshooting: https://docs.monetag.com/docs/postbacks/troublesshooting/
  - The official search result states that `valued` means the event was monetized and revenue was generated, and only valued events should trigger user rewards.

## Adsgram official sources located

- Publisher API reference: https://docs.adsgram.ai/publisher/api-reference
- Reward interstitial code examples: https://docs.adsgram.ai/publisher/reward-interstitial-code-examples
- Adsgram homepage/monetization information: https://adsgram.ai/monetization

Detailed Adsgram implementation notes are pending direct page extraction.

## Adsgram official sources

- API Reference: https://docs.adsgram.ai/publisher/api-reference
  - Production initialization is `window.Adsgram.init({ blockId: "your-block-id" })`, where the block ID is a digit string supplied by the Adsgram publisher account.
  - `AdController.show()` resolves when a rewarded ad is watched to the end and rejects on playback error or skip. The resolved result includes `done`, `description`, `state`, and `error`.

- Reward/interstitial integration: https://docs.adsgram.ai/publisher/reward-interstitial-integration
  - The official browser script is `https://sad.adsgram.ai/js/sad.min.js` and belongs in the document head.
  - Adsgram requires a Telegram Mini App and a publisher-issued `blockId`.
  - Adsgram does not appear in the current PAXI source search; no block ID or Adsgram script is configured in the project at this point.

- Code examples: https://docs.adsgram.ai/publisher/reward-interstitial-code-examples
  - The official React pattern initializes one controller per block ID and calls `show()` from a user click handler.
  - A reward is granted only from the successful rewarded-ad completion path; the error path must not reward.

## Final audit findings

- Monetag’s current postback configuration example uses `ymid={ymid}&zone={zone_id}&event={event_type}&value={reward_event_type}&amount={estimated_price}`. The deployed PAXI endpoint previously accepted only `zone_id`, `event_type`, and `reward_event_type`, so a correctly configured Monetag URL using the documented compact aliases could be rejected as an invalid postback and leave the UI polling indefinitely.
- The postback endpoint now accepts both documented forms: `zone_id` or `zone`, `event_type` or `event`, and `reward_event_type` or `value`. Token validation, UUID tracking validation, zone matching, idempotent RPC settlement, and the valued-event requirement remain server-side.
- The PAXI client still does not credit a reward from the browser Promise. It waits for the server-confirmed postback, which is the correct economic boundary. Monetag must be configured with the deployed endpoint and `MONETAG_POSTBACK_TOKEN`; this code change cannot create provider-side revenue or compensate for missing publisher configuration.
- Adsgram is not configured in the current project. Its official integration requires the `https://sad.adsgram.ai/js/sad.min.js` script and an Adsgram publisher `blockId`. No block ID is present, so Adsgram cannot be enabled truthfully until the owner supplies or configures that identifier.

## Adsgram Reward URL finding

- Official Adsgram block setup: https://docs.adsgram.ai/publisher/get-block-id
- Adsgram supports Reward, Interstitial, and Task block types. A Reward URL is optional and is intended for larger publishers; it can provide a server-side reward callback in addition to the standard client-side `show()` completion callback. Therefore block `56621` must be confirmed as a **Reward** block with a configured Reward URL before PAXI can safely use it for server-authoritative points. A client-only `show()` resolution is not sufficient for PAXI’s economic policy.

## Supplied Adsgram identifiers

The owner supplied Adsgram TMA platform ID `43788` and block ID `56621`. These are recorded as separate public identifiers. The block type and Reward URL status remain unverified; no Adsgram points settlement should be enabled until block `56621` is confirmed as a Reward block with a configured server callback URL.

## Applied provider policy

Production Paxi season 0 now keeps Monetag active at 100 points per verified ad with a 15-ad daily limit. AdsGram platform `43788` and block `56621` are stored separately at 50 points per rewarded video, but both the provider and its ad configuration are inactive while AdsGram remains in moderation. AdsGram cannot settle points until its Reward block and server Reward URL are approved and configured. TypeScript, Vitest, and production build validation passed.
