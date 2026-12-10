import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { getAddress } from 'npm:ethers@6.17.0';
import { corsHeaders } from '../_shared/cors.ts';

const CHAIN_ID = 56;
const LOGO_BUCKET = 'paxi-wallet-token-logos';
const PRICE_TTL_MS = 60_000;
const LOGO_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_LOGO_FETCHES_PER_REQUEST = 5;
const ADDRESS_PATTERN = /^0x[a-fA-F0-9]{40}$/;
const BUILTIN_TOKENS = new Set([
  '0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c', // WBNB, BNB spot-price proxy
  '0x55d398326f99059ff775485246999027b3197955', // USDT
  '0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d', // USDC
  '0xc3997657c29fe0bcdea93016be778b8cf8ab3669', // PAXI
]);

type CacheRow = {
  token_address: string;
  token_name: string | null;
  token_symbol: string | null;
  token_decimals: number | null;
  logo_public_url: string | null;
  logo_storage_path: string | null;
  logo_source: string | null;
  logo_checked_at: string | null;
  price_usd: string | number | null;
  price_change_24h: string | number | null;
  liquidity_usd: string | number | null;
  volume_24h_usd: string | number | null;
  market_cap_usd: string | number | null;
  fdv_usd: string | number | null;
  pair_address: string | null;
  dex_id: string | null;
  price_status: 'available' | 'low_liquidity' | 'no_market_data' | 'unavailable';
  price_source: string | null;
  price_updated_at: string | null;
};

type DexPair = {
  chainId?: string;
  dexId?: string;
  pairAddress?: string;
  baseToken?: { address?: string; name?: string; symbol?: string };
  quoteToken?: { address?: string; name?: string; symbol?: string };
  priceUsd?: string;
  priceNative?: string;
  priceChange?: { h24?: number };
  liquidity?: { usd?: number };
  volume?: { h24?: number };
  marketCap?: number;
  fdv?: number;
};

function json(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...extra },
  });
}

function normalizeAddress(value: unknown): string | null {
  if (typeof value !== 'string' || !ADDRESS_PATTERN.test(value.trim())) return null;
  return value.trim().toLowerCase();
}

