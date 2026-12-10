import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');
const root = new URL('../../', import.meta.url);
const source = (path) => readFile(new URL(path, root), 'utf8');

test('the Telegram Wallet overview mounts the on-chain wallet without replacing the airdrop ledger', async () => {
  const walletPage = await source('client/src/features/wallet/pages/WalletPage.tsx');
  assert.match(walletPage, /import\s*\{\s*OnchainWalletPanel\s*\}\s*from/);
  assert.match(walletPage, /activeTab\s*===\s*["']overview["'][\s\S]*?<OnchainWalletPanel\s*\/>/);
  assert.match(walletPage, /Account balance\s*·\s*USDT/);
});

test('wallet secrets are encrypted before being written to IndexedDB and never sent to the backend', async () => {
  const service = await source('client/src/features/wallet/services/onchainWalletService.ts');
  assert.match(service, /Wallet\.createRandom\(\)/);
  assert.match(service, /Wallet\.fromPhrase\(/);
  assert.match(service, /new Wallet\(privateKey\)/);
  assert.match(service, /await wallet\.encrypt\(password\)/);
  assert.match(service, /indexedDB\.open\(/);
  assert.doesNotMatch(service, /supabase|fetch\s*\(/i);
});

test('BSC assets use chain 56 and the requested PAXI contract', async () => {
  const panel = await source('client/src/features/wallet/components/OnchainWalletPanel.tsx');
  assert.match(panel, /const BSC_CHAIN_ID = 56/);
  assert.match(panel, /0x55d398326f99059ff775485246999027b3197955/i); // BSC USDT
  assert.match(panel, /0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d/i); // BSC USDC
  assert.match(panel, /0xc3997657c29fe0bcdea93016be778b8cf8ab3669/i); // user-supplied PAXI
  assert.match(panel, /Network gas asset/); // BNB is native, not a BEP-20 contract
});

test('custom-token API is authenticated and server maps the JWT to the PAXI player', async () => {
  const config = await source('supabase/config.toml');
  const fn = await source('supabase/functions/wallet-custom-token/index.ts');
  assert.match(config, /\[functions\.wallet-custom-token\][\s\S]*?verify_jwt\s*=\s*true/);
  assert.match(fn, /admin\.auth\.getUser\(accessToken\)/);
  assert.match(fn, /\.eq\('auth_user_id',\s*authData\.user\.id\)/);
  assert.match(fn, /is_banned/);
  assert.match(fn, /BSC_RPC_URL/);
  assert.doesNotMatch(fn, /privateKey|mnemonic|seedPhrase/i);
});

test('Free-tier daily allowance has both per-player and shared platform-wide ceilings', async () => {
  const migration = await source('supabase/migrations/20261209061308_wallet_custom_token_quota.sql');
  assert.match(migration, /free_per_user_daily_limit[^\n]*default\s+10/i);
  assert.match(migration, /free_global_daily_limit[^\n]*default\s+2000/i);
  assert.match(migration, /pg_advisory_xact_lock\(hashtextextended\(/i);
  assert.match(migration, /wallet_custom_token_quota_status/);
  assert.match(migration, /register_wallet_custom_token/);
  assert.match(migration, /grant execute on function public\.register_wallet_custom_token[\s\S]*?to service_role/i);
  assert.match(migration, /revoke all on function public\.register_wallet_custom_token[\s\S]*?from public, anon, authenticated/i);
});

test('balance refreshes are batched to the Edge Function 25-token request ceiling', async () => {
  const service = await source('client/src/features/wallet/services/walletCustomTokenService.ts');
  assert.match(service, /index\s*\+=\s*25/);
  assert.match(service, /tokenBatch/);
  assert.match(service, /results\.flatMap\(result\s*=>\s*result\.tokens\)/);
});

test('send and receive are active wallet actions while swap remains disabled', async () => {
  const panel = await source('client/src/features/wallet/components/OnchainWalletPanel.tsx');
  assert.match(panel, /onClick=\{openSend\}/);
  assert.match(panel, /setWalletAction\('receive'\)/);
  assert.match(panel, /Receive on BNB Smart Chain/);
  assert.match(panel, /Send on BNB Smart Chain/);
  assert.match(panel, /Confirm &amp; send|Confirm & send/);
  assert.match(panel, /bscscan\.com\/address/);
  assert.match(panel, /Swap/);
  assert.match(panel, /PAXI transfer fee/);
});

test('transfer signing unlocks the encrypted wallet locally and prepares native or BEP-20 transfers', async () => {
  const service = await source('client/src/features/wallet/services/onchainWalletService.ts');
  assert.match(service, /Wallet\.fromEncryptedJson\(encrypted, password\)/);
  assert.match(service, /wallet\.signTransaction\(/);
  assert.match(service, /BSC_PUBLIC_RPC_URL/);
  assert.match(service, /BEP20_INTERFACE\.encodeFunctionData\('transfer'/);
  assert.match(service, /estimateGas/);
  assert.match(service, /MAX_SEND_FEE_WEI/);
  assert.doesNotMatch(service, /supabase|fetch\s*\(/i);
});

test('signed transaction broadcast is authenticated, chain-bound, restricted and rate-limited', async () => {
  const config = await source('supabase/config.toml');
  const fn = await source('supabase/functions/wallet-broadcast/index.ts');
  assert.match(config, /\[functions\.wallet-broadcast\][\s\S]*?verify_jwt\s*=\s*true/);
  assert.match(fn, /admin\.auth\.getUser\(accessToken\)/);
  assert.match(fn, /\.eq\('auth_user_id',\s*authData\.user\.id\)/);
  assert.match(fn, /transaction\.chainId !== CHAIN_ID/);
  assert.match(fn, /0xa9059cbb/);
  assert.match(fn, /Contract approvals and other calls are disabled/);
  assert.match(fn, /consume_wallet_transaction_rate_limit/);
  assert.match(fn, /eth_sendRawTransaction/);
  assert.doesNotMatch(fn, /privateKey|mnemonic|seedPhrase/i);
});

test('transaction rate limit storage is RLS protected with account and wallet windows', async () => {
  const migration = await source('supabase/migrations/20261209064734_wallet_transaction_submission.sql');
  assert.match(migration, /ENABLE ROW LEVEL SECURITY/i);
  assert.match(migration, /REVOKE ALL ON public\.wallet_onchain_transactions FROM anon, authenticated/i);
  assert.doesNotMatch(migration, /REVOKE ALL ON public\.wallet_transactions FROM anon, authenticated/i);
  assert.doesNotMatch(migration, /DELETE FROM public\.wallet_transactions/i);
  assert.match(migration, /REVOKE ALL ON FUNCTION public\.consume_wallet_transaction_rate_limit[\s\S]*?FROM PUBLIC, anon, authenticated/i);
  assert.match(migration, /interval '10 minutes'/i);
  assert.match(migration, /v_recent_count >= 5/);
  assert.match(migration, /v_day_count >= 30/);
  assert.match(migration, /v_wallet_day_count >= 20/);
  assert.match(migration, /pg_advisory_xact_lock/);
});

test('points conversion is marked coming soon and blocked by the server endpoint', async () => {
  const walletPage = await source('client/src/features/wallet/pages/WalletPage.tsx');
  const endpoint = await source('supabase/functions/convert-points/index.ts');
  assert.match(walletPage, /Points conversion coming soon/);
  assert.match(walletPage, /Swap & Points Conversion/);
  assert.doesNotMatch(walletPage, /convertPointsToPaxi|handleConvert/);
  assert.match(endpoint, /conversion_not_available/);
  assert.match(endpoint, /return jsonResponse\(\{ error: 'Points conversion is coming soon\.'/);
});


test('on-chain history is isolated from the internal points ledger and broadcaster uses its own endpoint', async () => {
  const service = await source('client/src/features/wallet/services/walletCustomTokenService.ts');
  const fn = await source('supabase/functions/wallet-broadcast/index.ts');
  const migration = await source('supabase/migrations/20261209065247_separate_onchain_wallet_transaction_history.sql');
  const rateMigration = await source('supabase/migrations/20261209064734_wallet_transaction_submission.sql');
  assert.match(service, /invokeWalletApi\(\{ action: 'broadcast'[\s\S]*?'wallet-broadcast'\)/);
  assert.match(service, /invokeWalletApi<WalletTransactionHistoryResult>[\s\S]*?'wallet-broadcast'\)/);
  assert.match(service, /action: 'receipt'/);
  assert.match(fn, /wallet_onchain_transactions/);
  assert.doesNotMatch(fn, /from\('wallet_transactions'\)/);
  assert.match(migration, /GRANT SELECT ON public\.wallet_transactions TO authenticated/i);
  assert.match(migration, /DROP INDEX IF EXISTS public\.wallet_transactions_user_created_idx/i);
  assert.match(rateMigration, /DELETE FROM public\.wallet_onchain_transactions/);
  assert.doesNotMatch(rateMigration, /DELETE FROM public\.wallet_transactions/);
});


test('wallet history uses Binplorer free BNB indexing for native and BEP-20 activity with a server-only personal key', async () => {
  const fn = await source('supabase/functions/wallet-broadcast/index.ts');
  const service = await source('client/src/features/wallet/services/walletCustomTokenService.ts');
  const panel = await source('client/src/features/wallet/components/OnchainWalletPanel.tsx');
  assert.match(fn, /BINPLORER_API_KEY/);
  assert.match(fn, /api\.binplorer\.com/);
  assert.match(fn, /getAddressTransactions/);
  assert.match(fn, /getAddressHistory/);
  assert.match(fn, /incomingActivityAvailable/);
  assert.match(fn, /consume_wallet_activity_query_limit/);
  assert.match(fn, /consume_wallet_activity_query_limit_personal/);
  assert.match(fn, /configuredApiKey \? 'consume_wallet_activity_query_limit_personal'/);
  assert.match(fn, /Powered by Binplorer API/);
  assert.match(service, /loadWalletTransactionHistory\(walletAddress: string\)/);
  assert.doesNotMatch(service, /BINPLORER_API_KEY/);
  assert.match(panel, /Binplorer API/);
  assert.match(panel, /https:\/\/binplorer\.com/);
  assert.match(panel, /BINPLORER_API_KEY/);
});

test('transaction receipts use on-chain RPC receipt status, confirmations and actual gas cost', async () => {
  const fn = await source('supabase/functions/wallet-broadcast/index.ts');
  const service = await source('client/src/features/wallet/services/walletCustomTokenService.ts');
  const panel = await source('client/src/features/wallet/components/OnchainWalletPanel.tsx');
  const migration = await source('supabase/migrations/20261209070820_wallet_transaction_receipts.sql');
  assert.match(fn, /body.action === 'receipt'/);
  assert.match(fn, /eth_getTransactionReceipt/);
  assert.match(fn, /eth_getTransactionByHash/);
  assert.match(fn, /eth_blockNumber/);
  assert.match(fn, /actual_fee_wei/);
  assert.match(service, /loadWalletTransactionReceipt/);
  assert.match(panel, /Confirmed|Pending confirmation|Failed on-chain/);
  assert.match(panel, /Download receipt/);
  assert.match(panel, /Share receipt/);
  assert.match(panel, /Verify on BscScan/);
  assert.match(migration, /wallet_onchain_tx_receipt_status_idx/);
  assert.match(migration, /actual_fee_wei/);
});

test('receipt and history lookup endpoints have backend read-rate limits', async () => {
  const fn = await source('supabase/functions/wallet-broadcast/index.ts');
  const migration = await source('supabase/migrations/20261209070931_wallet_activity_query_rate_limit.sql');
  assert.match(fn, /consume_wallet_activity_query_limit/);
  assert.match(fn, /consume_wallet_receipt_query_limit/);
  assert.match(migration, /v_minute_count >= 10/);
  assert.match(migration, /v_day_count >= 200/);
  const globalLimit = await source('supabase/migrations/20261209071235_wallet_explorer_global_rate_limit.sql');
  assert.match(globalLimit, /paxi-wallet-activity-global/);
  assert.match(globalLimit, /interval '1 second'/i);
  assert.match(migration, /ENABLE ROW LEVEL SECURITY/i);
  assert.match(migration, /REVOKE ALL ON FUNCTION public\.consume_wallet_activity_query_limit[\s\S]*?FROM PUBLIC, anon, authenticated/i);
  const receiptMigration = await source('supabase/migrations/20261209071453_wallet_receipt_query_rate_limit.sql');
  assert.match(receiptMigration, /query_type IN \('history','receipt'\)/);
  assert.match(receiptMigration, /consume_wallet_receipt_query_limit/);
  assert.match(receiptMigration, /v_minute_count >= 15/);
  assert.match(receiptMigration, /v_day_count >= 300/);
  const freeIndexerLimits = await source('supabase/migrations/20261209071827_wallet_binplorer_shared_limits.sql');
  assert.match(freeIndexerLimits, /v_global_hour_count >= 80/);
  assert.match(freeIndexerLimits, /v_global_day_count >= 400/);
  assert.match(freeIndexerLimits, /interval '1 second'/i);
  const finalLimits = await source('supabase/migrations/20261209071948_wallet_binplorer_weekly_limits.sql');
  assert.match(finalLimits, /v_global_hour_count >= 70/);
  assert.match(finalLimits, /v_global_day_count >= 350/);
  assert.match(finalLimits, /v_global_week_count >= 1200/);
  const receiptGlobal = await source('supabase/migrations/20261209072036_wallet_receipt_global_limits.sql');
  assert.match(receiptGlobal, /v_global_minute_count >= 200/);
  assert.match(receiptGlobal, /v_minute_count >= 15/);
  assert.match(receiptGlobal, /v_day_count >= 300/);
  const personalLimits = await source('supabase/migrations/20261209072150_wallet_personal_indexer_limits.sql');
  assert.match(personalLimits, /consume_wallet_activity_query_limit_personal/);
  assert.match(personalLimits, /v_minute_count >= 10/);
  assert.match(personalLimits, /v_day_count >= 200/);
  const sharedMinuteLimits = await source('supabase/migrations/20261209072418_wallet_binplorer_shared_minute_limit.sql');
  assert.match(sharedMinuteLimits, /v_global_minute_count >= 14/);
  assert.match(sharedMinuteLimits, /global_explorer_minute_limit/);
  assert.match(sharedMinuteLimits, /28 upstream requests\/minute/);
  assert.match(sharedMinuteLimits, /v_global_hour_count >= 70/);
  assert.match(sharedMinuteLimits, /v_global_day_count >= 350/);
  assert.match(sharedMinuteLimits, /v_global_week_count >= 1200/);
  const conservativeSharedLimits = await source('supabase/migrations/20261209072825_wallet_binplorer_shared_rate_limit_tightened.sql');
  assert.match(conservativeSharedLimits, /v_global_minute_count >= 9/);
  assert.match(conservativeSharedLimits, /v_global_hour_count >= 45/);
  assert.match(conservativeSharedLimits, /18 calls/);
  assert.match(conservativeSharedLimits, /90 calls/);
});
