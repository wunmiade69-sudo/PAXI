# PAXI BSC USDT Deposit Implementation

**Status:** Implemented architecture; **not yet operationally accepted for production deposits**. The current design is **BSC mainnet only** (chain ID `56`) and accepts only the configured BEP-20 USDT contract. It uses one fixed public receiving address, verifies a submitted transaction hash on the server, and places a valid receipt in a manual-review queue. It does **not** credit a player automatically.

> **Policy B.** A transaction hash proves that an on-chain transfer exists. It does not prove that the authenticated PAXI player controls the sending address. A separately authorized administrator must review independent ownership evidence before approving one atomic USDT credit.

## Scope and explicit exclusions

This implementation does not support Ethereum/ERC-20, Tron/TRC-20, any alternate chain, HD address derivation, xpubs, seed phrases, xprvs, or private keys. No private signing material is required by, stored in, or exposed through PAXI. The receiving address is public for display only; its verification authority is retained by server-side BSC configuration.

BNB Chain identifies BSC mainnet as chain ID 56 (hex `0x38`). Its documentation also notes that listed public mainnet endpoints disable broad `eth_getLogs` requests, which is why the submitted-hash verifier inspects a specific transaction receipt rather than operating a public-endpoint log scanner.[1]

## Authority model

| Layer | Allowed responsibility | Explicitly not allowed |
|---|---|---|
| Telegram Mini App / React client | Request public deposit display metadata; reserve a server-issued deposit claim; submit its opaque claim identifier with a transaction hash; render server results and deposit history. | Set the final expected amount, asset, network, recipient, user identity, confirmations, review state, or balances. |
| `telegram-auth` and Supabase session | Validate Telegram-backed authentication and resolve the canonical PAXI profile. | Bind the profile cryptographically to an EVM sender address. |
| `verify-deposit` Edge Function | Validate the session; obtain server configuration; query BSC RPC; inspect the receipt and USDT `Transfer` event; derive amount, sender, recipient, block, log index, and confirmations; record a non-credit review state. | Trust browser-supplied amount/asset/recipient/user ID or credit a wallet. |
| Service-only database procedures | Enforce BSC-only metadata, replay prevention, lifecycle transitions, immutable audit rows, row locks, self-review prohibition, and atomic credit on a final approval. | Accept execution from `anon` or `authenticated` roles. |
| Authorized independent administrator | Review the queue, inspect external ownership evidence, approve once with an evidence reference, or reject without a balance movement. | Approve their own claimed deposit or override receipt-derived fields. |

The standard EVM JSON-RPC interface provides the network and transaction/receipt primitives used by a compatible BSC provider. PAXI validates these server-side rather than accepting a browser’s account or network assertion.[2]

## Server-only BSC configuration

The BSC recipient and all verification-critical values are read only by deployed Edge Functions. These exact secret names are required:

| Secret | Required value and purpose | Exposure rule |
|---|---|---|
| `BSC_RPC_URL` | HTTPS BSC RPC endpoint used for receipt, block, and chain validation. | Server only. |
| `BSCSCAN_API_KEY` | BscScan credential reserved for BSC provider operations and operational fallback. | Server only. |
| `BSC_CHAIN_ID` | Exact value `56`. | Server only. |
| `BSC_USDT_CONTRACT` | The canonical BSC USDT BEP-20 contract address. | Server only. |
| `BSC_DEPOSIT_ADDRESS` | The fixed public BSC receiving address. | Server only as verification authority; a validated session may receive it for display. |
| `BSC_CONFIRMATIONS_REQUIRED` | Integer confirmation policy from `1` through `250`. | Server only. |

`bsc-deposit-info` is JWT-protected and returns only non-secret display metadata (`network`, `chainId`, `asset`, public recipient, and confirmation requirement) after resolving an authenticated canonical PAXI user. The Wallet cannot treat Vite configuration or `global_config.wallet_usdt_address` as authoritative. That legacy row remains only as historic data; browser hydration excludes it and the protected legacy configuration endpoint rejects updates or deletes for that key.

Before an operator enables the flow, these secrets must be configured through the Supabase Edge Function secret facility. PAXI must not copy them into `VITE_*` variables, frontend source, browser storage, database global settings, screenshots, or committed `.env` files.

## Exact-amount claim, receipt-validation, and lifecycle flow

Before sending USDT, the player enters the intended amount with at most two decimal places. The authenticated `bsc-deposit-claim` endpoint creates one short-lived open claim for that canonical PAXI user. It returns an opaque claim identifier and a server-selected exact USDT amount containing a small marker. The player must transfer **exactly** that displayed amount to the server-issued BSC recipient before the claim expires.

