---
name: "PAXI BSC Web3"
description: "Add safe EVM wallet linking, BNB Smart Chain network support, and wallet UX to PAXI without weakening existing deposit or treasury controls."
---

# PAXI BSC Web3 skill

Use official references: BNB Smart Chain docs (https://docs.bnbchain.org/), wagmi (https://wagmi.sh/), and viem (https://viem.sh/docs/). Verify current versions and APIs before installing or coding.

## Existing PAXI state

- Deposit functions: `bsc-deposit-info`, `bsc-deposit-claim`, `verify-deposit`, `admin-review-bsc-deposit`.
- Shared configuration: `supabase/functions/_shared/bscDepositConfig.ts`.
- User UI: `client/src/features/wallet/pages/WalletPage.tsx`.
- Docs: `BSC_DEPOSIT_IMPLEMENTATION.md`, `BSC_DEPOSIT_SECURITY_AUDIT.md`, `BSC_CONFIGURATION_STATUS.md`.
- Existing deposit design is BSC mainnet only, chain ID 56, configured BEP-20 USDT, fixed recipient, exact server-issued amount, server-side receipt/log/confirmation validation, pending review, and independent admin approval before credit. This is not an automatic-credit workflow.
- No WalletConnect/wagmi/viem/ethers integration was detected in the source archive.

## Network

- BSC Mainnet chain ID `56` (`0x38`); BSC Testnet chain ID `97`. Verify official docs for current RPC and explorer configuration.
- Never mix testnet and production settings. Never assume a connected wallet's selected chain is correct.

## Wallet linking

- Wallet connect reveals an address but does not prove ownership.
- For account linking, authenticate the PAXI Telegram user first, issue a fresh short-lived single-use server nonce, and bind it to user ID, intended address, purpose, chain ID, domain/origin, issued time and expiry.
- Verify the signed message server-side; consume the nonce atomically; reject replay, wrong domain, wrong chain, expired challenge, and already-linked addresses according to explicit ownership rules.
- Store only public normalized address and verification metadata. Never request/store a seed phrase, private key, wallet password, recovery phrase, or signing key.
- Use a maintained EVM React stack such as wagmi + viem after verifying compatibility with the current React/TypeScript/TanStack Query versions. Add WalletConnect/Reown support only where mobile wallet handoff requires it. Do not add a wallet stack until the feature scope is clear.
- Network switching and every write transaction must be user initiated. Show the network, contract, method, amount, recipient, and fees before the wallet prompts.
- Do not authorize transfers, token approvals, deposits, or withdrawals just because a wallet is connected.

## Keep scopes separate

- Wallet address linking, token balance reads, deposit verification, withdrawals, and contract writes are different capabilities and require separate permissions and tests.
- Keep the current BSC deposit's receipt-derived values, exact-amount claim, confirmation rules, pending/manual review, independent reviewer, idempotent credit and audit chain.
- Never auto-credit a deposit in the browser. Never replace receipt/RPC verification with a client-side explorer response.
- Never call BSC proof-of-work mining. BSC uses PoSA validators; PAXI's existing mining feature is an in-app timed reward session.
