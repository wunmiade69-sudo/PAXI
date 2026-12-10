import { supabase } from '@lib/supabase/supabaseClient';

export type BoosterEffectType = 'mining_rate' | 'xp_rate' | 'spin_luck' | 'lucky_draw_ticket' | 'reward_rate';

export interface Booster {
  id: string;
  code: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  effectType: BoosterEffectType;
  effectValue: number;
  durationMinutes: number | null;
  priceAmount: number;
  priceCurrency: 'points' | 'tokens' | 'usdt';
  isFeatured: boolean;
}

const EFFECT_LABELS: Record<BoosterEffectType, string> = {
  mining_rate: '⛏️ Mining Boost',
  xp_rate: '⚡ XP Boost',
  spin_luck: '🍀 Better Spin Odds',
  lucky_draw_ticket: '🎟️ Bonus Lucky Draw Tickets',
  reward_rate: '🎁 Reward Boost',
};

export function boosterEffectLabel(type: BoosterEffectType): string {
  return EFFECT_LABELS[type] ?? type;
}

function mapRow(row: any): Booster {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    description: row.description,
    imageUrl: row.image_url,
    effectType: row.effect_type,
    effectValue: parseFloat(row.effect_value),
    durationMinutes: row.duration_minutes,
    priceAmount: parseFloat(row.price_amount),
    priceCurrency: row.price_currency,
    isFeatured: row.is_featured,
  };
}

/** Boosters currently on promo (shown as a banner on Home). */
export async function getFeaturedBoosters(): Promise<Booster[]> {
  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from('boosters')
    .select('*')
    .eq('is_active', true)
    .eq('is_featured', true)
    .or(`promo_starts_at.is.null,promo_starts_at.lte.${now}`)
    .or(`promo_ends_at.is.null,promo_ends_at.gte.${now}`)
    .order('sort_order', { ascending: true });

  if (error) throw new Error(error.message);
  // A zero-priced booster is a server-issued reward (for example, a Spin
  // bonus), not a catalogue offer. Keep it eligible for its authoritative
  // reward path while never rendering an impossible purchase action.
  return (data ?? []).map(mapRow).filter((booster) => booster.priceAmount > 0);
}

/** Full booster store. */
export async function getAllBoosters(): Promise<Booster[]> {
  const { data, error } = await supabase
    .from('boosters')
    .select('*')
    .eq('is_active', true)
    .order('sort_order', { ascending: true });

  if (error) throw new Error(error.message);
  return (data ?? []).map(mapRow).filter((booster) => booster.priceAmount > 0);
}

export async function purchaseBooster(boosterId: string): Promise<void> {
  const idempotencyKey =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `bst-${Date.now()}-${Math.random()}`;

  const { data, error } = await supabase.functions.invoke('purchase-booster', {
    body: { boosterId, idempotencyKey },
  });
  if (error) throw new Error(error.message ?? 'Failed to purchase booster');
  if (data?.error) throw new Error(data.error);
  const booster = Array.isArray(data?.booster) ? data.booster[0] : data?.booster;
  if (typeof booster?.id !== 'string' || !booster.id) {
    throw new Error('Purchase could not be confirmed. Check your balance and active boosts before trying again.');
  }
}