The claim identifier is not a payment credential and does not itself establish ownership of an EVM account. In addition to matching the unique exact marker, the receipt verifier obtains the receipt block from the configured BSC RPC and rejects a transaction whose canonical block timestamp is earlier than the claim’s server-issued timestamp. This prevents a known historic transfer—even one that happened to match a later marker—from satisfying a newly created claim. The timestamp lookup has no BscScan fallback: if the configured RPC cannot provide the block time, verification fails closed. Independent administrator ownership evidence remains mandatory before a balance credit.

| Stage | Server validation or transition | Balance effect |
|---|---|---|
| 1. Claim reservation | Wallet posts the intended decimal amount to `bsc-deposit-claim`; server resolves the canonical PAXI profile, reuses one current claim or records an expiring server-owned claim with a unique exact amount. | None. |
| 2. Authenticated verification | Wallet posts `{ "claimId": "…", "txHash": "…" }` to `verify-deposit`; the function validates the session, canonical user, and open claim ownership. | None. |
| 3. BSC provider check | Server validates RPC chain ID 56, transaction receipt existence, success status, and a single expected USDT `Transfer` log to the configured recipient. | None. |
| 4. Exact and temporal server match | Server derives the integer-unit amount, sender, recipient, block number, block timestamp, receipt status, transfer-log index, and confirmations. It requires the amount to equal the claim exactly and the canonical BSC block timestamp to be at or after claim issuance. Browser amount, asset, network, recipient, Telegram ID, and time are not authoritative. | None. |
| 5. Recorded before finality | The locking service-only recorder repeats the block-time-versus-claim-time check, creates or refreshes a BSC deposit with `review_status='awaiting_confirmations'` when the configured depth is not reached, then marks the claim matched only after a successful record. | None. |
| 6. Ready for review | When the depth is reached, the recorder changes the review lifecycle to `pending` and creates a review event. The Wallet shows: **“Deposit detected. Your BSC transaction has been submitted for verification. Your balance will update after approval.”** | None. |
| 7. Independent review | An authorized administrator sees the server-derived queue data and must provide a 24–500 character external ownership-evidence reference before approval. | None until approval. |
| 8. Final decision | Approval invokes the locking service-only credit path once. Rejection records the final rejection state and an immutable rejected outcome without a credit. | Exactly one credit on approval; none on rejection. |

The user-facing state labels are `awaiting_confirmations`, `pending`, `approved`, and `rejected`. Rechecking a receipt may increase confirmations and move an unfinalized record to `pending`; it cannot auto-credit, reopen a rejected record, or change receipt-derived transfer data.

## Replay, concurrency, and ledger semantics

The `deposits.tx_hash` uniqueness rule is the primary replay boundary. The recorder locks any matching deposit before refresh and rejects a submission by a different canonical PAXI user. It also compares immutable receipt-derived amount, sender, recipient, contract, and transfer-log index before accepting a recheck.

`wallet_transactions` is append-only. The initial immutable `pending` row is an **audit-intent** record and retains the then-current `balance_after`; it is not an available-balance credit. Approval writes a separate immutable, idempotent balance-credit ledger entry through `wallet_adjust_balance` using `bsc-deposit:<hash>` as its idempotency key. Rejection writes a separate immutable `rejected` outcome row with no balance movement. This design preserves audit history without mutating a pending ledger row in place.

`bsc_deposit_claims` is a service-only, append-preserving claim ledger. It allows one open claim per canonical PAXI user, prevents two open claims from carrying the same expected amount, expires stale reservations, and uses its row lock to ensure a claim can be matched to only one verified transaction. For a new match, both the Edge Function and recorder require the trusted BSC block timestamp to be at or after `issued_at`; the recorder preserves that timestamp in verification metadata. A claim is not a wallet transaction, does not increase a balance, and cannot bypass the terminal deposit review state.

The final review procedure locks the deposit row. It permits only `approve` or `reject`, rejects self-review by the same canonical user, returns an already approved record idempotently, and makes a rejected record terminal. It stores the approval evidence reference on the deposit and appends the decision to immutable `deposit_review_events`.

## Manual evidence policy

An administrator must independently verify a documented ownership signal outside PAXI before approving. The evidence reference should point to the restricted operating record or case identifier containing the review context, not copy sensitive identity documents into wallet metadata. A transaction hash, an EVM sender address, a Telegram account, and a screenshot alone are not automatically sufficient proof of ownership.

