import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from '@lib/supabase/supabaseClient';

interface AdRewardErrorBody {
  error?: string;
  code?: string;
}

export interface RewardSessionStart {
  trackingId: string;
  requestVar: string;
  rewardAmount: number;
  rewardCurrency: string;
  expiresAt: string;
}

export interface RewardSessionStatus {
  status: 'pending' | 'granted' | 'non_valued' | 'expired';
  rewardAmount: number;
  rewardCurrency: string;
}

export interface AutomaticAdStatus {
  nextEligibleAt: string;
  remainingMs: number;
}

export interface AutomaticAdClaim {
  granted: boolean;
  nextEligibleAt: string;
}

async function invokeAdFunction<T>(
  functionName: string,
  body: Record<string, string>,
  validate?: (value: unknown) => value is T,
): Promise<T> {
  const { data, error } = await supabase.functions.invoke<T>(functionName, { body });
  if (!error) {
    if (validate && !validate(data)) {
      throw new Error('The ad slot could not be confirmed. Please try again later.');
    }
    return data as T;
  }

  let message = error.message;
  if (error instanceof FunctionsHttpError) {
    try {
      const parsed = (await error.context.json()) as AdRewardErrorBody;
      if (parsed?.error) message = parsed.error;
    } catch {
      // Preserve the Supabase client error when the response is not JSON.
    }
  }
  throw new Error(message);
}

function hasEligibleTimestamp(value: unknown): value is Record<string, unknown> & { nextEligibleAt: string } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const nextEligibleAt = (value as Record<string, unknown>).nextEligibleAt;
  return typeof nextEligibleAt === 'string' && nextEligibleAt.trim() !== ''
    && Number.isFinite(Date.parse(nextEligibleAt));
}

function isAutomaticAdStatus(value: unknown): value is AutomaticAdStatus {
  return hasEligibleTimestamp(value) && typeof value.remainingMs === 'number'
    && Number.isFinite(value.remainingMs) && value.remainingMs >= 0;
}

function isAutomaticAdClaim(value: unknown): value is AutomaticAdClaim {
  return hasEligibleTimestamp(value) && typeof value.granted === 'boolean';
}

function hasReward(value: unknown): value is { rewardAmount: number; rewardCurrency: string } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const reward = value as Record<string, unknown>;
  return typeof reward.rewardAmount === 'number' && Number.isFinite(reward.rewardAmount) && reward.rewardAmount >= 0
    && ['points', 'tokens', 'usdt'].includes(String(reward.rewardCurrency));
}
function isRewardSessionStart(value: unknown): value is RewardSessionStart {
  if (!hasReward(value)) return false;
  const session = value as unknown as Record<string, unknown>;
  return typeof session.trackingId === 'string' && session.trackingId.length > 0 && session.trackingId.length <= 256
    && typeof session.requestVar === 'string' && session.requestVar.length > 0 && session.requestVar.length <= 256
    && typeof session.expiresAt === 'string' && Number.isFinite(Date.parse(session.expiresAt));
}
function isRewardSessionStatus(value: unknown): value is RewardSessionStatus {
  return hasReward(value) && ['pending', 'granted', 'non_valued', 'expired'].includes(String((value as unknown as Record<string, unknown>).status));
}

/** Creates a server-tracked ID before the opt-in Rewarded Interstitial opens. */
export async function startAdRewardSession(): Promise<RewardSessionStart> {
  return invokeAdFunction<RewardSessionStart>('ad-reward-session', { action: 'start' }, isRewardSessionStart);
}

/** Reads the server state after Monetag has processed the provider callback. */
export async function getAdRewardSession(trackingId: string): Promise<RewardSessionStatus> {
  return invokeAdFunction<RewardSessionStatus>('ad-reward-session', { action: 'status', trackingId }, isRewardSessionStatus);
}

/** Arms or reads the server-side 40-minute account cooldown on shell entry. */
export async function getAutomaticAdStatus(): Promise<AutomaticAdStatus> {
  // Automatic-ad state is a server-owned account cooldown. Do not create a
  // plausible local timer when there is no authenticated session: callers must
  // surface the actual authorization/network error instead.
  return invokeAdFunction<AutomaticAdStatus>('automatic-interstitial', { action: 'status' }, isAutomaticAdStatus);
}

/** Atomically consumes an eligible automatic-ad slot before an ad can be requested. */
export async function claimAutomaticAdSlot(): Promise<AutomaticAdClaim> {
  // The Edge Function resolves the caller and atomically decides eligibility.
  return invokeAdFunction<AutomaticAdClaim>('automatic-interstitial', { action: 'claim' }, isAutomaticAdClaim);
}
