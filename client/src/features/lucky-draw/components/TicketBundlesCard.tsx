/** PAXI dark-gold Lucky Draw: credit checkout is visually distinct from confirmed event entry. */
import React, { useEffect, useState } from 'react';
import { Card, CardContent } from '@/shared/components/ui';
import { haptics } from '@/lib/telegram/telegramClient';
import { useAuthStore } from '@stores/authStore';
import { getTicketBundles, purchaseTicketBundle, type TicketBundle } from '../services/ticketBundleService';
import { getUserFacingError } from '@/shared/utils/getUserFacingError';
import { LuckyTicketGlyph } from './LuckyTicketGlyph';

export const TicketBundlesCard: React.FC<{ onPurchased?: () => void }> = ({ onPurchased }) => {
  const [bundles, setBundles] = useState<TicketBundle[]>([]);
  const [buyingId, setBuyingId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    getTicketBundles()
      .then(setBundles)
      .catch((err) => {
        console.error('Failed to load ticket bundles', err);
        setLoadError(getUserFacingError(err, 'Ticket bundles are temporarily unavailable. Please try again shortly.'));
      });
  }, []);

  if (bundles.length === 0 && !loadError) return null;

  if (bundles.length === 0 && loadError) {
    return (
      <Card variant="default" padding="md" className="mb-4">
        <CardContent>
          <p className="text-xs text-mist" role="status">{loadError}</p>
        </CardContent>
      </Card>
    );
  }

  const handleBuy = async (bundle: TicketBundle) => {
    setBuyingId(bundle.id);
    setMessage(null);
    haptics.impact('medium');
    try {
      await purchaseTicketBundle(bundle.id);
      setMessage({ type: 'success', text: `${bundle.quantity} verified ticket credit${bundle.quantity === 1 ? '' : 's'} added. Redeem them below to create draw entries.` });
      await useAuthStore.getState().refreshBootstrap();
      haptics.notification('success');
      onPurchased?.();
    } catch (err: unknown) {
      setMessage({ type: 'error', text: getUserFacingError(err, 'Ticket purchase could not be completed. Please try again.') });
      haptics.notification('error');
    } finally {
      setBuyingId(null);
    }
  };

  return (
    <Card variant="default" padding="md" className="mb-4 overflow-hidden border-gold/20 bg-[radial-gradient(circle_at_92%_8%,rgba(240,188,70,.16),transparent_34%)]">
      <CardContent className="space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded-full border border-gold/30 bg-gold/10 px-2 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-gold">Step 1 · credits</span>
              <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-mist">Live draw access</span>
            </div>
            <h4 className="mt-2 font-bold text-paper">Purchase ticket credits</h4>
            <p className="mt-1 max-w-md text-xs leading-relaxed text-mist">Credits are added to your verified balance first. Redeem them in Step 2 below to create confirmed draw entries without another wallet debit.</p>
          </div>
          <div className="grid h-12 w-16 shrink-0 place-items-center rounded-xl border border-gold/30 bg-ink/60 shadow-[0_10px_28px_rgba(0,0,0,.18)]">
            <LuckyTicketGlyph className="h-9 w-12" />
          </div>
        </div>
        {message && (
          <p className={`rounded-lg border px-3 py-2 text-xs leading-relaxed ${message.type === 'success' ? 'border-success/25 bg-success/10 text-success' : 'border-danger/25 bg-danger/10 text-danger'}`} role="status">
            {message.text}
          </p>
        )}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {bundles.map((bundle) => (
            <button
              key={bundle.id}
              onClick={() => handleBuy(bundle)}
              disabled={buyingId === bundle.id}
              className="group relative overflow-hidden rounded-xl border border-gold/20 bg-ink/80 p-3 text-center transition-[transform,background-color,border-color] duration-200 hover:-translate-y-0.5 hover:border-gold/50 hover:bg-surface active:scale-[.98] disabled:opacity-50"
            >
              <span className="absolute inset-x-4 top-0 h-px bg-gradient-to-r from-transparent via-gold/70 to-transparent" aria-hidden="true" />
              <div className="mx-auto mb-1 flex justify-center opacity-90"><LuckyTicketGlyph className="h-7 w-10" title="" /></div>
              <p className="text-lg font-bold text-gold">{bundle.quantity}</p>
              <p className="text-[11px] text-mist">ticket credit{bundle.quantity === 1 ? '' : 's'}</p>
              <p className="mt-1 text-sm font-semibold text-paper">
                {bundle.priceCurrency === 'usdt' ? '$' : ''}
                {bundle.priceCurrency === 'usdt' ? bundle.priceAmount.toFixed(2) : bundle.priceAmount}
                {bundle.priceCurrency !== 'usdt' ? ` ${bundle.priceCurrency}` : ''}
              </p>
            </button>
          ))}
        </div>
      </CardContent>
    </Card>
  );
};

export default TicketBundlesCard;
