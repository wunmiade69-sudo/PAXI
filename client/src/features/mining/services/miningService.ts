import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from '@lib/supabase/supabaseClient';
import type { MiningSession, MiningTier } from '../types/mining.types';

interface MiningSessionRow {
  id: string;
  user_id: string;
  mining_config_id: string;
  tier_code_snapshot: string;
  rate_snapshot: string;
  currency_snapshot: 'points' | 'tokens' | 'usdt';
  started_at: string;
  ends_at: string;
  claimed_at: string | null;
  tokens_earned: string | null;
  status: MiningSession['status'];
}

function mapSessionRow(row: MiningSessionRow): MiningSession {
  return {
    id: row.id,
    userId: row.user_id,
    miningConfigId: row.mining_config_id,
    tierCodeSnapshot: row.tier_code_snapshot,
    rateSnapshot: row.rate_snapshot,
    currencySnapshot: row.currency_snapshot,
    startedAt: row.started_at,
    endsAt: row.ends_at,
    claimedAt: row.claimed_at,
    tokensEarned: row.tokens_earned,
    status: row.status,
  };
}

/**
 * Calculate the live amount earned from a mining session using the same
 * rate-per-hour and session cap enforced by the claim RPC. The client uses
 * this only for display; the server remains authoritative when claiming.
 */
export function getAccruedMiningAmount(
  session: Pick<MiningSession, 'rateSnapshot' | 'startedAt' | 'endsAt'>,
  now = Date.now(),
): number {
  const ratePerHour = Number(session.rateSnapshot);
  const startedAt = new Date(session.startedAt).getTime();
  const endsAt = new Date(session.endsAt).getTime();

  if (!Number.isFinite(ratePerHour) || ratePerHour <= 0 || !Number.isFinite(startedAt) || !Number.isFinite(endsAt)) {
    return 0;
  }

  const elapsedMilliseconds = Math.max(0, Math.min(now, endsAt) - startedAt);
  return Number((ratePerHour * elapsedMilliseconds / 3_600_000).toFixed(8));
}

const SESSION_COLUMNS =
  'id, user_id, mining_config_id, tier_code_snapshot, rate_snapshot::text, currency_snapshot, started_at, ends_at, claimed_at, tokens_earned::text, status';

/** The signed-in user's current in-progress mining session, or null if none. */
export async function getActiveMiningSession(): Promise<MiningSession | null> {
  const { data, error } = await supabase
    .from('mining_sessions')
    .select(SESSION_COLUMNS)
    .eq('status', 'active')
    .order('started_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) throw new Error(error.message);
  return data ? mapSessionRow(data as MiningSessionRow) : null;
}

/** Past (non-active) mining sessions, most recent first. */
export async function getMiningHistory(limit = 20): Promise<MiningSession[]> {
  const { data, error } = await supabase
    .from('mining_sessions')
    .select(SESSION_COLUMNS)
    .neq('status', 'active')
    .order('started_at', { ascending: false })
    .limit(limit);

  if (error) throw new Error(error.message);
  return ((data ?? []) as MiningSessionRow[]).map(mapSessionRow);
}

export interface MiningStatistics {
  totalSessions: number;
  claimedSessions: number;
  totalHours: number;
  totalPoints: number;
  totalTokens: number;
  totalUsdt: number;
  activeAmount: number;
  activeCurrency: MiningSession['currencySnapshot'] | null;
  activeRatePerHour: number;
}

/**
 * Loads recorded mining totals plus the current session's live accrual.
 * Historical amounts are read from the server-persisted session ledger;
 * the active amount is display-only and remains server-authoritative on claim.
 */
export async function getMiningStatistics(): Promise<MiningStatistics> {
  const [history, activeSession] = await Promise.all([
    getMiningHistory(1000),
    getActiveMiningSession(),
  ]);

  let totalHours = 0;
  let totalPoints = 0;
  let totalTokens = 0;
  let totalUsdt = 0;
  let claimedSessions = 0;

  for (const session of history) {
    const amount = Number(session.tokensEarned) || 0;
    const startedAt = new Date(session.startedAt).getTime();
    const finishedAt = new Date(session.claimedAt ?? session.endsAt).getTime();
    if (Number.isFinite(startedAt) && Number.isFinite(finishedAt)) {
      totalHours += Math.max(0, finishedAt - startedAt) / 3_600_000;
    }
    if (session.claimedAt || session.status === 'claimed') claimedSessions += 1;
    if (session.currencySnapshot === 'points') totalPoints += amount;
    if (session.currencySnapshot === 'tokens') totalTokens += amount;
    if (session.currencySnapshot === 'usdt') totalUsdt += amount;
  }

  return {
    totalSessions: history.length + (activeSession ? 1 : 0),
    claimedSessions,
    totalHours,
    totalPoints,
    totalTokens,
    totalUsdt,
    activeAmount: activeSession ? getAccruedMiningAmount(activeSession) : 0,
    activeCurrency: activeSession?.currencySnapshot ?? null,
    activeRatePerHour: activeSession ? Number(activeSession.rateSnapshot) || 0 : 0,
  };
}

interface MiningConfigRow {
  id: string;
  tier_code: string;
  vip_tier_id: string | null;
  base_rate_per_hour: string;
  reward_currency: 'points' | 'tokens' | 'usdt';
  session_duration_minutes: number;
  cooldown_minutes: number;
  max_daily_sessions: number | null;
}

/** All active mining tiers (Free + any VIP tiers), for display purposes. */
export async function getAvailableMiningTiers(): Promise<MiningTier[]> {
  const { data, error } = await supabase
    .from('mining_config')
    .select(
      'id, tier_code, vip_tier_id, base_rate_per_hour::text, reward_currency, session_duration_minutes, cooldown_minutes, max_daily_sessions',
    )
    .eq('is_active', true)
    .order('base_rate_per_hour', { ascending: true });

  if (error) throw new Error(error.message);

  return ((data ?? []) as MiningConfigRow[]).map((row) => ({
    id: row.id,
    tierCode: row.tier_code,
    baseRatePerHour: row.base_rate_per_hour,
    rewardCurrency: row.reward_currency,
    sessionDurationMinutes: row.session_duration_minutes,
    cooldownMinutes: row.cooldown_minutes,
    maxDailySessions: row.max_daily_sessions,
    isVip: row.vip_tier_id !== null,
  }));
}

interface MiningActionErrorBody {
  error: string;
  code: string;
}

async function invokeMiningAction<TBody extends Record<string, unknown>>(
  functionName: 'mining-start' | 'mining-claim',
  body: TBody,
): Promise<MiningSession> {
  const { data, error } = await supabase.functions.invoke<{ session: MiningSessionRow }>(
    functionName,
    { body },
  );

  if (error) {
    let message = error.message;
    if (error instanceof FunctionsHttpError) {
      try {
        const parsed = (await error.context.json()) as MiningActionErrorBody;
        if (parsed?.error) message = parsed.error;
      } catch {
        // Response wasn't JSON - fall back to the generic invoke error message.
      }
    }
    throw new Error(message);
  }

  if (!data?.session) {
    throw new Error('Mining action returned no session data.');
  }

  return mapSessionRow(data.session);
}

/** Starts a mining session for whichever tier the server determines applies. */
export async function startMiningSession(): Promise<MiningSession> {
  return invokeMiningAction('mining-start', { idempotencyKey: crypto.randomUUID() });
}

/** Claims a finished mining session's reward. */
export async function claimMiningSession(sessionId: string): Promise<MiningSession> {
  return invokeMiningAction('mining-claim', {
    sessionId,
    idempotencyKey: crypto.randomUUID(),
  });
}
