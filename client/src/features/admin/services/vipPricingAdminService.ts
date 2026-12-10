import { callAdminFunction } from './adminFunctionClient';
export interface AdminVipTier {
  id: string | null;
  code: string;
  name: string;
  sortOrder: number;
  priceUsdt: number | null;
  durationDays: number | null;
  miningMultiplier: number | null;
  xpMultiplier: number | null;
  isActive: boolean;
}

function mapRow(value: unknown): AdminVipTier {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid VIP tier response.');
  const row = value as Record<string, unknown>;
  if (typeof row.id !== 'string' || typeof row.code !== 'string' || typeof row.name !== 'string' || typeof row.is_active !== 'boolean') {
    throw new Error('Invalid VIP tier response.');
  }
  const numberOrNull = (value: unknown): number | null => {
    if (value === null || value === undefined) return null;
    if ((typeof value !== 'number' && typeof value !== 'string') || value === '') throw new Error('Invalid VIP tier response.');
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) throw new Error('Invalid VIP tier response.');
    return parsed;
  };
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    sortOrder: numberOrNull(row.sort_order) ?? 0,
    priceUsdt: numberOrNull(row.price_usdt),
    durationDays: numberOrNull(row.duration_days),
    miningMultiplier: numberOrNull(row.mining_multiplier),
    xpMultiplier: numberOrNull(row.xp_multiplier),
    isActive: row.is_active,
  };
}

async function callFunction(body: Record<string, unknown>): Promise<AdminVipTier[]> {
  const data = await callAdminFunction<{ tiers?: unknown }>('admin-vip-tiers', body);
  if (!Array.isArray(data.tiers)) throw new Error('Invalid VIP tiers response.');
  return data.tiers.map(mapRow);
}

export async function listVipTiers(sessionToken: string): Promise<AdminVipTier[]> {
  return callFunction({ sessionToken, mode: 'list' });
}

export async function saveVipTiers(sessionToken: string, tiers: AdminVipTier[]): Promise<AdminVipTier[]> {
  const saved = await callFunction({
    sessionToken,
    mode: 'upsert',
    tiers: tiers.map((t) => ({
      code: t.code,
      name: t.name,
      sortOrder: t.sortOrder,
      priceUsdt: t.priceUsdt,
      durationDays: t.durationDays,
      miningMultiplier: t.miningMultiplier,
      xpMultiplier: t.xpMultiplier,
      isActive: t.isActive,
    })),
  });
  if (saved.length === 0) throw new Error('VIP tiers were not confirmed by the server. Reload before retrying.');
  return saved;
}
