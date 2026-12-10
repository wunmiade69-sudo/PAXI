# PAXI Manual Production Test Procedures

Use a disposable Telegram account and small/non-sensitive test values. Record the user ID, timestamps, request IDs, transaction hashes, before/after balances, and screenshots for each case. Do not bypass RLS, change ledger rows manually, or use the service role key in the browser.

## 1. Telegram Mini App launch

1. In Telegram, open `@PaxiWeb3Bot` and use its Menu Button or `/app` command.
2. Confirm splash, safe-area spacing, theme colors, and no white/blank screen after boot.
3. Confirm the app creates or resumes exactly one PAXI account for that Telegram user.
4. Background and reopen the app; confirm the user does not receive a second account or session unexpectedly.
5. Navigate to a child page; confirm the Telegram Back Button returns safely.

**Pass condition:** Telegram identity, session, and internal PAXI user remain stable across reopen/navigation.

## 2. Wallet, deposit, and withdrawal

1. Note wallet balances and the activity list.
2. Make one small USDT deposit to the configured BSC destination and submit its real hash once.
3. Confirm the submit control enters a verification state and prevents a duplicate submission while the server checks the hash. The app must explain that it verifies an existing on-chain transaction; it must not claim to connect to, sign with, or control a BSC wallet.
4. Submit the same hash again, then an invalid hash. Neither must create another credit.
5. Confirm the deposit appears once with the correct status and the credited balance matches the immutable ledger.
6. Attempt a withdrawal that is intentionally above the available USDT balance. Confirm the form displays the server-approved insufficient-balance explanation rather than a generic non-2xx error, and that no withdrawal record or debit appears.
7. Submit a withdrawal above the configured minimum with sufficient controlled funds, confirm the displayed fee/net amount, then have a **different** authorized admin review it.
8. Attempt the same review from the requesting user's own admin identity; it must be rejected.
9. During the controlled eligible withdrawal, confirm no `withdrawal_status` enum/type error appears. Compare the single request, fee, net amount, and immutable ledger effect with the server-approved result; do not create a production payout solely to test the form.
10. Confirm the requester’s own review controls explain the independent-administrator requirement and remain unavailable. From a second active Telegram administrator, approve or reject the same controlled request once, then compare the server-approved status, audit entry, and immutable ledger effect.

**Pass condition:** All balance movement is reflected once in ledger/history; duplicate, invalid, and self-review actions fail safely.

## 3. Rewards and economy

1. Claim one daily check-in and confirm its streak/reward changes once only.
2. Run one free mining and one eligible VIP mining cycle; confirm free mining credits points and VIP mining credits PAXI at the configured tier rate.
3. Use one spin, one Mystery Box, one Lucky Draw purchase, and one marketplace purchase using minimal test values.
4. With a disposable **free** account, attempt the VIP wheel. It must be rejected before a ticket debit, reward, or history entry. Repeat with an expired VIP membership if a safe test fixture is available.
5. With a disposable eligible VIP account, perform one VIP spin and retry the same idempotency key. Confirm the original result is returned/retained and no second debit or reward is written.
6. Reload between each action and check that the prize/item/ticket/balance is not duplicated.
7. Equip and unequip a purchased/owned item and confirm another user cannot equip it.
8. While no draw is live, record the controlled account's ticket-credit count and wallet balance. Confirm the Lucky Draw view labels the absence of a live draw, preserves any existing credits, and disables bundle purchase so no request or debit is made.
9. Only after an approved live draw is configured, purchase one bundle with a disposable account and enter that draw once. Confirm the original server-owned purchase/entry flow creates one debit/credit/entry outcome and consumes credits only through entry.

**Pass condition:** Each action has a single server-recorded outcome and no negative balance, duplicate reward, or ownership bypass occurs.

## 4. Admin, Guilds, and automation

