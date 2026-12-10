# PAXI Controlled BSC Deposit Acceptance Tests

**Status:** Prepared only. These tests have **not** been run because they can create deposit records, administrator decisions, and USDT balance changes.

> No test in this document authorizes a transfer, hash submission, approval, rejection, or wallet mutation by itself. Before any consequential case, obtain explicit current written authorization that names the test amount, test wallet/target, canonical PAXI user, reviewer, and expected balance impact.

## Test safety rules

Use two disposable Telegram/PAXI identities and at least two separately authorized administrators where the case requires it. Use a dedicated disposable BSC wallet and only a pre-authorized minimal test amount. Never use production treasury funds or a real customer’s funds. Record evidence in the restricted operations system, not in public documentation, frontend state, or browser storage.

| Rule | Requirement |
|---|---|
| Chain | BSC mainnet only, chain ID 56. Do not use or add Ethereum, Tron, or another network path. |
| Asset | Configured BEP-20 USDT only. |
| Address | Use the one server-configured public receiving address; do not use an xpub, seed, xprv, or private key. |
| Authentication | Player cases run from a genuine Telegram-authenticated PAXI session; administrator cases run from separately authorized admin sessions. |
| Evidence | Approval evidence is external and restricted. The reference submitted to PAXI must be descriptive enough for an authorized audit but must not expose sensitive documents. |
| Observation | Capture before/after user balance, deposit lifecycle, immutable review events, and immutable wallet transactions through authorized interfaces. |

## Preconditions

| ID | Precondition | Acceptance condition |
|---|---|---|
| PRE-01 | Exact BSC secrets are configured | `BSC_RPC_URL`, `BSCSCAN_API_KEY`, `BSC_CHAIN_ID=56`, `BSC_USDT_CONTRACT`, `BSC_DEPOSIT_ADDRESS`, and `BSC_CONFIRMATIONS_REQUIRED` are configured server-side. No `VITE_*` variable or global config is relied on for verification. |
| PRE-02 | Server health | Authenticated `bsc-deposit-info` returns BSC/USDT display metadata and `bsc-deposit-claim` can create an expiring server-owned claim; do not log or publish secrets. |
| PRE-03 | Role separation | Claimant is not the reviewer; reviewer has the appropriate treasury permission and a valid administrator session. |
| PRE-04 | Baseline capture | Record the claimant’s USDT balance and Wallet deposit history before the case. |
| PRE-05 | Explicit authorization | Owner provides current written authorization for any case that submits a real hash, executes a review, or changes a balance. |

## Acceptance matrix

