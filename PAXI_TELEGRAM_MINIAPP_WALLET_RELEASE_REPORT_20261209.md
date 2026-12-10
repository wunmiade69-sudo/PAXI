# PAXI Telegram Mini App — Wallet tab upgrade

Date: 2026-12-09
Target: Paxi season 0 (`adgfjjrcsutmezzlovad`)

## Scope

This release adds the self-custody BNB Smart Chain wallet to the existing Telegram airdrop Mini App Wallet overview. It does not replace or combine the existing PAXI airdrop ledger balances, deposits, withdrawal requests, points or reward history.

## Delivered in source

- Create a BSC wallet with a 12-word recovery phrase and two-word backup confirmation.
- Import an EVM wallet from a recovery phrase or 64-character private key.
- Encrypt wallet JSON locally using the user-created wallet password and store only the encrypted JSON in IndexedDB.
- Do not upload recovery phrases or private keys to Supabase.
- Display the BNB native gas balance and default BSC assets:
  - USDT: `0x55d398326f99059ff775485246999027b3197955`
  - USDC: `0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d`
  - PAXI: `0xc3997657c29fe0bcdea93016be778b8cf8ab3669` (user-supplied address; token metadata and contract code are resolved from BSC at runtime)
- Add/remove custom BEP-20 tokens by contract address. Token name, symbol and decimals are resolved from BSC rather than trusted from client input.
- Batch token balance refreshes in groups of at most 25 contracts.
- Keep on-chain balance viewing separate from the internal airdrop ledger.

## Production backend actions completed

- Applied `wallet_custom_token_quota` migration to Paxi season 0.
- Deployed `wallet-custom-token` Edge Function version 1 with JWT verification enabled.
- The function validates the Supabase user session, resolves the linked PAXI player via `users.auth_user_id`, rejects banned accounts, and uses the existing `BSC_RPC_URL` server-side secret.
- Custom-token and quota tables have RLS enabled; direct `anon` and `authenticated` execution of registration RPC is revoked. Only the service role is granted execute.

## Default Free-tier quota

The live `wallet_custom_token_quota_config` row currently sets:

- 10 successful custom-token additions per Free account per UTC day.
- 2,000 successful custom-token additions shared across all Free accounts per UTC day.
- Daily reset: 00:00 UTC.
- Active VIP members bypass the Free counters.

The global counter is serialized with a PostgreSQL transaction advisory lock so simultaneous requests cannot exceed the daily global ceiling. These are configurable defaults, not hardcoded UI-only counters.

## Verified

- Database query confirms all three quota/token tables and both RPC functions exist.
- RLS is enabled on the saved-token table.
- `anon` and `authenticated` cannot call the register RPC directly; `service_role` can.
- The config row reports Free limits of 10 per account and 2,000 globally per UTC day.
- `wallet-custom-token` is ACTIVE, version 1, with `verify_jwt=true`.
- Five changed TypeScript/TSX source files parsed with zero TypeScript syntax diagnostics.
- Six Node source-contract tests passed.

## Release limitations / remaining checks

- The updated Mini App frontend has not been deployed to the live Manus site. Only the database migration and Edge Function are live.
- A full Vite typecheck/build and Telegram Android WebView smoke test remain pending.
- Network/package-manager DNS was unavailable in the build environment. `ethers@6.17.0` was added to `package.json`, but `pnpm-lock.yaml` could not be regenerated here. Before the frontend build, run `pnpm install --no-frozen-lockfile` to update the lockfile, then run `pnpm check`, `pnpm test`, and `pnpm build`.
- End-to-end wallet import/create and actual BSC RPC reads need to be tested with a signed-in Telegram Mini App account.
- This release is balance-viewing only. It does not sign or send blockchain transactions, perform swaps, bridge assets, or give PAXI servers access to wallet keys. Sending requires a separate transaction-signing security review.
- The user-supplied PAXI contract address is configured as the default PAXI asset, but its authenticity is not asserted by this release. Runtime contract code and metadata are checked; users should still independently verify contract addresses before holding or transferring assets.

## Safe deployment notes

Keep `wallet-custom-token` JWT verification enabled. Ensure the existing `BSC_RPC_URL` Supabase Edge Function secret is configured. Deploy the frontend to the existing Telegram Mini App host only after regenerating the lockfile, building, and completing the Android Telegram WebView smoke test. Do not replace the separate PAXI Nexus app or PAXI Orbit promotional site.
