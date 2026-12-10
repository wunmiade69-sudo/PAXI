# Rewarded-ad verification: product decision and primary evidence

Checked 2026-12-03. This note records public provider documentation only. No
account, credentials, provider settings, live callbacks or reward actions were
accessed or changed.

## What the official documentation establishes

- Monetag documents server-confirmed `valued` reward events. The backend should
  authenticate its postback endpoint and issue at most one reward per unique
  per-show `ymid`. A repeated postback or impression/click pair is not another
  ad show.
- SDK completion alone is not an authorization boundary. Its promise can resolve
  after an early close; backend-confirmed reward qualification and proof of
  full-duration watching are different claims.
- The published macro list includes `ymid`, main/sub-zone, placement, Telegram
  ID, event type, reward status and estimated earnings. It does not document a
  separate full-view-completion macro or provider transaction ID. The documented
  deduplication identifier is the unique per-show `ymid`, not a new provider ID.
- Therefore, do not claim Monetag lacks secure server-side reward confirmation.
  A recovery implementation can use its official qualification model if that is
  the chosen product rule. It must not claim that such a postback proves a full
  video duration or fabricate a provider transaction identifier.

## Approved local integration policy and release limitation

The owner subsequently approved **provider-qualified rewarded views**. The
approval covers local implementation of option 1 below, not production schema,
provider configuration, secrets, deployment, or live reward actions. No further
full-duration policy decision is pending. Three distinct authenticated qualifying
shows count once each, and four successful recoveries per UTC month remains the
limit. UI wording must not claim full-video proof.

The initial saved recovery work used a stricter full-completion interpretation
and an internal HMAC completion-adapter protocol. That is historical design, not
the approved qualification rule. The backend agent owns replacement with the
existing authenticated Monetag callback path and executable replay/race tests.
Recovery remains release-gated and disabled by default while integration and
acceptance remain incomplete; an arbitrary HMAC adapter is not an alternate
source of provider-qualified evidence.

The owner requested watching three ads, not a specific percentage/duration of a
video. These interpretations remain distinct:

1. **Approved — three provider-qualified rewarded ad shows:** accept authenticated valued
   postbacks for three distinct server-issued, user/attempt-bound tracking IDs;
   deduplicate every retry/event per ID. This follows Monetag's documented model
   but is not proof of full-duration viewing.
2. **Not selected — three independently proven full views:** requires additional provider
   capability/evidence not established by the inspected documentation. Keep
   disabled unless such verification is demonstrated.

Both choices retain the server-owned four-successful-recoveries-per-UTC-month
cap, one-time evidence consumption, concurrency/ownership guards and explicit
user action for each ad. Neither permits browser-owned progress or fake success.
Any provider/production configuration change, SQL application or deployment
remains separately approval-gated.

## Callback and SDK constraints checked for the approved integration

The macro reference requires URL-safe per-show identifiers and placements:
letters, digits, hyphen, underscore and period. Impression/click/retries share
one `ymid`. Rewarded Interstitial preserves `request_var` and uses the main
zone as its sub-zone; automatic ads use `auto`, and popups alter placement and
sub-zone. Validate stored recovery placement/format rather than accepting any
paid event from the app's main zone. `telegram_id` can be empty; server-issued
ownership remains authoritative. The SDK reference confirms the current
`type: 'end'` call is Rewarded Interstitial. None of its return fields is used
as recovery evidence. Missing/stale launch metadata must fail closed.

## Primary source locations

Documentation pages provide no visible publication date in the inspected text;
the date above is the access date, not an invented publication date.

- Rewarded Interstitial: `https://docs.monetag.com/docs/ad-formats/rewarded-interstitial/`
- Server postbacks: `https://docs.monetag.com/docs/postbacks/`
- Macro reference: `https://docs.monetag.com/docs/postbacks/macroses/`
- Configuration and authentication: `https://docs.monetag.com/docs/postbacks/configuration/`
- Frontend callback limits: `https://docs.monetag.com/docs/postbacks/frontend/`
- SDK method and format reference: `https://docs.monetag.com/docs/sdk-reference/`
