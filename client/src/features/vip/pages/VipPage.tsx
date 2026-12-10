import React, { useEffect, useState } from 'react';
// PAXI VIP command deck: premium graphite panels, Telegram-blue routes, and gold value cues.
// Tier pricing, duration, availability, and purchases remain exclusively server-authoritative.
import { useNavigate } from 'react-router-dom';
import { TopHeader } from '@/shared/layouts';
import { Card, CardContent, Button, Badge, SkeletonLoader, EmptyState } from '@/shared/components/ui';
import { haptics } from '@/lib/telegram/telegramClient';
import { useAuthStore } from '@stores/authStore';
import { getMyVipStatus, getVipTiers, purchaseVipTier, getVipTierAvailability } from '../services/vipService';
import type { VipStatus, VipTier } from '../types/vip.types';

const DEFAULT_TIER_TONE = { ring: '#f3bc3f', glow: '#a96a13', ink: '#fff4c9' };

const TIER_TONES: Record<string, { ring: string; glow: string; ink: string }> = {
  bronze: { ring: '#be8a51', glow: '#70431f', ink: '#ffd0a0' },
  silver: { ring: '#b7c4d3', glow: '#526579', ink: '#edf6ff' },
  gold: DEFAULT_TIER_TONE,
  platinum: { ring: '#79d7df', glow: '#216c78', ink: '#d7fcff' },
  diamond: { ring: '#bf92ff', glow: '#6635bc', ink: '#f0e7ff' },
};

function toneFor(code: string) {
  return TIER_TONES[code.toLowerCase()] ?? DEFAULT_TIER_TONE;
}

