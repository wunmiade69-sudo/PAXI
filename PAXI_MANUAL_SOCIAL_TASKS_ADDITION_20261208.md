# PAXI manual task provider expansion — 8 December 2026

## Scope implemented in this source copy

The existing private-evidence/manual-review workflow is extended to support these manual-review providers:

- LinkedIn
- Facebook
- TikTok
- YouTube
- Website (already present as a template; now included in the same provider expansion)
- Existing X, Reddit and Telegram bot providers remain supported by the source contract.

No OAuth connection, provider API, automatic verification, click tracking, browser fingerprinting or reward-on-link-open behavior has been added. Manual screenshots remain private, size/type/hash checked, and pending until an eligible administrator reviews them. A review note is required to reject. Approvals continue through the existing guarded database function, which prevents self-approval and marks the task complete only on approval.

## Source changes

- Expanded `ManualTaskProvider` in the frontend and Deno shared validation module.
- Added platform-specific HTTPS host/path validation for LinkedIn, Facebook, TikTok and YouTube. Lookalike hosts, non-HTTPS links, embedded credentials, arbitrary ports, local/private-style hostnames and mismatched identifiers are rejected.
- Added inactive task templates for LinkedIn, Facebook, TikTok and YouTube, plus the existing website template. Templates prefill provider-specific manual-review instructions and policy guardrails.
- Extended the admin task builder with provider choices, matching identifier labels and destination URL examples.
- Updated the user task button and review queue so each provider is labelled correctly.
- The existing `admin-social-task-evidence` queue and `submit-social-task-evidence` endpoint are reused; neither grants a reward on its own.
- Expanded the response from `admin-tasks` to expose the new providers only when `PAXI_EXTERNAL_TASK_REVIEW_ENABLED=true`.
- Expanded the staged SQL provider constraint proposal. The proposal remains protected by the explicit session approval setting and must not be applied without staging acceptance.
- Added a Vitest test file for provider URL validation and extended task-template regression coverage for the provider-specific instructions.

## Release gate — still closed in this archive

The staged repair is `supabase/repairs/external_task_review_targets.sql`. It checks that the deployed provider constraint still has the expected original definition and requires `SET paxi.external_task_review_approved = 'on'` in the same database session before changing the allowed provider list.

Do not apply that repair to production until an isolated staging database passes:

1. constraint-drift preflight and rollback test;
2. target creation and update for all providers;
3. owner-only evidence reads and private object access;
4. authorized review, no self-review, rejection note enforcement and retry behavior;
5. approval-to-progress completion and one-time claim idempotency;
6. concurrency, duplicate screenshot and reviewer permission tests;
7. web/Telegram Mini App smoke tests and operational rollback.

Only after those checks should the owner apply the staged repair and set `PAXI_EXTERNAL_TASK_REVIEW_ENABLED=true` for the approved deployment. The source package does not change Supabase secrets, apply SQL, or deploy anything.

## Policy and task-design guardrails

These templates are for genuine public-information research, learning, useful feedback or first-party website missions. The new template defaults explicitly exclude rewarded connection requests/endorsements on LinkedIn; Page likes, posts and engagement on Facebook; views, watch time and engagement exchanges on TikTok; and subscribers, views, watch time and sub-for-sub activity on YouTube. These are conservative task-design guardrails, not a legal guarantee: administrators must review each campaign against the platform's current terms before publishing. Never ask players for passwords, one-time codes, recovery phrases, payment details, private DMs or full account screenshots containing unrelated personal information.

Relevant official policy references:
- Telegram Bot Platform Developer Terms: https://telegram.org/tos/bot-developers
- YouTube Fake Engagement Policy: https://support.google.com/youtube/answer/3399767
- Meta Platform Policy 3.2 and Facebook App Review FAQ: https://developers.facebook.com/docs/apps/examples-platform-policy-4.4/ and https://developers.facebook.com/docs/apps/review/faqs/
- TikTok Shop Creator Fraud, Abuse, and Misconduct Policy (TikTok Shop-specific guidance, not a complete statement of all general TikTok terms): https://seller-us.tiktok.com/university/essay?default_language=en&knowledge_id=5453247374362369
- LinkedIn Professional Community Policies and Spam guidance: https://www.linkedin.com/legal/professional-community-policies and https://www.linkedin.com/help/linkedin/answer/a1338787

## Verification performed in this source pass

- Deno shared target validator passed a direct TypeScript no-emit check (`ES2022`, `DOM`, `DOM.Iterable`).
- Targeted backend authorization suite: 34/34 tests passed, covering provider-specific URL validation, exact server-side feature gating, admin permissions, atomic save behavior and default-off activation.
- Additional manual-target runtime assertions accepted 8 valid destinations and rejected 7 malformed, unsafe or mismatched destinations.
- Runtime checks confirmed all five new platform templates populate their expected manual-review instructions and remain inactive drafts.
- TypeScript/TSX transpile syntax checks passed for 11 modified source and test files; the shared Deno validator also passed a strict no-emit TypeScript check.
- Full `pnpm install`, project-wide type-check, Vitest suite, production build, Deno deploy checks and live acceptance were not run: Corepack could not download the pinned pnpm package because `registry.npmjs.org` was unreachable in this environment.

## Deployment status

Source-only changes are packaged. No production database, Supabase function, secret, environment variable, webhook or website deployment has been modified.
