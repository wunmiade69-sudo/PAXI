import { callAdminFunction } from './adminFunctionClient';
export type ItemCategory = 'cosmetic' | 'ticket' | 'key' | 'material' | 'mystery_box' | 'badge' | 'other';
export type CosmeticSlot = 'avatar_frame' | 'badge_slot' | 'profile_background' | 'name_color' | 'emote';

export interface AdminItem {
  id: string | null;
  category: ItemCategory;
  code: string;
  name: string;
  description: string;
  rarity: string;
  isTradeable: boolean;
  isActive: boolean;
  cosmeticSlot: CosmeticSlot | '';
  artworkUrl: string;
  listingPrice: number | null;
  listingCurrency: string | null;
}

async function callFunction(body: Record<string, unknown>): Promise<any> {
  return callAdminFunction<any>('admin-items', body);
}

function mapRow(row: any): AdminItem {
  const listing = Array.isArray(row.marketplace_items) ? row.marketplace_items[0] : row.marketplace_items;
  return {
    id: row.id,
    category: row.category,
    code: row.code,
    name: row.name,
    description: row.description ?? '',
    rarity: row.rarity ?? '',
    isTradeable: row.is_tradeable,
    isActive: row.is_active,
    cosmeticSlot: row.metadata?.cosmetic_slot ?? '',
    artworkUrl: row.metadata?.artwork_url ?? row.metadata?.image_url ?? '',
    listingPrice: listing ? parseFloat(listing.price_amount) : null,
    listingCurrency: listing?.price_currency ?? null,
  };
}

export async function listItems(sessionToken: string): Promise<AdminItem[]> {
  const data = await callFunction({ sessionToken, mode: 'list' });
  return (data.items ?? []).map(mapRow);
}

export async function saveItem(sessionToken: string, item: AdminItem): Promise<AdminItem> {
  const data = await callFunction({
    sessionToken,
    mode: 'upsert',
    item: {
      id: item.id ?? undefined,
      category: item.category,
      code: item.code,
      name: item.name,
      description: item.description,
      rarity: item.rarity,
      isTradeable: item.isTradeable,
      isActive: item.isActive,
      cosmeticSlot: item.cosmeticSlot || undefined,
      artworkUrl: item.artworkUrl.trim() || undefined,
    },
  });
  return mapRow(data.item);
}
