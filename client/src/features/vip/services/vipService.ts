import { supabase } from '@lib/supabase/supabaseClient';
import type { VipStatus, VipTier } from '../types/vip.types';

interface VipTierRow {
  id: string;
  code: string;
  name: string;
  sort_order: number;
  price_usdt: string | null;
  duration_days: number | null;
  mining_multiplier: string | null;
  xp_multiplier: string | null;
  perks: Record<string, unknown> | null;
}

function mapTierRow(row: VipTierRow): VipTier {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    sortOrder: row.sort_order,
    priceUsdt: row.price_usdt !== null ? parseFloat(row.price_usdt) : null,
    durationDays: row.duration_days,
    miningMultiplier: row.mining_multiplier !== null ? parseFloat(row.mining_multiplier) : null,
    xpMultiplier: row.xp_multiplier !== null ? parseFloat(row.xp_multiplier) : null,
    perks: row.perks ?? {},
  };
}

/**
 * Loads every active, purchasable VIP tier, cheapest first. Tiers with
 * no price configured yet (price_usdt is null) are filtered out - the
 * admin hasn't finished pricing them, so they shouldn't be offered.
 */
export async function getVipTiers(): Promise<VipTier[]> {
  const { data, error } = await supabase
    .from('vip_tiers')
    .select(
      'id, code, name, sort_order, price_usdt::text, duration_days, mining_multiplier::text, xp_multiplier::text, perks',
    )
    .eq('is_active', true)
    .order('sort_order', { ascending: true });

  if (error) {
    throw new Error(error.message);
  }

  return ((data ?? []) as VipTierRow[])
    .map(mapTierRow)
    .filter((tier) => tier.priceUsdt !== null && tier.priceUsdt > 0);
}

/**
 * Loads current slot availability per tier (active_holders/slots_remaining),
 * so the store can show "X/2000 taken" and grey out full tiers before
 * the user even tries to buy.
 */
export async function getVipTierAvailability(): Promise<
  Record<string, { activeHolders: number; slotsRemaining: number | null }>
> {
  const { data, error } = await supabase.rpc('get_vip_tier_availability');
  if (error) throw new Error(error.message);

  const map: Record<string, { activeHolders: number; slotsRemaining: number | null }> = {};
  for (const row of data ?? []) {
    map[row.vip_tier_id] = {
      activeHolders: Number(row.active_holders),
      slotsRemaining: row.slots_remaining === null ? null : Number(row.slots_remaining),
    };
  }
  return map;
}

/**
 * Purchases (or extends) VIP membership for the given tier. Debits the
 * user's USDT wallet balance server-side and returns the new/renewed
 * membership record. Throws with a user-readable message on failure
 * (e.g. insufficient balance).
 */
export async function purchaseVipTier(vipTierId: string): Promise<void> {
  const idempotencyKey =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `${vipTierId}-${Date.now()}-${Math.random()}`;

  const { data, error } = await supabase.functions.invoke('purchase-vip', {
    body: { vipTierId, idempotencyKey },
  });

  if (error) {
    throw new Error(error.message ?? 'Failed to purchase VIP tier');
  }
  if (data?.error) {
    throw new Error(data.error);
  }
  const membership = Array.isArray(data?.membership) ? data.membership[0] : data?.membership;
  if (typeof membership?.id !== 'string' || !membership.id) {
    throw new Error('Purchase could not be confirmed. Check your membership and wallet before trying again.');
  }
}

interface VipStatusRow {
  is_active: boolean;
  tier_code: string | null;
  tier_name: string | null;
  expires_at: string | null;
  mining_multiplier: string | null;
  xp_multiplier: string | null;
}

const INACTIVE_STATUS: VipStatus = {
  isActive: false,
  tierCode: null,
  tierName: null,
  expiresAt: null,
  miningMultiplier: null,
  xpMultiplier: null,
};

/**
 * Loads the signed-in user's current VIP standing, if any. Returns an
 * inactive status (rather than throwing) when the user has no active
 * membership - that is a normal, expected state, not an error.
 */
export async function getMyVipStatus(): Promise<VipStatus> {
  // Dev bypass
  if (import.meta.env.VITE_APP_ENV === 'development' && !window.Telegram?.WebApp?.initData) {
    return INACTIVE_STATUS;
  }

  const { data, error } = await supabase.rpc('get_my_vip_status');

  if (error) {
    throw new Error(error.message);
  }

  const row = (data?.[0] ?? null) as VipStatusRow | null;
  if (!row || !row.is_active) {
    return INACTIVE_STATUS;
  }

  return {
    isActive: true,
    tierCode: row.tier_code,
    tierName: row.tier_name,
    expiresAt: row.expires_at,
    miningMultiplier: row.mining_multiplier,
    xpMultiplier: row.xp_multiplier,
  };
}
