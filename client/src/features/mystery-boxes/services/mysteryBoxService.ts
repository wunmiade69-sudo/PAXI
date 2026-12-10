/**
 * PAXI - Mystery Box Service
 * Handles mystery box operations: listing owned boxes, opening boxes, claiming rewards.
 */

import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from '@lib/supabase/supabaseClient';

export interface MysteryBoxConfig {
  id: string;
  boxItemId: string;
  keyItemId: string | null;
  name: string;
  description: string;
  isActive: boolean;
}

export interface MysteryBoxReward {
  label: string;
  type: string;
  currencyType: string | null;
  amount: number;
  itemId: string | null;
  itemQuantity: number;
  xpAmount: number;
  bonusLuckyDrawTickets: number;
}

export interface UserMysteryBox {
  id: string;
  boxItemId: string;
  configId: string;
  rarity: 'bronze' | 'silver' | 'gold' | 'diamond';
  name: string;
  icon: string;
  quantity: number;
  isOpened: boolean;
  requiresKey: boolean;
  hasKey: boolean;
  reward?: MysteryBoxReward;
}

export interface OpenedBoxResult {
  openingId: string;
  reward: MysteryBoxReward;
  rewardLabel: string;
}

const RARITY_CONFIG = {
  bronze: {
    color: 'from-amber-700 to-amber-900',
    borderColor: 'border-amber-600',
    glowColor: 'shadow-amber-600/30',
    icon: '📦',
    label: 'Bronze Box',
    description: 'Basic rewards with spin tickets',
  },
  silver: {
    color: 'from-slate-400 to-slate-600',
    borderColor: 'border-slate-500',
    glowColor: 'shadow-slate-500/30',
    icon: '🎁',
    label: 'Silver Box',
    description: 'Better rewards with points',
  },
  gold: {
    color: 'from-yellow-500 to-yellow-700',
    borderColor: 'border-yellow-600',
    glowColor: 'shadow-yellow-600/30',
    icon: '✨',
    label: 'Gold Box',
    description: 'Premium rewards with USDT chance',
  },
  diamond: {
    color: 'from-cyan-400 to-blue-600',
    borderColor: 'border-cyan-500',
    glowColor: 'shadow-cyan-500/30',
    icon: '💎',
    label: 'Diamond Box',
    description: 'Legendary rewards, requires key',
  },
};

export class MysteryBoxService {
  /**
   * Get all available box configurations
   */
  static async getBoxConfigs(): Promise<MysteryBoxConfig[]> {
    const { data, error } = await supabase
      .from('mystery_box_config')
      .select('*')
      .eq('is_active', true);

    if (error || !data) {
      return [];
    }

    return data.map((box: any) => ({
      id: box.id,
      boxItemId: box.box_item_id,
      keyItemId: box.key_item_id,
      name: box.name,
      description: box.description,
      isActive: box.is_active,
    }));
  }

  /**
   * Get user's owned mystery boxes from inventory
   */
  static async getUserBoxes(): Promise<UserMysteryBox[]> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return [];

    // Fetch user's inventory items that are mystery boxes
    const { data: inventoryData, error } = await supabase
      .from('user_inventory')
      .select('id, item_id, quantity')
      // RLS scopes this query through public.current_user_id(); the table's
      // user_id is the PAXI public.users UUID, not auth.users.id.
      .gt('quantity', 0)
      .limit(200);

    if (error) throw new Error('Mystery Box inventory could not be loaded. Please try again.');

    // Get box configs to match inventory items
    const { data: configs, error: configError } = await supabase
      .from('mystery_box_config')
      .select('*')
      .eq('is_active', true);

    if (configError) throw new Error('Mystery Box configuration could not be loaded. Please try again.');
    if (!configs || configs.length === 0) {
      console.warn('No active Mystery Box configuration is available.');
      return [];
    }

    const keyItemIds = configs
      .map((config: any) => config.key_item_id)
      .filter((itemId: string | null): itemId is string => Boolean(itemId));
    const keyQuantities = new Map<string, number>();

    if (keyItemIds.length > 0) {
      const { data: keyInventory, error: keyError } = await supabase
        .from('user_inventory')
        .select('item_id, quantity')
        // RLS scopes key ownership to the signed-in PAXI profile.
        .in('item_id', keyItemIds)
        .gt('quantity', 0)
        .limit(200);

      if (keyError) {
        throw new Error('Mystery Box key ownership could not be loaded. Please try again.');
      } else {
        for (const row of keyInventory ?? []) {
          keyQuantities.set(row.item_id, Number(row.quantity) || 0);
        }
      }
    }

