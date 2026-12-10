# PAXI: safe Telegram growth and release plan

**Research checked: December 4, 2026.** This is an operational recommendation, not legal advice, an advertising approval or a promise of growth. Official sources are listed below; their pages do not display a reliable overall publication/update date. No promotion, bot configuration, purchase or production change was performed.

## Recommendation

Grow **useful, returning users**, not a headline view count. First make the first session understandable and reliable, then invite a small opt-in pilot, learn why people return, and only expand after the product and policy gates pass. Do not buy views, bulk-message strangers or make users recruit others to access their existing balances.

For PAXI, paid promotion is **on hold**. Product-policy compatibility, actual Telegram/Monetag acceptance and the hosting/build identity are unresolved. The most valuable immediate marketing work is an honest profile, a short real-product demonstration, clear help and a small permission-based pilot—not a larger ad budget.

## 1. Platform rules that affect the plan

| Official finding | PAXI release implication |
| --- | --- |
| Telegram developer terms §5.2 prohibit unsolicited spam and social-growth manipulation. [T1] | Do not publish tasks that manufacture engagement, require unsolicited messages or buy fake starts/views. Screenshot review does not make a prohibited campaign acceptable. |
| Terms §6.2 require Telegram Stars for digital goods/services inside Telegram apps. [T1] | Review VIP, boosters and other paid digital features against the actual purchase flows before promotion. Do not infer that every deposit is a digital-goods payment, or silently redesign payments. |
| Terms §7 require TON for Mini App cryptocurrency functionality, subject to the stated multichain-wallet exception. [T1] | PAXI's BSC/USDT functionality is a substantial compatibility issue; do not assume PAXI qualifies for that exception. Obtain a documented product/platform and qualified legal review. No asset migration is authorized. |
| Telegram Ads §5.6 restrict prize/value gambling activities; §5.11 restrict incentivized or automated clicks/actions and related growth manipulation. [T2] | Paid promotion of the current games/reward/task mix must not proceed on an assumption of eligibility. Channel sponsorship is not a way to evade applicable rules. |
| Bot features include deep links and configurable bot interaction surfaces. [T3] Main Mini Apps support profile launches and preview media. [T4] | Prepare accurate previews and one obvious Open PAXI action; configuration still needs the owner's BotFather access. |

**Decision required:** classify each crypto, digital-purchase, task and prize feature separately; obtain written platform clarification where needed; review relevant jurisdictions/age restrictions; then make an explicit owner decision. Changing asset names or adding a disclaimer is not a compliance solution. Do not delete functionality, change balances or migrate assets during this review.

## 2. Present one honest reason to open the app

Suggested positioning, subject to the policy review:

> PAXI brings your daily check-in, in-app progress and community activity into one place. See your milestones and understand each action before you choose it.

Use a short, captioned recording of the **actual accepted build**: launch, explain the first useful action, show its confirmed result, then show where help is available. Never substitute a synthetic verification screenshot for a live-product claim. Label test balances and draft features if demonstrating a test environment.

Preserve “PAXI is a product of Adegoke Technologies Limited.” Describe PTS as in-app points, timed mining as an in-app activity and account credits as account records—not blockchain mining or completed transfers. Do not promise token appreciation, guaranteed rewards, instant withdrawals, earnings or a fixed USDT/USD peg.

The owner-confirmed withdrawal minimum remains **2.00 USDT**. Do not use an unsupported withdrawal claim as an acquisition hook, or change fees, limits, reward rates or settlement to improve a marketing statistic.

## 3. Make the first session easy

Recommended sequence for the first accepted release:

1. Bot profile: clear name, one-sentence purpose, support/privacy information and a real product preview.
2. Start/menu: one primary **Open PAXI** action plus concise Help and Privacy options.
3. Onboarding: explain PTS versus assets and what is—and is not—verified. Offer one simple action without requiring a deposit, referral or ad first.
4. Feedback: show loading, pending, confirmed and failed states honestly. A stale balance refresh must not ask the user to repeat a successful financial operation.
5. Return path: make Check-in, Streak badges and Help easy to find. Offer notification choices separately; do not interpret opening the app as consent to marketing.

