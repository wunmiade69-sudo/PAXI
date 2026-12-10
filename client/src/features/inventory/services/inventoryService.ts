import { supabase } from '@lib/supabase/supabaseClient';
import type { InventoryCategorySummary, InventorySummary } from '../types/inventory.types';

export interface InventoryItem {
  itemId: string;
  code: string;
  name: string;
  description: string | null;
  category: string;
  rarity: string | null;
  quantity: number;
  isEquippable: boolean;
  cosmeticSlot: string | null;
  isEquipped: boolean;
  artworkUrl: string | null;
}

interface UserInventoryRow {
  quantity: string;
  items: { category: string } | null;
}

/**
 * Loads a per-category rollup of the signed-in user's inventory
 * (distinct item count + total quantity per category). This is a
 * read-only summary for the auth bootstrap payload - full inventory
 * browsing/management is built out in the Inventory feature itself in
 * a later sprint.
 */
export async function getMyInventorySummary(): Promise<InventorySummary> {
  // Dev bypass
  if (import.meta.env.VITE_APP_ENV === 'development' && !window.Telegram?.WebApp?.initData) {
    return [];
  }

  const { data, error } = await supabase
    .from('user_inventory')
    .select('quantity::text, items(category)')
    .gt('quantity', 0);

  if (error) {
    throw new Error(error.message);
  }

  const rows = (data ?? []) as unknown as UserInventoryRow[];
  const byCategory = new Map<string, InventoryCategorySummary>();

  for (const row of rows) {
    const category = row.items?.category ?? 'other';
    const existing = byCategory.get(category) ?? {
      category,
      itemCount: 0,
      totalQuantity: 0,
    };
    existing.itemCount += 1;
    existing.totalQuantity += Number.parseFloat(row.quantity);
    byCategory.set(category, existing);
  }

  return Array.from(byCategory.values());
}

/**
 * Loads every item the user owns (quantity > 0), joined with the item
 * catalog and their currently-equipped cosmetics, so the Inventory page
 * can show what's equippable and what's already equipped.
 */
export async function getMyInventory(): Promise<InventoryItem[]> {
  const { data, error } = await supabase
    .from('user_inventory')
    .select('quantity::text, items(id, code, name, description, category, rarity, metadata)')
    .gt('quantity', 0);

  if (error) throw new Error(error.message);

  const { data: equippedRows, error: equippedError } = await supabase.rpc('get_my_equipped_cosmetics');
  if (equippedError) throw new Error(equippedError.message);

  const equippedItemIds = new Set((equippedRows ?? []).map((r: any) => r.item_id));

  return ((data ?? []) as any[])
    .filter((row) => row.items)
    .map((row) => {
      const item = row.items;
      const cosmeticSlot = item.category === 'cosmetic' ? (item.metadata?.cosmetic_slot ?? null) : null;
      return {
        itemId: item.id,
        code: item.code,
        name: item.name,
        description: item.description,
        category: item.category,
        rarity: item.rarity,
        quantity: parseFloat(row.quantity),
        isEquippable: item.category === 'cosmetic' && !!cosmeticSlot,
        cosmeticSlot,
        isEquipped: equippedItemIds.has(item.id),
        artworkUrl: item.metadata?.artwork_url ?? item.metadata?.image_url ?? null,
      };
    });
}

export async function equipCosmetic(itemId: string): Promise<void> {
  const { data, error } = await supabase.functions.invoke('equip-cosmetic', {
    body: { itemId },
  });
  if (error) throw new Error(error.message ?? 'Failed to equip item');
  if (data?.error) throw new Error(data.error);
}

export async function unequipCosmetic(slot: string): Promise<void> {
  const { data, error } = await supabase.functions.invoke('unequip-cosmetic', {
    body: { slot },
  });
  if (error) throw new Error(error.message ?? 'Failed to unequip item');
  if (data?.error) throw new Error(data.error);
}
