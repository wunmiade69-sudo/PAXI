/**
 * PAXI style reminder: retain the compact dark Telegram-console surface, gold
 * value accents, and high-contrast controls. Catalogue filtering only changes
 * presentation; availability, prices, and purchase authority stay server-side.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { TopHeader } from '@/shared/layouts';
import { Card, CardContent, Button, SkeletonLoader, EmptyState } from '@/shared/components/ui';
import { haptics } from '@/lib/telegram/telegramClient';
import { useAuthStore } from '@stores/authStore';
import { getAllBoosters, purchaseBooster, boosterEffectLabel, type Booster } from '../services/boosterService';

export const BoostersPage: React.FC = () => {
  const navigate = useNavigate();
  const refreshBootstrap = useAuthStore((s) => s.refreshBootstrap);
  const [boosters, setBoosters] = useState<Booster[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [retryKey, setRetryKey] = useState(0);
  const [buyingId, setBuyingId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [effectFilter, setEffectFilter] = useState('all');
  const [sortBy, setSortBy] = useState<'featured' | 'price-low' | 'price-high' | 'duration'>('featured');

  useEffect(() => {
    let isMounted = true;
    setIsLoading(true);
    setLoadError(false);
    getAllBoosters()
      .then((data) => isMounted && setBoosters(data))
      .catch(() => { if (isMounted) setLoadError(true); })
      .finally(() => isMounted && setIsLoading(false));
    return () => {
      isMounted = false;
    };
  }, [retryKey]);

  const effectTypes = useMemo(
    () => Array.from(new Set(boosters.map((booster) => booster.effectType))).sort(),
    [boosters],
  );

  const visibleBoosters = useMemo(() => {
    const filtered = effectFilter === 'all'
      ? [...boosters]
      : boosters.filter((booster) => booster.effectType === effectFilter);

    return filtered.sort((first, second) => {
      if (sortBy === 'price-low') return first.priceAmount - second.priceAmount;
      if (sortBy === 'price-high') return second.priceAmount - first.priceAmount;
      if (sortBy === 'duration') return (second.durationMinutes ?? 0) - (first.durationMinutes ?? 0);
      return first.name.localeCompare(second.name);
    });
  }, [boosters, effectFilter, sortBy]);

  const handleBuy = async (booster: Booster) => {
    if (buyingId) return;
    setBuyingId(booster.id);
    setMessage(null);
    haptics.impact('medium');
    try {
      await purchaseBooster(booster.id);
      setMessage({ type: 'success', text: `${booster.name} activated! 🎉` });
      try {
        await refreshBootstrap();
      } catch {
        setMessage({ type: 'success', text: `${booster.name} purchase confirmed. Your balance and active boosts are still updating; do not buy again to refresh them.` });
      }
      haptics.notification('success');
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Purchase failed.' });
      haptics.notification('error');
    } finally {
      setBuyingId(null);
    }
  };

  return (
    <div className="min-h-screen bg-ink pb-24">
      <TopHeader title="Boosters" showBack onBack={() => navigate('/')} />
      <main className="mx-auto max-w-2xl px-4 py-6 space-y-4">
        <p className="text-sm text-mist">
          Boosters temporarily supercharge mining, XP, spin odds, or grant bonus Lucky Draw
          tickets — pick one below.
        </p>

        {message && (
          <p role={message.type === 'success' ? 'status' : 'alert'} className={`text-sm ${message.type === 'success' ? 'text-success' : 'text-danger'}`}>{message.text}</p>
        )}

        {!isLoading && boosters.length > 0 ? (
          <div className="flex flex-col gap-2 rounded-xl border border-border/60 bg-card/70 p-3 sm:flex-row sm:items-end">
            <label className="min-w-0 flex-1 text-xs font-medium text-mist" htmlFor="booster-effect-filter">
              Booster type
              <select
                id="booster-effect-filter"
                value={effectFilter}
                onChange={(event) => setEffectFilter(event.target.value)}
                className="mt-1.5 min-h-10 w-full rounded-lg border border-paper/10 bg-ink px-2.5 text-sm text-paper focus:border-gold/50 focus:outline-none"
              >
                <option value="all">All effects</option>
                {effectTypes.map((effectType) => (
                  <option key={effectType} value={effectType}>{boosterEffectLabel(effectType)}</option>
                ))}
              </select>
            </label>
            <label className="min-w-0 flex-1 text-xs font-medium text-mist" htmlFor="booster-sort-order">
              Sort by
              <select
                id="booster-sort-order"
                value={sortBy}
                onChange={(event) => setSortBy(event.target.value as typeof sortBy)}
                className="mt-1.5 min-h-10 w-full rounded-lg border border-paper/10 bg-ink px-2.5 text-sm text-paper focus:border-gold/50 focus:outline-none"
              >
                <option value="featured">Name</option>
                <option value="price-low">Price: low to high</option>
                <option value="price-high">Price: high to low</option>
                <option value="duration">Longest duration</option>
              </select>
            </label>
          </div>
        ) : null}

        {isLoading ? (
          <SkeletonLoader count={4} variant="card" height="h-24" />
        ) : loadError ? (
          <EmptyState title="Boosters unavailable" description="The booster catalogue could not be loaded. Please try again." icon="⚠️" action={{ label: 'Try again', onClick: () => setRetryKey((key) => key + 1) }} />
        ) : boosters.length === 0 ? (
          <EmptyState title="No boosters available" description="Check back soon." icon="🚀" />
        ) : visibleBoosters.length === 0 ? (
          <EmptyState title="No matching boosters" description="Try another Booster type to see the live catalogue." icon="🔎" />
        ) : (
          visibleBoosters.map((booster) => (
            <Card key={booster.id} variant="default" padding="md">
              <CardContent className="flex items-center gap-3">
                <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-slate-800">
                  {booster.imageUrl ? (
                    <img src={booster.imageUrl} alt={booster.name} className="h-full w-full object-cover" />
                  ) : (
                    <span className="text-2xl">🚀</span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-paper">{booster.name}</p>
                  <p className="text-xs text-mist">{boosterEffectLabel(booster.effectType)}</p>
                  {booster.description && <p className="mt-0.5 text-xs text-mist">{booster.description}</p>}
                  {booster.durationMinutes && (
                    <p className="mt-0.5 text-[11px] text-mist">Lasts {Math.round(booster.durationMinutes / 60)}h</p>
                  )}
                </div>
                <div className="shrink-0 text-right">
                  <p className="mb-2 font-bold text-gold">
                    {booster.priceCurrency === 'usdt' ? '$' : ''}
                    {booster.priceAmount}
                    {booster.priceCurrency !== 'usdt' ? ` ${booster.priceCurrency}` : ''}
                  </p>
                  <Button
                    variant="primary"
                    size="sm"
                    isLoading={buyingId === booster.id}
                    disabled={buyingId !== null}
                    onClick={() => handleBuy(booster)}
                  >
                    Buy
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </main>
    </div>
  );
};

export default BoostersPage;