Telegram's native loading presentation and the app's own splash are separate surfaces. BotFather's Main Mini App/appearance controls require owner configuration; changing `PaxiLaunchScreen.tsx` does not configure Telegram's pre-webview screen. [T4]

## 4. Acquisition experiments worth testing

These are recommendations, not campaigns already executed or guaranteed acquisition channels:

- **Owned community:** after approval, publish a pinned, honest how-to in the existing PAXI community. Use one clear action and a support route; do not flood the channel with repeated earning claims.
- **Small opt-in pilot:** invite volunteers who understand the product. Ask where they became confused or stopped; fix that before widening access.
- **Relevant partners:** approach a small number of administrators personally about a useful demonstration or Q&A. Obtain consent before posting. Disclose paid relationships and get separate approval for every spend.
- **Optional sharing:** let users choose whether and where to share a real milestone. Preview what will be shared; do not include balances, account identifiers, private evidence or referral rewards in the message without an approved design.
- **Educational content:** explain one accepted feature per post: check-in rules, finding badges, what pending review means, avoiding seed-phrase scams, or the difference between PTS and a transfer.
- **Deep-link attribution:** if instrumentation is later approved, use bounded non-sensitive campaign codes. Telegram supports a `start` parameter for bot links and `startapp` for Mini App links; they are different entry routes and must be parsed/validated separately. Never place credentials or personal data in URLs. [T3, T4]

Do not recommend an ad network, influencer fee or paid campaign until the owner has approved the channel, audience, compliance position and a hard spending limit. No budget has been assumed here.

## 5. Keep retention helpful, not coercive

Proposed editorial rhythm: one practical feature guide, one transparent progress/update post and an optional community Q&A each week. Adjust to actual subscriber feedback; stop unwanted reminders. This is a starting experiment, not a Telegram-prescribed posting frequency.

Use genuine progress, useful milestones, quick startup and recoverable errors as reasons to return. Do not add fake urgency, endless celebrations, compulsory sharing or a punitive ad loop. Rewards must remain server-authoritative. Do not treat a link opening, screenshot or SDK promise as proof that a reward is due.

For external tasks, manually inspect the target and instructions before publishing. HTTPS/domain validation is syntax checking, not a malware, reputation, ownership or policy certification. Do not ask users to click ads, send spam, submit fabricated reviews, reveal private messages, share credentials or connect a wallet merely to prove a task. Screenshot evidence can be forged; independent review does not become automatic verification.

## 6. Measure the funnel without inventing results

No growth measurements were collected for this report. Proposed metrics require separately reviewed, minimal-data instrumentation; it has not been installed:

| Metric | Definition / caution |
| --- | --- |
| Acquisition | Unique accepted starts/launches per approved source; not message impressions or raw clicks. Do not conflate these quantities. |
| Activation | Share of new eligible users who complete one defined useful action with a confirmed server result. Define the action and denominator before measuring. |
| D1 / D7 return | Share of an acquisition cohort returning on the specified next/day-seven UTC date. State whether retention is exact-day or rolling; do not mix them. |
| Reliability | Launch/auth failure rate, time to usable content, failed ad preparation, pending reward sessions and task-review turnaround. Distinguish provider delay from denied eligibility. |
| Trust | Opt-outs, blocks/complaints, support burden and disputed task decisions. Investigate sudden incentive-driven traffic rather than treating it as success. |
| Unit economics | Cost per genuinely activated/retained eligible user. Count accepted reward liabilities by asset separately; never add PTS, PAXI and USDT into one unlabeled financial total. |

Use aggregate reporting with documented retention/deletion and access controls. Do not log raw Telegram init data, bot/admin tokens, screenshots, wallets or private messages into marketing tools. Campaign codes are attribution hints, never identity, authorization or completion evidence. Establish a baseline before choosing numeric targets; none are fabricated here.

## 7. A gated four-week experiment

The weeks below begin **after the relevant release gates pass**, not automatically on this report's date:

