import { callAdminFunction } from './adminFunctionClient';
export type BoosterEffectType = 'mining_rate' | 'xp_rate' | 'spin_luck' | 'lucky_draw_ticket' | 'reward_rate';

export interface AdminBooster {
  id: string | null;
  code: string;
  name: string;
  description: string;
  imageUrl: string;
  effectType: BoosterEffectType;
  effectValue: number;
  durationMinutes: number | null;
  priceAmount: number;
  priceCurrency: 'points' | 'tokens' | 'usdt';
  isActive: boolean;
  isFeatured: boolean;
  promoStartsAt: string | null;
  promoEndsAt: string | null;
  sortOrder: number;
}

async function callFunction(body: Record<string, unknown>): Promise<any> {
  return callAdminFunction<any>('admin-boosters', body);
}

function mapRow(row: any): AdminBooster {
  return {
    id: row.id ?? null,
    code: row.code,
    name: row.name,
    description: row.description ?? '',
    imageUrl: row.image_url ?? '',
    effectType: row.effect_type,
    effectValue: row.effect_value !== null ? parseFloat(row.effect_value) : 1,
    durationMinutes: row.duration_minutes,
    priceAmount: row.price_amount !== null ? parseFloat(row.price_amount) : 0,
    priceCurrency: row.price_currency,
    isActive: row.is_active,
    isFeatured: row.is_featured,
    promoStartsAt: row.promo_starts_at,
    promoEndsAt: row.promo_ends_at,
    sortOrder: row.sort_order ?? 0,
  };
}

export async function listBoosters(sessionToken: string): Promise<AdminBooster[]> {
  const data = await callFunction({ sessionToken, mode: 'list' });
  return (data.boosters ?? []).map(mapRow);
}

export async function saveBoosters(sessionToken: string, boosters: AdminBooster[]): Promise<AdminBooster[]> {
  const data = await callFunction({
    sessionToken,
    mode: 'upsert',
    boosters: boosters.map((b) => ({
      id: b.id ?? undefined,
      code: b.code,
      name: b.name,
      description: b.description,
      imageUrl: b.imageUrl,
      effectType: b.effectType,
      effectValue: b.effectValue,
      durationMinutes: b.durationMinutes,
      priceAmount: b.priceAmount,
      priceCurrency: b.priceCurrency,
      isActive: b.isActive,
      isFeatured: b.isFeatured,
      promoStartsAt: b.promoStartsAt,
      promoEndsAt: b.promoEndsAt,
      sortOrder: b.sortOrder,
    })),
  });
  return (data.boosters ?? []).map(mapRow);
}