| Review decision | Minimum server rule | Operator evidence standard |
|---|---|---|
| Approve | Deposit is BSC/USDT/chain 56, has required confirmations, is `pending`, reviewer differs from claimant, and a 24–500 character evidence reference is supplied. | Verify an independent, documented signal that reasonably links the claimant to the sender or the transfer instruction under the approved operations policy. |
| Reject | Deposit is `pending`; reviewer records an optional rejection reason. | Record why the claim could not be supported. Do not claim an ownership determination beyond the evidence reviewed. |
| Do not review | Deposit is awaiting confirmations, final, cross-user claimed, or the reviewer is the claimant. | Escalate rather than bypassing the server restriction. |

This policy reduces automatic exploitation but does **not** cryptographically solve attribution at a shared receiving address. It therefore remains essential that reviewers are authorized, trained, independent of the claimant, and able to consult a protected evidence process.

## Files and deployed components

| Artifact | Responsibility |
|---|---|
| `supabase/migrations/20260824110000_bsc_manual_deposit_review.sql` | Initial BSC manual-review model, immutable review events, disabled legacy automatic credit path, and atomic review procedure. |
| `supabase/migrations/20260824113000_bsc_deposit_pending_lifecycle.sql` | Confirmation lifecycle that keeps receipt rechecks non-crediting. |
| `supabase/migrations/20260824120000_bsc_server_config_and_review_evidence.sql` | Final server-secret arguments, receipt configuration checks, mandatory approval evidence, terminal rejection audit, and service-only grants. |
| `supabase/migrations/20260824143000_bsc_exact_amount_claims.sql` | Server-owned, expiring exact-amount claim ledger and locking claim-bound BSC pending-record procedure. |
| `supabase/migrations/20260824153000_bsc_claim_transaction_time_binding.sql` | Adds the service-only receipt-block timestamp argument and rejects any receipt that predates its exact-amount claim. |
| `supabase/functions/_shared/bscDepositConfig.ts` | Exact BSC secret parsing and strict configuration validation. |
| `supabase/functions/bsc-deposit-info/index.ts` | JWT-protected non-secret deposit display metadata for Wallet. |
| `supabase/functions/bsc-deposit-claim/index.ts` | JWT-protected exact-amount claim reservation and current-claim retrieval, without any wallet mutation. |
| `supabase/functions/verify-deposit/index.ts` | JWT-protected claim-bound BSC receipt verification and pending-only recording. |
| `supabase/functions/admin-list-bsc-deposits/index.ts` | Read-only authorized administrator queue/history projection, repaired to order by the deployed `detected_at` field. |
| `supabase/functions/admin-review-bsc-deposit/index.ts` | Authorized review transport that requires approval evidence and calls the locking RPC. |
| `client/src/features/wallet/pages/WalletPage.tsx` | Server-issued recipient display, claim identifier and exact amount instructions, claim-bound hash request, friendly BSC-specific errors, and truthful pending labels. |
| `client/src/features/admin/components/sections/BscDepositsSection.tsx` | Server-derived review queue with an independent-evidence field before approval. |

## Operational readiness gate

The following requirements remain before deposits can be described as launch-ready. They are intentionally not completed by a source review, deployment, or no-credential probe.

| Gate | Required outcome |
|---|---|
| Configure exact BSC secrets | The six server-only values are present, valid, and not exposed by build output or settings UI. |
| Authenticated claim display test | A Telegram-authenticated Wallet receives a current claim, public recipient, exact amount, and expiry without any balance or deposit record change. |
| Historic-hash temporal test | A controlled or non-production fixture proves that an otherwise matching receipt mined before a newly issued claim receives `transaction_predates_claim`; no deposit or claim match is written. |
| Controlled BSC receipt test | A pre-authorized, low-value, disposable-wallet test proves confirmation lifecycle, receipt parsing, and pending-only status. |
| Independent review test | A second authorized administrator supplies real external evidence, approves once, and reconciles one wallet credit and audit trail. |
| Negative review test | A different controlled record is rejected; its balance remains unchanged and it cannot later be approved. |
| Provider resilience decision | Operations selects and monitors a reliable BSC RPC/provider; any future background reconciliation must avoid relying on public-endpoint `eth_getLogs`. |

No BSC transfer, hash submission, review decision, wallet credit, balance mutation, or payout was performed during this implementation work.

## References

[1]: https://docs.bnbchain.org/bnb-smart-chain/developers/json_rpc/json-rpc-endpoint/ "BNB Chain — JSON-RPC Endpoint"

[2]: https://ethereum.org/developers/docs/apis/json-rpc/ "Ethereum.org — JSON-RPC API"
