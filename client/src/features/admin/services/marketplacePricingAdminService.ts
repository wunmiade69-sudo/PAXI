import { callAdminFunction } from './adminFunctionClient';
export type MarketplaceCurrency = 'points' | 'tokens' | 'usdt';

export interface AdminMarketplaceItem {
  marketplaceItemId: string;
  itemId: string;
  category: string;
  code: string;
  name: string;
  rarity: string | null;
  priceAmount: number;
  priceCurrency: MarketplaceCurrency;
  stockQuantity: number | null;
  purchaseLimitPerUser: number | null;
  isActive: boolean;
}

async function callFunction(body: Record<string, unknown>): Promise<any> {
  return callAdminFunction<any>('admin-marketplace-pricing', body);
}

function mapRow(row: any): AdminMarketplaceItem {
  return {
    marketplaceItemId: row.id,
    itemId: row.item?.id ?? '',
    category: row.item?.category ?? 'other',
    code: row.item?.code ?? '',
    name: row.item?.name ?? 'Unknown item',
    rarity: row.item?.rarity ?? null,
    priceAmount: parseFloat(row.price_amount),
    priceCurrency: row.price_currency,
    stockQuantity: row.stock_quantity,
    purchaseLimitPerUser: row.purchase_limit_per_user,
    isActive: row.is_active,
  };
}

export async function listMarketplacePricing(sessionToken: string): Promise<AdminMarketplaceItem[]> {
  const data = await callFunction({ sessionToken, mode: 'list' });
  return (data.items ?? []).map(mapRow);
}

export async function saveMarketplacePricing(
  sessionToken: string,
  items: AdminMarketplaceItem[],
): Promise<AdminMarketplaceItem[]> {
  const data = await callFunction({
    sessionToken,
    mode: 'upsert',
    items: items.map((i) => ({
      marketplaceItemId: i.marketplaceItemId,
      priceAmount: i.priceAmount,
      priceCurrency: i.priceCurrency,
      stockQuantity: i.stockQuantity,
      purchaseLimitPerUser: i.purchaseLimitPerUser,
      isActive: i.isActive,
    })),
  });
  return (data.items ?? []).map(mapRow);
}

export interface MarketplacePurchase {
  id: string;
  itemName: string;
  itemCode: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  currency: string;
  purchasedAt: string;
  userId: string;
}

export async function listMarketplacePurchases(sessionToken: string): Promise<MarketplacePurchase[]> {
  const data = await callFunction({ sessionToken, mode: 'list_purchases' });
  return (data.purchases ?? []).map((row: any) => ({
    id: row.id,
    itemName: row.marketplace_items?.item?.name ?? 'Unknown item',
    itemCode: row.marketplace_items?.item?.code ?? '',
    quantity: row.quantity,
    unitPrice: parseFloat(row.unit_price),
    totalPrice: parseFloat(row.total_price),
    currency: row.currency,
    purchasedAt: row.purchased_at,
    userId: row.user_id,
  }));
}