    return (inventoryData ?? [])
      .filter((item: any) => configs.some((c: any) => c.box_item_id === item.item_id))
      .map((item: any) => {
        const config = configs.find((c: any) => c.box_item_id === item.item_id);
        const rarity = MysteryBoxService.inferRarity(`${config?.name ?? ''} ${item.item_id}`);
        const requiresKey = Boolean(config?.key_item_id);
        return {
          id: item.id,
          boxItemId: item.item_id,
          configId: config?.id || '',
          rarity,
          name: config?.name || RARITY_CONFIG[rarity].label,
          icon: RARITY_CONFIG[rarity].icon,
          quantity: Number(item.quantity) || 0,
          isOpened: false,
          requiresKey,
          hasKey: !requiresKey || (keyQuantities.get(config?.key_item_id ?? '') ?? 0) > 0,
        };
      });
  }

  /**
   * Infer rarity from the server-backed item code.
   */
  private static inferRarity(itemId: string): 'bronze' | 'silver' | 'gold' | 'diamond' {
    if (itemId.includes('bronze') || itemId.includes('mystery-box-bronze')) return 'bronze';
    if (itemId.includes('silver') || itemId.includes('mystery-box-silver')) return 'silver';
    if (itemId.includes('gold') || itemId.includes('mystery-box-gold')) return 'gold';
    if (itemId.includes('diamond') || itemId.includes('mystery-box-diamond')) return 'diamond';
    return 'bronze';
  }

  /**
   * Open a mystery box - calls the Edge Function
   */
  static async openBox(boxItemId: string): Promise<OpenedBoxResult | { error: string }> {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) {
      return { error: 'Not authenticated' };
    }

    try {
      const { data, error } = await supabase.functions.invoke('open-mystery-box', {
        body: {
          boxItemId,
          idempotencyKey: `mbox_${session.user.id}_${Date.now()}_${crypto.randomUUID()}`,
        },
      });

      if (error) {
        let message = error.message || 'Failed to open box';
        if (error instanceof FunctionsHttpError) {
          const payload = await error.context?.json().catch(() => null);
          message = payload?.error || payload?.message || message;
        }

        const normalized = message.toLowerCase();
        if (
          normalized.includes('insufficient') ||
          normalized.includes('not enough') ||
          normalized.includes('inventory') ||
          normalized.includes('quantity would go negative')
        ) {
          return { error: 'Insufficient Mystery Box balance to open this box.' };
        }
        if (normalized.includes('key')) {
          return { error: 'A required key is missing for this Mystery Box.' };
        }
        return { error: message };
      }

      const row = Array.isArray(data)
        ? data[0]
        : data?.result?.[0] ?? data?.result ?? data?.data?.[0] ?? data?.data ?? data;
      if (typeof row?.mystery_box_opening_id !== 'string' || !row.mystery_box_opening_id || typeof row?.reward_label !== 'string' || !row.reward_label) {
        return { error: 'The opening could not be confirmed. Check your inventory and wallet before trying again.' };
      }

      return {
        openingId: row.mystery_box_opening_id || '',
        reward: {
          label: row.reward_label || 'Unknown Reward',
          type: row.reward_type || 'points',
          currencyType: row.currency_type || null,
          amount: Number.parseFloat(row.amount || '0'),
          itemId: row.item_id || null,
          itemQuantity: Number.parseFloat(row.item_quantity || '0'),
          xpAmount: Number.parseFloat(row.xp_amount || '0'),
          bonusLuckyDrawTickets: Number.parseFloat(row.bonus_lucky_draw_tickets || '0'),
        },
        rewardLabel: row.reward_label || 'Reward',
      };
    } catch (err) {
      console.warn('Mystery Box request failed:', err);
      return { error: 'The opening could not be confirmed. Check your inventory and wallet before trying again.' };
    }
  }

  /**
   * Get rarity display config
   */
  static getRarityConfig(rarity: string) {
    return RARITY_CONFIG[rarity as keyof typeof RARITY_CONFIG] || RARITY_CONFIG.bronze;
  }
}
