# Monetag Reward and Frequency-Control Implementation

## Scope preserved

This update keeps PAXI's existing ad-card presentation, page layout, and user-facing navigation intact. It changes only ad timing and reward authorization.

## Production configuration applied to Paxi Season 0

| Setting | Applied value |
|---|---:|
| Monetag SDK zone | `11044682` |
| Automatic format | Non-rewarded In-App Interstitial |
| Automatic frequency | One eligible display per signed-in account every 40 minutes |
| Reward format | User-initiated Rewarded Interstitial |
| Reward | 100 PAXI Points |
| Server credit condition | Monetag postback with `reward_event_type=valued` |
| Duplicate protection | Provider `ymid` is unique in PAXI reward sessions |

## Security behavior

The browser no longer credits points after merely opening or closing an ad. It first creates a server-owned reward session and uses the returned `ymid` in the Monetag SDK request. A public postback endpoint accepts only the configured provider token, the configured zone, a tracked reward session, and a `valued` event; then a database function atomically records and credits the 100 points. Repeated callbacks for the same `ymid` do not credit again.

## Verification completed

The Paxi Season 0 migration completed successfully. The four related Edge Functions are active: `ad-reward-session`, `automatic-interstitial`, `monetag-postback`, and the retired `report-ad-event` compatibility endpoint. The live `rewarded_video` configuration reports 100 points, `rewarded_interstitial` metadata, SDK zone `11044682`, a 15-second user-initiated reward cooldown, and a daily limit of 30. The frontend production build completed successfully.

## Remaining provider-side acceptance check

Configure Monetag to call the exact public postback URL supplied with the release. Then perform one real Rewarded Interstitial completion from a signed-in PAXI account and confirm that one, and only one, 100-point wallet credit appears.
