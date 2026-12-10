# PAXI Mini App — User Experience & Copy Polish

Date: 10 December 2026

## Changes in this update

- Reduced the company attribution footer from larger spacing and text to a quieter 10px treatment with less vertical padding.
- Explicitly applied the existing IBM Plex Sans body font and Space Grotesk heading font for a more consistent type hierarchy. The Google Fonts already referenced by the app remain the font source; no new external font dependency was added.
- Replaced user-facing exchange-provider branding with a neutral “Live market estimate” label. The quote source remains an internal data detail.
- Rewrote deposit and transfer status copy in plain language. The user-facing deposit flow no longer displays the configured BSC confirmation threshold as a technical count. It explains that the network checks the transfer and PAXI reviews it before the balance changes.
- Replaced “BSC hash” and “transaction hash” prompts with “transaction ID” language where appropriate, while retaining the actual hash format and network checks behind the scenes.
- Simplified the streak-recovery wording, monthly allowance, progress errors, and reset-time display. Reset dates now use the device's local time formatting rather than appending UTC to the display.
- Simplified the profile's deposit history labels and the free token-addition allowance message.

## Points utility review

The current app already has several ways users can spend PTS, depending on the active configuration: marketplace items, mystery boxes, spin wheel entries, lucky-draw entries, and configured boosts. A new burn option should complement these rather than duplicate them.

Recommended next feature: **Burn PTS** — a voluntary, irreversible points sink. The user enters an amount, sees the exact new balance and a clear irreversible warning, then confirms. The backend must debit points through the existing wallet ledger engine, use a unique idempotency key, lock/check the balance atomically, and record a dedicated `points_burn` reference. Do not implement the debit in the browser or directly update `wallets.balance_points`.

Optional engagement layer: a season-wide burn meter and cosmetic-only milestones (for example, a “Season Supporter” badge). Do not promise cash, tokens, or financial value for burned points. PTS are in-app points; burning PTS does not burn on-chain PAXI tokens.

Other user-retention additions worth prioritizing:
1. Weekly missions with a clear progress bar and one-tap claim after server verification.
2. Guild contribution goals where members can voluntarily contribute points to a shared team score (separate from a permanent burn).
3. Cosmetic rewards such as profile frames, name colours, and badges purchasable with PTS.
4. A season activity recap showing points earned, points spent, streaks, and completed missions.
5. A transparent points history with simple labels for earned, spent, and burned points.

## QA

- 10 focused static contract tests passed (6 existing UI/UX checks and 4 new copy/footer checks).
- 8 changed TS/TSX files passed TypeScript syntax transpilation using the globally installed TypeScript compiler.
- Full project typecheck, full test suite, production build, and device/WebView visual QA were not run in this environment because project dependencies are not installed here.
- No frontend deployment or Git push was performed.
