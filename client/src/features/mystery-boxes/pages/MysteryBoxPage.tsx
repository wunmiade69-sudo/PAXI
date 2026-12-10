import React, { useState, useEffect, useCallback, useRef } from 'react';
// PAXI Vault Collection: premium SVG reward containers over the authenticated,
// server-authoritative mystery-box inventory and opening flow.
import { useNavigate } from 'react-router-dom';
import { TopHeader } from '@/shared/layouts';
import { Card, CardContent, Button, SkeletonLoader, EmptyState } from '@/shared/components/ui';
import { useAuthStore } from '@stores/authStore';
import { haptics } from '@/lib/telegram/telegramClient';
import { MysteryBoxService } from '../services/mysteryBoxService';
import type { MysteryBoxReward, UserMysteryBox } from '../services/mysteryBoxService';
import { getUserFacingError } from '@/shared/utils/getUserFacingError';

type BoxRarity = 'bronze' | 'silver' | 'gold' | 'diamond';

const OPENING_SPARKLES = [
  { top: '18%', left: '22%', delay: '0s' },
  { top: '30%', left: '76%', delay: '0.18s' },
  { top: '64%', left: '16%', delay: '0.36s' },
  { top: '72%', left: '82%', delay: '0.54s' },
  { top: '48%', left: '92%', delay: '0.72s' },
  { top: '84%', left: '42%', delay: '0.9s' },
];

const rarityConfig: Record<BoxRarity, {
  color: string;
  borderColor: string;
  glowColor: string;
  icon: string;
  label: string;
  description: string;
}> = {
  bronze: {
    color: 'from-amber-700 to-amber-900',
    borderColor: 'border-amber-600',
    glowColor: 'shadow-amber-600/30',
    icon: '📦',
    label: 'Bronze Box',
    description: 'Verified points, items, and bonus rewards from the live pool',
  },
  silver: {
    color: 'from-slate-400 to-slate-600',
    borderColor: 'border-slate-500',
    glowColor: 'shadow-slate-500/30',
    icon: '🎁',
    label: 'Silver Box',
    description: 'A stronger live-pool reward reveal with verified balance sync',
  },
  gold: {
    color: 'from-yellow-500 to-yellow-700',
    borderColor: 'border-yellow-600',
    glowColor: 'shadow-yellow-600/30',
    icon: '✨',
    label: 'Gold Box',
    description: 'Premium live-pool rewards, including possible currency drops',
  },
  diamond: {
    color: 'from-cyan-400 to-blue-600',
    borderColor: 'border-cyan-500',
    glowColor: 'shadow-cyan-500/30',
    icon: '💎',
    label: 'Diamond Box',
    description: 'Legendary live-pool rewards with key protection',
  },
};

const boxPalette: Record<BoxRarity, { lid: string; body: string; trim: string; glow: string }> = {
  bronze: { lid: '#b56a32', body: '#63301d', trim: '#f0b15f', glow: '#d98a45' },
  silver: { lid: '#8da0b8', body: '#35465c', trim: '#d4e2f2', glow: '#a8c0df' },
  gold: { lid: '#f0bd45', body: '#8b5613', trim: '#fff0a8', glow: '#f5ce66' },
  diamond: { lid: '#56d6ec', body: '#25559a', trim: '#c5f7ff', glow: '#6de6f5' },
};

