import React, { useState, useEffect, useCallback, useMemo } from 'react';
/** PAXI dark-gold Lucky Draw: paid and ticket-credit entries remain server-confirmed, visually distinct, and recovery-first. */
import { useNavigate } from 'react-router-dom';
import { TopHeader } from '@/shared/layouts';
import { Card, CardContent, Button, SkeletonLoader, EmptyState } from '@/shared/components/ui';
import { useAuthStore } from '@stores/authStore';
import { haptics } from '@/lib/telegram/telegramClient';
import { configService } from '@/lib/config/configService';
import { LuckyDrawService } from '../services/luckyDrawService';
import { TicketBundlesCard } from '../components/TicketBundlesCard';
import type { LuckyDrawEvent, LuckyDrawPrize, UserLuckyDrawEntry, LuckyDrawTopEntrant } from '../services/luckyDrawService';
import { formatWholeNumber, toFiniteNumber } from '@/shared/utils/numberUtils';
import { getUserFacingError } from '@/shared/utils/getUserFacingError';
import { getMyTicketBalance } from '../services/ticketBundleService';
import { LuckyTicketGlyph } from '../components/LuckyTicketGlyph';

export const LuckyDrawPage: React.FC = () => {
  const navigate = useNavigate();
  const bootstrap = useAuthStore((s) => s.bootstrap);
  const refreshBootstrap = useAuthStore((s) => s.refreshBootstrap);

  const [isLoading, setIsLoading] = useState(true);
  const [activeEvent, setActiveEvent] = useState<LuckyDrawEvent | null>(null);
  const [prizes, setPrizes] = useState<LuckyDrawPrize[]>([]);
  const [userEntry, setUserEntry] = useState<UserLuckyDrawEntry | null>(null);
  const [timeLeft, setTimeLeft] = useState('');
  const [countdownSeconds, setCountdownSeconds] = useState(0);
  const [isBuying, setIsBuying] = useState(false);
  const [costPerTicket, setCostPerTicket] = useState(200);
  const [showPurchaseModal, setShowPurchaseModal] = useState(false);
  const [purchaseCount, setPurchaseCount] = useState(1);
  const [purchaseSource, setPurchaseSource] = useState<'wallet' | 'ticket_credits'>('wallet');
  const [eventLoadError, setEventLoadError] = useState<string | null>(null);
  const [ticketBalance, setTicketBalance] = useState<number | null>(null);
  const [purchaseNotice, setPurchaseNotice] = useState<string | null>(null);
  const [topEntrants, setTopEntrants] = useState<LuckyDrawTopEntrant[]>([]);
  const [entryLoadError, setEntryLoadError] = useState(false);
  const [prizesLoadError, setPrizesLoadError] = useState(false);
  const [standingsLoadError, setStandingsLoadError] = useState(false);
  const [retryKey, setRetryKey] = useState(0);

  // Load event data on mount with timeout protection
  useEffect(() => {
    let cancelled = false;

    const loadData = async () => {
      setIsLoading(true);
      setEventLoadError(null);
      setEntryLoadError(false);
      setPrizesLoadError(false);
      setStandingsLoadError(false);
      setUserEntry(null);

      // Try to get active event from DB with a timeout
      try {
        const timeoutPromise = new Promise<null>((_, reject) =>
          setTimeout(() => reject(new Error('DB timeout')), 5000)
        );

        const eventPromise = LuckyDrawService.getActiveEvent();
        const event = await Promise.race([eventPromise, timeoutPromise]);

        if (cancelled) return;

        if (event) {
          setActiveEvent(event);
          setCostPerTicket(toFiniteNumber(event.entryCostAmount));

          // Try to get prizes
          try {
            const eventPrizes = await Promise.race([
              LuckyDrawService.getEventPrizes(event.id),
              new Promise<[]>((_, reject) => setTimeout(() => reject(new Error('timeout')), 3000)),
            ]);
            if (!cancelled) {
              setPrizes(eventPrizes);
            }
          } catch {
            if (!cancelled) { setPrizes([]); setPrizesLoadError(true); }
          }

          // Get user's entry (don't block on this)
          try {
            const entry = await Promise.race([
              LuckyDrawService.getUserEntry(event.id),
              new Promise<null>((_, reject) => setTimeout(() => reject(new Error('timeout')), 3000)),
            ]);
            if (!cancelled) setUserEntry(entry);
          } catch {
            if (!cancelled) setEntryLoadError(true);
          }

          try {
            const leaders = await Promise.race([
              LuckyDrawService.getTopEntrants(event.id),
              new Promise<LuckyDrawTopEntrant[]>((_, reject) => setTimeout(() => reject(new Error('timeout')), 3000)),
            ]);
            if (!cancelled) setTopEntrants(leaders);
          } catch {
            if (!cancelled) { setTopEntrants([]); setStandingsLoadError(true); }
          }
        } else {
          if (!cancelled) {
            setActiveEvent(null);
            setPrizes([]);
            setTopEntrants([]);
          }
        }
      } catch (err) {
        console.error('Failed to load lucky draw data:', err);
        if (!cancelled) {
          setActiveEvent(null);
          setPrizes([]);
          setEventLoadError(getUserFacingError(err, 'Live draw data is temporarily unavailable. Please try again shortly.'));
        }
      }

      if (!cancelled) setIsLoading(false);
    };

    loadData();
    return () => { cancelled = true; };
  }, [bootstrap?.profile.id, retryKey]);

  useEffect(() => {
    if (!bootstrap) return;
    let cancelled = false;
    getMyTicketBalance()
      .then((balance) => {
        if (!cancelled) setTicketBalance(Number.isFinite(balance) ? balance : 0);
      })
      .catch(() => {
        if (!cancelled) setTicketBalance(null);
      });
    return () => { cancelled = true; };
  }, [bootstrap]);

  // Countdown timer
  useEffect(() => {
    if (!activeEvent) return;

    const updateTimer = () => {
      const { formatted, seconds } = LuckyDrawService.calculateTimeLeft(activeEvent.endsAt);
      setTimeLeft(formatted);
      setCountdownSeconds(seconds);
    };

    updateTimer();
    const interval = setInterval(updateTimer, 1000);
    return () => clearInterval(interval);
  }, [activeEvent]);

  const entryCurrency = useMemo(() => activeEvent?.entryCurrency?.toLowerCase() || 'points', [activeEvent?.entryCurrency]);
  const entryCurrencyLabel = entryCurrency === 'usdt' ? 'USDT' : ['paxi', 'tokens'].includes(entryCurrency) ? 'PAXI' : 'PTS';
  const availableEntryBalance = useMemo(() => {
    if (entryCurrency === 'usdt') return toFiniteNumber(bootstrap?.wallet.balanceUsdt);
    if (['paxi', 'tokens'].includes(entryCurrency)) return toFiniteNumber(bootstrap?.wallet.balanceTokens);
    return toFiniteNumber(bootstrap?.wallet.balancePoints);
  }, [bootstrap?.wallet.balancePoints, bootstrap?.wallet.balanceTokens, bootstrap?.wallet.balanceUsdt, entryCurrency]);
  const formatEntryAmount = useCallback((amount: number) => {
    if (entryCurrency === 'usdt') return toFiniteNumber(amount).toFixed(2);
    return formatWholeNumber(amount);
  }, [entryCurrency]);
  const formatPrizeAmount = useCallback((amount: number, currency: string) => {
    const safeAmount = toFiniteNumber(amount);
    const normalizedCurrency = currency.toLowerCase();
    if (normalizedCurrency === 'usdt') {
      const rendered = Number.isInteger(safeAmount)
        ? safeAmount.toFixed(0)
        : safeAmount.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
      return `${rendered} USDT`;
    }
    if (['paxi', 'tokens'].includes(normalizedCurrency)) return `${formatWholeNumber(safeAmount)} PAXI`;
    return `${formatWholeNumber(safeAmount)} PTS`;
  }, []);

  const getPurchaseBlockReason = useCallback((count: number): string | null => {
    if (!bootstrap || !activeEvent) return 'The live draw is no longer available. Refresh this page and try again.';
    if (new Date(activeEvent.endsAt).getTime() <= Date.now()) return 'This draw has ended. Refresh to check for the next draw.';
    if (entryLoadError) return 'Your saved entry total is unavailable. Refresh before buying more tickets.';
    const totalCost = costPerTicket * count;
    if (availableEntryBalance < totalCost) return `You need ${formatEntryAmount(totalCost)} ${entryCurrencyLabel} for ${count} ticket${count === 1 ? '' : 's'}, but your wallet has ${formatEntryAmount(availableEntryBalance)} ${entryCurrencyLabel}.`;
    if (activeEvent.maxEntriesPerUser && (userEntry?.entryCount ?? 0) + count > activeEvent.maxEntriesPerUser) {
      return `This draw allows up to ${activeEvent.maxEntriesPerUser} tickets per account. You currently hold ${userEntry?.entryCount ?? 0}.`;
    }
    return null;
  }, [activeEvent, availableEntryBalance, bootstrap, costPerTicket, entryCurrencyLabel, entryLoadError, formatEntryAmount, userEntry]);

  const getTicketCreditBlockReason = useCallback((count: number): string | null => {
    if (!bootstrap || !activeEvent) return 'The live draw is no longer available. Refresh this page and try again.';
    if (new Date(activeEvent.endsAt).getTime() <= Date.now()) return 'This draw has ended. Refresh to check for the next draw.';
    if (entryLoadError) return 'Your saved entry total is unavailable. Refresh before redeeming more credits.';
    if (ticketBalance === null) return 'Your ticket-credit balance is still loading. Please try again in a moment.';
    if (ticketBalance < count) return `You need ${count} ticket credit${count === 1 ? '' : 's'}, but only ${ticketBalance} ${ticketBalance === 1 ? 'is' : 'are'} available.`;
    if (activeEvent.maxEntriesPerUser && (userEntry?.entryCount ?? 0) + count > activeEvent.maxEntriesPerUser) {
      return `This draw allows up to ${activeEvent.maxEntriesPerUser} tickets per account. You currently hold ${userEntry?.entryCount ?? 0}.`;
    }
    return null;
  }, [activeEvent, bootstrap, entryLoadError, ticketBalance, userEntry]);

  const canBuy = useMemo(() => !getPurchaseBlockReason(purchaseCount), [getPurchaseBlockReason, purchaseCount]);

  const handleBuyTickets = useCallback(async () => {
    if (isBuying) return;
    const blockedReason = purchaseSource === 'ticket_credits'
      ? getTicketCreditBlockReason(purchaseCount)
      : getPurchaseBlockReason(purchaseCount);
    if (!activeEvent || blockedReason) {
      setPurchaseNotice(blockedReason ?? 'The draw is unavailable. Please refresh and try again.');
      haptics.impact('heavy');
      return;
    }

    setIsBuying(true);
    haptics.impact('medium');

    try {
      const result = purchaseSource === 'ticket_credits'
        ? await LuckyDrawService.enterDrawWithTicketCredits(activeEvent.id, purchaseCount)
        : await LuckyDrawService.enterDraw(activeEvent.id, purchaseCount);

      if (result.success && result.entry) {
        setShowPurchaseModal(false);
        const persistedEntry = await LuckyDrawService.getUserEntry(activeEvent.id).catch(() => null);
        if (!persistedEntry) {
          setEntryLoadError(true);
          setPurchaseNotice('Your entry response arrived, but the saved total could not be re-read. Check your wallet and refresh before entering again.');
          haptics.impact('heavy');
          return;
        }
        setUserEntry(persistedEntry);
        haptics.notification('success');
        setPurchaseNotice(purchaseSource === 'ticket_credits'
          ? `${purchaseCount} ticket credit${purchaseCount === 1 ? '' : 's'} redeemed. Your verified entry total is now ${persistedEntry.entryCount}.`
          : `${purchaseCount} paid ticket${purchaseCount === 1 ? '' : 's'} confirmed. Your verified entry total is now ${persistedEntry.entryCount}.`);
        setShowPurchaseModal(false);
        setPurchaseCount(1);
        await getMyTicketBalance().then(setTicketBalance).catch(() => setTicketBalance(null));
        await LuckyDrawService.getTopEntrants(activeEvent.id).then(setTopEntrants).catch(() => setTopEntrants([]));
        try {
          await refreshBootstrap();
        } catch {
          setPurchaseNotice(`Entry confirmed. Your verified total is ${persistedEntry.entryCount}. Balance is still updating; do not enter again to refresh it.`);
        }
      } else {
        haptics.impact('heavy');
        setShowPurchaseModal(false);
        setPurchaseNotice(result.error || 'Entry could not be confirmed. Check your wallet and saved entries before trying again.');
      }
    } catch (err) {
      setShowPurchaseModal(false);
      setPurchaseNotice(getUserFacingError(err, 'Entry could not be confirmed. Check your wallet and saved entries before trying again.'));
      haptics.impact('heavy');
    } finally {
      setIsBuying(false);
    }
  }, [activeEvent, getPurchaseBlockReason, getTicketCreditBlockReason, isBuying, purchaseCount, purchaseSource, refreshBootstrap]);

  const openPurchaseModal = useCallback((count: number, source: 'wallet' | 'ticket_credits' = 'wallet') => {
    if (!activeEvent) return;
    const blockedReason = source === 'ticket_credits' ? getTicketCreditBlockReason(count) : getPurchaseBlockReason(count);
    if (blockedReason) {
      setPurchaseNotice(blockedReason);
      haptics.impact('heavy');
      return;
    }
    setPurchaseNotice(null);
    setPurchaseCount(count);
    setPurchaseSource(source);
    setShowPurchaseModal(true);
    haptics.selection();
  }, [activeEvent, getPurchaseBlockReason, getTicketCreditBlockReason]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-ink pb-24">
        <TopHeader title="Lucky Draw" showBack onBack={() => navigate('/')} />
        <main className="mx-auto max-w-2xl px-4 py-6 space-y-4">
          <SkeletonLoader count={3} variant="card" height="h-32" />
        </main>
      </div>
    );
  }

  if (!bootstrap) {
    return (
      <div className="min-h-screen bg-ink pb-24">
        <TopHeader title="Lucky Draw" showBack onBack={() => navigate('/')} />
        <main className="mx-auto max-w-2xl px-4 py-6 space-y-4">
          <SkeletonLoader count={3} variant="card" height="h-32" />
        </main>
      </div>
    );
  }

  const luckyDrawEnabled = configService.get('luckyDrawEnabled');
  if (luckyDrawEnabled === false) {
    return (
      <div className="min-h-screen bg-ink pb-24">
        <TopHeader title="Lucky Draw" showBack onBack={() => navigate('/')} />
        <main className="mx-auto max-w-2xl px-4 py-6">
          <EmptyState
            title="Lucky Draw Disabled"
            description="This feature is currently under maintenance."
            icon="🎫"
          />
        </main>
      </div>
    );
  }

  if (!activeEvent) {
    return (
      <div className="min-h-screen bg-ink pb-24">
        <TopHeader title="Lucky Draw" showBack onBack={() => navigate('/')} />
        <main className="mx-auto max-w-2xl px-4 py-6 space-y-4">
          <Card variant="default" padding="md" className="overflow-hidden border-gold/20 bg-[radial-gradient(circle_at_88%_18%,rgba(240,188,70,.16),transparent_32%)]">
            <CardContent className="flex items-center justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-gold">Ticket credits</p>
                <p className="mt-1 text-sm text-paper">{ticketBalance === null ? 'Balance unavailable until the next refresh.' : `${formatWholeNumber(ticketBalance)} credit${ticketBalance === 1 ? '' : 's'} held`}</p>
                <p className="mt-1 text-xs text-mist">Checkout is paused until an administrator starts a live draw. Existing credits remain on your account.</p>
              </div>
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-gold/25 bg-gold/10 text-xl text-gold" aria-hidden="true">◈</span>
            </CardContent>
          </Card>
          <EmptyState
            title={eventLoadError ? 'Lucky Draw temporarily unavailable' : 'No Active Draw'}
            description={eventLoadError ?? 'There is no lucky draw event currently running. Check back soon!'}
            icon="🎫"
            action={{ label: 'Refresh draw', onClick: () => setRetryKey((key) => key + 1) }}
          />
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-ink pb-24">
      <TopHeader title="Lucky Draw" showBack onBack={() => navigate('/')} />

      <main className="mx-auto max-w-2xl px-4 py-6 space-y-6">
        <TicketBundlesCard onPurchased={() => { void getMyTicketBalance().then(setTicketBalance).catch(() => setTicketBalance(null)); }} />

        {/* Event Banner */}
        <Card variant="gradient" padding="lg" className="text-center">
          <CardContent className="space-y-4">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-gold/20 border border-gold/40">
              <span className="w-2 h-2 rounded-full bg-green-400 animate-pulse" />
              <span className="text-xs font-medium text-gold">{countdownSeconds > 0 ? 'LIVE DRAW' : 'DRAW ENDED'}</span>
            </div>
            <h3 className="text-xl font-bold text-white">{activeEvent.name}</h3>
            <div className="text-4xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-yellow-400 via-orange-400 to-red-400">
              See prize tiers below
            </div>
            <p className="text-sm text-slate-400">Prizes retain their own currencies; unlike currencies are not added together.</p>
            <div className="flex items-center justify-center gap-4 text-xs text-slate-400">
              <span>Cost: {formatEntryAmount(costPerTicket)} {entryCurrencyLabel} per ticket</span>
              <span>•</span>
              <span>{activeEvent.totalEntries} entries</span>
            </div>
          </CardContent>
        </Card>

        {/* Countdown */}
        <Card variant="default" padding="lg" className="text-center">
          <CardContent className="space-y-3">
            <p className="text-sm text-slate-400 uppercase tracking-wider">Draw Ends In</p>
            <p className="text-3xl font-mono font-bold text-blue-400">{timeLeft}</p>
            <div className="w-full bg-slate-700 rounded-full h-2">
              <div
                className="bg-gradient-to-r from-blue-500 to-cyan-400 h-2 rounded-full transition-all duration-1000"
                style={{ width: `${countdownSeconds > 0 ? Math.min(100, (countdownSeconds / 86400) * 100) : 0}%` }}
              />
            </div>
          </CardContent>
        </Card>

        {/* Verified entry and ticket-credit balances */}
        <Card variant="default" padding="md" className="overflow-hidden border-gold/20 bg-[linear-gradient(115deg,rgba(240,188,70,.10),transparent_45%)]">
          <CardContent className="grid grid-cols-[auto_1fr_auto] items-center gap-3">
            <div className="grid h-12 w-16 place-items-center rounded-xl border border-gold/30 bg-ink/70">
              <LuckyTicketGlyph className="h-9 w-12" />
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.13em] text-gold">Verified draw position</p>
              <p className="mt-1 text-sm font-medium text-paper">{entryLoadError ? 'Your saved entry total is unavailable' : userEntry ? `${formatWholeNumber(userEntry.entryCount)} confirmed entr${userEntry.entryCount === 1 ? 'y' : 'ies'}` : 'No confirmed entries yet'}</p>
              <p className="mt-1 text-xs text-mist">{ticketBalance === null ? 'Ticket-credit balance loading…' : `${formatWholeNumber(ticketBalance)} unredeemed ticket credit${ticketBalance === 1 ? '' : 's'} available`}</p>
            </div>
            {userEntry && (
              <div className="text-right">
                <p className="text-[10px] uppercase tracking-[0.1em] text-mist">Wallet paid</p>
                <p className="mt-1 text-base font-bold text-gold">{formatEntryAmount(userEntry.totalPaid)} {userEntry.currency?.toUpperCase() || entryCurrencyLabel}</p>
              </div>
            )}
          </CardContent>
        </Card>

        {(entryLoadError || prizesLoadError || standingsLoadError) && <div role="alert" className="rounded-xl border border-amber-400/30 p-3 text-xs text-amber-100"><p>Some draw data could not be loaded. Unavailable totals are not shown as zero.</p><Button variant="secondary" size="sm" className="mt-2" onClick={() => setRetryKey((key) => key + 1)}>Refresh draw</Button></div>}

        {/* Buy Tickets */}
        <Card variant="default" padding="lg">
          <CardContent className="space-y-4">
            <div className="flex items-end justify-between gap-3">
              <div>
                <h3 className="font-semibold text-white">Enter the Draw</h3>
                <p className="mt-1 text-xs text-slate-400">Available now: <span className="font-semibold text-gold">{formatEntryAmount(availableEntryBalance)} {entryCurrencyLabel}</span></p>
              </div>
              <span className="rounded-full border border-blue-400/20 bg-blue-500/10 px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.11em] text-blue-100">Live checkout</span>
            </div>
            {purchaseNotice && (
              <div role="alert" className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-2.5 text-xs leading-relaxed text-amber-100">
                {purchaseNotice}
                <button type="button" onClick={() => navigate('/wallet')} className="ml-2 font-semibold text-gold underline decoration-gold/50 underline-offset-2">View wallet</button>
              </div>
            )}
            <div className="grid grid-cols-3 gap-3">
              {[1, 5, 10].map((count) => (
                <button
                  key={count}
                  onClick={() => openPurchaseModal(count)}
                  aria-describedby={getPurchaseBlockReason(count) ? 'lucky-draw-purchase-guidance' : undefined}
                  className={`flex flex-col items-center rounded-xl border p-3 transition-all ${
                    !getPurchaseBlockReason(count)
                      ? 'border-gold/40 bg-gold/10 hover:bg-gold/20 active:scale-95'
                      : 'border-slate-700 bg-slate-800/80 opacity-75'
                  }`}
                >
                  <span className="text-xl font-bold text-white">{count}</span>
                  <span className="text-xs text-slate-400">
                    {count === 1 ? 'Ticket' : 'Tickets'}
                  </span>
                  <span className="text-xs text-gold mt-1">{formatEntryAmount(count * costPerTicket)} {entryCurrencyLabel}</span>
                </button>
              ))}
            </div>
            {!canBuy && <p id="lucky-draw-purchase-guidance" className="text-xs text-amber-200">Choose a ticket quantity within your current {entryCurrencyLabel} balance to continue.</p>}
            <div className="rounded-xl border border-gold/20 bg-gold/5 p-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.11em] text-gold">Step 2 · redeem ticket credits</p>
                  <p className="mt-1 text-xs leading-relaxed text-mist">
                    {ticketBalance === null ? 'Loading your available credits…' : `${formatWholeNumber(ticketBalance)} credit${ticketBalance === 1 ? '' : 's'} available. Redemption creates verified draw entries without another wallet debit.`}
                  </p>
                </div>
                <span className="grid h-10 w-14 shrink-0 place-items-center rounded-lg border border-gold/25 bg-ink/50" aria-hidden="true"><LuckyTicketGlyph className="h-7 w-10" title="" /></span>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2">
                {[1, 5, 10].map((count) => {
                  const blockedReason = getTicketCreditBlockReason(count);
                  return (
                    <button
                      key={`credit-${count}`}
                      type="button"
                      onClick={() => openPurchaseModal(count, 'ticket_credits')}
                      disabled={Boolean(blockedReason)}
                      className="rounded-lg border border-gold/25 bg-ink/50 px-2 py-2 text-center transition-colors enabled:hover:bg-gold/10 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <span className="block text-sm font-bold text-paper">Redeem {count}</span>
                      <span className="mt-0.5 block text-[10px] uppercase tracking-[0.08em] text-gold">credit{count === 1 ? '' : 's'}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Prize Tiers */}
        <Card variant="default" padding="lg">
          <CardContent className="space-y-4">
            <h3 className="font-semibold text-white">Prize Tiers</h3>
            <div className="space-y-3">
              {prizesLoadError ? <p className="text-sm text-mist">Prize tiers are unavailable.</p> : prizes.length === 0 ? <p className="text-sm text-mist">No prize tiers configured.</p> : prizes.map((prize) => (
                <div
                  key={prize.id}
                  className={`flex items-center justify-between rounded-xl p-3 border ${
                    prize.rank === 1
                      ? 'bg-yellow-500/10 border-yellow-500/30'
                      : prize.rank === 2
                      ? 'bg-slate-400/10 border-slate-400/30'
                      : prize.rank === 3
                      ? 'bg-amber-700/10 border-amber-700/30'
                      : 'bg-slate-700/20 border-slate-600/30'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className="text-lg">
                      {prize.rank === 1 ? '🥇' : prize.rank === 2 ? '🥈' : prize.rank === 3 ? '🥉' : '🎖️'}
                    </span>
                    <div>
                      <p className="text-sm font-medium text-white">#{prize.rank} {prize.label}</p>
                      <p className="text-xs text-slate-400">
                        {Math.max(0, prize.quantityAvailable - prize.quantityWon)} winner slot{prize.quantityAvailable - prize.quantityWon === 1 ? '' : 's'}
                      </p>
                    </div>
                  </div>
                  <span className="text-sm font-bold text-gold">{formatPrizeAmount(prize.value, prize.currencyType)}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Server-derived top-ten entry ranking */}
        <Card variant="default" padding="lg" className="overflow-hidden border-blue-400/15 bg-[radial-gradient(circle_at_92%_8%,rgba(76,145,255,.14),transparent_34%)]">
          <CardContent className="space-y-4">
            <div className="flex items-end justify-between gap-3">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-blue-200">Live standings</p>
                <h3 className="mt-1 font-semibold text-paper">Top 10 entrants</h3>
              </div>
              <span className="rounded-full border border-blue-300/20 bg-blue-400/10 px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-blue-100">Verified totals</span>
            </div>
            {standingsLoadError ? <p className="text-sm text-mist">Standings are unavailable.</p> : topEntrants.length > 0 ? (
              <div className="divide-y divide-white/5 overflow-hidden rounded-xl border border-white/5 bg-ink/35">
                {topEntrants.map((entrant) => (
                  <div key={`${entrant.rank}-${entrant.userName}`} className={`flex items-center gap-3 px-3 py-3 ${entrant.isCurrentUser ? 'bg-gold/10' : ''}`}>
                    <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg text-xs font-bold ${entrant.rank <= 3 ? 'bg-gold/15 text-gold' : 'bg-white/5 text-mist'}`}>#{entrant.rank}</span>
                    <span className="min-w-0 flex-1 truncate text-sm font-medium text-paper">{entrant.userName}{entrant.isCurrentUser ? ' · You' : ''}</span>
                    <span className="text-xs font-semibold text-gold">{formatWholeNumber(entrant.entryCount)} ticket{entrant.entryCount === 1 ? '' : 's'}</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-white/10 bg-ink/30 px-4 py-5 text-center">
                <p className="text-sm font-medium text-paper">Standings will appear after the first confirmed entry.</p>
                <p className="mt-1 text-xs leading-relaxed text-mist">Only server-confirmed entry counts are shown here; ticket credits alone do not create a ranking entry.</p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* How It Works */}
        <Card variant="default" padding="md">
          <CardContent>
            <h4 className="text-sm font-semibold text-paper mb-3">How Lucky Draw Works</h4>
            <div className="space-y-2 text-xs text-slate-400">
              <p>1. Enter with {entryCurrencyLabel} ({formatEntryAmount(costPerTicket)} {entryCurrencyLabel} each) or redeem existing ticket credits</p>
              <p>2. More confirmed tickets = higher chance of winning</p>
              <p>3. Winners are selected randomly when the draw ends</p>
              <p>4. Prizes are credited by the draw engine after settlement</p>
              {activeEvent.maxEntriesPerUser && (
                <p>5. Max {activeEvent.maxEntriesPerUser} tickets per user</p>
              )}
            </div>
          </CardContent>
        </Card>
      </main>

      {/* Purchase Confirmation Modal */}
      {showPurchaseModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4" onClick={() => { if (!isBuying) setShowPurchaseModal(false); }}>
          <div className="bg-slate-800 rounded-2xl p-6 max-w-sm w-full border border-gold/30 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="text-center space-y-4">
              <h3 className="text-lg font-bold text-white">{purchaseSource === 'ticket_credits' ? 'Redeem Ticket Credits' : 'Confirm Ticket Entry'}</h3>
              <div className="rounded-xl bg-slate-700/50 p-4">
                <p className="text-sm text-slate-400">You are entering with</p>
                <p className="text-3xl font-bold text-white">{purchaseCount} {purchaseCount === 1 ? 'Ticket' : 'Tickets'}</p>
                <p className="text-gold font-medium mt-2">
                  {purchaseSource === 'ticket_credits'
                    ? `${purchaseCount} ticket credit${purchaseCount === 1 ? '' : 's'} · no additional wallet debit`
                    : `Total: ${formatEntryAmount(purchaseCount * costPerTicket)} ${entryCurrencyLabel}`}
                </p>
              </div>
              {userEntry && activeEvent.maxEntriesPerUser && (
                <p className="text-xs text-slate-400">
                  After purchase: {userEntry.entryCount + purchaseCount}/{activeEvent.maxEntriesPerUser} tickets
                </p>
              )}
              {isBuying && (
                <div className="rounded-xl border border-gold/25 bg-gold/10 px-3 py-3 text-left" role="status" aria-live="polite">
                  <div className="flex items-center gap-3">
                    <span className="h-5 w-5 shrink-0 animate-spin rounded-full border-2 border-gold/25 border-t-gold" aria-hidden="true" />
                    <div>
                      <p className="text-sm font-semibold text-paper">Confirming your entry</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-mist">Please keep this screen open while the server verifies your ticket total.</p>
                    </div>
                  </div>
                </div>
              )}
              <div className="flex gap-3">
                <Button
                  variant="secondary"
                  size="md"
                  className="flex-1"
                  onClick={() => setShowPurchaseModal(false)}
                  disabled={isBuying}
                >
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  size="md"
                  className="flex-1"
                  isLoading={isBuying}
                  onClick={handleBuyTickets}
                >
                  {purchaseSource === 'ticket_credits' ? 'Redeem' : 'Confirm'}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default LuckyDrawPage;
