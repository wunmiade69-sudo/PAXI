import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeaders } from '../_shared/cors.ts';

const CHAIN_ID = 56;
const ADDRESS_PATTERN = /^0x[a-fA-F0-9]{40}$/;
const BUILTIN_TOKENS = new Set([
  '0x55d398326f99059ff775485246999027b3197955',
  '0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d',
  '0xc3997657c29fe0bcdea93016be778b8cf8ab3669',
]);
const ABI = {
  name: '0x06fdde03',
  symbol: '0x95d89b41',
  decimals: '0x313ce567',
  balanceOf: '0x70a08231',
};

type Player = { id: string; is_banned: boolean };
type QuotaStatus = {
  tier: 'free' | 'vip';
  allowed: boolean;
  usedToday: number;
  perUserDailyLimit: number | null;
  remainingToday: number | null;
  globalUsedToday: number | null;
  globalDailyLimit: number | null;
  globalRemainingToday: number | null;
  resetsAt: string;
};

function response(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}

function normalizeAddress(value: unknown): string | null {
  if (typeof value !== 'string' || !ADDRESS_PATTERN.test(value.trim())) return null;
  return value.trim().toLowerCase();
}

function decodeAbiString(value: string): string {
  if (!/^0x[0-9a-fA-F]+$/.test(value) || value.length < 66) throw new Error('Invalid token metadata');
  const hex = value.slice(2);
  const offset = Number(BigInt(`0x${hex.slice(0, 64)}`));
  if (Number.isSafeInteger(offset) && offset >= 0 && offset + 64 <= hex.length / 2) {
    const lengthStart = offset * 2;
    const length = Number(BigInt(`0x${hex.slice(lengthStart, lengthStart + 64)}`));
    const dataStart = lengthStart + 64;
    if (Number.isSafeInteger(length) && length >= 0 && length <= 256 && dataStart + length * 2 <= hex.length) {
      const bytes = new Uint8Array(length);
      for (let index = 0; index < length; index++) bytes[index] = Number.parseInt(hex.slice(dataStart + index * 2, dataStart + index * 2 + 2), 16);
      return new TextDecoder().decode(bytes).replace(/\u0000/g, '').trim();
    }
  }
  const bytes = hex.slice(0, 64).match(/.{2}/g)?.map(pair => Number.parseInt(pair, 16)) ?? [];
  return new TextDecoder().decode(new Uint8Array(bytes)).replace(/\u0000+$/g, '').trim();
}

function sanitizeMetadata(value: string, maxLength: number): string {
  return value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, maxLength);
}

async function rpc(rpcUrl: string, method: string, params: unknown[]): Promise<string> {
  const response = await fetch(rpcUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) throw new Error(`BSC RPC request failed (${response.status})`);
  const payload = await response.json() as { result?: unknown; error?: { message?: string } };
  if (payload.error || typeof payload.result !== 'string') throw new Error(payload.error?.message ?? 'BSC RPC returned an invalid response');
  return payload.result;
}

function getRpcUrl(): string | null {
  const value = Deno.env.get('BSC_RPC_URL')?.trim() ?? '';
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? value : null;
  } catch {
    return null;
  }
}

async function readTokenMetadata(rpcUrl: string, address: string) {
  const code = await rpc(rpcUrl, 'eth_getCode', [address, 'latest']);
  if (!code || code === '0x' || /^0x0+$/.test(code)) throw new Error('No deployed token contract was found at this address on BNB Smart Chain.');
  const [nameResult, symbolResult, decimalsResult] = await Promise.all([
    rpc(rpcUrl, 'eth_call', [{ to: address, data: ABI.name }, 'latest']),
    rpc(rpcUrl, 'eth_call', [{ to: address, data: ABI.symbol }, 'latest']),
    rpc(rpcUrl, 'eth_call', [{ to: address, data: ABI.decimals }, 'latest']),
  ]);
  const name = sanitizeMetadata(decodeAbiString(nameResult), 64);
  const symbol = sanitizeMetadata(decodeAbiString(symbolResult), 16);
  const decimalsBig = BigInt(decimalsResult);
  if (!name || !symbol || decimalsBig > 36n) throw new Error('This contract does not expose valid BEP-20 name, symbol and decimals metadata.');
  return { name, symbol, decimals: Number(decimalsBig) };
}