const BoxGlyph: React.FC<{ rarity: BoxRarity; className?: string }> = ({ rarity, className = '' }) => {
  const palette = boxPalette[rarity];
  return (
    <svg viewBox="0 0 96 84" className={className} aria-hidden="true">
      <path d="M17 30 25 15h46l8 15-7 9H24l-7-9Z" fill={palette.lid} stroke={palette.trim} strokeWidth="2" strokeLinejoin="round" />
      <path d="M23 38h50l-4 32H27l-4-32Z" fill={palette.body} stroke={palette.trim} strokeWidth="2" strokeLinejoin="round" />
      <path d="M25 39h46l-3 7H28l-3-7Z" fill={palette.glow} opacity=".3" />
      <path d="M43 17h10l4 53H39l4-53Z" fill={palette.trim} opacity=".84" />
      <path d="M35 54h26" stroke={palette.trim} strokeWidth="2" strokeLinecap="round" opacity=".75" />
      <rect x="42" y="33" width="12" height="13" rx="3" fill="#07101e" stroke={palette.trim} strokeWidth="2" />
      <circle cx="48" cy="39.5" r="2.2" fill={palette.glow} />
      <path d="m17 30 12 3m50-3-12 3" stroke={palette.trim} strokeWidth="1.6" strokeLinecap="round" opacity=".8" />
      <path d="m19 21 6 3m52-3-6 3" stroke={palette.glow} strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
};

const MysteryBoxCard: React.FC<{
  box: UserMysteryBox;
  onOpen: (box: UserMysteryBox) => void;
  isOpening: boolean;
  errorMessage?: string;
}> = ({ box, onOpen, isOpening, errorMessage }) => {
  const config = rarityConfig[box.rarity];

  const unavailable = box.quantity <= 0 || box.isOpened;

  return (
    <Card
      variant="default"
      padding="lg"
      className={`mb-4 overflow-hidden border ${config.borderColor}/60 transition-all duration-300 ${
        isOpening
          ? `border-gold/70 bg-gradient-to-br ${config.color}/20 shadow-2xl ${config.glowColor}`
          : unavailable
            ? 'border-slate-700/70 opacity-80'
            : 'border-slate-700/80 hover:border-gold/50 hover:shadow-xl'
      }`}
    >
      <CardContent className="space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.22em] text-gold/80">Mystery Box</p>
            <h3 className="text-lg font-bold text-white">{config.label}</h3>
            <p className="mt-1 text-xs leading-5 text-slate-400">{config.description}</p>
          </div>
          <div className="shrink-0 text-right">
            <div className="relative mx-auto h-16 w-20 drop-shadow-[0_12px_16px_rgba(0,0,0,0.35)]">
              <div aria-hidden="true" className="absolute inset-x-3 bottom-0 h-3 rounded-full blur-md" style={{ backgroundColor: `${boxPalette[box.rarity].glow}45` }} />
              <BoxGlyph rarity={box.rarity} className="relative h-full w-full" />
            </div>
            <p className="mt-1 text-[11px] font-medium text-slate-400">{box.quantity} available</p>
          </div>
        </div>

        {/* Requirements */}
        {box.requiresKey && !box.hasKey && (
          <div className="rounded-xl border border-red-700/50 bg-red-900/20 p-3">
            <p className="text-xs text-red-300">🔑 Key required to open this box</p>
          </div>
        )}

        {errorMessage && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3" role="alert">
            <p className="text-xs leading-5 text-red-200">{errorMessage}</p>
          </div>
        )}

        {/* Opened State with Reward */}
        {box.isOpened && box.reward ? (
          <div className="rounded-xl border border-emerald-400/30 bg-gradient-to-r from-emerald-900/30 to-green-900/30 p-4 text-center animate-in fade-in zoom-in">
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-emerald-200">Reward verified</p>
            <p className="text-2xl font-bold text-emerald-300">{box.reward.label}</p>
            <div className="mt-3 flex flex-wrap justify-center gap-2 text-xs text-slate-300">
              {box.reward.amount > 0 && <span className="rounded-full bg-emerald-400/10 px-2.5 py-1">+{box.reward.amount} {box.reward.currencyType?.toUpperCase() ?? ''}</span>}
              {box.reward.itemQuantity > 0 && <span className="rounded-full bg-gold/10 px-2.5 py-1">+{box.reward.itemQuantity} item</span>}
              {box.reward.xpAmount > 0 && <span className="rounded-full bg-cyan-400/10 px-2.5 py-1">+{box.reward.xpAmount} XP</span>}
              {box.reward.bonusLuckyDrawTickets > 0 && <span className="rounded-full bg-violet-400/10 px-2.5 py-1">+{box.reward.bonusLuckyDrawTickets} tickets</span>}
            </div>
          </div>
        ) : isOpening ? (
          <div className="relative flex h-36 items-center justify-center overflow-hidden rounded-2xl border border-gold/30 bg-slate-950/35">
            <div className={`absolute h-24 w-24 rounded-full bg-gradient-to-br ${config.color} opacity-20 blur-2xl`} />
            <div className="relative z-10 text-center">
              <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-2xl border border-gold/50 bg-slate-950/60 shadow-lg shadow-gold/20 animate-pulse">
                <BoxGlyph rarity={box.rarity} className="h-12 w-14" />
              </div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.28em] text-gold">Unlocking reward</p>
              <p className="mt-1 text-xs text-slate-400">Verifying your box securely</p>
            </div>
            <div className="absolute inset-0 overflow-hidden" aria-hidden="true">
              {OPENING_SPARKLES.map((sparkle, index) => (
                <span
                  key={index}
                  className="absolute h-1.5 w-1.5 rounded-full bg-gold animate-ping"
                  style={{ top: sparkle.top, left: sparkle.left, animationDelay: sparkle.delay, animationDuration: '1.1s' }}
                />
              ))}
            </div>
          </div>
        ) : (
          <Button
            variant="primary"
            size="md"
            fullWidth
            onClick={(e) => {
              e.stopPropagation();
              onOpen(box);
            }}
            disabled={unavailable || (box.requiresKey && !box.hasKey)}
          >
            {box.requiresKey && !box.hasKey
              ? '🔑 Key Required'
              : unavailable
                ? 'No boxes remaining'
                : `Open ${config.label}`}
          </Button>
        )}
      </CardContent>
    </Card>
  );
};

