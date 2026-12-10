import React, { useCallback, useEffect, useMemo, useState } from 'react';
/** PAXI dark-gold marketplace: collectible-style real artwork slots with compact, server-priced cards. */
import { useNavigate } from 'react-router-dom';
import { TopHeader } from '@/shared/layouts';
import { Card, CardContent, Button, SkeletonLoader, EmptyState, Badge } from '@/shared/components/ui';
import { useAuthStore } from '@stores/authStore';
import { haptics } from '@/lib/telegram/telegramClient';
import { getMarketplaceListings, purchaseMarketplaceItem, type MarketplaceListing } from '../services/marketplaceService';
import { getUserFacingError } from '@/shared/utils/getUserFacingError';
import { formatCurrency, formatWholeNumber } from '@/shared/utils/numberUtils';
import { ItemArtwork } from '@/shared/components/common/ItemArtwork';
import {
  collectionReadStatus,
  emptyReadState,
  mutationStatusAfterCommit,
  idleMutationState,
  type MutationState,
  type ReadState,
} from '@/shared/state/uiState';

const CATEGORY_LABELS: Record<string, string> = {
  cosmetic: '🎨 Cosmetics',
  ticket: '🎡 Tickets',
  key: '🗝️ Keys',
  mystery_box: '📦 Mystery Boxes',
  badge: '🏅 Badges',
  material: '🧱 Materials',
  other: '💠 Other',
};