function numericOrNull(value: unknown): number | null {
  const number = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

function finiteOrNull(value: unknown): number | null {
  const number = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(number) ? number : null;
}

async function consumeLimit(admin: ReturnType<typeof createClient>, userId: string, eventType: string) {
  const { data, error } = await admin.rpc('consume_wallet_market_rate_limit', {
    p_user_id: userId,
    p_event_type: eventType,
  });
  if (error || !data || typeof data !== 'object') throw new Error(`The ${eventType} rate limit could not be checked.`);
  return data as { allowed?: boolean; retryAfterSeconds?: number };
}

function isValidImage(bytes: Uint8Array, contentType: string): string | null {
  if (contentType.includes('image/png') && bytes.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value)) return 'png';
  if ((contentType.includes('image/jpeg') || contentType.includes('image/jpg')) && bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpg';
  if (contentType.includes('image/webp') && bytes.length >= 12 && new TextDecoder().decode(bytes.slice(0, 4)) === 'RIFF' && new TextDecoder().decode(bytes.slice(8, 12)) === 'WEBP') return 'webp';
  return null;
}

async function fetchAndCacheLogo(admin: ReturnType<typeof createClient>, address: string) {
  const checksumAddress = getAddress(address);
  const sourceUrl = `https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/smartchain/assets/${checksumAddress}/logo.png`;
  const response = await fetch(sourceUrl, { signal: AbortSignal.timeout(8_000), headers: { Accept: 'image/png,image/jpeg,image/webp' } });
  if (response.status === 404 || response.status === 410) {
    return { logo_public_url: null, logo_storage_path: null, logo_source: 'trustwallet-not-listed', logo_checked_at: new Date().toISOString() };
  }
  if (!response.ok) throw new Error(`Token logo source returned HTTP ${response.status}.`);
  const contentType = (response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length === 0 || bytes.length > 512 * 1024) throw new Error('Token logo file exceeded the image cache limit.');
  const extension = isValidImage(bytes, contentType);
  if (!extension) throw new Error('Token logo source returned an unsupported image.');
  const path = `bsc/${address}.${extension}`;
  const upload = await admin.storage.from(LOGO_BUCKET).upload(path, bytes, {
    contentType: extension === 'jpg' ? 'image/jpeg' : `image/${extension}`,
    cacheControl: '2592000',
    upsert: true,
  });
  if (upload.error) throw new Error('Token logo could not be saved to the PAXI image cache.');
  const publicUrl = admin.storage.from(LOGO_BUCKET).getPublicUrl(path).data.publicUrl;
  return { logo_public_url: publicUrl, logo_storage_path: path, logo_source: 'trustwallet-assets', logo_checked_at: new Date().toISOString() };
}

type PriceCandidate = { price: number; change: number | null; liquidity: number; volume: number | null; marketCap: number | null; fdv: number | null; pairAddress: string | null; dexId: string | null };

function bestPriceByAddress(pairs: DexPair[], addresses: string[]) {
  const wanted = new Set(addresses);
  const candidates = new Map<string, PriceCandidate[]>();
  for (const pair of pairs) {
    if (pair.chainId?.toLowerCase() !== 'bsc') continue;
    const base = normalizeAddress(pair.baseToken?.address);
    const quote = normalizeAddress(pair.quoteToken?.address);
    const baseUsd = numericOrNull(pair.priceUsd);
    const nativePrice = numericOrNull(pair.priceNative);
    const liquidity = numericOrNull(pair.liquidity?.usd) ?? 0;
    if (base && wanted.has(base) && baseUsd && baseUsd > 0) {
      const list = candidates.get(base) ?? [];
      list.push({ price: baseUsd, change: finiteOrNull(pair.priceChange?.h24), liquidity, volume: numericOrNull(pair.volume?.h24), marketCap: numericOrNull(pair.marketCap), fdv: numericOrNull(pair.fdv), pairAddress: pair.pairAddress ?? null, dexId: pair.dexId ?? null });
      candidates.set(base, list);
    }
    // DexScreener's priceNative is the base token's price in quote-token units.
    // Derive quote USD only when both values are valid and non-zero.
    if (quote && wanted.has(quote) && baseUsd && nativePrice && nativePrice > 0) {
      const list = candidates.get(quote) ?? [];
      list.push({ price: baseUsd / nativePrice, change: finiteOrNull(pair.priceChange?.h24), liquidity, volume: numericOrNull(pair.volume?.h24), marketCap: null, fdv: null, pairAddress: pair.pairAddress ?? null, dexId: pair.dexId ?? null });
      candidates.set(quote, list);
    }
  }
  const result = new Map<string, PriceCandidate>();
  for (const [address, rows] of candidates) {
    rows.sort((a, b) => b.liquidity - a.liquidity);
    result.set(address, rows[0]);
  }
  return result;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed.', code: 'method_not_allowed' }, 405);

  try {
    const authorization = req.headers.get('Authorization') ?? '';
    const accessToken = authorization.replace(/^Bearer\s+/i, '').trim();
    if (!accessToken) return json({ error: 'Sign in to load token market data.', code: 'unauthorized' }, 401);

    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!supabaseUrl || !serviceRoleKey) return json({ error: 'Wallet market service is not configured.', code: 'server_misconfigured' }, 503);
    const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: authData, error: authError } = await admin.auth.getUser(accessToken);
    if (authError || !authData.user) return json({ error: 'Your session has expired. Sign in again.', code: 'unauthorized' }, 401);
    const { data: player, error: playerError } = await admin.from('users').select('id,is_banned').eq('auth_user_id', authData.user.id).maybeSingle();
    if (playerError || !player) return json({ error: 'PAXI account not found.', code: 'account_not_found' }, 403);
    if (player.is_banned) return json({ error: 'This account cannot use wallet market data.', code: 'account_restricted' }, 403);

    let body: Record<string, unknown>;
    try { body = await req.json() as Record<string, unknown>; }
    catch { return json({ error: 'Invalid request body.', code: 'invalid_body' }, 400); }
    if (body.action !== 'get' || !Array.isArray(body.tokenAddresses) || body.tokenAddresses.length < 1 || body.tokenAddresses.length > 30) {
      return json({ error: 'Request up to 30 BNB Smart Chain token addresses.', code: 'invalid_market_request' }, 400);
    }
    const addresses = [...new Set(body.tokenAddresses.map(normalizeAddress))];
    if (addresses.some(value => value === null)) return json({ error: 'One or more token addresses are invalid.', code: 'invalid_token_address' }, 400);
    const normalized = addresses as string[];
    const { data: customRows, error: customError } = await admin.from('user_wallet_custom_tokens').select('token_address,token_name,token_symbol,token_decimals').eq('user_id', player.id).eq('chain_id', CHAIN_ID);
    if (customError) return json({ error: 'Saved token access could not be verified.', code: 'token_list_unavailable' }, 503);
    const customMap = new Map((customRows ?? []).map((row: { token_address: string; token_name: string; token_symbol: string; token_decimals: number }) => [row.token_address.toLowerCase(), row]));
    const permitted = new Set([...BUILTIN_TOKENS, ...customMap.keys()]);
    if (normalized.some(address => !permitted.has(address))) return json({ error: 'Only default or saved custom BSC tokens can be queried.', code: 'token_not_registered' }, 403);

    const requestLimit = await consumeLimit(admin, player.id, 'request');
    if (requestLimit.allowed !== true) {
      const retry = Math.max(1, Math.min(86_400, Number(requestLimit.retryAfterSeconds) || 60));
      return json({ error: 'Wallet market refresh limit reached. Cached values remain available on this device.', code: 'market_rate_limited', retryAfterSeconds: retry }, 429, { 'Retry-After': String(retry) });
    }

    const { data: existingRows, error: cacheError } = await admin.from('wallet_market_asset_cache').select('*').eq('chain_id', CHAIN_ID).in('token_address', normalized);
    if (cacheError) return json({ error: 'Wallet market cache is temporarily unavailable.', code: 'market_cache_unavailable' }, 503);
    const cache = new Map<string, CacheRow>((existingRows ?? []).map((row: CacheRow) => [row.token_address, row]));
    const now = Date.now();
    const priceRefresh = normalized.filter(address => {
      const updated = cache.get(address)?.price_updated_at;
      return !updated || now - new Date(updated).getTime() > PRICE_TTL_MS;
    });
    const logoRefresh = normalized.filter(address => {
      if (address === '0xc3997657c29fe0bcdea93016be778b8cf8ab3669') return false; // Served from the verified bundled PAXI brand image.
      const checked = cache.get(address)?.logo_checked_at;
      return !checked || now - new Date(checked).getTime() > LOGO_TTL_MS;
    }).slice(0, MAX_LOGO_FETCHES_PER_REQUEST);

    const refreshErrors: string[] = [];
    if (priceRefresh.length) {
      const priceLimit = await consumeLimit(admin, player.id, 'price');
      if (priceLimit.allowed === true) {
        try {
          const endpoint = `https://api.dexscreener.com/tokens/v1/bsc/${priceRefresh.join(',')}`;
          const marketResponse = await fetch(endpoint, { signal: AbortSignal.timeout(10_000), headers: { Accept: 'application/json' } });
          if (!marketResponse.ok) throw new Error(`Market provider returned HTTP ${marketResponse.status}.`);
          const payload = await marketResponse.json();
          if (!Array.isArray(payload)) throw new Error('Market provider returned an invalid payload.');
          const prices = bestPriceByAddress(payload as DexPair[], priceRefresh);
          const timestamp = new Date().toISOString();
          for (const address of priceRefresh) {
            const selected = prices.get(address);
            const previous = cache.get(address);
            const update = selected ? {
              chain_id: CHAIN_ID, token_address: address,
              price_usd: selected.price.toString(), price_change_24h: selected.change,
              liquidity_usd: selected.liquidity, volume_24h_usd: selected.volume,
              market_cap_usd: selected.marketCap, fdv_usd: selected.fdv,
              pair_address: selected.pairAddress, dex_id: selected.dexId,
              price_status: selected.liquidity < 1_000 ? 'low_liquidity' : 'available',
              price_source: 'DexScreener', price_updated_at: timestamp, updated_at: timestamp,
            } : {
              chain_id: CHAIN_ID, token_address: address, price_usd: null, price_change_24h: null,
              liquidity_usd: null, volume_24h_usd: null, market_cap_usd: null, fdv_usd: null,
              pair_address: null, dex_id: null, price_status: 'no_market_data',
              price_source: 'DexScreener', price_updated_at: timestamp, updated_at: timestamp,
            };
            const { error: upsertError } = await admin.from('wallet_market_asset_cache').upsert({ ...previous, ...update }, { onConflict: 'chain_id,token_address' });
            if (!upsertError) cache.set(address, { ...(previous ?? {} as CacheRow), ...update } as CacheRow);
            else refreshErrors.push('Some prices could not be saved to the shared cache.');
          }
        } catch (error) {
          console.error('DexScreener refresh failed', error instanceof Error ? error.message : 'unknown error');
          refreshErrors.push('Live prices are temporarily unavailable; showing previously cached values where available.');
        }
      } else {
        refreshErrors.push('The shared price-refresh allowance is temporarily exhausted; showing cached values.');
      }
    }

    if (logoRefresh.length) {
      for (const address of logoRefresh) {
        // Count each outbound image lookup, not merely each batch request.
        const logoLimit = await consumeLimit(admin, player.id, 'logo');
        if (logoLimit.allowed !== true) {
          refreshErrors.push('The shared logo-fetch allowance is temporarily exhausted; cached logos remain available.');
          break;
        }
        try {
          const logo = await fetchAndCacheLogo(admin, address);
          const previous = cache.get(address);
          const logoPatch = { ...logo, updated_at: new Date().toISOString() };
          const { data: updatedRows, error: updateError } = await admin.from('wallet_market_asset_cache').update(logoPatch).eq('chain_id', CHAIN_ID).eq('token_address', address).select('token_address');
          let saveError = updateError;
          if (!saveError && (!updatedRows || updatedRows.length === 0)) {
            const { error: insertError } = await admin.from('wallet_market_asset_cache').insert({ chain_id: CHAIN_ID, token_address: address, ...logoPatch });
            saveError = insertError;
          }
          if (!saveError) cache.set(address, { ...(previous ?? {} as CacheRow), token_address: address, ...logo } as CacheRow);
          else refreshErrors.push('A token logo could not be saved to the image cache.');
        } catch (error) {
          console.error('Token logo cache refresh failed', address, error instanceof Error ? error.message : 'unknown error');
          refreshErrors.push('Some token logos are not available yet.');
        }
      }
    }

    const assets = normalized.map(address => {
      const row = cache.get(address);
      const custom = customMap.get(address);
      const priceUpdatedAt = row?.price_updated_at ?? null;
      const priceAge = priceUpdatedAt ? Math.max(0, now - new Date(priceUpdatedAt).getTime()) : null;
      return {
        chainId: CHAIN_ID,
        address,
        name: row?.token_name ?? custom?.token_name ?? null,
        symbol: row?.token_symbol ?? custom?.token_symbol ?? null,
        decimals: row?.token_decimals ?? custom?.token_decimals ?? null,
        logoUrl: row?.logo_public_url ?? null,
        logoSource: row?.logo_source ?? null,
        logoCheckedAt: row?.logo_checked_at ?? null,
        priceUsd: row?.price_usd === null || row?.price_usd === undefined ? null : String(row.price_usd),
        priceChange24h: finiteOrNull(row?.price_change_24h),
        liquidityUsd: numericOrNull(row?.liquidity_usd),
        volume24hUsd: numericOrNull(row?.volume_24h_usd),
        marketCapUsd: numericOrNull(row?.market_cap_usd),
        fdvUsd: numericOrNull(row?.fdv_usd),
        pairAddress: row?.pair_address ?? null,
        dexId: row?.dex_id ?? null,
        priceStatus: row?.price_status ?? 'unavailable',
        priceSource: row?.price_source ?? null,
        priceUpdatedAt,
        priceStale: priceAge === null || priceAge > PRICE_TTL_MS,
        logoStale: address === '0xc3997657c29fe0bcdea93016be778b8cf8ab3669' ? false : !row?.logo_checked_at || now - new Date(row.logo_checked_at).getTime() > LOGO_TTL_MS,
      };
    });
    return json({ chainId: CHAIN_ID, assets, fetchedAt: new Date().toISOString(), priceTtlSeconds: 60, logoTtlDays: 30, refreshErrors: [...new Set(refreshErrors)] });
  } catch (error) {
    console.error('Wallet market-data service error', error instanceof Error ? error.message : 'unknown error');
    return json({ error: 'Wallet market data is temporarily unavailable.', code: 'wallet_market_data_error' }, 503);
  }
});
