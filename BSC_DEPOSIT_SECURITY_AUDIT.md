# PAXI BSC USDT Deposit Security Audit

**Assessment date:** 24 August 2026  
**Scope:** One fixed BSC receiving address; BSC mainnet chain ID 56; configured BEP-20 USDT only; Policy B manual review.  
**Assurance status:** Source, deployment, and non-mutating boundary checks completed. **Controlled authenticated and financial acceptance tests remain blocked.**

> A BSC receipt establishes that a transfer was executed. It does not establish that an authenticated PAXI player owns the `Transfer.from` address. PAXI therefore does not auto-credit a hash claim made to a shared receiving address.

## Executive assessment

The formerly proposed unique-address/xpub direction is **superseded**. PAXI now retains the owner-selected fixed BSC address and records valid claims as `awaiting_confirmations` or `pending` for manual review. This eliminates the prior automatic “first submitted hash receives a credit” flow. It does not remove the residual human attribution risk: the independent reviewer must decide whether external ownership evidence supports the claim.

| Control family | Assessment | Evidence |
|---|---|---|
| Network and token scope | **Implemented** | Server configuration accepts BSC chain ID 56 and the configured BSC USDT contract only. |
| Configuration authority | **Implemented** | Exact BSC secrets are read in Edge Functions; Vite and legacy global configuration are non-authoritative. |
| Claim-bound receipt validation | **Implemented** | The server requires a current user-owned exact-amount claim, then validates provider network, receipt success, expected USDT transfer log, recipient, exact integer-unit amount, sender, block, canonical block timestamp, log index, and confirmations. |
| Historic-hash temporal binding | **Implemented in code and database** | A new claim can match only a receipt whose BSC block timestamp is at or after server claim issuance; the RPC block lookup fails closed and the locking recorder repeats the comparison. |
| Automatic credit | **Disabled by design** | The verifier records a review state only; it never invokes a balance credit. |
| Replay and concurrent review | **Implemented** | Unique hash, row locks, deterministic wallet idempotency key, and final rejection state. |
| Four-eyes review | **Implemented in code** | A claimant cannot self-review; approval requires an independent evidence reference. |
| Live financial outcome | **Not yet evidenced** | No real BSC transfer, claim, approval, rejection, or wallet credit was performed. |

## Architecture and trust boundaries

| Layer | Trust boundary | Prohibited authority |
|---|---|---|
| Wallet client | Requests display metadata, reserves a claim, then sends `{ claimId, txHash }`; renders server results. | Final expected amount, asset, network, recipient, user identity, confirmation policy, ledger, or balance mutation. |
| Authenticated Edge Functions | Resolve canonical PAXI profile from the Supabase session and query the configured BSC provider. | Browser-provided Telegram ID, amount, recipient, or credit decision. |
| Service-only database routines | Lock records; enforce BSC/USDT/receipt/configuration constraints; append immutable audit records; perform final atomic credit. | Execution by `anon` or `authenticated`. |
| Independent administrator | Uses the queue and protected external evidence process to approve or reject once. | Self-review, receipt-field override, or browser-side balance control. |

BNB Chain documents BSC mainnet as chain ID 56 and notes that its listed public endpoints disable broad `eth_getLogs` requests. The PAXI flow therefore parses a submitted transaction’s receipt rather than treating public-endpoint log scanning as a reliable background reconciliation method.[1]

## Server-only configuration controls

The sole verification authority is the following server-secret set. The public recipient is returned only as authenticated Wallet display data; it is never accepted from the browser as a verification value.

| Secret | Validation rule |
|---|---|
| `BSC_RPC_URL` | HTTPS BSC provider endpoint. |
| `BSCSCAN_API_KEY` | Non-empty server-side BscScan credential. |
| `BSC_CHAIN_ID` | Exact integer `56`. |
| `BSC_USDT_CONTRACT` | Valid EVM address for the configured BSC USDT contract. |
| `BSC_DEPOSIT_ADDRESS` | Valid EVM address for the fixed recipient. |
| `BSC_CONFIRMATIONS_REQUIRED` | Integer from 1 to 250. |

`bsc-deposit-info` is JWT-protected and returns only `network`, `chainId`, `asset`, public recipient, and required confirmations after canonical profile validation. Browser configuration synchronization no longer hydrates `wallet_usdt_address`; the protected legacy config endpoint blocks updates and deletes of that historic key. The six values were subsequently provisioned as encrypted Supabase Edge Function secrets after owner confirmation; their values are not recorded in this report.

## Database and immutable-ledger controls

The service-only receipt recorder receives expected contract, recipient, and confirmation policy only from server configuration. It also locks a server-owned, expiring claim and requires its exact integer-unit USDT amount to match the receipt before it can record a deposit. For a new claim match, the receipt’s canonical BSC block timestamp must be at or after the claim’s server-issued `issued_at`; the function fetches this block from the configured RPC with no explorer fallback, and the recorder repeats the comparison under the claim lock. It locks an existing hash record before refresh, rejects a cross-user claim, and retains final approved/rejected states. The `deposits.tx_hash` uniqueness constraint is the primary transaction replay boundary; the claim lock and timestamp guard add reservation and historic-hash boundaries.