| Stage | Deliverable | Continue only when |
| --- | --- | --- |
| Preparation | Policy inventory, owner-approved positioning, actual build identity, support/privacy information, native profile/splash checklist | Crypto/payment/prize/ad decisions are documented; feature and provider acceptance passes. |
| Week 1 | Small opt-in pilot and one clear onboarding demonstration | Participants can finish the first useful action; serious errors and confusion have been fixed. |
| Week 2 | Compare two honest onboarding explanations, one change at a time | The baseline, cohort definitions and privacy-safe measurement are agreed. |
| Week 3 | One relevant, permission-based partner experiment | Owner approves the relationship and any cost; source codes contain no sensitive data. |
| Week 4 | Review activation, return, support and abuse indicators | Continue only if the product is useful, safe, operationally stable and within an approved budget. Otherwise pause and repair. |

## 8. Ad reliability and launch boundaries

Monetag's guide distinguishes rewarded formats from `inApp` autoplay. Its rewarded-interstitial promise may resolve after early closure, so completion is not reward proof. The SDK API identifies `end` as a rewarded-interstitial format and documents timeout as preload-related, not an active-view cutoff. [M1, M2]

Local PAXI tests cover failed SDK-tag cleanup, explicit retries, preparation before session creation, one rewarded presentation per action, bounded status checks and server-confirmed rewards. They do **not** certify provider delivery on a phone. The existing automatic `inApp` path needs a separate review of provider-managed scheduling, account loss and teardown; do not advertise an all-formats no-loop guarantee.

The USD figure is only a public last-trade estimate. Kraken documents its recent-trades endpoint with timestamped trade data. [K1] A new fetch is not proof of a new trade. PAXI rejects stale quotes instead of assuming USDT equals $1; settlement and the 2.00 USDT minimum do not use the external quote.

Before resolving the reported phone problem, obtain the actual frontend host/build identity and reproduce with a real authorized Telegram/device/provider session. The absence of “Confirm and claim” in local source suggests an old build but does not prove it. Collect device/OS/Telegram version, UTC reproduction time, redacted screenshot and an error summary—never raw init data, tokens or credentials in chat. Privately confirm the correct Monetag main zone, approved domain, SDK reachability and callback authentication/mapping. Do not bypass content blockers or reward an unconfirmed show.

External-task SQL, AI and streak recovery remain held behind their independent staging/provider gates. Do not bulk-apply repair SQL or bulk-deploy local functions. The previous 32-function security release is not acceptance of these new features.

## Official source ledger

All sources were checked **December 4, 2026**. Publication/update date: **not reliably displayed for the page as a whole**; no rule is represented as newly effective today. Relevant event date for this report is the inspection date, not an inferred policy announcement date. The earlier search integration returned HTTP 402; the official pages were accessible directly. No popularity rankings or competitor-growth statistics were inferred from that failure.

| Ref | Source and inspected sections | Source address |
| --- | --- | --- |
| T1 | Telegram Bot Platform Developer Terms, §§5.2, 6.2, 7 | `https://telegram.org/tos/bot-developers` |
| T2 | Telegram Ads policies, §§5.6 and 5.11 | `https://ads.telegram.org/guidelines` |
| T3 | Telegram Bot Features, deep linking and bot interfaces | `https://core.telegram.org/bots/features` |
| T4 | Telegram Mini Apps, Main Mini App, splash customization, direct links | `https://core.telegram.org/bots/webapps` |
| M1 | Monetag Rewarded Interstitial guide | `https://docs.monetag.com/docs/ad-integration/rewarded-interstitial/` |
| M2 | Monetag SDK API reference | `https://docs.monetag.com/docs/ad-integration/sdk-api-reference/` |
| K1 | Kraken Get Recent Trades reference | `https://docs.kraken.com/api/docs/rest-api/get-recent-trades/` |

**Owner's next decisions:** confirm the frontend hosting/build destination, arrange policy review, privately verify the provider setup, and create an approved isolated staging environment. No spending, deployment, asset migration or economic change is implied by this document.