function VipCrest({ code, size = 72, active = false }: { code: string; size?: number; active?: boolean }): React.JSX.Element {
  const tone = toneFor(code);
  const id = `vip-crest-${code.toLowerCase().replace(/[^a-z0-9]/g, '')}-${size}`;
  return (
    <svg width={size} height={size} viewBox="0 0 88 88" role="img" aria-label={`${code} VIP crest`} className={active ? 'drop-shadow-[0_0_18px_rgba(243,188,63,0.32)]' : ''}>
      <defs>
        <linearGradient id={`${id}-metal`} x1="11" y1="9" x2="76" y2="80" gradientUnits="userSpaceOnUse">
          <stop stopColor={tone.ink} />
          <stop offset="0.42" stopColor={tone.ring} />
          <stop offset="1" stopColor={tone.glow} />
        </linearGradient>
        <radialGradient id={`${id}-core`} cx="44" cy="40" r="35" gradientUnits="userSpaceOnUse">
          <stop stopColor="#263653" />
          <stop offset="0.72" stopColor="#111a2a" />
          <stop offset="1" stopColor="#090d18" />
        </radialGradient>
        <filter id={`${id}-glow`} x="-35%" y="-35%" width="170%" height="170%">
          <feGaussianBlur stdDeviation="2" result="blur" />
          <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
      </defs>
      <path d="M44 4 75 18v24c0 20-12.5 33.5-31 42C25.5 75.5 13 62 13 42V18L44 4Z" fill={`url(#${id}-core)`} stroke={`url(#${id}-metal)`} strokeWidth="3" />
      <path d="M44 13 67 24v18c0 14.5-8.8 25.6-23 32.4C29.8 67.6 21 56.5 21 42V24l23-11Z" fill="none" stroke={tone.ring} strokeOpacity="0.45" />
      <path d="m29 42 8-11 7 7 7-7 8 11v13H29V42Z" fill={`url(#${id}-metal)`} filter={`url(#${id}-glow)`} />
      <path d="m32 40 5-7 7 6 7-6 5 7-5 7H37l-5-7Z" fill="#111827" />
      <path d="M44 22v19" stroke={tone.ink} strokeWidth="2" strokeLinecap="round" />
      <circle cx="44" cy="23" r="3" fill={tone.ink} />
      <path d="M30 61h28" stroke={tone.ring} strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function formatExpiry(value: string | null): string {
  if (!value) return 'Monthly access active';
  return `Ends ${new Date(value).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}`;
}

function tierTerm(tier: VipTier): string {
  return `${tier.durationDays ?? 30} days`;
}

export const VipPage: React.FC = () => {
  const navigate = useNavigate();
  const bootstrap = useAuthStore((s) => s.bootstrap);
  const refreshBootstrap = useAuthStore((s) => s.refreshBootstrap);
  const [status, setStatus] = useState<VipStatus | null>(null);
  const [tiers, setTiers] = useState<VipTier[]>([]);
  const [availability, setAvailability] = useState<Record<string, { activeHolders: number; slotsRemaining: number | null }>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [retryKey, setRetryKey] = useState(0);
  const [purchasingId, setPurchasingId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    let isMounted = true;
    setIsLoading(true);
    setLoadError(false);
    (async () => {
      try {
        const [vipStatus, vipTiers, vipAvailability] = await Promise.all([getMyVipStatus(), getVipTiers(), getVipTierAvailability()]);
        if (isMounted) {
          setStatus(vipStatus);
          setTiers(vipTiers);
          setAvailability(vipAvailability);
        }
      } catch (error) {
        console.error('Failed to load VIP data', error);
        if (isMounted) setLoadError(true);
      } finally {
        if (isMounted) setIsLoading(false);
      }
    })();
    return () => { isMounted = false; };
  }, [retryKey]);

  const balanceUsdt = parseFloat(bootstrap?.wallet.balanceUsdt ?? '0');
  const activeTierCode = status?.tierCode ?? 'gold';

  const handlePurchase = async (tier: VipTier) => {
    if (purchasingId) return;
    if (!tier.priceUsdt) return;
    if (balanceUsdt < tier.priceUsdt) {
      setMessage({ type: 'error', text: `You need $${tier.priceUsdt.toFixed(2)} USDT to continue.` });
      haptics.notification('error');
      return;
    }
    setPurchasingId(tier.id);
    setMessage(null);
    haptics.impact('medium');
    try {
      await purchaseVipTier(tier.id);
      setMessage({ type: 'success', text: `${tier.name} is now active.` });
      try {
        const [nextStatus, nextAvailability] = await Promise.all([getMyVipStatus(), getVipTierAvailability(), refreshBootstrap()]);
        setStatus(nextStatus);
        setAvailability(nextAvailability);
      } catch {
        setMessage({ type: 'success', text: `${tier.name} purchase confirmed. Your membership and balance are still updating; do not purchase again to refresh them.` });
      }
      haptics.notification('success');
    } catch (error: unknown) {
      setMessage({ type: 'error', text: error instanceof Error ? error.message : 'VIP purchase could not be completed.' });
      haptics.notification('error');
    } finally {
      setPurchasingId(null);
    }
  };

  return (
    <div className="min-h-screen bg-ink pb-24">
      <TopHeader title="VIP Membership" showBack onBack={() => navigate('/')} />
      <main className="mx-auto max-w-2xl space-y-5 px-4 py-5">
        <section className="relative overflow-hidden rounded-2xl border border-gold/35 bg-[radial-gradient(circle_at_88%_8%,rgba(243,188,63,0.18),transparent_34%),linear-gradient(135deg,rgba(16,25,43,0.98),rgba(10,14,26,0.98))] p-4 shadow-[0_20px_44px_rgba(0,0,0,0.3)]">
          <div className="absolute right-[-34px] top-[-38px] h-36 w-36 rounded-full border border-gold/15" />
          <div className="relative flex items-start gap-3">
            <VipCrest code={activeTierCode} size={74} active={Boolean(status?.isActive)} />
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-gold">VIP membership</p>
              {isLoading ? <SkeletonLoader count={1} variant="card" height="h-12" /> : status?.isActive ? (
                <>
                  <div className="mt-1 flex items-center gap-2"><h1 className="truncate text-2xl font-black tracking-tight text-paper">{status.tierName}</h1><Badge variant="success" size="sm">Active</Badge></div>
                  <p className="mt-1 text-xs text-paper/65">{formatExpiry(status.expiresAt)} · renew monthly to keep access.</p>
                </>
              ) : (
                <>
                  <h1 className="mt-1 text-2xl font-black tracking-tight text-paper">Build with VIP</h1>
                  <p className="mt-1 text-xs text-paper/65">Choose a monthly tier to unlock added progression benefits.</p>
                </>
              )}
            </div>
          </div>
          <div className="relative mt-4 grid grid-cols-3 gap-2 border-t border-white/8 pt-3 text-center">
            <div><p className="text-[9px] font-bold uppercase tracking-[0.13em] text-mist">Term</p><p className="mt-1 text-sm font-bold text-paper">30 days</p></div>
            <div><p className="text-[9px] font-bold uppercase tracking-[0.13em] text-mist">Mining</p><p className="mt-1 text-sm font-bold text-gold">{status?.miningMultiplier ? `${status.miningMultiplier}x` : 'Tier based'}</p></div>
            <div><p className="text-[9px] font-bold uppercase tracking-[0.13em] text-mist">XP boost</p><p className="mt-1 text-sm font-bold text-blue-200">{status?.xpMultiplier ? `${status.xpMultiplier}x` : 'Tier based'}</p></div>
          </div>
        </section>

        {message && <p role={message.type === 'success' ? 'status' : 'alert'} className={`rounded-xl border px-3 py-2 text-sm ${message.type === 'success' ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-100' : 'border-red-500/35 bg-red-500/10 text-red-100'}`}>{message.text}</p>}

        <div className="flex items-end justify-between gap-3 px-1">
          <div><p className="text-[10px] font-bold uppercase tracking-[0.18em] text-gold">Monthly access</p><h2 className="mt-1 text-lg font-black text-paper">Choose your tier</h2></div>
          <p className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-mist">Balance ${balanceUsdt.toFixed(2)} USDT</p>
        </div>

        {isLoading ? <SkeletonLoader count={3} variant="card" height="h-32" /> : loadError ? (
          <EmptyState title="VIP data unavailable" description="Membership, pricing, or availability could not be loaded. Please try again before purchasing." icon="⚠️" action={{ label: 'Try again', onClick: () => setRetryKey((key) => key + 1) }} />
        ) : tiers.length === 0 ? (
          <EmptyState title="VIP tiers unavailable" description="No active monthly tier is available right now." icon="♛" />
        ) : (
          <div className="space-y-3">
            {tiers.map((tier) => {
              const isCurrentTier = status?.isActive && status.tierCode === tier.code;
              const slots = availability[tier.id];
              const isFull = !isCurrentTier && slots?.slotsRemaining === 0;
              const tone = toneFor(tier.code);
              return (
                <Card key={tier.id} variant="default" padding="md" className={`overflow-hidden border ${isCurrentTier ? 'border-gold/55 bg-gold/[0.045]' : 'border-white/10'}`}>
                  <CardContent className="relative space-y-3">
                    <div className="absolute right-0 top-0 h-16 w-16 rounded-bl-full opacity-40" style={{ background: `radial-gradient(circle at top right, ${tone.ring}, transparent 68%)` }} />
                    <div className="relative flex items-center justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3"><VipCrest code={tier.code} size={57} active={isCurrentTier} /><div className="min-w-0"><div className="flex items-center gap-2"><p className="truncate font-black text-paper">{tier.name}</p>{isCurrentTier && <span className="rounded-full border border-gold/40 bg-gold/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.12em] text-gold">Current</span>}</div><p className="mt-1 text-xs text-mist">{tierTerm(tier)} monthly access</p></div></div>
                      <p className="shrink-0 text-xl font-black text-gold">${tier.priceUsdt?.toFixed(2) ?? '—'}</p>
                    </div>
                    <div className="relative grid grid-cols-2 gap-2 text-xs"><div className="rounded-lg border border-white/8 bg-ink/45 px-3 py-2"><p className="text-[9px] font-bold uppercase tracking-[0.12em] text-mist">Mining</p><p className="mt-1 font-bold text-paper">{tier.miningMultiplier ? `${tier.miningMultiplier}x boost` : 'Included'}</p></div><div className="rounded-lg border border-white/8 bg-ink/45 px-3 py-2"><p className="text-[9px] font-bold uppercase tracking-[0.12em] text-mist">Progression</p><p className="mt-1 font-bold text-paper">{tier.xpMultiplier ? `${tier.xpMultiplier}x XP` : 'Included'}</p></div></div>
                    {slots?.slotsRemaining !== null && slots?.slotsRemaining !== undefined && <p className={`relative text-[11px] ${isFull ? 'text-red-300' : 'text-gold'}`}>{isFull ? 'This tier is currently full.' : `${slots.slotsRemaining.toLocaleString()} of ${(slots.activeHolders + slots.slotsRemaining).toLocaleString()} places available.`}</p>}
                    <Button variant={isCurrentTier ? 'secondary' : 'primary'} fullWidth isLoading={purchasingId === tier.id} disabled={isFull || purchasingId !== null} onClick={() => handlePurchase(tier)}>{isFull ? 'Tier full' : isCurrentTier ? `Extend ${tier.name}` : `Unlock ${tier.name}`}</Button>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}

        <section className="rounded-xl border border-blue-400/20 bg-blue-500/[0.06] p-4">
          <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-blue-200">Membership terms</p>
          <p className="mt-2 text-sm leading-6 text-paper/80">Every VIP tier runs for 30 days. Use your in-app USDT balance to activate or extend a tier.</p>
        </section>
      </main>
    </div>
  );
};

export default VipPage;
