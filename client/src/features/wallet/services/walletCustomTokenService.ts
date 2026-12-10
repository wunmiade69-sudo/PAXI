import { supabase } from '@lib/supabase/supabaseClient';
import type { OnchainBalances } from './onchainWalletService';

export interface WalletTokenQuota {
  tier: 'free' | 'vip';
  allowed: boolean;
  usedToday: number;
  perUserDailyLimit: number | null;
  remainingToday: number | null;
  globalUsedToday: number | null;
  globalDailyLimit: number | null;
  globalRemainingToday: number | null;
  resetsAt: string;
}

export interface CustomWalletToken {
  id: string;
  chainId: 56;
  address: string;
  name: string;
  symbol: string;
  decimals: number;
  addedAt: string;
}

export interface WalletMarketAsset {
  chainId: 56;
  address: string;
  name: string | null;
  symbol: string | null;
  decimals: number | null;
  logoUrl: string | null;
  logoSource: string | null;
  logoCheckedAt: string | null;
  priceUsd: string | null;
  priceChange24h: number | null;
  liquidityUsd: number | null;
  volume24hUsd: number | null;
  marketCapUsd: number | null;
  fdvUsd: number | null;
  pairAddress: string | null;
  dexId: string | null;
  priceStatus: 'available' | 'low_liquidity' | 'no_market_data' | 'unavailable';
  priceSource: string | null;
  priceUpdatedAt: string | null;
  priceStale: boolean;
  logoStale: boolean;
}

export interface WalletMarketDataResult {
  chainId: 56;
  assets: WalletMarketAsset[];
  fetchedAt: string;
  refreshErrors: string[];
  cacheSource?: 'network' | 'device-cache' | 'stale-cache';
}

type DeviceCache<T> = { savedAt: number; data: T };
const DEVICE_CACHE_PREFIX = 'paxi-miniapp-wallet-cache-v1:';

