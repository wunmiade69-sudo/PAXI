import { useEffect, useState } from 'react';
import { Card, CardContent, Badge } from '@/shared/components/ui';
import { useAdminStore } from '@stores/adminStore';
import {
  listMarketplacePricing,
  listMarketplacePurchases,
  type AdminMarketplaceItem,
  type MarketplacePurchase,
} from '../../services/marketplacePricingAdminService';

export default function MarketplaceSection() {
  const sessionToken = useAdminStore((s) => s.sessionToken);
  const [items, setItems] = useState<AdminMarketplaceItem[]>([]);
  const [purchases, setPurchases] = useState<MarketplacePurchase[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!sessionToken) return;
    setIsLoading(true);
    Promise.all([listMarketplacePricing(sessionToken), listMarketplacePurchases(sessionToken)])
      .then(([i, p]) => {
        setItems(i);
        setPurchases(p);
      })
      .catch((err) => setError(err.message || 'Failed to load marketplace data'))
      .finally(() => setIsLoading(false));
  }, [sessionToken]);

  const activeListings = items.filter((i) => i.isActive);
  const totalRevenue = purchases.reduce<Record<string, number>>((acc, p) => {
    acc[p.currency] = (acc[p.currency] ?? 0) + p.totalPrice;
    return acc;
  }, {});

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-semibold text-white">🛒 Marketplace</h3>
        <p className="text-sm text-mist">
          Live overview of what's for sale and what's sold. To create new items, use{' '}
          <strong>🎒 Inventory</strong>; to change prices, use <strong>💵 Pricing → Marketplace</strong>.
        </p>
      </div>

      {error && <div className="rounded-lg border border-red-700 bg-red-950/40 p-3 text-sm text-red-300">{error}</div>}

      {isLoading ? (
        <p className="text-sm text-mist">Loading…</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Card variant="default" padding="md"><CardContent>
              <p className="text-xs text-mist">Active Listings</p>
              <p className="text-xl font-bold text-paper">{activeListings.length}</p>
            </CardContent></Card>
            <Card variant="default" padding="md"><CardContent>
              <p className="text-xs text-mist">Total Sales</p>
              <p className="text-xl font-bold text-paper">{purchases.length}</p>
            </CardContent></Card>
            {Object.entries(totalRevenue).map(([currency, amount]) => (
              <Card key={currency} variant="default" padding="md"><CardContent>
                <p className="text-xs uppercase text-mist">Revenue ({currency})</p>
                <p className="text-xl font-bold text-gold">{amount.toLocaleString()}</p>
              </CardContent></Card>
            ))}
          </div>

          <div>
            <h4 className="mb-2 text-sm font-bold text-paper">Active Listings</h4>
            <div className="space-y-1">
              {activeListings.map((item) => (
                <div key={item.marketplaceItemId} className="flex items-center justify-between rounded-lg border border-slate-700/60 bg-slate-900/40 px-3 py-2 text-sm">
                  <span className="text-paper">{item.name}</span>
                  <div className="flex items-center gap-2">
                    <span className="text-gold">{item.priceAmount} {item.priceCurrency}</span>
                    <Badge variant="secondary" size="sm">{item.stockQuantity ?? '∞'} in stock</Badge>
                  </div>
                </div>
              ))}
              {activeListings.length === 0 && <p className="text-sm text-mist">No active listings.</p>}
            </div>
          </div>

          <div>
            <h4 className="mb-2 text-sm font-bold text-paper">Recent Sales</h4>
            <div className="space-y-1">
              {purchases.slice(0, 20).map((p) => (
                <div key={p.id} className="flex items-center justify-between rounded-lg border border-slate-700/60 bg-slate-900/40 px-3 py-2 text-sm">
                  <span className="text-paper">{p.quantity}× {p.itemName}</span>
                  <span className="text-gold">{p.totalPrice} {p.currency}</span>
                  <span className="text-[11px] text-mist">{new Date(p.purchasedAt).toLocaleString()}</span>
                </div>
              ))}
              {purchases.length === 0 && <p className="text-sm text-mist">No sales yet.</p>}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
