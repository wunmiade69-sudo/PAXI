/**
 * PAXI - Spin Wheel Service
 *
 * REWRITTEN: the previous version picked the winning segment client-side
 * (Math.random() in the browser) and only called the server afterward,
 * mostly to log the spin - "Claim Reward" was a fake setTimeout that
 * just added the pre-picked value to local state. That's the opposite
 * of the spec's "server-side RNG, users can't cheat" promise, and the
 * reward was never actually tied to the real backend that already
 * handles boosters, seasonal gating, and ticket drops. This version
 * calls the server FIRST; the server picks the reward and credits the
 * wallet, and the client only finds out afterward to animate to it.
 */
import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from '@lib/supabase/supabaseClient';

export type WheelType = 'normal' | 'vip' | 'seasonal';

export interface SpinReward {
  id: string; // reward_config_id
  label: string;
  value: number; // amount for currency rewards, item_quantity for item rewards
  color: string;
  icon: string;
  weight: number;
}

export interface SpinOutcome {
  rewardConfigId: string;
  label: string;
  rewardType: 'currency' | 'item' | 'xp';
  currencyType: string | null;
  amount: number | null;
  itemId: string | null;
  itemQuantity: number | null;
  xpAmount: number | null;
  bonusLuckyDrawTickets: number;
  bonusBoosterName: string | null;
}

export class SpinService {
  /** Real prize table for a wheel, for rendering the wheel + prize list. */
  static async getSegments(wheelType: WheelType = 'normal'): Promise<SpinReward[]> {
    const { data, error } = await supabase
      .from('spin_rewards')
      .select('reward_config_id, color, icon, probability_weight, reward_config(label, type, amount, item_quantity)')
      .eq('wheel_type', wheelType)
      .eq('is_active', true)
      .order('sort_order', { ascending: true });

    if (error || !data) {
      console.warn('Failed to load spin segments:', error);
      return [];
    }

    return data.map((row: any) => ({
      id: row.reward_config_id,
      label: row.reward_config?.label ?? 'Reward',
      value: row.reward_config?.type === 'item' ? row.reward_config?.item_quantity ?? 1 : parseFloat(row.reward_config?.amount ?? '0'),
      color: row.color,
      icon: row.icon ?? '🎁',
      weight: row.probability_weight,
    }));
  }

  /** Real config for a wheel - cooldown/day-limit, for status display only (server still enforces it). */
  static async getWheelConfig(wheelType: WheelType = 'normal') {
    const { data, error } = await supabase
      .from('spin_wheel_config')
      .select('cooldown_minutes, max_daily_spins, ticket_item_id, is_active')
      .eq('wheel_type', wheelType)
      .eq('is_active', true)
      .maybeSingle();
    if (error) {
      console.warn('Failed to load wheel config:', error);
      return null;
    }
    return data;
  }

  /** Reads the caller's most recent spin for this wheel through RLS. */
  static async getLastSpinAt(wheelType: WheelType = 'normal'): Promise<string | null> {
    const { data, error } = await supabase
      .from('spin_history')
      .select('created_at, spin_rewards!inner(wheel_type)')
      .eq('spin_rewards.wheel_type', wheelType)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      console.warn('Failed to load last spin:', error);
      return null;
    }
    return (data as { created_at?: string } | null)?.created_at ?? null;
  }

  /**
   * Executes a real spin server-side. The server has already picked the
   * reward and credited it by the time this resolves - there is nothing
   * left to "claim" afterward.
   */
  static async executeSpin(wheelType: WheelType = 'normal'): Promise<SpinOutcome> {
    const idempotencyKey =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `spin-${Date.now()}-${Math.random()}`;

    const { data, error } = await supabase.functions.invoke('spin-wheel-spin', {
      body: { wheelType, idempotencyKey },
    });

    if (error) {
      let message = error.message;
      if (error instanceof FunctionsHttpError) {
        try {
          const payload = (await error.context.json()) as { error?: string };
          if (payload?.error) message = payload.error;
        } catch {
          // Keep the SDK message when the function response is not JSON.
        }
      }

      const cooldownMatch = message.match(/Spin cooldown active.*try again after\s+(.+)$/i);
      if (cooldownMatch) {
        const retryAt = new Date(cooldownMatch[1]);
        message = Number.isNaN(retryAt.getTime())
          ? 'Spin cooldown is active. Please try again later.'
          : `Spin cooldown is active. Try again after ${retryAt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.`;
      } else if (/daily spin limit reached/i.test(message)) {
        message = 'Your daily spin limit has been reached. Please try again tomorrow.';
      } else if (/no active spin rewards|wheel.*not found|wheel.*inactive/i.test(message)) {
        message = 'The Spin Wheel is temporarily unavailable. Please try again later.';
      }

      throw new Error(message);
    }
    if ((data as any)?.error) throw new Error((data as any).error);

    // spin_wheel_spin() RETURNS TABLE(...) - PostgREST/edge function
    // returns this as an array of rows even for a single result.
    const row = Array.isArray(data) ? data[0] : data;
    if (typeof row?.reward_config_id !== 'string' || !row.reward_config_id || typeof row?.reward_label !== 'string' || !row.reward_label || !['currency', 'item', 'xp'].includes(row?.reward_type)) {
      throw new Error('Spin could not be confirmed. Check your wallet and inventory before trying again.');
    }

    return {
      rewardConfigId: row.reward_config_id,
      label: row.reward_label,
      rewardType: row.reward_type,
      currencyType: row.currency_type,
      amount: row.amount != null ? parseFloat(row.amount) : null,
      itemId: row.item_id,
      itemQuantity: row.item_quantity != null ? parseFloat(row.item_quantity) : null,
      xpAmount: row.xp_amount != null ? parseFloat(row.xp_amount) : null,
      bonusLuckyDrawTickets: row.bonus_lucky_draw_tickets ?? 0,
      bonusBoosterName: row.bonus_booster_name ?? null,
    };
  }
}