export const MysteryBoxPage: React.FC = () => {
  const navigate = useNavigate();
  const bootstrap = useAuthStore((s) => s.bootstrap);
  const refreshBootstrap = useAuthStore((s) => s.refreshBootstrap);
  const [boxes, setBoxes] = useState<UserMysteryBox[]>([]);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [rewardSyncPending, setRewardSyncPending] = useState(false);
  const [showReward, setShowReward] = useState<{ box: UserMysteryBox; reward: MysteryBoxReward } | null>(null);
  const [openError, setOpenError] = useState<{ boxId: string; message: string } | null>(null);
  const openingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (openingTimerRef.current) clearTimeout(openingTimerRef.current);
  }, []);

  const loadBoxes = useCallback(async () => {
    setIsLoading(true);
    setLoadError(false);
    try {
      const userBoxes = await MysteryBoxService.getUserBoxes();
      setBoxes(userBoxes);
      return true;
    } catch (err) {
      console.error('Failed to load mystery boxes:', err);
      setLoadError(true);
      return false;
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Load only from the signed-in user's authoritative inventory.
  useEffect(() => {
    void loadBoxes();
  }, [loadBoxes]);

  const handleOpenBox = useCallback(async (box: UserMysteryBox) => {
    if (openingId || box.quantity <= 0 || box.requiresKey && !box.hasKey) {
      haptics.impact('heavy');
      return;
    }

    haptics.impact('medium');
    setOpenError(null);
    setRewardSyncPending(false);
    setOpeningId(box.id);

    // Keep the reveal deliberate while the backend remains authoritative.
    const openDuration = 1800;

    openingTimerRef.current = setTimeout(async () => {
      try {
        // Call the backend to open the box
        const result = await MysteryBoxService.openBox(box.boxItemId);

        if ('error' in result) {
          const message = getUserFacingError(result.error, 'This box could not be opened. Please try again.');
          console.error('Failed to open box:', result.error);
          setOpenError({ boxId: box.id, message });
          haptics.impact('heavy');
        } else {
          // Success!
          haptics.notification('success');
          setShowReward({
            box,
            reward: {
              ...result.reward,
              label: result.rewardLabel || result.reward.label,
            },
          });
          // An opening is already committed. A failed refresh must not turn
          // the confirmed reward into a retryable opening failure.
          const [walletResult, boxesResult] = await Promise.allSettled([refreshBootstrap(), loadBoxes()]);
          setRewardSyncPending(walletResult.status === 'rejected' || boxesResult.status === 'rejected' || !boxesResult.value);
        }
      } catch (err) {
        const message = getUserFacingError(err, 'This box could not be opened. Check your connection and try again.');
        console.error('Error opening box:', err);
        setOpenError({ boxId: box.id, message });
        haptics.impact('heavy');
      } finally {
        openingTimerRef.current = null;
        setOpeningId(null);
      }
    }, openDuration);
  }, [openingId, loadBoxes, refreshBootstrap]);

  const handleCloseReward = () => {
    setShowReward(null);
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-ink pb-24">
        <TopHeader title="Mystery Boxes" showBack onBack={() => navigate('/')} />
        <main className="mx-auto max-w-2xl px-4 py-6 space-y-4">
          <SkeletonLoader count={3} variant="card" height="h-32" />
        </main>
      </div>
    );
  }

  if (!bootstrap) {
    return (
      <div className="min-h-screen bg-ink pb-24">
        <TopHeader title="Mystery Boxes" showBack onBack={() => navigate('/')} />
        <main className="mx-auto max-w-2xl px-4 py-6 space-y-4">
          <SkeletonLoader count={3} variant="card" height="h-32" />
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-ink pb-24">
      <TopHeader title="Mystery Boxes" showBack onBack={() => navigate('/')} />

      <main className="mx-auto max-w-2xl px-4 py-6 space-y-6">
        {/* Info Card */}
        <Card variant="gradient" padding="lg" className="overflow-hidden border border-gold/20 shadow-[0_18px_42px_rgba(3,2,12,0.20)]">
          <CardContent>
            <div className="flex items-start gap-3">
              <BoxGlyph rarity="gold" className="h-14 w-16 shrink-0 drop-shadow-[0_10px_14px_rgba(0,0,0,0.32)]" />
              <div>
                <h3 className="font-semibold text-white">How It Works</h3>
                <p className="text-sm text-slate-300 mt-1">
                  Open mystery boxes to discover rewards! Each rarity tier offers different rewards.
                  Higher rarity boxes have better rewards but some require keys.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Rarity Guide */}
        <Card variant="default" padding="md" className="border border-white/8 bg-surface/80">
          <CardContent>
            <h4 className="text-sm font-semibold text-paper mb-3">Vault rarity guide</h4>
            <div className="grid grid-cols-2 gap-2">
              {Object.entries(rarityConfig).map(([rarity, cfg]) => (
                <div key={rarity} className={`rounded-lg p-2 border ${cfg.borderColor} bg-opacity-10`}
                  style={{ backgroundColor: `${cfg.color.includes('amber') ? '#92400e' : cfg.color.includes('slate') ? '#475569' : cfg.color.includes('yellow') ? '#ca8a04' : '#0e7490'}15` }}
                >
                  <div className="flex items-center gap-2">
                    <BoxGlyph rarity={rarity as BoxRarity} className="h-9 w-10 shrink-0" />
                    <div>
                      <p className="text-xs font-medium text-white">{cfg.label}</p>
                      <p className="text-[10px] text-slate-400">{cfg.description}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Boxes */}
        <div>
          {(() => {
            const availableBoxes = boxes.filter((box) => box.quantity > 0 && !box.isOpened);
            const availableCount = boxes.reduce((total, box) => total + Math.max(0, box.quantity), 0);
            return (
              <>
                <h3 className="mb-4 font-semibold text-white">
                  Your Mystery Boxes ({availableCount})
                </h3>
                {loadError ? (
                  <EmptyState title="Mystery Boxes unavailable" description="Inventory or key ownership could not be loaded. Please try again before opening a box." icon="⚠️" action={{ label: 'Try again', onClick: () => { void loadBoxes(); } }} />
                ) : availableBoxes.length > 0 ? (
                  availableBoxes.map((box) => (
                    <MysteryBoxCard
                      key={box.id}
                      box={box}
                      onOpen={handleOpenBox}
                      isOpening={openingId === box.id}
                      errorMessage={openError?.boxId === box.id ? openError.message : undefined}
                    />
                  ))
                ) : (
                  <Card variant="default" padding="lg" className="text-center">
                    <CardContent>
                      <BoxGlyph rarity="bronze" className="mx-auto mb-3 h-20 w-24 opacity-80" />
                      <p className="mb-2 text-slate-400">No mystery boxes yet</p>
                      <p className="mb-2 text-xs text-amber-200/80">Insufficient Mystery Box balance to open one.</p>
                      <p className="text-xs text-slate-500">
                        Complete tasks, mine coins, or refer friends to earn mystery boxes!
                      </p>
                    </CardContent>
                  </Card>
                )}
              </>
            );
          })()}
        </div>

        {/* History */}
        {boxes.filter((b) => b.isOpened).length > 0 && (
          <div>
            <h3 className="mb-4 font-semibold text-white">Recently Opened</h3>
            <Card variant="default" padding="md">
              <CardContent>
                {boxes
                  .filter((b) => b.isOpened && b.reward)
                  .map((box) => {
                    const cfg = rarityConfig[box.rarity];
                    return (
                      <div key={box.id} className="flex items-center justify-between py-2 border-b border-slate-700/50 last:border-0">
                        <div className="flex items-center gap-2">
                          <BoxGlyph rarity={box.rarity} className="h-8 w-9" />
                          <span className="text-sm text-paper">{cfg.label}</span>
                        </div>
                        <span className="text-right text-sm font-bold text-green-400">{box.reward?.label}{box.reward?.amount ? ` · +${box.reward.amount} ${box.reward.currencyType?.toUpperCase() ?? ''}` : ''}</span>
                      </div>
                    );
                  })}
              </CardContent>
            </Card>
          </div>
        )}
      </main>

      {/* Reward Popup Modal */}
      {showReward && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md" onClick={handleCloseReward}>
          <div className="relative w-full max-w-sm overflow-hidden rounded-3xl border border-gold/50 bg-gradient-to-b from-slate-800 to-slate-950 p-6 shadow-2xl shadow-gold/20" onClick={(e) => e.stopPropagation()}>
            <div className="absolute -right-12 -top-12 h-32 w-32 rounded-full bg-gold/15 blur-3xl" />
            <div className="relative space-y-5 text-center">
              <div className="mx-auto flex h-24 w-28 items-center justify-center rounded-3xl border border-gold/40 bg-gold/10 shadow-lg shadow-gold/20">
                <BoxGlyph rarity={showReward.box.rarity} className="h-20 w-24" />
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-gold">You got a prize</p>
                <h3 className="mt-2 text-2xl font-bold text-white">A rare find</h3>
              </div>
              <div className="rounded-2xl border border-emerald-400/30 bg-emerald-400/10 px-4 py-5">
                <p className="text-xs uppercase tracking-wider text-slate-400">Your prize</p>
                <p className="mt-2 text-3xl font-bold text-emerald-300">{showReward.reward.label}</p>
                <div className="mt-3 flex flex-wrap justify-center gap-2 text-xs text-slate-300">
                  {showReward.reward.amount > 0 && <span className="rounded-full bg-emerald-400/10 px-2.5 py-1">+{showReward.reward.amount} {showReward.reward.currencyType?.toUpperCase() ?? ''}</span>}
                  {showReward.reward.itemQuantity > 0 && <span className="rounded-full bg-gold/10 px-2.5 py-1">+{showReward.reward.itemQuantity} item</span>}
                  {showReward.reward.xpAmount > 0 && <span className="rounded-full bg-cyan-400/10 px-2.5 py-1">+{showReward.reward.xpAmount} XP</span>}
                  {showReward.reward.bonusLuckyDrawTickets > 0 && <span className="rounded-full bg-violet-400/10 px-2.5 py-1">+{showReward.reward.bonusLuckyDrawTickets} tickets</span>}
                </div>
                <p className="mt-3 text-xs text-slate-400">From {rarityConfig[showReward.box.rarity].label}</p>
              </div>
              <p role="status" className="text-xs leading-5 text-slate-400">{rewardSyncPending ? 'Opening confirmed. Your account is still refreshing; do not open another box to refresh this reward.' : 'The server confirmed this reward. Your account has been refreshed.'}</p>
              <Button variant="primary" size="md" fullWidth onClick={handleCloseReward}>Continue</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default MysteryBoxPage;
