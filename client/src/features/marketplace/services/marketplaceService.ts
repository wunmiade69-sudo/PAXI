import { supabase } from '@lib/supabase/supabaseClient';
import { toFiniteNumber } from '@/shared/utils/numberUtils';

export interface MarketplaceListing {
  marketplaceItemId: string;
  itemId: string;
  category: string;
  code: string;
  name: string;
  description: string | null;
  rarity: string | null;
  priceAmount: number;
  priceCurrency: 'points' | 'tokens' | 'usdt';
  stockQuantity: number | null;
  purchaseLimitPerUser: number | null;
  artworkUrl: string | null;
}

export async function getMarketplaceListings(): Promise<MarketplaceListing[]> {
  const { data, error } = await supabase
    .from('marketplace_items')
    .select(
      'id, price_amount::text, price_currency, stock_quantity, purchase_limit_per_user, item:item_id(id, category, code, name, description, rarity, metadata)',
    )
    .eq('is_active', true)
    .order('price_amount', { ascending: true });

  if (error) throw new Error(error.message);

  return (data ?? [])
    .map((row: any): MarketplaceListing | null => {
      const priceAmount = toFiniteNumber(row.price_amount, Number.NaN);
      const priceCurrency = row.price_currency;
      if (
        !row.item ||
        typeof row.id !== 'string' ||
        typeof row.item.id !== 'string' ||
        typeof row.item.name !== 'string' ||
        !Number.isFinite(priceAmount) ||
        priceAmount < 0 ||
        !['points', 'tokens', 'usdt'].includes(priceCurrency)
      ) {
        return null;
      }

      return {
        marketplaceItemId: row.id,
        itemId: row.item.id,
        category: row.item.category,
        code: row.item.code,
        name: row.item.name,
        description: row.item.description,
        rarity: row.item.rarity,
        priceAmount,
        priceCurrency,
        stockQuantity: row.stock_quantity,
        purchaseLimitPerUser: row.purchase_limit_per_user,
        artworkUrl: row.item.metadata?.artwork_url ?? row.item.metadata?.image_url ?? null,
      };
    })
    .filter((listing): listing is MarketplaceListing => listing !== null);
}

export async function purchaseMarketplaceItem(marketplaceItemId: string, quantity = 1): Promise<void> {
  if (typeof crypto === 'undefined' || typeof crypto.randomUUID !== 'function') {
    throw new Error('This browser cannot create a secure purchase request. Please reopen the Mini App.');
  }
  const idempotencyKey = crypto.randomUUID();

  const { data, error } = await supabase.functions.invoke('buy-marketplace-item', {
    body: { marketplaceItemId, quantity, idempotencyKey },
  });

  if (error) throw new Error(error.message ?? 'Purchase failed');
  if ((data as any)?.error) throw new Error((data as any).error);
  const purchase = Array.isArray(data) ? data[0] : data;
  if (typeof purchase?.id !== 'string' || !purchase.id) {
    throw new Error('Purchase could not be confirmed. Check your inventory and wallet before trying again.');
  }
}