export const MarketplacePage: React.FC = () => {
  const navigate = useNavigate();
  const bootstrap = useAuthStore((s) => s.bootstrap);
  const refreshBootstrap = useAuthStore((s) => s.refreshBootstrap);
  const [listingState, setListingState] = useState<ReadState<MarketplaceListing[]>>(
    () => emptyReadState<MarketplaceListing[]>(),
  );
  const [purchaseState, setPurchaseState] = useState<MutationState>(() => idleMutationState());
  const [buyingId, setBuyingId] = useState<string | null>(null);

  const loadListings = useCallback(async () => {
    setListingState((previous) => ({
      ...previous,
      status: previous.data === null ? 'loading' : 'refreshing',
      error: null,
    }));

    try {
      const nextListings = await getMarketplaceListings();
      setListingState({
        status: collectionReadStatus(nextListings),
        data: nextListings,
        error: null,
        lastUpdatedAt: Date.now(),
      });
      return true;
    } catch (err) {
      console.error('Failed to load marketplace listings', err);
      setListingState((previous) => ({
        ...previous,
        status: 'unavailable',
        error: getUserFacingError(
          err,
          'Marketplace is temporarily unavailable. Please try again shortly.',
        ),
      }));
      return false;
    }
  }, []);

  useEffect(() => {
    void loadListings();
  }, [loadListings]);

  const handleBuy = async (listing: MarketplaceListing) => {
    setBuyingId(listing.marketplaceItemId);
    setPurchaseState({
      status: 'pending',
      operationId: null,
      message: null,
    });
    haptics.impact('medium');

    try {
      // The purchase endpoint is the economic authority. Do not interpret a
      // later catalogue or wallet-refresh failure as a failed purchase.
      await purchaseMarketplaceItem(listing.marketplaceItemId, 1);
      haptics.notification('success');

      const listingsRefreshed = await loadListings();
      let walletRefreshed = true;
      try {
        await refreshBootstrap();
      } catch (refreshError) {
        walletRefreshed = false;
        console.warn('Marketplace purchase committed; wallet refresh failed', refreshError);
      }

      const refreshSucceeded = listingsRefreshed && walletRefreshed;
      setPurchaseState({
        status: mutationStatusAfterCommit(refreshSucceeded),
        operationId: null,
        message: refreshSucceeded
          ? `${listing.name} purchased! Check your Inventory. 🎉`
          : `${listing.name} purchase confirmed. Your balance or catalogue is still updating — please do not buy again.`,
      });
    } catch (err: unknown) {
      setPurchaseState({
        status: 'failed',
        operationId: null,
        message: getUserFacingError(err, 'Purchase could not be completed. Please try again.'),
      });
      haptics.notification('error');
    } finally {
      setBuyingId(null);
    }
  };

  const listings = listingState.data ?? [];
  const grouped = useMemo(
    () => listings.reduce<Record<string, MarketplaceListing[]>>((acc, item) => {
      (acc[item.category] ??= []).push(item);
      return acc;
    }, {}),
    [listings],
  );
  const initialLoading = listingState.status === 'loading' && listingState.data === null;
  const catalogueUnavailable = listingState.status === 'unavailable';
  const purchaseIsPositive = purchaseState.status === 'succeeded' || purchaseState.status === 'committed_refresh_failed';

  return (
    <div className="min-h-screen bg-ink pb-24">
      <TopHeader title="Marketplace" showBack onBack={() => navigate('/')} />
      <main className="mx-auto max-w-2xl space-y-5 px-4 py-6">
        {bootstrap && (
          <Card variant="default" padding="md" className="relative overflow-hidden border border-gold/20 bg-[radial-gradient(circle_at_90%_0%,rgba(242,184,75,0.16),transparent_36%),linear-gradient(145deg,rgba(23,18,42,0.98),rgba(10,10,22,0.98))] shadow-[0_16px_38px_rgba(3,2,12,0.22)]">
            <div aria-hidden="true" className="absolute inset-x-5 top-0 h-px bg-gradient-to-r from-transparent via-gold/80 to-transparent" />
            <CardContent className="relative">
              <div className="mb-3 flex items-center justify-between">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-gold/80">Purchase power</p>
                  <p className="mt-0.5 text-sm font-semibold text-paper">Available balances</p>
                </div>
                <span className="rounded-full border border-gold/20 bg-gold/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.1em] text-gold">Live listings</span>
              </div>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div>
                  <p className="text-xs text-mist">Points</p>
                  <p className="font-bold text-paper">{formatWholeNumber(bootstrap.wallet.balancePoints)}</p>
                </div>
                <div>
                  <p className="text-xs text-mist">PAXI</p>
                  <p className="font-bold text-paper">{formatWholeNumber(bootstrap.wallet.balanceTokens)}</p>
                </div>
                <div>
                  <p className="text-xs text-mist">USDT</p>
                  <p className="font-bold text-paper">${formatCurrency(bootstrap.wallet.balanceUsdt)}</p>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {purchaseState.message && (
          <div
            className={`rounded-xl border px-3 py-2 text-sm ${purchaseIsPositive ? 'border-success/25 bg-success/10 text-success' : 'border-danger/25 bg-danger/10 text-danger'}`}
            role={purchaseIsPositive ? 'status' : 'alert'}
          >
            {purchaseState.message}
          </div>
        )}

        {catalogueUnavailable && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-danger/25 bg-danger/5 px-3 py-2 text-sm" role="status">
            <span className="text-mist">
              {listingState.error}
              {listings.length > 0 ? ' Showing the last saved catalogue.' : ''}
            </span>
            <button
              type="button"
              onClick={() => void loadListings()}
              className="shrink-0 rounded-lg border border-gold/30 px-3 py-1.5 text-xs font-semibold text-gold hover:bg-gold/10"
            >
              Try again
            </button>
          </div>
        )}

        {initialLoading ? (
          <SkeletonLoader count={4} variant="card" height="h-24" />
        ) : listings.length === 0 ? (
          <EmptyState
            title={catalogueUnavailable ? 'Marketplace unavailable' : 'Marketplace is empty'}
            description={listingState.error ?? 'Check back soon for new items.'}
            icon="🛒"
            action={catalogueUnavailable ? { label: 'Try again', onClick: () => void loadListings() } : undefined}
          />
        ) : (
          Object.entries(grouped).map(([category, items]) => (
            <div key={category}>
              <div className="mb-2 flex items-center justify-between">
                <h4 className="text-sm font-bold text-paper">{CATEGORY_LABELS[category] ?? category}</h4>
                <span className="rounded-full border border-paper/10 bg-ink/70 px-2 py-0.5 text-[10px] font-bold tabular-nums text-mist">{items.length}</span>
              </div>
              <div className="space-y-3">
                {items.map((listing) => {
                  const soldOut = listing.stockQuantity !== null && listing.stockQuantity <= 0;
                  return (
                    <Card key={listing.marketplaceItemId} variant="default" padding="md" className="group relative overflow-hidden border-gold/15 bg-[linear-gradient(135deg,rgba(21,18,39,0.98),rgba(11,11,24,0.98))] transition-all duration-200 hover:border-gold/35 hover:shadow-[0_12px_28px_rgba(3,2,12,0.2)]">
                      <div aria-hidden="true" className="absolute inset-y-0 left-0 w-px bg-gradient-to-b from-transparent via-gold/75 to-transparent" />
                      <CardContent className="relative flex items-center gap-3">
                        <ItemArtwork artworkUrl={listing.artworkUrl} code={listing.code} name={listing.name} category={listing.category} rarity={listing.rarity} className="h-20 w-20 shrink-0 rounded-2xl" />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="font-semibold text-paper">{listing.name}</p>
                            {listing.rarity && <Badge variant="secondary" size="sm">{listing.rarity}</Badge>}
                          </div>
                          {listing.description && <p className="mt-1 line-clamp-2 text-xs leading-5 text-mist">{listing.description}</p>}
                          {listing.stockQuantity !== null && (
                            <p className={`mt-1.5 text-[11px] font-semibold ${soldOut ? 'text-danger' : 'text-mist'}`}>{soldOut ? 'Sold out' : `${listing.stockQuantity} left`}</p>
                          )}
                          <div className="mt-3 flex items-center justify-between gap-2">
                            <p className="font-bold text-gold">
                              {listing.priceCurrency === 'usdt' ? '$' : ''}
                              {listing.priceCurrency === 'usdt' ? formatCurrency(listing.priceAmount) : formatWholeNumber(listing.priceAmount)}
                              {listing.priceCurrency !== 'usdt' ? ` ${listing.priceCurrency}` : ''}
                            </p>
                            <Button
                              variant="primary"
                              size="sm"
                              disabled={soldOut || purchaseState.status === 'pending'}
                              isLoading={buyingId === listing.marketplaceItemId}
                              onClick={() => void handleBuy(listing)}
                            >
                              {soldOut ? 'Sold Out' : 'Buy now'}
                            </Button>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </main>
    </div>
  );
};

export default MarketplacePage;
