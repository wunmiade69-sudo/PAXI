# PAXI Admin Guide: Create a Rewarded Task

This guide is for the PAXI admin team. Task rewards are paid only through the selected active reward pool. The browser can never grant a reward or bypass the server checks.

## Before you start

You need an active administrator session opened through Telegram. Your role must have:

- `tasks.view` to open and read the Tasks panel.
- `tasks.edit` to create, edit, activate, or deactivate tasks.
- `reward_pools.view` to see pools.
- `reward_pools.edit` to create or fund a pool.

A Super Admin has both task permissions by default after the task-permission migration. If the panel still shows the old permission state, log out of the admin panel and reopen PAXI through Telegram so a fresh session loads the current role permissions.

## 1. Create or check the reward pool

1. Open **Admin → Reward Pools**.
2. Choose a clear pool name, for example `Daily USDT Tasks`.
3. Set the category to `task` or `tasks`.
4. Set the currency to **USDT**.
5. Enter the starting allocation, then create the pool.
6. Confirm the pool is **Active** and has enough **Available** balance.
7. If needed, use **Top up** on the same pool.

Do not create a new pool for every task. A single funded task pool can safely support several tasks until its available balance is used. Keep separate pools when you want separate budgets, such as a campaign or VIP pool.

## 2. Create the task

1. Open **Admin → Tasks**.
2. In **Quick setup**, enter the player-facing title, such as `Join the PAXI Community`.
3. Select the player action:
   - **Daily check-in completed**
   - **Mining claim completed**
   - **Verified Telegram membership**
   - **Manual X / Reddit screenshot review**
4. Choose the cadence. Telegram membership and manual social tasks are one-time tasks automatically.
5. Select an active reward, such as `0.10 USDT`.
6. Select the matching **Payout pool**. If only one active matching pool exists, PAXI selects it automatically.
7. Add short player instructions if useful.
8. For a Telegram membership task, open the target section and add:
   - The numeric group/channel ID, usually beginning with `-100`.
   - The player-facing name.
   - The HTTPS `https://t.me/...` join link.
9. For an X or Reddit task, add the network, account/subreddit identifier, player-facing name, canonical target link, and optional screenshot instructions.
10. Leave **Activate immediately** on only when the task is ready for players.
11. Select **Create task**.

The task save is atomic: the task and its Telegram/social target are saved together. If target validation fails, no incomplete active task is left behind.

## 3. Telegram membership tasks

The PAXI bot must already be an administrator in the target group or channel before an active Telegram task can be saved or activated. If the bot is not ready, save the task inactive, add the bot with the required administrator rights, then activate the task.

Telegram membership is checked before later X or Reddit evidence flows. X and Reddit tasks use manual screenshot review; they are not silently treated as verified.

## 4. Activate, pause, or edit

- Use **Deactivate** to hide a task from players and stop new progress events.
- Use **Activate** only after the reward, pool, destination, and instructions are correct.
- Existing claims and payout history are preserved when a task is deactivated.
- Reward-bearing edits are server-validated. Review the reward and pool carefully before saving changes.

## 5. Verify the task is live

After saving:

1. Confirm the task appears under **Existing tasks** with the intended reward.
2. Confirm the status is **Active**.
3. Open the player Tasks screen in a separate Telegram session or controlled test account.
4. Confirm the action link or destination is visible.
5. For screenshot tasks, submit a non-value test only when explicitly authorized, then review it under **Manual social evidence**.
6. Do not use real balances, deposits, withdrawals, or reward-bearing acceptance tests without explicit approval for the exact account and action.

## Troubleshooting

### “Task access is not enabled for this role” or “Permission denied”

Ask a Super Admin to grant `Tasks → Edit` to the role. Then log out and reopen the admin panel through Telegram. The server uses the dedicated `tasks` permission; Settings access alone is not enough.

### The USDT pool is not listed

1. Confirm the selected reward is a **USDT currency** reward, not Points, Tokens, or an item.
2. Return to **Reward Pools**, confirm the pool is **Active**, and confirm it has been created in the same PAXI project.
3. Return to Tasks and select **Refresh pools**.
4. If the pool is linked to a different season, choose the matching active season under **Advanced settings**, or use an unscoped pool for a general task.
5. Confirm the pool has a positive available allocation.

The final save always re-checks the currency, active status, and season compatibility on the server.

### “Currency task rewards require an active matching reward pool”

The reward is a currency reward but no pool was submitted. Select a matching active pool before saving.

### “The selected reward pool is inactive or does not match the reward currency”

Choose a USDT pool for a USDT reward, a Points pool for a Points reward, or a Tokens pool for a Tokens reward. Do not rely on the pool name; the currency field is authoritative.

### Telegram target verification failed

Check the numeric chat ID, join link, and that the PAXI bot is an administrator in the target group or channel. You can save the task inactive while completing the Telegram setup.

## Safe operating rule

Create the pool, fund it, select the reward, select the matching pool, verify the target, and activate only after the preview looks correct. Never credit a user manually to compensate for a task setup mistake without a separately approved treasury action.