function readDeviceCache<T>(key: string): DeviceCache<T> | null {
  try {
    const raw = localStorage.getItem(DEVICE_CACHE_PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DeviceCache<T>;
    return Number.isFinite(parsed.savedAt) && parsed.data ? parsed : null;
  } catch { return null; }
}

function writeDeviceCache<T>(key: string, data: T): void {
  try { localStorage.setItem(DEVICE_CACHE_PREFIX + key, JSON.stringify({ savedAt: Date.now(), data } satisfies DeviceCache<T>)); }
  catch { /* Storage may be disabled or full; network data remains usable. */ }
}

async function invokeWalletApi<T>(body: Record<string, unknown>, functionName = 'wallet-custom-token'): Promise<T> {
  const { data, error } = await supabase.functions.invoke(functionName, { body });
  if (error) {
    let message = 'Wallet service is temporarily unavailable.';
    const context = (error as { context?: unknown }).context;
    if (context instanceof Response) {
      const responseBody = await context.clone().json().catch(() => null) as { error?: unknown; code?: unknown; retryAfterSeconds?: unknown } | null;
      if (responseBody?.code === 'transaction_rate_limited') {
        const seconds = Math.max(1, Number(responseBody.retryAfterSeconds) || 60);
        const wait = seconds >= 3600 ? `${Math.ceil(seconds / 3600)} hour(s)` : seconds >= 60 ? `${Math.ceil(seconds / 60)} minute(s)` : `${seconds} second(s)`;
        message = `Wallet send limit reached. Please try again in about ${wait}.`;
      } else if (typeof responseBody?.error === 'string') message = responseBody.error;
    } else if (typeof error.message === 'string' && error.message) {
      message = error.message;
    }
    throw new Error(message);
  }
  if (!data) throw new Error('Wallet service returned an empty response.');
  if (typeof data.error === 'string') throw new Error(data.error);
  return data as T;
}

export async function loadCustomWalletTokens(): Promise<{ tokens: CustomWalletToken[]; quota: WalletTokenQuota }> {
  const result = await invokeWalletApi<{ tokens: CustomWalletToken[]; quota: WalletTokenQuota }>({ action: 'list' });
  return { tokens: Array.isArray(result.tokens) ? result.tokens : [], quota: result.quota };
}

export async function addCustomWalletToken(address: string): Promise<{ token: CustomWalletToken; quota: WalletTokenQuota; alreadyAdded: boolean }> {
  return invokeWalletApi({ action: 'add', address });
}

export async function removeCustomWalletToken(address: string): Promise<void> {
  await invokeWalletApi({ action: 'remove', address });
}

export async function getOnchainBalances(address: string, tokenAddresses: string[]): Promise<OnchainBalances> {
  const unique = [...new Set(tokenAddresses.map(value => value.toLowerCase()))].sort();
  const cacheKey = `balances:${address.toLowerCase()}:${unique.join(',')}`;
  const cached = readDeviceCache<OnchainBalances>(cacheKey);
  const cacheAge = cached ? Date.now() - cached.savedAt : Number.POSITIVE_INFINITY;
  if (cached && cacheAge <= 15_000) return { ...cached.data, isStale: false, cacheSource: 'device-cache' };

  // The Edge Function caps each RPC batch at 25 token contracts.
  const batches: string[][] = [];
  for (let index = 0; index < unique.length; index += 25) batches.push(unique.slice(index, index + 25));
  if (batches.length === 0) batches.push([]);
  try {
    const results = await Promise.all(batches.map(tokenBatch =>
      invokeWalletApi<OnchainBalances>({ action: 'balances', walletAddress: address, tokenAddresses: tokenBatch })
    ));
    const first = results[0];
    const merged: OnchainBalances = {
      ...first,
      tokens: results.flatMap(result => result.tokens),
      blockNumber: Math.min(...results.map(result => result.blockNumber)),
      fetchedAt: results.reduce((latest, result) => result.fetchedAt > latest ? result.fetchedAt : latest, first.fetchedAt),
      isStale: false, cacheSource: 'network',
    };
    writeDeviceCache(cacheKey, merged);
    return merged;
  } catch (error) {
    if (cached && cacheAge <= 5 * 60_000) return { ...cached.data, isStale: true, cacheSource: 'stale-cache' };
    throw error;
  }
}

export async function getWalletMarketData(tokenAddresses: string[]): Promise<WalletMarketDataResult> {
  const unique = [...new Set(tokenAddresses.map(value => value.toLowerCase()))].sort();
  const cacheKey = `market:${unique.join(',')}`;
  const cached = readDeviceCache<WalletMarketDataResult>(cacheKey);
  const cacheAge = cached ? Date.now() - cached.savedAt : Number.POSITIVE_INFINITY;
  if (cached && cacheAge <= 45_000) return { ...cached.data, cacheSource: 'device-cache' };

  try {
    const batches: string[][] = [];
    for (let index = 0; index < unique.length; index += 30) batches.push(unique.slice(index, index + 30));
    const results = await Promise.all(batches.map(batch => invokeWalletApi<WalletMarketDataResult>(
      { action: 'get', tokenAddresses: batch }, 'wallet-market-data'
    )));
    const combined: WalletMarketDataResult = {
      chainId: 56,
      assets: results.flatMap(result => Array.isArray(result.assets) ? result.assets : []),
      fetchedAt: results.reduce((latest, result) => result.fetchedAt > latest ? result.fetchedAt : latest, results[0]?.fetchedAt ?? new Date().toISOString()),
      refreshErrors: [...new Set(results.flatMap(result => Array.isArray(result.refreshErrors) ? result.refreshErrors : []))],
      cacheSource: 'network',
    };
    writeDeviceCache(cacheKey, combined);
    return combined;
  } catch (error) {
    if (cached && cacheAge <= 30 * 60_000) return { ...cached.data, cacheSource: 'stale-cache', refreshErrors: [error instanceof Error ? error.message : 'Using previously cached market data.'] };
    throw error;
  }
}


export interface WalletTransactionRecord {
  wallet_address: string;
  from_address?: string;
  transaction_hash: string;
  recipient_address: string;
  asset_type: 'native' | 'token';
  asset_contract: string | null;
  amount_base_units: string;
  created_at: string;
  direction?: 'sent' | 'received';
  symbol?: string;
  decimals?: number;
  receipt_status?: 'submitted' | 'pending' | 'confirmed' | 'failed' | 'not_found';
  block_number?: string | null;
  event_index?: string | null;
}

export interface WalletTransactionHistoryResult {
  transactions: WalletTransactionRecord[];
  incomingActivityAvailable: boolean;
  explorerError?: string | null;
}

export interface WalletTransactionReceipt {
  transactionHash: string;
  status: 'pending' | 'confirmed' | 'failed' | 'not_found';
  fromAddress: string;
  toAddress: string;
  blockNumber: number | null;
  confirmations: number;
  gasUsed: string | null;
  effectiveGasPriceWei: string | null;
  actualFeeWei: string | null;
  timestamp: string | null;
  explorerUrl: string;
  checkedAt: string;
}

export async function broadcastWalletTransaction(signedTransaction: string): Promise<{ transactionHash: string; explorerUrl: string; status: 'submitted' }> {
  return invokeWalletApi({ action: 'broadcast', signedTransaction }, 'wallet-broadcast');
}

export async function loadWalletTransactionHistory(walletAddress: string): Promise<WalletTransactionHistoryResult> {
  const cacheKey = `history:${walletAddress.toLowerCase()}`;
  const cached = readDeviceCache<WalletTransactionHistoryResult>(cacheKey);
  if (cached && Date.now() - cached.savedAt <= 30_000) return cached.data;
  try {
    const result = await invokeWalletApi<WalletTransactionHistoryResult>({ action: 'history', walletAddress }, 'wallet-broadcast');
    const clean = { transactions: Array.isArray(result.transactions) ? result.transactions : [], incomingActivityAvailable: result.incomingActivityAvailable === true, explorerError: result.explorerError ?? null };
    writeDeviceCache(cacheKey, clean);
    return clean;
  } catch (error) {
    if (cached && Date.now() - cached.savedAt <= 5 * 60_000) return { ...cached.data, explorerError: 'Showing recently cached activity. Live refresh is temporarily limited.' };
    throw error;
  }
}

export async function loadWalletTransactionReceipt(transactionHash: string): Promise<WalletTransactionReceipt> {
  const cacheKey = `receipt:${transactionHash.toLowerCase()}`;
  const cached = readDeviceCache<WalletTransactionReceipt>(cacheKey);
  const ttl = cached?.data.status === 'confirmed' || cached?.data.status === 'failed' ? 10 * 60_000 : 10_000;
  if (cached && Date.now() - cached.savedAt <= ttl) return cached.data;
  try {
    const result = await invokeWalletApi<WalletTransactionReceipt>({ action: 'receipt', transactionHash }, 'wallet-broadcast');
    writeDeviceCache(cacheKey, result);
    return result;
  } catch (error) {
    if (cached && Date.now() - cached.savedAt <= 30 * 60_000) return cached.data;
    throw error;
  }
}
