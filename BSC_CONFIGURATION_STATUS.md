# BSC Deposit Configuration Status

> Operational status record. Do not place secret values in this document.

On 24 August 2026, the owner-supplied HTTPS RPC endpoint responded to a BSC mainnet chain-ID request with `0x38` (decimal 56). The Supabase Edge Function secret form has staged the following non-secret configuration names for the BSC-only manual-review verifier: `BSC_RPC_URL`, `BSC_CHAIN_ID`, `BSC_USDT_CONTRACT`, `BSC_DEPOSIT_ADDRESS`, and `BSC_CONFIRMATIONS_REQUIRED`.

After the owner's explicit browser confirmation, Supabase saved the complete encrypted BSC configuration set, including `BSCSCAN_API_KEY`. The secret list confirms the six names are present; no secret values are recorded here. The Edge Functions may now load their required BSC-only configuration on an authenticated invocation.

No transaction verification, deposit submission, review, wallet credit, or balance mutation occurred during this configuration operation. A controlled authenticated Wallet display/receipt-verification test remains required before declaring the feature operational.
