/**
 * PAXI identity projection: exposes only public, equipped avatar-frame cosmetics.
 * Ownership, equip and unequip remain server-authoritative; this read model exists
 * solely to keep player identity consistent across authenticated PAXI surfaces.
 */
import { supabase } from '@/lib/supabase/supabaseClient';

export interface EquippedAvatarCosmetic {
  code: string;
  name: string;
  category: string;
  rarity: string | null;
  artworkUrl: string | null;
}

interface CatalogItemRow {
  code: string;
  name: string;
  category: string;
  rarity: string | null;
  metadata: Record<string, unknown> | null;
}

const AVATAR_FRAME_SLOT = 'avatar_frame';

function toAvatarCosmetic(item: CatalogItemRow | null | undefined): EquippedAvatarCosmetic | null {
  if (!item || item.category !== 'cosmetic') return null;
  const metadata = item.metadata ?? {};
  const artworkUrl = typeof metadata.artwork_url === 'string'
    ? metadata.artwork_url
    : typeof metadata.image_url === 'string'
      ? metadata.image_url
      : null;

  return {
    code: item.code,
    name: item.name,
    category: item.category,
    rarity: item.rarity,
    artworkUrl,
  };
}

/**
 * Reads the public avatar-frame projection for the supplied users. The database
 * deliberately exposes only currently equipped cosmetics to authenticated users;
 * it never exposes unrelated inventory ownership or quantities.
 */
export async function getEquippedAvatarCosmetics(userIds: string[]): Promise<Map<string, EquippedAvatarCosmetic>> {
  const ids = [...new Set(userIds.filter(Boolean))];
  if (ids.length === 0) return new Map();

  const { data, error } = await supabase
    .from('user_equipped_cosmetics')
    .select('user_id, item:items(code, name, category, rarity, metadata)')
    .in('user_id', ids)
    .eq('slot', AVATAR_FRAME_SLOT);

  if (error) throw new Error(error.message);

  const frames = new Map<string, EquippedAvatarCosmetic>();
  for (const row of (data ?? []) as Array<{ user_id: string; item: CatalogItemRow | CatalogItemRow[] | null }>) {
    const item = Array.isArray(row.item) ? row.item[0] : row.item;
    const cosmetic = toAvatarCosmetic(item);
    if (cosmetic) frames.set(row.user_id, cosmetic);
  }

  return frames;
}