| Lifecycle state | Audit result | Balance behavior |
|---|---|---|
| `awaiting_confirmations` | Deposit and review event record the observed receipt lifecycle. | No change. |
| `pending` | Immutable `wallet_transactions` pending row is an audit intent; its balance snapshot is unchanged. | No change. |
| `approved` | `wallet_adjust_balance` runs once with `bsc-deposit:<hash>`; deposit retains reviewer and evidence reference; immutable event links to the credit. | Exactly one USDT credit. |
| `rejected` | Deposit becomes terminal; rejected event and rejected outcome audit row are appended. | No change. |

This append-only approach intentionally does not mutate a pending wallet transaction into an approved one. It preserves a truthful distinction between a verified claim under review and the later final balance credit. The superseded automatic `confirm_deposit_and_credit` routine remains disabled and is not callable by anonymous or authenticated roles.

The additive `bsc_deposit_claims` ledger is service-only and non-crediting. A player can hold only one active short-lived claim; expected amount values are unique across open claims and are marked as used by the receipt recorder under lock. A matching marker alone would not be enough, so the receipt’s immutable BSC block time must also not predate issuance. This is a replay-reduction control, not a cryptographic wallet-ownership binding, and it never eliminates the independent-review requirement.

## Manual-review attribution policy

Approval must carry a 24–500 character independent ownership-evidence reference. It must identify a restricted operating case or evidence record—not embed sensitive documents in wallet metadata. A transaction hash, sender address, Telegram identity, or screenshot alone is not automatically proof of ownership.

| Decision | Enforced server rule | Required operator behavior |
|---|---|---|
| Approve | Deposit is BSC/USDT/chain 56, receipt-verified, confirmation-ready, pending, reviewed by a different authorized user, and includes an evidence reference. | Independently inspect documented external evidence under the approved operating policy. |
| Reject | Deposit is pending; optional reason is recorded. | Record why the claim is unsupported; do not alter balance. |
| Decline review | Deposit is under-confirmed, final, cross-user claimed, or reviewer is the claimant. | Escalate; never bypass the blocked action. |

The system validates evidence-reference presence and auditability, not the quality of human evidence. Consequently, shared-address attribution remains the key operational risk and must be owned by the administrator review process.

## Non-mutating validation evidence

The bounded production catalog audit read no customer, deposit, wallet, or balance rows. It confirmed the deployed `record_verified_bsc_deposit_claim` signature includes a trusted timestamp-with-time-zone argument, is `SECURITY DEFINER`, pins `search_path=pg_catalog, public`, and grants execution only to `service_role`. It also confirmed `bsc_deposit_claims` has row-level security enabled and direct table grants only for `service_role`. The verifier deployment is JWT-protected and the anonymous endpoint probe returned HTTP 401 before receipt handling.

| Endpoint probe | Outcome | Interpretation |
|---|---|---|
| `verify-deposit` without credentials | HTTP 401 `UNAUTHORIZED_NO_AUTH_HEADER` | JWT gateway stopped the call before receipt handling. |
| `bsc-deposit-claim` without credentials | HTTP 401 `UNAUTHORIZED_NO_AUTH_HEADER` | JWT gateway stopped the call before claim issuance. |
| `bsc-deposit-info` without credentials | HTTP 401 `UNAUTHORIZED_NO_AUTH_HEADER` | Unauthenticated caller receives no server-issued recipient metadata. |
| `admin-review-bsc-deposit` with `{}` | HTTP 400 `missing_fields` | Custom admin session boundary stopped the request before a review action. |
| `admin-list-bsc-deposits` with `{}` | HTTP 400 `missing_fields` | Queue endpoint stopped before any authorized listing. |

The different 401/400 outcomes are expected. Player functions use the Supabase JWT gateway, while existing admin functions validate their custom session token inside the handler. No probe reached a verification, review, or balance-change path.

## Residual risks and launch blockers

| Open item | Why it matters | Required gate |
|---|---|---|
| External evidence governance | The shared recipient cannot cryptographically bind a Telegram user to an EVM sender. | Restricted documented review process, trained independent reviewers, and periodic audit. |
| Authenticated claim and display test | Deployment/catalog checks cannot prove a real session receives the current public address and exact claim. | Perform a no-transfer Telegram-authenticated Wallet display/claim check. |
| Historic-hash temporal acceptance | Source and catalog checks cannot prove a provider’s returned block timestamp rejects a matching transaction mined before a claim. | Use a controlled non-production/RPC fixture, or an explicitly authorized production-safe test plan, to prove `transaction_predates_claim` produces no claim match or deposit. |
| Provider reliability and monitoring | Hash-on-demand verification is not a health-monitored reconciliation service. | Choose and monitor a suitable BSC RPC/provider; design reconciliation separately. |
| Controlled financial tests | Build and catalog checks cannot prove final user/admin outcomes. | Run `E2E_DEPOSIT_TESTS.md` only under explicit current written authorization naming amount, target, reviewer, and expected effect. |

## Conclusion

PAXI now has a technically enforced **pending-only** fixed-address BSC deposit boundary. It adds a server-issued exact-amount reservation and a server-enforced block-time boundary so a historic receipt cannot satisfy a later claim. It should not be characterized as launch-ready until the authenticated display/claim, historic-hash, independent-review, approval, rejection, and replay acceptance cases complete. In every operating case, a submitted hash and matching amount remain a claim requiring evidence—not proof of sender ownership.

## References

[1]: https://docs.bnbchain.org/bnb-smart-chain/developers/json_rpc/json-rpc-endpoint/ "BNB Chain — JSON-RPC Endpoint"