async function loadQuota(admin: ReturnType<typeof createClient>, userId: string): Promise<QuotaStatus> {
  const { data, error } = await admin.rpc('wallet_custom_token_quota_status', { p_user_id: userId });
  if (error || !data || typeof data !== 'object') throw new Error('Custom-token quota status is unavailable.');
  return data as QuotaStatus;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  if (req.method !== 'POST') return response({ error: 'Method not allowed', code: 'method_not_allowed' }, 405);

  try {
    const authorization = req.headers.get('Authorization') ?? '';
    const accessToken = authorization.replace(/^Bearer\s+/i, '').trim();
    if (!accessToken) return response({ error: 'Sign in to use your wallet.', code: 'unauthorized' }, 401);

    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!supabaseUrl || !serviceRoleKey) return response({ error: 'Wallet service is not configured.', code: 'server_misconfigured' }, 503);
    const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: authData, error: authError } = await admin.auth.getUser(accessToken);
    if (authError || !authData.user) return response({ error: 'Your session has expired. Sign in again.', code: 'unauthorized' }, 401);

    const { data: player, error: playerError } = await admin.from('users').select('id, is_banned').eq('auth_user_id', authData.user.id).maybeSingle();
    if (playerError || !player) return response({ error: 'PAXI account not found.', code: 'account_not_found' }, 403);
    if ((player as Player).is_banned) return response({ error: 'This account cannot use wallet services.', code: 'account_restricted' }, 403);

    let body: Record<string, unknown>;
    try { body = await req.json() as Record<string, unknown>; }
    catch { return response({ error: 'Invalid request body.', code: 'invalid_body' }, 400); }

    const action = typeof body.action === 'string' ? body.action : '';
    if (!['list', 'add', 'remove', 'balances'].includes(action)) return response({ error: 'Unsupported wallet action.', code: 'invalid_action' }, 400);

    if (action === 'list') {
      const [{ data: tokens, error: tokenError }, quota] = await Promise.all([
        admin.from('user_wallet_custom_tokens').select('id, chain_id, token_address, token_name, token_symbol, token_decimals, created_at').eq('user_id', player.id).eq('chain_id', CHAIN_ID).order('created_at', { ascending: true }),
        loadQuota(admin, player.id),
      ]);
      if (tokenError) return response({ error: 'Custom tokens could not be loaded.', code: 'token_list_failed' }, 503);
      return response({ tokens: (tokens ?? []).map(row => ({ id: row.id, chainId: row.chain_id, address: row.token_address, name: row.token_name, symbol: row.token_symbol, decimals: row.token_decimals, addedAt: row.created_at })), quota });
    }

    if (action === 'add') {
      const address = normalizeAddress(body.address);
      if (!address) return response({ error: 'Enter a valid 0x contract address.', code: 'invalid_address' }, 400);
      if (BUILTIN_TOKENS.has(address)) return response({ error: 'This token is already included in the default wallet assets.', code: 'builtin_token' }, 409);
      const { data: existing, error: existingError } = await admin.from('user_wallet_custom_tokens').select('id, chain_id, token_address, token_name, token_symbol, token_decimals, created_at').eq('user_id', player.id).eq('chain_id', CHAIN_ID).eq('token_address', address).maybeSingle();
      if (existingError) return response({ error: 'Token status could not be checked.', code: 'token_lookup_failed' }, 503);
      if (existing) return response({ token: { id: existing.id, chainId: existing.chain_id, address: existing.token_address, name: existing.token_name, symbol: existing.token_symbol, decimals: existing.token_decimals, addedAt: existing.created_at }, quota: await loadQuota(admin, player.id), alreadyAdded: true });

      const metadataLimit = await admin.rpc('consume_wallet_market_rate_limit', { p_user_id: player.id, p_event_type: 'metadata' });
      if (metadataLimit.error || !metadataLimit.data || typeof metadataLimit.data !== 'object') return response({ error: 'Token verification rate limit could not be checked.', code: 'metadata_rate_limit_unavailable' }, 503);
      const metadataLimitResult = metadataLimit.data as { allowed?: boolean; retryAfterSeconds?: number };
      if (metadataLimitResult.allowed !== true) {
        const retry = Math.max(1, Math.min(86_400, Number(metadataLimitResult.retryAfterSeconds) || 60));
        return response({ error: 'Token verification limit reached. Please wait before trying another contract.', code: 'metadata_rate_limited', retryAfterSeconds: retry }, 429);
      }
      const rpcUrl = getRpcUrl();
      if (!rpcUrl) return response({ error: 'BSC wallet reads are temporarily unavailable. Please try again later.', code: 'bsc_rpc_unconfigured' }, 503);
      let metadata: { name: string; symbol: string; decimals: number };
      try { metadata = await readTokenMetadata(rpcUrl, address); }
      catch (error) { return response({ error: error instanceof Error ? error.message : 'Token contract could not be verified.', code: 'token_contract_invalid' }, 422); }

      const { data: registered, error: registerError } = await admin.rpc('register_wallet_custom_token', {
        p_user_id: player.id,
        p_chain_id: CHAIN_ID,
        p_token_address: address,
        p_token_name: metadata.name,
        p_token_symbol: metadata.symbol,
        p_token_decimals: metadata.decimals,
      });
      if (registerError || !registered || typeof registered !== 'object') return response({ error: 'Token could not be saved. Please try again.', code: 'token_save_failed' }, 503);
      const result = registered as { allowed?: boolean; token?: Record<string, unknown>; quota?: QuotaStatus; alreadyAdded?: boolean };
      if (result.allowed === false) return response({ error: 'The Free-tier daily token allowance has been reached. Try again after the UTC reset or upgrade to VIP.', code: 'free_daily_limit_reached', quota: result.quota }, 429);
      if (!result.token || !result.quota) return response({ error: 'Token registration returned an invalid response.', code: 'token_save_failed' }, 503);
      return response({ token: result.token, quota: result.quota, alreadyAdded: result.alreadyAdded === true });
    }

    if (action === 'remove') {
      const address = normalizeAddress(body.address);
      if (!address || BUILTIN_TOKENS.has(address)) return response({ error: 'Invalid custom-token address.', code: 'invalid_address' }, 400);
      const { error } = await admin.from('user_wallet_custom_tokens').delete().eq('user_id', player.id).eq('chain_id', CHAIN_ID).eq('token_address', address);
      if (error) return response({ error: 'Custom token could not be removed.', code: 'token_remove_failed' }, 503);
      const { error: cacheDeleteError } = await admin.from('wallet_onchain_balance_cache').delete().eq('user_id', player.id).eq('token_address', address);
      if (cacheDeleteError) console.error('Removed token balance cache cleanup failed', cacheDeleteError.message);
      return response({ removed: true });
    }

    const walletAddress = normalizeAddress(body.walletAddress);
    const requested = Array.isArray(body.tokenAddresses) ? body.tokenAddresses : [];
    if (!walletAddress || requested.length > 25 || requested.some(value => !normalizeAddress(value))) return response({ error: 'Wallet address or token list is invalid.', code: 'invalid_balance_request' }, 400);
    const normalizedTokens = [...new Set(requested.map(value => normalizeAddress(value) as string))];
    const { data: customRows, error: customError } = await admin.from('user_wallet_custom_tokens').select('token_address,token_name,token_symbol,token_decimals').eq('user_id', player.id).eq('chain_id', CHAIN_ID);
    if (customError) return response({ error: 'Saved custom tokens could not be checked.', code: 'token_list_failed' }, 503);
    const permitted = new Set([...BUILTIN_TOKENS, ...(customRows ?? []).map(row => String(row.token_address).toLowerCase())]);
    if (normalizedTokens.some(address => !permitted.has(address))) return response({ error: 'Add a custom token before refreshing its balance.', code: 'token_not_registered' }, 403);
    const customAddressSet = new Set((customRows ?? []).map(row => String(row.token_address).toLowerCase()));
    const customMetadata = new Map((customRows ?? []).map(row => [String(row.token_address).toLowerCase(), row]));
    const requiredKeys = ['native', ...normalizedTokens];
    const { data: cachedRows, error: cachedError } = await admin.from('wallet_onchain_balance_cache').select('*').eq('user_id', player.id).eq('wallet_address', walletAddress).in('token_address', requiredKeys);
    if (cachedError) return response({ error: 'Wallet balance cache could not be checked.', code: 'balance_cache_unavailable' }, 503);
    const cached = new Map((cachedRows ?? []).map(row => [String(row.token_address).toLowerCase(), row]));
    const now = Date.now();
    const allCached = requiredKeys.every(key => cached.has(key));
    const maxCacheAge = allCached ? Math.max(...requiredKeys.map(key => now - new Date(cached.get(key).fetched_at).getTime())) : Number.POSITIVE_INFINITY;
    const makeCachedResult = (stale: boolean) => {
      const native = cached.get('native');
      return {
        chainId: CHAIN_ID, nativeBalanceWei: String(native?.raw_balance ?? '0'),
        tokens: normalizedTokens.map(address => {
          const row = cached.get(address);
          return { address, name: row?.token_name ?? 'Token unavailable', symbol: row?.token_symbol ?? '—', decimals: Number(row?.token_decimals ?? 18), rawBalance: String(row?.raw_balance ?? '0'), isCustom: customAddressSet.has(address) };
        }),
        blockNumber: Math.min(...requiredKeys.map(key => Number(cached.get(key)?.block_number ?? 0))),
        fetchedAt: requiredKeys.map(key => String(cached.get(key)?.fetched_at ?? '')).sort().slice(-1)[0] ?? new Date().toISOString(),
        isStale: stale, cacheSource: stale ? 'stale-cache' : 'server-cache',
      };
    };
    if (allCached && maxCacheAge <= 15_000) return response(makeCachedResult(false));

    const rate = await admin.rpc('consume_wallet_market_rate_limit', { p_user_id: player.id, p_event_type: 'balances' });
    if (rate.error || !rate.data || typeof rate.data !== 'object') return response({ error: 'Wallet balance rate limit could not be checked.', code: 'balance_rate_limit_unavailable' }, 503);
    const rateResult = rate.data as { allowed?: boolean; retryAfterSeconds?: number };
    if (rateResult.allowed !== true) {
      if (allCached && maxCacheAge <= 5 * 60_000) return response(makeCachedResult(true));
      const retry = Math.max(1, Math.min(86_400, Number(rateResult.retryAfterSeconds) || 60));
      return response({ error: 'Wallet balance refresh limit reached. Please wait before refreshing again.', code: 'balance_rate_limited', retryAfterSeconds: retry }, 429);
    }

    const rpcUrl = getRpcUrl();
    if (!rpcUrl) {
      if (allCached && maxCacheAge <= 5 * 60_000) return response(makeCachedResult(true));
      return response({ error: 'BSC wallet reads are temporarily unavailable.', code: 'bsc_rpc_unconfigured' }, 503);
    }

    try {
      const [nativeBalanceHex, blockHex] = await Promise.all([
        rpc(rpcUrl, 'eth_getBalance', [walletAddress, 'latest']),
        rpc(rpcUrl, 'eth_blockNumber', []),
      ]);
      const blockNumber = Number(BigInt(blockHex));
      const fetchedAt = new Date().toISOString();
      const nativeBalanceWei = BigInt(nativeBalanceHex).toString();
      const tokenResults = await Promise.all(normalizedTokens.map(async address => {
        const cachedRow = cached.get(address);
        const savedMetadata = customMetadata.get(address) as { token_name?: string; token_symbol?: string; token_decimals?: number } | undefined;
        let metadata: { name: string; symbol: string; decimals: number };
        if (cachedRow?.token_name && cachedRow?.token_symbol && Number.isInteger(Number(cachedRow.token_decimals))) {
          metadata = { name: cachedRow.token_name, symbol: cachedRow.token_symbol, decimals: Number(cachedRow.token_decimals) };
        } else if (savedMetadata?.token_name && savedMetadata?.token_symbol && Number.isInteger(Number(savedMetadata.token_decimals))) {
          metadata = { name: savedMetadata.token_name, symbol: savedMetadata.token_symbol, decimals: Number(savedMetadata.token_decimals) };
        } else {
          metadata = await readTokenMetadata(rpcUrl, address);
        }
        const callData = `${ABI.balanceOf}${walletAddress.slice(2).toLowerCase().padStart(64, '0')}`;
        try {
          const rawBalanceHex = await rpc(rpcUrl, 'eth_call', [{ to: address, data: callData }, 'latest']);
          return { address, ...metadata, rawBalance: BigInt(rawBalanceHex).toString(), isCustom: customAddressSet.has(address), staleFallback: false };
        } catch (error) {
          if (cachedRow && Date.now() - new Date(cachedRow.fetched_at).getTime() <= 5 * 60_000) {
            return { address, name: metadata.name, symbol: metadata.symbol, decimals: metadata.decimals, rawBalance: String(cachedRow.raw_balance), isCustom: customAddressSet.has(address), staleFallback: true };
          }
          return { address, name: metadata.name, symbol: metadata.symbol, decimals: metadata.decimals, rawBalance: '0', isCustom: customAddressSet.has(address), error: error instanceof Error ? error.message.slice(0, 160) : 'Token balance could not be read.', staleFallback: false };
        }
      }));
      const rowsToSave = [
        { user_id: player.id, wallet_address: walletAddress, token_address: 'native', token_name: 'BNB', token_symbol: 'BNB', token_decimals: 18, raw_balance: nativeBalanceWei, block_number: blockNumber, fetched_at: fetchedAt },
        ...tokenResults.filter(token => !token.error && !token.staleFallback).map(token => ({ user_id: player.id, wallet_address: walletAddress, token_address: token.address, token_name: token.name, token_symbol: token.symbol, token_decimals: token.decimals, raw_balance: token.rawBalance, block_number: blockNumber, fetched_at: fetchedAt })),
      ];
      const { error: saveError } = await admin.from('wallet_onchain_balance_cache').upsert(rowsToSave, { onConflict: 'user_id,wallet_address,token_address' });
      if (saveError) console.error('Wallet balance cache write failed', saveError.message);
      return response({ chainId: CHAIN_ID, nativeBalanceWei, tokens: tokenResults.map(({ staleFallback: _staleFallback, ...token }) => token), blockNumber, fetchedAt, isStale: tokenResults.some(token => token.staleFallback), cacheSource: tokenResults.some(token => token.staleFallback) ? 'mixed' : 'network' });
    } catch (error) {
      console.error('BSC balance refresh failed', error);
      if (allCached && maxCacheAge <= 5 * 60_000) return response(makeCachedResult(true));
      return response({ error: 'BSC balance refresh failed. Please retry after the provider recovers.', code: 'balance_rpc_failed' }, 503);
    }

  } catch (error) {
    console.error('Wallet service request failed', error);
    return response({ error: 'Wallet service is temporarily unavailable. Please try again.', code: 'wallet_service_error' }, 503);
  }
});
