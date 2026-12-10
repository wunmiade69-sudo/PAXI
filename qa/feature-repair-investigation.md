# PAXI Feature Repair Investigation

## 2026-08-15 — Mystery Box opening

The deployed `open-mystery-box` Edge Function accepts a `boxItemId` and passes it unchanged to the `open_mystery_box` database RPC as `p_box_item_id`. The current client page sends `box.configId`, which is the configuration-row identifier rather than the user inventory item's box identifier. This request mismatch can produce a rejected open request for a real owned box.

The current page also schedules the server call inside `setTimeout` without a `finally` block inside that asynchronous callback. A thrown or malformed response in that callback can leave `openingId` set and keep the card in its visible **Opening...** state. The repair must send the inventory item identifier and clear the opening state in a callback-local `finally`; it must not add a browser-side fallback reward or bypass the server-authoritative reward path.

Recent live function logs confirm that the displayed boxes were the client fallback records (`demo-1` through `demo-4`), not genuine inventory-backed boxes. The live `open_mystery_box` RPC rejected these non-UUID values with error `22P02`. The page must never render claimable demo inventory for an authenticated production user when the inventory/configuration query fails or when no active configuration is returned.

## 2026-08-15 — Spin and Mining rewards

The deployed `spin-wheel-spin` and `mining-claim` functions both authenticate the caller and delegate their reward transaction to server-side PostgreSQL RPCs. Production logs show the Spin failure arises in the shared reward-ledger hash-chain trigger: it calls `digest(text, 'sha256')` without schema qualification while the trigger function’s search path is restricted to `public`. The same shared reward engine is reached by Mining claims, which explains the identical `function digest(text, unknown) does not exist` message in the Mining screenshot.

The scoped repair is to preserve the ledger hash chain and schema-qualify the pgcrypto call as `extensions.digest(..., 'sha256')` in the trigger and verification function, after confirming the extension schema. This does not alter reward probabilities, balances, inventory, idempotency, or client-side reward authority.

## 2026-08-15 — Applied repair and validation

The live database contains four active Mystery Box item/configuration pairs and thirteen active rewards. The front end now relies on the existing inventory RLS policy instead of filtering `user_inventory.user_id` with the Supabase Auth ID; it no longer queries a nonexistent `is_active` inventory column. It passes the actual `box_item_id` to the Edge Function, clears the opening animation through a callback-local `finally`, derives rarity from the real item code, and never offers claimable demo boxes or browser-generated reward results to production users.

Migration `fix_ledger_hash_pgcrypto_schema` was applied successfully to Paxi Season 0. The deployed `public.compute_ledger_hash()` definition now calls `extensions.digest(...)`, preserving the existing append-only hash-chain payload and SHA-256 algorithm. The PAXI frontend production build completed successfully after the client repair.
