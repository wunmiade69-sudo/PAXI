# Lucky Draw Administrator Operations

## Scope and safety boundary

This guide describes the **configured administrator workflow** for a Lucky Draw. It does not authorize a prize-pool allocation, draw closure, winner selection, or winner credit. Those actions can affect real value. Before the final settlement button is used, the owner must explicitly approve the exact draw, prize currency, funded allocation, and consequence in the current conversation.

The public draw page is intentionally read-only. Its headline uses the canonical entry aggregate, so it reports confirmed cumulative entries rather than an interface estimate. A player’s own entry card and the draw total are separate views of the same server-owned entry record.

## What the administrator sets

| Order | Dashboard action | Server validation | What does **not** happen yet |
|---|---|---|---|
| 1 | Open **Admin → Reward Pools** and create or select an active pool in the draw’s currency. | The pool must be active, use the same currency as the draw and prize, and have sufficient available allocation. | No winner is chosen and no player is credited. |
| 2 | Create or select an active currency reward configuration for each intended rank. | Each prize must use the draw currency and a valid active reward configuration. | No reward is granted. |
| 3 | Open **Admin → Lucky Draw → Weekly prize pool and winner control**. Select the draw, add each prize tier, choose its funded pool, set rank and winner slots, then save. | The server rejects duplicate ranks, missing pools, inactive rewards/pools, currency mismatches, and unauthorized sessions. | Saving tiers does not debit a pool, select a winner, or complete the draw. |
| 4 | When the draw has naturally ended, choose **Run settlement preflight**. | The read-only preflight shows confirmed entry total, active prize tiers, winner slots, and required versus available allocation. | No pool is debited and no player is credited. |

> Select the row labeled **current live draw** when configuring the active weekly draw. A historical record can still be marked `active` in the database after its scheduled end time, but it cannot own entries or prize tiers for the current live draw. The administrator panel labels such a record **ended active record** and identifies the current draw to select. Save prize tiers before running preflight; preflight is intentionally disabled while the form contains unsaved pool changes.

## Choosing and crediting winners

Only proceed after the preflight is marked **Ready for confirmed settlement** and the owner has separately approved the exact draw and prize-pool consequence.

| Check | Required result |
|---|---|
| Draw state | The selected draw has ended; administrators cannot manually mark it completed to bypass settlement. |
| Prize configuration | At least one active prize tier is present; every currency prize has a pool with sufficient available allocation. |
| Confirmation | The administrator types the exact server-generated phrase, `SETTLE <draw ID>`. |
| Authorization | The browser has an authenticated Telegram administrator session with the existing Lucky Draw management permission. |

After the confirmed action, the server locks the draw and referenced pools, selects weighted winners using each player’s canonical cumulative entry count, debits configured reward pools through the canonical reward path, credits each winner once, records immutable winner rows, and completes the draw. A retry returns the saved settlement outcome rather than making another payout.

> **Do not use a real live draw as the first test.** Validate this flow with a controlled ended draw, funded non-production pool, and disposable Telegram accounts first. The public Top 10 display is not a settlement tool and does not expose wallet, ticket-credit, or pool balances.

## Current operational status

The live 0.10-USDT draw headline now reads a canonical entry aggregate and a configured prize total. If the page still shows the previous zero value after deployment, close and reopen the Mini App or refresh the Telegram web view so it loads the current client bundle and authenticated data. A controlled authenticated reconciliation remains required before relying on the display for live settlement.
