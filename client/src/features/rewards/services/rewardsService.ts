/**
 * PAXI - Rewards Service
 * Manages reward claims from spins, mystery boxes, lucky draws, mining, etc.
 */

import { supabase } from '@lib/supabase/supabaseClient';

export interface RewardHistoryEntry {
  id: string;
  source: string;
  label: string;
  value: number;
  currencyType: 'points' | 'usdt' | 'paxi' | 'xp' | 'item';
  createdAt: string;
}

export class RewardsService {
  /**
   * Reward claims are immutable domain records produced by the server-side
   * reward engine only after it has already credited the wallet, inventory,
   * or XP ledger. They are not client-claimable balances.
   */
  static async getRewardHistory(): Promise<RewardHistoryEntry[]> {
    const { data, error } = await supabase
      .from('reward_claims')
      .select(`
        id,
        reference_type,
        created_at,
        reward_config:reward_config_id (
          label,
          type,
          currency_type,
          amount,
          item_quantity,
          xp_amount
        )
      `)
      // RLS uses current_user_id() (public.users), not auth.users.id.
      .order('created_at', { ascending: false })
      .limit(50);

    if (error) throw new Error('Reward history could not be loaded. Please try again.');

    return (data ?? []).map((r: any) => {
      const config = r.reward_config;
      const currencyType = config?.type === 'currency'
        ? (config.currency_type === 'tokens' ? 'paxi' : config.currency_type ?? 'points')
        : (config?.type ?? 'points');
      const value = config?.type === 'currency'
        ? Number(config.amount ?? 0)
        : config?.type === 'xp'
          ? Number(config.xp_amount ?? 0)
          : Number(config?.item_quantity ?? 0);

      return {
      id: r.id,
      source: r.reference_type || 'reward',
      label: config?.label || 'Reward granted',
      value,
      currencyType,
      createdAt: r.created_at,
      };
    });
  }

  /**
   * Reward rows are append-only records, so summary values are informational.
   */
  static async getClaimStats() {
    const { data, error } = await supabase
      .from('reward_claims')
      .select('id');

    if (error) throw new Error('Reward statistics could not be loaded. Please try again.');

    return {
      pending: 0,
      claimed: data?.length ?? 0,
      totalValue: 0,
    };
  }
}