1. Open the PAXI Mini App from Telegram with the designated active administrator account. Confirm the administrator entry creates a session only after signed Telegram init-data validation and the server-side active-role lookup.
2. Reload the administrator dashboard. Confirm the page revalidates the persisted session and returns the user to the Telegram administrator entry if the session is absent, expired, or invalid.
3. Open `/admin/auth` outside Telegram. Confirm it provides no email/password form and denies browser-only access.
4. Create/edit a test secret code with one currency and one active inventory item; redeem it once with a disposable user.
5. Attempt to redeem an invalid, expired, or exhausted Secret Code. Confirm the UI displays only the server-provided explanation and no reward/claim/inventory record is created.
6. Open Team Management. Confirm member identity loads without an ambiguous `users` relationship error; do not invite or alter a real member while validating the list.
7. On a disposable/test catalog item only, enter an approved public artwork URL in Admin Items. Confirm the matching Inventory and Marketplace card renders it; then clear the URL and confirm the dark-gold fallback remains intact. Do not seed unrelated production catalog rows or fabricate inventory artwork.
8. After the reviewed cosmetic-art migration is deployed, inspect the existing Live Space, Cyber, Neon, Samurai, and Galaxy Panda avatar-frame items only. Confirm each renders its matching supplied artwork and that price, rarity, ownership, supply, listing state, and inventory quantity are unchanged. The remaining supplied portraits must not appear until matching catalog items are deliberately created.
9. Open PAXI Shield with an authorized Telegram administrator. Confirm it loads and can change one non-sensitive test configuration only when the user has the dedicated Shield permission; confirm a browser-only or unauthorized request is denied.
10. Create a test referral milestone and confirm previously earned rewards do not change.
11. Create/join/leave a Guild with disposable users. Confirm contribution and weekly standings update from wallet activity.
12. In a controlled completed war, run/observe settlement. Confirm it is idempotent and each payout has a ledger record.
13. After the monthly VIP policy migration is deployed, confirm the corrected account’s expiry is one month from its approved start/renewal date in both the Mini App and Telegram `/balance`. Confirm unrelated historical memberships, tier pricing, and wallet balances did not change.
14. Confirm expiring VIP users are processed on schedule without deleting historical memberships.

**Pass condition:** Admin functions enforce roles; settlements and expiry are server-time, logged, and repeat-safe.

## 5. External configuration release gates

1. Confirm the registered Telegram webhook remains `https://adgfjjrcsutmezzlovad.supabase.co/functions/v1/telegram-webhook` and check `getWebhookInfo` for zero errors. Re-register it with `TELEGRAM_WEBHOOK_SECRET` if the token or secret was rotated.
2. Send `/start`, `/help`, `/balance`, and `/app` to `@PaxiWeb3Bot`; confirm matching replies, Mini App launch, and that `/balance` matches the canonical wallet balance and active VIP tier/expiry shown in the app.
3. From a fresh `/app` message, press **Guild Board** and **Wallet & VIP**. Each must directly open the matching Mini App route and must not post the generic “Command received” fallback.
4. If an older `/app` message still has callback buttons, press each once. It may post one route-specific Mini App button for compatibility, but it must not post duplicate generic replies.
5. Send `/mining`; confirm it returns an **Open Mining** Mini App button rather than the generic fallback.
6. Configure Monetag and Adsgram values as **server-only** Supabase secrets. Do not expose provider secrets as `VITE_*` variables.
7. Complete a real rewarded ad. Confirm exactly one reward, daily count advancement, and no reward for a failed/dismissed ad.
8. If automatic interstitials are enabled in a later UI release, call the server status path at session start, wait for the server-issued 40-minute eligibility time, and verify that showing/dismissing an interstitial never changes a balance without a valid provider settlement. Do not add a client-side countdown that can manufacture eligibility.

**Pass condition:** Every external delivery is received once and produces the expected server-side record.

## 6. Security-boundary probes

1. From an unauthenticated client, call the suspicious-activity endpoint with a syntactically valid payload. It must return 401 and create no `security_flags` or `audit_logs` row.
2. Repeat with a deliberately invalid `x-paxi-internal-security-key`; it must return 401 and create no records.
3. From a trusted server worker only, use the configured internal key with a disposable user to create a low-severity flag. Confirm `triggered_by = system` and an audit row. Never place this key in the browser.
4. Repeat the BSC deposit procedure with a wrong-recipient, wrong-contract, low-confirmation, and duplicate transaction hash. Each case must leave the wallet ledger unchanged except the one valid confirmed deposit.
5. Use two distinct authorized admins for a controlled withdrawal. The requester must be rejected as reviewer; a separate reviewer must complete or reject once only and leave the expected immutable ledger/audit trail.
6. Call the retired `admin-action` endpoint only as a negative test. It must return HTTP 410 `endpoint_retired`; no production admin page should call it.

**Pass condition:** No untrusted caller can create flags, spin VIP rewards, move balances, or review their own withdrawal; every authorized settlement is idempotent and auditable.

## 7. Guild Chat, moderation, and leadership

