import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';

const root = new URL('../../', import.meta.url);
const source = (path) => readFile(new URL(path, root), 'utf8');

test('official PAXI brand mark is bundled locally and token logos use safe neutral fallbacks', async () => {
  const logoPath = new URL('client/public/images/tokens/paxi.webp', root);
  const image = await stat(logoPath);
  const component = await source('client/src/features/wallet/components/TokenLogo.tsx');
  assert.ok(image.size > 1000 && image.size < 100_000, 'optimized official PAXI logo is bundled');
  assert.match(component, /\/images\/tokens\/paxi\.webp/);
  assert.match(component, /onError=\{\(\) => setFailed\(true\)\}/);
  assert.match(component, /loading="lazy"/);
  assert.match(component, /invisible/);
});

test('market endpoint authenticates users, limits tokens to built-ins and account-saved contracts', async () => {
  const fn = await source('supabase/functions/wallet-market-data/index.ts');
  const config = await source('supabase/config.toml');
  assert.match(config, /\[functions\.wallet-market-data\][\s\S]*?verify_jwt\s*=\s*true/);
  assert.match(fn, /admin\.auth\.getUser\(accessToken\)/);
  assert.match(fn, /\.eq\('auth_user_id',\s*authData\.user\.id\)/);
  assert.match(fn, /if \(player\.is_banned\)/);
  assert.match(fn, /Only default or saved custom BSC tokens can be queried/);
  assert.match(fn, /tokenAddresses\.length > 30/);
});

test('market quotes are cache-first, sourced from DexScreener and never substituted with a fake zero or peg', async () => {
  const fn = await source('supabase/functions/wallet-market-data/index.ts');
  const service = await source('client/src/features/wallet/services/walletCustomTokenService.ts');
  assert.match(fn, /api\.dexscreener\.com\/tokens\/v1\/bsc/);
  assert.match(fn, /rows\.sort\(\(a, b\) => b\.liquidity - a\.liquidity\)/);
  assert.match(fn, /price_status: selected\.liquidity < 1_000 \? 'low_liquidity' : 'available'/);
  assert.match(fn, /price_status: 'no_market_data'/);
  assert.match(fn, /priceTtlSeconds: 60/);
  assert.match(service, /cacheAge <= 45_000/);
  assert.match(service, /cacheAge <= 30 \* 60_000/);
});

test('logo fetches are restricted to the Trust Wallet registry, validated, cached in Storage and negatively cached', async () => {
  const fn = await source('supabase/functions/wallet-market-data/index.ts');
  assert.match(fn, /raw\.githubusercontent\.com\/trustwallet\/assets/);
  assert.match(fn, /AbortSignal\.timeout\(8_000\)/);
  assert.match(fn, /bytes\.length > 512 \* 1024/);
  assert.match(fn, /isValidImage\(bytes, contentType\)/);
  assert.match(fn, /trustwallet-not-listed/);
  assert.match(fn, /MAX_LOGO_FETCHES_PER_REQUEST = 5/);
  assert.match(fn, /for \(const address of logoRefresh\) \{\s*\/\/ Count each outbound image lookup[\s\S]*?consumeLimit\(admin, player\.id, 'logo'\)/);
  assert.match(fn, /logoTtlDays: 30/);
  assert.match(fn, /paxi-wallet-token-logos/);
});

test('shared cache and rate counters are server-only, bounded by per-user and global windows', async () => {
  const migration = await source('supabase/migrations/20261209101500_wallet_market_cache_and_rate_limits.sql');
  const retention = await source('supabase/migrations/20261209103000_wallet_market_rate_event_retention.sql');
  assert.match(migration, /wallet_market_asset_cache/);
  assert.match(migration, /wallet_market_request_events/);
  assert.match(migration, /wallet_onchain_balance_cache/);
  assert.match(migration, /ENABLE ROW LEVEL SECURITY/i);
  assert.match(migration, /REVOKE ALL ON public\.wallet_market_request_events FROM public, anon, authenticated/i);
  assert.match(migration, /GRANT EXECUTE ON FUNCTION public\.consume_wallet_market_rate_limit[\s\S]*?TO service_role/i);
  assert.match(retention, /interval '30 minutes'/i);
  assert.match(retention, /p_event_type is null/i);
  assert.match(retention, /created_at < v_now - interval '2 days'/i);
  assert.match(retention, /when 'price' then v_user_min_limit:=4; v_user_day_limit:=80; v_global_min_limit:=10/);
  assert.match(retention, /when 'logo' then v_user_min_limit:=5; v_user_day_limit:=40; v_global_min_limit:=15/);
  assert.match(retention, /when 'balances' then v_user_min_limit:=8; v_user_day_limit:=120; v_global_min_limit:=40/);
  assert.match(retention, /when 'metadata' then v_user_min_limit:=5; v_user_day_limit:=30/);
});

test('balance reads are server-cached and re-use contract metadata instead of rereading it each refresh', async () => {
  const fn = await source('supabase/functions/wallet-custom-token/index.ts');
  const client = await source('client/src/features/wallet/services/walletCustomTokenService.ts');
  assert.match(fn, /wallet_onchain_balance_cache/);
  assert.match(fn, /p_event_type: 'balances'/);
  assert.match(fn, /maxCacheAge <= 15_000/);
  assert.match(fn, /maxCacheAge <= 5 \* 60_000/);
  assert.match(fn, /cachedRow\?\.token_name/);
  assert.match(fn, /cacheSource: tokenResults\.some\(token => token\.staleFallback\) \? 'mixed' : 'network'/);
  assert.match(client, /cacheAge <= 15_000/);
  assert.match(client, /cacheAge <= 5 \* 60_000/);
});

test('wallet UI uses token logos in assets, send selection and activity while explaining price confidence', async () => {
  const panel = await source('client/src/features/wallet/components/OnchainWalletPanel.tsx');
  assert.match(panel, /TokenLogo symbol=\{token\.symbol\}/);
  assert.match(panel, /Choose asset/);
  assert.match(panel, /Indicative portfolio value/);
  assert.match(panel, /Thin market/);
  assert.match(panel, /excluded from total/);
  assert.match(panel, /Price unavailable/);
  assert.match(panel, /marketPriceTimestamp/);
  assert.match(panel, /Refresh/);
});

test('negative 24-hour price movement is retained rather than clamped to null', async () => {
  const fn = await source('supabase/functions/wallet-market-data/index.ts');
  assert.match(fn, /priceChange24h: finiteOrNull\(row\?\.price_change_24h\)/);
});
