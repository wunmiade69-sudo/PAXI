import { callAdminFunction } from './adminFunctionClient';
export interface AdminMiningConfig {
  id: string | null;
  tierCode: string;
  vipTierId: string | null;
  vipTierName: string | null;
  baseRatePerHour: number;
  rewardCurrency: 'points' | 'tokens' | 'usdt';
  sessionDurationMinutes: number;
  cooldownMinutes: number;
  maxDailySessions: number | null;
  isActive: boolean;
}

async function callFunction(body: Record<string, unknown>): Promise<any> {
  return callAdminFunction<any>('admin-mining-config', body);
}

function mapRow(row: any): AdminMiningConfig {
  return {
    id: row.id,
    tierCode: row.tier_code,
    vipTierId: row.vip_tier_id,
    vipTierName: row.vip_tiers?.name ?? null,
    baseRatePerHour: parseFloat(row.base_rate_per_hour),
    rewardCurrency: row.reward_currency,
    sessionDurationMinutes: row.session_duration_minutes,
    cooldownMinutes: row.cooldown_minutes,
    maxDailySessions: row.max_daily_sessions,
    isActive: row.is_active,
  };
}

export async function listMiningConfigs(sessionToken: string): Promise<AdminMiningConfig[]> {
  const data = await callFunction({ sessionToken, mode: 'list' });
  return (data.configs ?? []).map(mapRow);
}

export async function saveMiningConfigs(
  sessionToken: string,
  configs: AdminMiningConfig[],
): Promise<AdminMiningConfig[]> {
  const data = await callFunction({
    sessionToken,
    mode: 'upsert',
    configs: configs.map((c) => ({
      id: c.id ?? undefined,
      tierCode: c.tierCode,
      vipTierId: c.vipTierId,
      baseRatePerHour: c.baseRatePerHour,
      rewardCurrency: c.rewardCurrency,
      sessionDurationMinutes: c.sessionDurationMinutes,
      cooldownMinutes: c.cooldownMinutes,
      maxDailySessions: c.maxDailySessions,
      isActive: c.isActive,
    })),
  });
  return (data.configs ?? []).map(mapRow);
}