| ID | Controlled action | Expected server result | Expected balance and audit result | Status |
|---|---|---|---|---|
| DEP-A | Create an authenticated exact-amount claim without sending a transfer. | Wallet shows a server-issued claim ID, recipient, marker amount, and expiry. | No deposit, review event, wallet transaction, or balance change. | BLOCKED; authenticated but non-financial display check. |
| DEP-B | Attempt to verify an invalid-format hash with an open claim. | Friendly `wrong_hash`-style UI error; no raw Edge Function text. | Claim remains open; no deposit, review event, or wallet transaction. | BLOCKED; authenticated negative test. |
| DEP-C | Use a missing, expired, or another user’s claim ID. | Safe claim-required/claim-invalid response. | No deposit, claim match, review event, or balance change. | BLOCKED; requires two controlled identities for cross-user case. |
| DEP-D | Submit an existing harmless BSC hash that has a wrong recipient, wrong contract, failed receipt, wrong network characteristics, or a receipt amount that differs from the claim. | Safe `rejected_tx` / `wrong_provider_network` / exact-amount mismatch response. | No balance change and no accepted deposit claim. | BLOCKED; never create a wrong-recipient transfer solely for this test. |
| DEP-D1 | In a controlled non-production provider fixture, return an otherwise valid exact-amount BSC receipt whose canonical block timestamp predates a freshly issued claim. | Server returns `transaction_predates_claim`; it must not fall back to an explorer for the block timestamp. | Claim remains open; no deposit, review event, wallet transaction, or balance change. | BLOCKED; requires an authorized fixture or explicitly approved safe test plan. |
| DEP-E | Submit one authorized BSC USDT transfer using the displayed exact claim amount before required confirmations. | Server records `awaiting_confirmations`; Wallet states that approval is still required. | Zero balance change; claim is bound once, and pending audit intent may exist only when its defined lifecycle stage is reached. | BLOCKED; consequential hash submission. |
| DEP-F | Recheck the same authorized receipt after required confirmations. | Server-derived transfer becomes `pending`; exact pending-review message is shown. | Zero balance change; one review-ready deposit and immutable review event. | BLOCKED; consequential hash submission. |
| DEP-G | Resubmit the same hash or attempt to attach the matched claim to another hash. | Idempotent lifecycle result or safe rejection; no second accepted claim. | No second credit, pending audit, or review event representing a new claim. | BLOCKED; requires DEP-E/DEP-F. |
| DEP-H | Submit the same hash from a second authenticated PAXI identity. | Server rejects the cross-user claim. | No record/credit for the second claimant. | BLOCKED; requires two controlled identities. |
| DEP-I | Have the original claimant attempt to review their own pending deposit. | Server rejects self-review. | No decision, balance change, or credit. | BLOCKED; requires a pending controlled deposit. |
| DEP-J | Have an independent authorized admin attempt approval with absent, too-short, or malformed evidence reference. | Server rejects the approval request. | Deposit remains `pending`; no wallet credit. | BLOCKED; requires a pending controlled deposit. |
| DEP-K | Have an independent authorized admin reject a pending controlled deposit. | Deposit finalizes as `rejected`; reason is retained if supplied. | Claimant balance unchanged; immutable rejection event and rejected outcome audit row exist; later approval is refused. | BLOCKED; requires explicit authorization because it creates a final deposit decision. |
| DEP-L | Have an independent authorized admin approve a different pending controlled deposit with approved external evidence reference. | Deposit finalizes as `approved`; reviewer and evidence reference are stored. | Exactly one server-calculated USDT credit; one canonical approved ledger entry; immutable approval event references the credit. | BLOCKED; requires explicit authorization naming test amount, target, and credit impact. |
| DEP-M | Send two concurrent approval requests for the same controlled pending deposit from the same authorized review context. | Locked/idempotent final state; no double approval. | Exactly one balance credit and one canonical idempotency key result. | BLOCKED; requires DEP-L authorization and a controlled concurrency plan. |
| DEP-N | Review Wallet and Admin history after final states. | Wallet labels awaiting/pending/approved/rejected truthfully; Admin shows server-derived user-safe identity, hash, amount, token, sender, recipient, block, confirmations, verification/review times, decision, and evidence reference where approved. The history panel can retry a transient failure without exposing raw backend details. | UI has no local credit control and reflects server state after refresh. | BLOCKED; requires DEP-K and DEP-L. |

## Required reconciliation evidence

For each run, an authorized operator should retain a restricted test record containing the case ID, anonymized test identities, BSC transaction hash, before/after server-derived balances, confirmed review status, reviewer identity, evidence-reference identifier, expected/actual immutable event identifiers, timestamp, and conclusion. Do not place customer-identifying evidence, keys, or private wallet material in this repository.

## Pass criteria

A case is **PASS** only after the entire row’s expected UI state, database lifecycle, review event, wallet ledger result, and balance result are reconciled. A deployed function, a successful build, or an unauthenticated probe is useful boundary evidence but is not a financial-flow PASS. If any outcome differs, stop the sequence, preserve the audit state, and investigate before attempting another approval or transfer.

## References

[1]: https://docs.bnbchain.org/bnb-smart-chain/developers/json_rpc/json-rpc-endpoint/ "BNB Chain — JSON-RPC Endpoint"

[2]: https://ethereum.org/developers/docs/apis/json-rpc/ "Ethereum.org — JSON-RPC API"
