# Monetag Reward Verification Research

## Official findings

Monetag’s official SDK reference states that `type: "inApp"` is an automatic In-App Interstitial mode. `timeout` is the delay before its first eligible display and `interval` is the time between ads, both in seconds. In-App Interstitials do **not** support reward postbacks. Source: <https://docs.monetag.com/docs/sdk-reference/>.

For a user-initiated rewarded action, `type: "end"` is a Rewarded Interstitial and `type: "pop"` is a Rewarded Popup. The SDK accepts a unique `ymid` and a placement label through `requestVar`. Source: <https://docs.monetag.com/docs/sdk-reference/>.

The Rewarded Popup guide warns that its Promise may resolve only after opening the advertiser link; it is not by itself proof that the visit occurred. Source: <https://docs.monetag.com/docs/ad-integration/rewarded-popup/>.

The official frontend callback guide says that, for reward formats, the SDK Promise can resolve with backend-confirmed event data. However, it explicitly recommends server-side postbacks—not a frontend callback alone—for currency grants. Source: <https://docs.monetag.com/docs/postbacks/frontend/>.

Monetag’s server-side postbacks are available for Rewarded Interstitial and Rewarded Popup only, not In-App Interstitial. They use a public HTTPS GET endpoint with macros such as `{ymid}`, `{zone_id}`, `{sub_zone_id}`, `{request_var}`, `{telegram_id}`, `{event_type}`, `{reward_event_type}`, and `{estimated_price}`. The backend should reward only `reward_event_type=valued` events and must deduplicate with `ymid`. Sources: <https://docs.monetag.com/docs/postbacks/configuration/>, <https://docs.monetag.com/docs/postbacks/macroses/>, and <https://docs.monetag.com/docs/postbacks/types/>.

## PAXI diagnosis

The active app starts an `inApp` campaign at application boot with a five-second timeout and 30-second interval. This explains immediate automatic popup behavior.

The Watch Ad card calls `show("pop")`, then sends an authenticated client request to `report-ad-event`, which directly credits the PAXI wallet. It does not pass a unique Monetag `ymid`, does not inspect the provider’s value status, and has no configured provider postback path. This leaves the reward flow both unreliable and insufficiently verified.

## Intended repair

Keep automatic In-App Interstitials non-rewarded and delay their first eligible impression for 40 minutes. Move point rewards to an opt-in Rewarded Interstitial with a unique server-created `ymid`; credit the wallet only after a deduplicated, `valued` Monetag server postback resolves the tracked session.
