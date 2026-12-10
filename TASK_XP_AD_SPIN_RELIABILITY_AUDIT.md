# Task, XP, Achievement, Monetag, and Spin Reliability Audit

**Scope.** This audit covers the reported non-responsive task card, progression visibility, ad-verification state, and post-spin navigation. It records source, deployment, and non-mutating boundary checks only. It does not claim that a player task, ad, spin, XP award, achievement, wallet update, or reward was executed.

## Implemented repairs

| Area | Finding | Repair | Economic boundary retained |
|---|---|---|---|
| Task card actions | Server-event tasks could appear inert because their prerequisite action was not exposed from the task card. Telegram joins also relied on a browser popup that may be ignored inside the Mini App. | Check-in and mining task cards now link to their canonical in-app actions. Telegram task joins use the native Telegram link bridge and surface a visible error when no safe target can be opened. | The client does not complete or reward a task. The server records eligible events and the protected claim flow remains authoritative. |
| Task progress visibility | A successful canonical check-in or mining action did not always invalidate the Tasks query. | Check-in and mining mutations now invalidate the task-progress query after their trusted server response. | Invalidation fetches state; it never creates progress, claims, or rewards. |
| XP and achievements | XP, level progress, and achievements are already server-derived. Task rewards are selected through server-side reward configuration, including XP configurations, rather than a browser-entered amount. | No client-side XP or achievement reward path was added. | Progression and claims remain protected server operations. |
| Monetag verification | The SDK outcome is only presentation feedback; only a provider postback can settle an ad reward. Some policy-rejected callbacks could remain in `pending`. | An additive migration moves cooldown/daily-limit non-valued callback outcomes to terminal non-crediting states, so the client need not poll indefinitely for a reward that cannot settle. | The browser cannot settle an ad. A valued provider postback remains mandatory for any award. |
| Spin navigation | The result UI refreshed the full authenticated bootstrap, which could reinitialize unrelated route state after a spin. | Spin reconciliation now refreshes the wallet snapshot only, preserving the Spin route. The server authenticates before parsing client wheel inputs. | No spin was run. Server-selected outcomes and settlement remain protected. |

## Verified safeguards

The production endpoints `task-claim`, `achievement-claim`, `verify-telegram-task`, `ad-reward-session`, and `spin-wheel-spin` all returned **HTTP 401** to an anonymous POST probe. The production catalog review found the inspected task, XP, and achievement authority paths remain server-controlled. Type checking, production build, whitespace validation, protected mobile route captures, and browser-console review completed without a new client error.

## Operational requirements

1. The Telegram task verifier needs a valid configured target and appropriate bot membership-administrator permission for live automatic membership verification. A task card can open the target, but it must not falsely declare membership when Telegram cannot verify it.
2. Monetag must be configured to call the deployed `monetag-postback` endpoint with the configured callback token, expected zone, and session tracking identifier (`ymid`). The client cannot safely substitute its own “ad watched” confirmation.
3. A controlled Telegram acceptance test must cover a player opening a task, completing the underlying prerequisite, returning to refresh progress, and then making a protected server claim. Any test that awards value requires explicit current authorization.

## Controlled acceptance matrix

| Scenario | Expected result | Value-bearing action allowed now? |
|---|---|---|
| Daily/mining task tap | Opens the canonical Check-in or Mining route; task progress refreshes only after a server-successful action. | No. |
| Telegram membership task tap | Opens the configured target through Telegram’s native bridge, or shows an actionable failure. | No. |
| Task/achievement claim | Requires authenticated protected server request and canonical eligibility. | No; explicit authorization required before an award-producing test. |
| Monetag callback | A non-valued/capped callback becomes terminal without credit; only a valued signed callback may settle. | No provider reward test has been authorized. |
| Spin result | Remains on Spin after server reconciliation. | No real spin or settlement has been authorized. |
