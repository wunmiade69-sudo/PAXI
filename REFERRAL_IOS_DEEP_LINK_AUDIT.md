# iPhone Referral Deep-Link Audit

## Official reference findings

Telegram documents standard HTTPS deep links in the form `https://t.me/path?query`, alongside the corresponding `tg:` URI format. It also documents the share endpoint as `https://t.me/share/url?url=<url>&text=<text>`, where the shared URL must be encoded. [Telegram deep links](https://core.telegram.org/api/links)

Telegram documents that Mini Apps can be launched from direct links and that Mini Apps should preserve native, responsive behavior across mobile platforms. [Telegram Mini Apps](https://core.telegram.org/bots/webapps)

## Diagnosis

PAXI currently shares a bot-chat `start` parameter. The iPhone failure occurred before Telegram delivered the referral context to the Mini App. The repair must use a Telegram Mini App direct-link parameter for Mini App launches, validate the referral payload to Telegram’s safe token character set, and retain server-side referral qualification after authentication. This note does not treat a shared URL as referral attribution or authorize any referral reward.

## Implemented repair

The shared and copied route is now `https://t.me/PaxiWeb3Bot?startapp=<8-character-code>`. The frontend validates both the bot username and the opaque server-issued code before producing a link. The referral page’s browser fallback uses a same-tab HTTPS handoff rather than opening a Safari popup. The trusted `telegram-auth` function already accepts only a signed Telegram `start_param` matching the canonical eight-character code and verifies that code exists before first-profile attribution.

> **Operator prerequisite:** PAXI’s Main Mini App must be configured for `@PaxiWeb3Bot` in BotFather. Telegram documents `startapp` direct links specifically for a bot’s Main Mini App. Without that Telegram-side configuration, no web-code change can make a `startapp` link launch the Mini App.[^telegram-main-mini-app]

## Acceptance evidence

Type checking, production build, and whitespace validation passed. Static source search confirms no client referral builder still emits `?start=`. The protected browser shell remains identity-locked outside Telegram as intended. A real iPhone with Telegram installed must still open a harmless referral code and complete Telegram authentication before the repair is considered device-verified; this check must not create or reward a referral.

[^telegram-main-mini-app]: [Telegram Mini Apps — Main Mini App direct links](https://core.telegram.org/bots/webapps#launching-the-main-mini-app).
