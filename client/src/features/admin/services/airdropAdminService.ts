import { callAdminFunction } from './adminFunctionClient';

export interface AirdropSeason {
  id: string;
  name: string;
  status: string;
  startsAt: string;
  endsAt: string | null;
  airdropFinalizedAt: string | null;
}

export interface AirdropTopEarner {
  userId: string;
  points: number;
}

export interface AirdropSummary {
  season: AirdropSeason | null;
  totalPoints: number;
  userCount: number;
  topEarners: AirdropTopEarner[];
  isSwapUnlocked: boolean;
}

export interface AirdropFinalizeResult {
  usersCredited: number;
  totalPointsCredited: number;
}

interface AirdropSeasonRow {
  id: string;
  name: string;
  status: string;
  starts_at: string;
  ends_at: string | null;
  airdrop_finalized_at: string | null;
}

interface AirdropSummaryResponse {
  season: AirdropSeasonRow | null;
  totalPoints: number | string;
  userCount: number | string;
  topEarners: Array<{ user_id: string; points: number | string }> | null;
  conversionConfig: { is_unlocked: boolean } | null;
}

function toFiniteNumber(value: unknown): number {
  if ((typeof value !== 'number' && typeof value !== 'string') || (typeof value === 'string' && !value.trim())) {
    throw new Error('Airdrop response contains an unconfirmed numeric result. Reload season status before retrying.');
  }
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) throw new Error('Airdrop response contains invalid totals.');
  return parsed;
}

/**
 * Server-owned airdrop metrics. No fallback or sample figures are invented here:
 * transport, permission, and configuration failures surface to the admin UI.
 */
export async function getAirdropSummary(sessionToken: string): Promise<AirdropSummary> {
  const data = await callAdminFunction<AirdropSummaryResponse>('admin-airdrop', {
    sessionToken,
    mode: 'summary',
  });
  const season = data.season;
  if (!('season' in data) || (season !== null && (!season || typeof season.id !== 'string')) ||
      !Array.isArray(data.topEarners) || !('conversionConfig' in data) ||
      (data.conversionConfig !== null && typeof data.conversionConfig?.is_unlocked !== 'boolean')) {
    throw new Error('Airdrop summary response is incomplete.');
  }
  const userCount = toFiniteNumber(data.userCount);
  if (!Number.isSafeInteger(userCount)) throw new Error('Airdrop participant count is invalid.');
  return {
    season: season
      ? {
          id: season.id,
          name: season.name,
          status: season.status,
          startsAt: season.starts_at,
          endsAt: season.ends_at,
          airdropFinalizedAt: season.airdrop_finalized_at,
        }
      : null,
    totalPoints: toFiniteNumber(data.totalPoints),
    userCount,
    topEarners: data.topEarners.map((earner) => {
      if (!earner || typeof earner.user_id !== 'string') throw new Error('Airdrop earner identity is invalid.');
      return { userId: earner.user_id, points: toFiniteNumber(earner.points) };
    }),
    isSwapUnlocked: data.conversionConfig?.is_unlocked === true,
  };
}

/** Finalization remains a server-side, permission-checked financial operation. */
export async function finalizeSeasonAirdrop(
  sessionToken: string,
  seasonId: string,
): Promise<AirdropFinalizeResult> {
  const data = await callAdminFunction<{
    result: { users_credited: number | string; total_points_credited: number | string } | null;
  }>('admin-airdrop', { sessionToken, mode: 'finalize', seasonId });
  if (!data.result) throw new Error('Airdrop finalization was not confirmed. Reload season status before retrying.');
  const usersCredited = toFiniteNumber(data.result.users_credited);
  if (!Number.isSafeInteger(usersCredited)) throw new Error('Airdrop credited-user count is invalid.');
  return {
    usersCredited,
    totalPointsCredited: toFiniteNumber(data.result.total_points_credited),
  };
}
