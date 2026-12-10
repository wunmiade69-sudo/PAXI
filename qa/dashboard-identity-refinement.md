# Dashboard Identity and Rewards Formatting Refinement

## Preserved scope

The PAXI routes, bottom navigation, wallet actions, check-in workflow, XP rules, and reward logic remain unchanged. This refinement adjusts only the dashboard identity/header presentation, the daily-momentum visual treatment, and number display formatting.

## Implemented changes

| Area | Change |
|---|---|
| Greeting | Uses the Telegram/device-local clock: morning before 12:00, afternoon before 18:00, and evening thereafter. It schedules a refresh at the next boundary while the dashboard remains open. |
| Profile header | Converted to a compact account-status rail with a clear avatar, level chip, XP progress, notification control, and streak indicator. |
| Check-in and tasks | Daily Missions is now presented as a Daily Momentum card with refined operational icons, state label, compact status blocks, and unchanged destinations. |
| Rewards totals | Rewards PAXI, USDT, and XP summaries use the shared compact formatter. Empty values display as `0`, `$0`, or `0 XP` rather than padded decimals. |

## Validation

The production build passed and the mobile access shell renders cleanly at 375 px. The remaining device-side check is to view the authenticated Dashboard and Rewards screens from the Telegram Mini App after BotFather Menu Button configuration.
