import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from '@lib/supabase/supabaseClient';
import type { RecoveryAdSession, StreakRecoverySnapshot } from './streakRecoveryFlow';

const statuses = ['pending', 'completed', 'cancelled', 'failed', 'expired'] as const;
const adStatuses = ['pending', 'verified', 'consumed', 'failed', 'expired'] as const;
const integer = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) >= 0;
const date = (value: unknown): value is string => typeof value === 'string' && Number.isFinite(Date.parse(value));
const nullableDate = (value: unknown): value is string | null => value === null || date(value);

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid recovery response');
  return value as Record<string, unknown>;
}

/** Strictly project the server contract; missing optional metadata is NOT a local counter. */
export function parseStreakRecoverySnapshot(data: unknown): StreakRecoverySnapshot {
  const value = record(data);
  const status = value.status;
  if (!(status === null || (typeof status === 'string' && statuses.some(item => item === status)))
    || !(value.attemptId === null || typeof value.attemptId === 'string')
    || typeof value.available !== 'boolean' || typeof value.eligible !== 'boolean'
    || !integer(value.verifiedAds) || value.verifiedAds > 3 || value.requiredAds !== 3
    || !integer(value.monthlyUsed) || value.monthlyUsed > 4 || value.monthlyLimit !== 4
    || !nullableDate(value.expiresAt)
    || !(value.restoredStreakCount === null || (integer(value.restoredStreakCount) && value.restoredStreakCount > 0))) {
    throw new Error('Recovery status could not be verified');
  }
  if ((status !== null && !value.attemptId) || (status === 'completed' && (value.verifiedAds !== 3 || !value.restoredStreakCount))) {
    throw new Error('Incomplete recovery status');
  }
  const remaining = integer(value.monthlyRemaining) && value.monthlyRemaining <= 4 ? value.monthlyRemaining : null;
  if (remaining !== null && remaining + value.monthlyUsed !== value.monthlyLimit) throw new Error('Inconsistent recovery quota');
  return {
    attemptId: value.attemptId as string | null,
    status: status as StreakRecoverySnapshot['status'],
    available: value.available,
    eligible: value.eligible,
    reason: typeof value.reason === 'string' ? value.reason : null,
    verifiedAds: value.verifiedAds,
    requiredAds: value.requiredAds,
    usedThisMonth: value.monthlyUsed,
    remainingThisMonth: remaining,
    monthlyLimit: value.monthlyLimit,
    month: typeof value.month === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value.month) ? value.month : null,
    monthlyResetsAt: date(value.monthlyResetsAt) ? value.monthlyResetsAt : null,
    expiresAt: value.expiresAt,
    restored: status === 'completed',
    restoredStreak: status === 'completed' ? value.restoredStreakCount as number : null,
    pendingAd: typeof value.pendingAd === 'boolean' ? value.pendingAd : null,
    adStatus: typeof value.adStatus === 'string' && adStatuses.some(item => item === value.adStatus)
      ? value.adStatus as StreakRecoverySnapshot['adStatus'] : null,
  };
}

export function parseRecoveryAdSession(data: unknown): RecoveryAdSession {
  const value = record(data);
  const snapshot = parseStreakRecoverySnapshot(value);
  const ad = record(value.ad);
  if (!snapshot.available || !snapshot.eligible || snapshot.status !== 'pending'
    || snapshot.pendingAd !== true || snapshot.adStatus !== 'pending'
    || snapshot.verifiedAds >= snapshot.requiredAds || snapshot.usedThisMonth >= snapshot.monthlyLimit
    || typeof ad.trackingId !== 'string' || !ad.trackingId
    || typeof ad.requestVar !== 'string' || !ad.requestVar || !date(ad.expiresAt)) {
    throw new Error('No verified recovery ad session is available');
  }
  return { trackingId: ad.trackingId, requestVar: ad.requestVar };
}

async function invoke(body: Record<string, string>): Promise<unknown> {
  const { data, error } = await supabase.functions.invoke<unknown>('streak-recovery', { body });
  if (!error) return data;
  let message = 'Recovery is unavailable. Retry status before continuing.';
  if (error instanceof FunctionsHttpError) {
    try {
      const response = record(await error.context.json());
      if (response.code === 'provider_verification_unavailable') message = 'Server-side ad verification is not configured. No recovery ads can be started.';
    } catch { /* Do not expose arbitrary provider or database details. */ }
  }
  throw new Error(message);
}

export async function getStreakRecovery(): Promise<StreakRecoverySnapshot> {
  return parseStreakRecoverySnapshot(await invoke({ action: 'status' }));
}

export async function startStreakRecovery(): Promise<StreakRecoverySnapshot> {
  return parseStreakRecoverySnapshot(await invoke({ action: 'start', requestId: crypto.randomUUID() }));
}

export async function startStreakRecoveryAd(attemptId: string): Promise<RecoveryAdSession> {
  return parseRecoveryAdSession(await invoke({ action: 'start_ad', attemptId, requestId: crypto.randomUUID() }));
}

export async function completeStreakRecovery(attemptId: string): Promise<StreakRecoverySnapshot> {
  return parseStreakRecoverySnapshot(await invoke({ action: 'complete', attemptId }));
}

export async function cancelStreakRecovery(attemptId: string): Promise<StreakRecoverySnapshot> {
  return parseStreakRecoverySnapshot(await invoke({ action: 'cancel', attemptId }));
}
