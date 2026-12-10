# Guild Feature Capability Register

## Purpose

This register records what the PAXI Guild experience currently supports from authoritative data and which future Guild ideas require a dedicated backend capability. It prevents client-only placeholders from being presented as live social, governance, or economic functionality.

## Released, server-backed Guild experience

| Area | Released behavior | Authoritative source |
|---|---|---|
| Discovery | Season leaderboard search, rank preservation, own-Guild highlighting, and server-authorised join action | `get_guild_board`, `get_my_guild` |
| Command brief | Role, contribution, capacity, active-member count, current War rank and team score | Guild membership and War-standing RPC responses |
| War readiness | Current or scheduled War window, prize pool, status, and own-team placement | `get_guild_wars` |
| Coordination | Latest leader announcement in Chat, full announcement history, server-validated message posting, retry, chronology, unread state, and realtime reloads | Announcement and Chat RPCs / realtime |
| Membership | Searchable roster, leader/officer badges, server-projected mute status, read-only member profile, and leader-only moderation controls | `list_guild_members` and moderation RPCs |
| Attention cues | Chat tab count, scrolled-up counted badge, smooth jump to latest, reduced-motion-safe pulse, and hidden-tab browser-title count | Server unread RPC plus local presentation state |

## Diagnosis evidence — 22 August 2026

| Check | Result |
|---|---|
| TypeScript, production build, and whitespace check | Passed |
| Guild source boundary scan | No remaining unsupported `haptics.success` call or obsolete `u.username` projection in active Guild code or repaired RPC bodies |
| Live Guild function access audit | Target Guild RPCs deny anonymous execution and allow authenticated execution |
| Production PostgreSQL error scan | No matching Guild, obsolete-username, ambiguous-identifier, or permission-denied error in the bounded 24-hour scan |
| Responsive route render | The unauthenticated 375px route rendered the expected Telegram verification gate without a crash; authenticated Guild content needs an actual Telegram-linked account |

> The production build still reports a large shared initial chunk. Feature pages are now deferred at route level; further reduction requires a separate shared-dependency analysis and is a performance follow-up, not a confirmed Guild runtime defect.

## Backend capability gaps — intentionally not mocked

| Requested/valuable capability | What is required before release |
|---|---|
| Guild invite links and join approvals | Tokenised invite table, expiry/revocation policy, rate limits, and server-side acceptance RPC |
| Member online / last-seen detail | Privacy policy and a server-managed presence or activity projection rather than a client-created status |
| Per-member War contribution leaderboard | A read-only server RPC that returns bounded, season-scoped contributor standings |
| Message reactions, replies, pins, files, or media | Dedicated normalized message metadata/storage design, RLS, moderation, and abuse controls |
| Governance polls and votes | Poll, ballot, eligibility, idempotency, and result-closure schema plus authorised RPCs |
| Guild treasury and shared spending | New economic rules, immutable ledger events, approval thresholds, and security review; no client implementation is appropriate |
| Historical Guild analytics | Retained historical standings/contribution projections and bounded reporting queries |

## Required manual verification

Use at least leader, officer, and member Telegram accounts to verify realtime Chat delivery, unread count/title behavior, scrolled-up badge behavior, role changes, mute enforcement, announcement creation, and current War data. These are explicitly not claimed as live-tested by the static preview.
