# PAXI Controlled BSC Deposit and Withdrawal Acceptance Procedure

> **Financial-safety notice.** This procedure authorizes no transfer, deposit claim, administrator decision, wallet credit, withdrawal request, payout, refund, or settlement. Immediately before each consequential action, obtain current written approval naming the amount, token/network, sender, recipient, actor, and intended effect.

## Current scope

The BSC deposit procedure in earlier revisions of this file is superseded. PAXI now uses **one fixed BSC receiving address**, BSC chain ID 56, and the configured BEP-20 USDT contract only. Receipt verification creates a pending review record; it does not automatically credit the player.

The authoritative controlled deposit runbook is [`E2E_DEPOSIT_TESTS.md`](E2E_DEPOSIT_TESTS.md). It contains the current A–J cases for receipt validation, confirmation transition, hash idempotency, cross-user claim rejection, evidence-required approval, terminal rejection, atomic credit, and concurrency. The supporting architecture and residual attribution risk are recorded in [`BSC_DEPOSIT_IMPLEMENTATION.md`](BSC_DEPOSIT_IMPLEMENTATION.md) and [`BSC_DEPOSIT_SECURITY_AUDIT.md`](BSC_DEPOSIT_SECURITY_AUDIT.md).

| Control | Required outcome |
|---|---|
| Player input | Authenticated Wallet sends only `txHash`; no player-provided amount, asset, network, recipient, or Telegram ID is accepted as credit authority. |
| Verification | Server checks BSC provider chain ID 56, successful receipt, configured USDT `Transfer`, configured recipient, server-derived amount, and configured confirmation depth. |
| Pending state | A valid receipt remains `awaiting_confirmations` or `pending` with no balance increase. |
| Approval | A different authorized administrator supplies an independent ownership-evidence reference and can cause at most one locking idempotent credit. |
| Rejection | A rejection appends immutable audit evidence, has no balance impact, and cannot later be approved. |

## Controlled withdrawal acceptance sequence

The withdrawal procedure remains separate from the BSC deposit manual-review process. It uses server-enforced policy, a held debit, service-only review, and an independent reviewer. The currently configured launch policy must be checked by an authorized operator before any test; displayed values do not supersede canonical configuration.

| Step | Controlled action | Expected server outcome | Required evidence |
|---|---|---|---|
| W-0 | Record the player’s available USDT, withdrawal configuration, and initial wallet/request state. | No mutation. | Authorized before-state capture. |
| W-1 | Verify a controlled requester has an approved destination and satisfies the server policy. | No mutation. | Private reviewer checklist. |
| W-2 | **After explicit approval only**, submit one controlled withdrawal request with a fresh idempotency key. | Server computes fee/net and creates a request while holding the gross debit. | Request ID, gross/fee/net, ledger hold, and request state. |
| W-3 | Repeat with the identical idempotency key. | Existing request is returned or duplicate is rejected; no second hold. | Unchanged request and wallet-ledger count. |
| W-4 | A different authorized administrator reviews the controlled request. | RBAC and no-self-review checks apply. | Audit-log evidence and distinct identities. |
| W-5a | Prefer rejection/refund as the first state-machine test. | Request is rejected and the held amount is restored through the canonical ledger. | Status, offsetting ledger record, restored available balance. |
| W-5b | A real on-chain withdrawal completion is separately consequential. | Completion requires a BSC payout hash and an independent reviewer. | New authorization names exact amount, destination, hash, and irreversible payout result. |

## Shared stop and reconciliation rules

Stop if any server-derived network, contract, recipient, amount, confirmation count, claimant, reviewer separation, policy snapshot, or ledger result differs from the approved test plan. Do not correct a mismatch with a browser workaround, manual balance edit, direct table update, or a second transaction.

| Evidence set | Reconciliation rule |
|---|---|
| Deposit | Qualifying receipt transfer amount = stored verified amount; only an approved independent review can yield one canonical wallet credit. |
| Deposit replay | A transaction hash has one claimant; retries and concurrency produce no additional deposit, review decision, or credit. |
| Deposit rejection | The immutable rejection outcome exists; wallet balance delta is zero and later approval is impossible. |
| Withdrawal request | Gross amount, server fee/net, held debit, and request state align. |
| Withdrawal completion | BSC payout hash, approved request, independent reviewer, and final ledger state align. |

## Required authorization wording

For a BSC deposit test, first obtain wording equivalent to:

> “Confirm the controlled BSC deposit test: submit the hash of a **[amount]** BEP-20 USDT transfer from **[test sender]** to the configured PAXI BSC recipient for **[PAXI test player]**. The first result may be a pending manual-review claim and will not credit the balance. A separate named independent administrator may later review **[restricted evidence reference]** and approve exactly one credit. Proceed?”

Approval to send or submit a deposit hash never authorizes administrator approval, rejection, withdrawal, payout, pool action, reward, or settlement. Each needs a distinct current confirmation.
