

## Live findings — 2026-08-16

- The active live Supabase project is **Paxi season 0**, project ref `adgfjjrcsutmezzlovad`; the test project `paxi-phase36-test` is inactive.
- Live `checkin_config` currently maps active days 1–7 to token rewards: 1, 2, 3, 4, 5, 6, and 10 tokens respectively.
- The existing `perform_checkin` function is server-authoritative, derives consecutive streaks from yesterday's check-in, prevents duplicate same-day claims, selects a configured cycle day, grants through `grant_reward`, reports the task event, and records idempotency.
- The requested new economy is Points, starting at 200 on Day 1 and increasing by 200 per consecutive day; existing Mystery Box prices and reward pools must remain unchanged.
- The existing Mystery Box RPC returns authoritative reward label, type, currency type, amount, item ID/quantity, XP amount, and bonus lucky-draw tickets. Current UI reveals only the label, so the presentation can be improved without changing the economy.
- One live pool inspection attempt used a non-existent `currency_type` column and failed; do not repeat that query. The reward-pool schema stores pool metadata separately and should be inspected with existing columns only.


## Progressive check-in update evidence

The live PAXI Supabase project contains the configured reward pools. Migration `20260816110000_progressive_checkin_points` applied successfully and creates a dedicated Daily Check-in Points pool plus a server-authoritative dynamic reward configuration: 200 Points on Day 1, then 400, 600, 800, 1000, 1200, and 1400 Points for the seven-day preview. The replacement `perform_checkin` function calculates the actual reward as the configured base amount multiplied by the consecutive streak, while preserving duplicate-day idempotency, pool deduction, wallet ledger, reward-rate bonus, XP, task, and achievement behavior. Mystery Box prices and reward pools remain unchanged.

The Check-in Edge Function now returns the server-confirmed reward amount and currency. The client Check-in page shows the progressive preview and confirmed success amount. The Mystery Box client preserves authoritative reward fields including currency, item quantity, XP, and bonus lucky-draw tickets for the richer reveal presentation.

`pnpm exec tsc --noEmit` passed. `pnpm build` passed with existing Vite warnings about the dynamic Supabase client import and large chunks; no build errors occurred.


## Final verification

- Applied live migration `20260816110000_progressive_checkin_points.sql` to the configured PAXI Season 0 Supabase project.
- Deployed `checkin-claim` Edge Function version 5 with JWT verification enabled and server-confirmed reward details in the response.
- TypeScript check passed with `pnpm exec tsc --noEmit`.
- Production build passed with `pnpm build`; only existing chunk-size and dynamic-import warnings remain.
- Authenticated Telegram-like Check-in route rendered `Daily Check-in`, `+200 PTS`, and `+200 Points for every consecutive check-in day`.
- Authenticated Telegram-like Mystery Box route rendered the polished live-pool reward copy, zero-box empty state, and `Insufficient Mystery Box balance to open one.` without a fatal render error.
- Responsive mobile preview captured Check-in, Mystery Boxes, and the access surface at 390x844.
- `git diff --check` passed and active source contains no stale `+100 PTS` or check-in token reward copy.
- Simulation still records non-fatal warnings from the unauthenticated synthetic environment: Telegram launch parameters are intentionally invalid and the automatic interstitial function returns 401; the requested routes still render successfully.


## Monetag verification reference findings

Official Monetag documentation confirms that Rewarded Interstitial postbacks use `ymid`, `zone_id`, `request_var`, `event_type` (`impression` or `click`), and `reward_event_type` (`valued` or `non_valued`). The provider frontend Promise resolves with the same enriched event data when backend confirmation is received, but Monetag recommends combining the frontend callback with server-side postbacks and using only the postback for critical reward accounting.

Sources:

- https://docs.monetag.com/docs/ad-integration/rewarded-interstitial/
- https://docs.monetag.com/docs/postbacks/frontend/
- https://docs.monetag.com/docs/postbacks/macroses/
- https://docs.monetag.com/docs/postbacks/troublesshooting/

Observed live Paxi season 0 state: recent `monetag_reward_sessions` entries remain `pending` with zone `11044682`, reward `100 points`, and no `completed_at`; no corresponding recent `user_ad_events` rows were returned by the diagnostic query. This indicates the provider callback is not reaching or completing the session, rather than a simple wallet refresh delay.

Implementation constraint: do not grant points when the ad SDK merely opens or when a client timer expires. Preserve server-side postback validation, idempotency, JWT boundaries for authenticated functions, and the configured 100 Points / 15 ads per day rules.
