# Dashboard and Wallet Polish Validation

## Approved refinement

The dashboard retains PAXI's routes, bottom navigation, wallet actions, and card ordering. The visual pass applies the existing Telegram-native dark-console direction more deliberately: identity first, portfolio second, daily momentum third, and feature launch actions after that.

| Area | Applied refinement | Preserved behavior |
|---|---|---|
| Dashboard wallet card | Clearer portfolio hierarchy, inset asset wells, tighter labels, and restrained gold value signal | Deposit, withdrawal, swap, and history destinations |
| Quick access | Raised launchpad tiles with legible labels and tap feedback | Existing routes and action set |
| Daily missions | Current-day label and accurate Watch Ads copy | Check-in, task, mining, and reward navigation |
| Watch Ad card | Explicit verified-reward status and 15-per-day availability text | User-initiated Rewarded Interstitial flow and server-only crediting |
| Wallet overview | Compact numeric formatting with tabular value styling | Deposit verification, withdrawal, swap, and history workflows |
| Access screen | PAXI-owned Telegram ledger explanation and direct bot route | Telegram Mini App and desktop Login Widget authentication paths |

## Numeric display policy

Empty wallet values now render as `0` or `$0`, rather than padded technical values such as `0.00000000`. Non-zero values keep sensible precision: USDT uses up to two decimals, PAXI uses up to four on portfolio surfaces, and Points show whole numbers.

## Reward policy

The live Paxi Season 0 `rewarded_video` configuration now enforces **15 verified ad rewards per day**, each worth **100 PAXI Points**. The same policy is reflected in the visible dashboard mission and Watch Ad card copy.

## Verification

The production build completed successfully after the refinement. The mobile access console was rendered at 375px width and confirms the revised PAXI-owned access hierarchy. The authenticated dashboard and wallet still require final device confirmation through the configured Telegram Mini App account because local preview correctly keeps those routes behind Telegram authentication.