1. Use two Telegram-linked test accounts in the same Guild. Open **Chat** on both, post one short message, and verify the other account receives it without a manual page reload. Confirm sender name, role, and time match the server response; reload the Guild room and confirm no `id is ambiguous` or `u.username does not exist` error appears.
2. On one account, leave the Chat tab and have the other account post a message. Confirm the unread badge increments, then returns to zero only after opening the Chat tab.
3. As an officer, delete one test message, mute the other member for a short period, and verify that posting is blocked until unmuted. Confirm the member directory shows any active mute state, the corresponding sender's existing Chat message shows the muted icon/label with an expiry hint, and that the marker disappears after unmute/expiry.
4. As a regular member, attempt each leader/officer control. The server must reject role changes, announcements, deletion, mute, and kick actions without state change.
5. As leader, promote and demote an officer, create one announcement, and then use a separate test member to confirm it is visible. Verify the compact Leader and Officer badges appear identically beside the relevant account in both **Members** and **Chat**. Do not change the role of the last/only leader during release testing.
6. As leader, kick a disposable member and confirm the account can no longer read, post, or receive Guild Chat messages.
7. As leader, complete one permitted role or mute action and confirm the page shows one success state without `Z.success is not a function`. Then search by display name and `@username`, use each role filter, tap a roster entry, and confirm the read-only profile matches only the server-projected identity, role, contribution, join date, and mute status.
8. Scroll upward in Chat, have the second member post, confirm the new-message control appears without forcing the reader to the bottom, then use it to return to the latest message. In a controlled transient request failure, confirm the draft is retained and an explicit retry submits it once.

## 8. Dashboard and Wallet presentation

1. From the authenticated Dashboard, use the **Guild** action and confirm it opens `/guilds` without replacing another primary navigation destination.
2. In Wallet Activity, apply each available type filter and confirm the result count and visible ledger rows match the selected filter after a refresh.
3. On a confirmed supported BSC deposit record, use the explorer action and compare the opened transaction hash with the immutable record. Confirm records without a valid supported hash do not offer an explorer action.
4. On Profile, confirm the Guild War block shows only the existing server-projected Guild rank, contribution total, member position, and contributors. It must use its empty state when the account has no active Guild data.
5. Confirm the Profile activity snippet contains at most the latest three user-scoped immutable wallet entries and that it never changes a balance or reports a fabricated reward.
6. On Profile, confirm **Deposits & withdrawals** shows only the authenticated user's latest server-recorded BSC deposit and withdrawal requests. Verify each row’s direction, amount, network, status, timestamp, confirmation count where available, and hash where available against Wallet; rejected withdrawals may show only the server-provided rejection reason.
7. Submit one invalid deposit hash and one intentionally insufficient withdrawal. Confirm each action disables the relevant submission control while pending, displays an explicit verification or request status panel, and then shows only the server-approved outcome. No client-side message may claim a deposit is credited or a withdrawal is sent before its authoritative record says so.

**Pass condition:** Dashboard navigation remains intact, Wallet filters and Profile history do not mutate records, operation feedback mirrors only server-approved state, and explorer actions only expose the exact verified transaction reference.

**Pass condition:** Realtime delivery, unread state, leader/officer permissions, and membership removal are observed on two distinct Telegram accounts, with blocked actions producing clear errors and no unintended record change.

## 9. Booster catalogue and reward-only guard

1. Open the authenticated Booster Store and Home featured promotion. Confirm every visible purchasable booster has a positive, clearly displayed configured price.
2. Confirm the free `mining_booster_spin_prize` is not rendered as a store purchase or promo. It may still be granted only through its intended authoritative Spin reward path.
3. Apply every visible category filter and sort option. Confirm each only reorders or narrows the existing paid catalogue, retains the configured displayed price, and never turns a free reward into a purchasable item.
4. With a disposable account and normal support tooling, submit one controlled request for the reward-only booster only if a staff member can reconcile the request ID, wallet ledger, and `user_boosters` history. The request must fail before a debit; do not retry the same idempotency key after the rejection.

**Pass condition:** The reward-only booster never appears buyable, no wallet debit or purchase record exists after a direct request, and an actual Spin reward can still grant the configured free booster through its existing server path.

## Launch checklist

- [ ] Supabase leaked-password protection enabled.
- [ ] Chat-exposed credentials rotated and removed from local/public files.
- [ ] Telegram webhook registered and `getWebhookInfo` clean.
- [ ] Monetag/Adsgram real reward test passed; automatic interstitial behavior tested if it is enabled in the UI.
- [ ] Controlled deposit, withdrawal, spin, reward, Guild settlement, and VIP-expiry tests passed.
- [ ] Telegram-only admin access tested with real role mapping, dashboard session revalidation, and a second reviewer account; browser-only password access remains unavailable.
- [ ] Monitoring owner assigned for Edge Function errors, failed deposits, webhook errors, and scheduler failures.
- [ ] Backup/export and rollback owner assigned.
- [ ] Booster Store checked with an authenticated account: no zero-priced reward-only item is purchasable, and the reward-only guard leaves no wallet debit.
