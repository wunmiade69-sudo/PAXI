import React, { useState, useEffect, useCallback } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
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
    description: 'Rewards selected from the active Silver-tier pool',
  },
  gold: {
    color: 'from-yellow-500 to-yellow-700',
    borderColor: 'border-yellow-600',
    glowColor: 'shadow-yellow-600/30',
    icon: '✨',
    label: 'Gold Box',
    description: 'Rewards selected from the active Gold-tier pool',
  },
  diamond: {
    color: 'from-cyan-400 to-blue-600',
    borderColor: 'border-cyan-500',
    glowColor: 'shadow-cyan-500/30',
    icon: '💎',
    label: 'Diamond Box',
    description: 'Rewards selected from the active Diamond-tier pool',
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

  const loadBoxes = useCallback(async ({ silent = false }: { silent?: boolean } = {}) => {
    // A background reconciliation after an opened drop must not replace the
    // screen and unmount the confirmed reward dialog.
    if (!silent) {
      setIsLoading(true);
      setLoadError(false);
    }
    try {
      const userBoxes = await MysteryBoxService.getUserBoxes();
      setBoxes(userBoxes);
      setLoadError(false);
      return true;
    } catch (err) {
      console.error('Failed to load mystery boxes:', err);
      if (!silent) setLoadError(true);
      return false;
    } finally {
      if (!silent) setIsLoading(false);
    }
  }, []);

  // Load only from the signed-in user's authoritative inventory.
  useEffect(() => {
    void loadBoxes();
  }, [loadBoxes]);

  const handleOpenBox = useCallback(async (box: UserMysteryBox) => {
    if (openingId || box.quantity <= 0 || (box.requiresKey && !box.hasKey)) {
      haptics.impact('heavy');
      return;
    }

    haptics.impact('medium');
    setOpenError(null);
    setRewardSyncPending(false);
    setOpeningId(box.id);

    // Start the authoritative server action immediately. The short visual
    // reveal runs concurrently and never determines the reward outcome.
    const openingRequest = MysteryBoxService.openBox(box.boxItemId);
    const minimumReveal = new Promise<void>((resolve) => window.setTimeout(resolve, 950));

    try {
      const [result] = await Promise.all([openingRequest, minimumReveal]);
      if ('error' in result) {
        const message = getUserFacingError(result.error, 'This box could not be opened. Please try again.');
        console.error('Failed to open box:', result.error);
        setOpenError({ boxId: box.id, message });
        haptics.impact('heavy');
        return;
      }

      // Only a successful server response can open the reward reveal.
      haptics.notification('success');
      setShowReward({
        box,
        reward: { ...result.reward, label: result.rewardLabel || result.reward.label },
      });

      // The opening is committed. Refresh failures must not invite a duplicate open.
      const [walletResult, boxesResult] = await Promise.allSettled([refreshBootstrap(), loadBoxes({ silent: true })]);
      setRewardSyncPending(walletResult.status === 'rejected' || boxesResult.status === 'rejected' || !boxesResult.value);
    } catch (err) {
      const message = getUserFacingError(err, 'This box could not be opened. Check your connection and try again.');
      console.error('Error opening box:', err);
      setOpenError({ boxId: box.id, message });
      haptics.impact('heavy');
    } finally {
      setOpeningId(null);
    }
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
                  Open mystery boxes to discover rewards! Each tier draws from its own configured reward pool. Some tiers require a key to open.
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
                      <p className="mb-2 text-slate-200">{boxes.length > 0 ? 'No unopened boxes right now' : 'No mystery boxes available'}</p>
                      <p className="text-xs leading-5 text-slate-500">{boxes.length > 0 ? 'All boxes assigned to your account have been opened. Your confirmed drops remain in the history below.' : 'New boxes assigned to your PAXI account will appear here.'}</p>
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

      {/* Reward result is shown only after the server has settled the opening. */}
      <Dialog.Root open={Boolean(showReward)} onOpenChange={(open) => { if (!open) handleCloseReward(); }}>
        <Dialog.Portal>
          <Dialog.Overlay className="paxi-prize-overlay fixed inset-0 z-[80] bg-ink/85 backdrop-blur-sm" />
          <Dialog.Content className="paxi-drop-reveal fixed left-1/2 top-1/2 z-[81] max-h-[82dvh] w-[calc(100%_-_2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-3xl border border-gold/40 bg-gradient-to-b from-[#242038] to-[#11101f] p-5 text-center text-paper shadow-[0_24px_100px_rgba(0,0,0,0.62)] focus:outline-none sm:p-6">
            <div className="pointer-events-none absolute inset-x-0 top-4 h-32 overflow-hidden" aria-hidden="true">
              {Array.from({ length: 10 }, (_, index) => (
                <span key={index} className="paxi-prize-confetti" style={{
                  '--piece-x': `${(index % 2 ? 1 : -1) * (20 + Math.floor(index / 2) * 17)}px`,
                  '--piece-turn': `${index * 47}deg`,
                  animationDelay: `${index * 24}ms`,
                  backgroundColor: index % 3 === 0 ? 'var(--color-violet)' : 'var(--color-gold)',
                } as React.CSSProperties} />
              ))}
            </div>
            {showReward && (
              <div className="relative space-y-4">
                <div className="paxi-drop-emblem mx-auto flex h-24 w-28 items-center justify-center rounded-3xl border border-gold/35 bg-gold/10 shadow-[0_0_34px_rgba(242,184,75,.12)]">
                  <BoxGlyph rarity={showReward.box.rarity} className="h-20 w-24" />
                </div>
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-success">Reward drop confirmed</p>
                  <Dialog.Title className="mt-2 break-words font-display text-xl font-semibold text-paper">{showReward.reward.label}</Dialog.Title>
                  <Dialog.Description className="mt-1 text-xs leading-5 text-mist">The PAXI reward service confirmed this drop.</Dialog.Description>
                </div>
                <div className="rounded-2xl border border-success/25 bg-success/5 px-4 py-4">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-mist">Reward details</p>
                  <div className="mt-3 flex flex-wrap justify-center gap-2 text-xs font-semibold text-paper">
                    {showReward.reward.amount > 0 && <span className="rounded-full border border-success/20 bg-success/10 px-3 py-1.5">+{showReward.reward.amount} {showReward.reward.currencyType?.toUpperCase() ?? ''}</span>}
                    {showReward.reward.itemQuantity > 0 && <span className="rounded-full border border-gold/20 bg-gold/10 px-3 py-1.5">+{showReward.reward.itemQuantity} item(s)</span>}
                    {showReward.reward.xpAmount > 0 && <span className="rounded-full border border-cyan-300/20 bg-cyan-300/10 px-3 py-1.5">+{showReward.reward.xpAmount} XP</span>}
                    {showReward.reward.bonusLuckyDrawTickets > 0 && <span className="rounded-full border border-violet/20 bg-violet/10 px-3 py-1.5">+{showReward.reward.bonusLuckyDrawTickets} ticket(s)</span>}
                  </div>
                  <p className="mt-3 text-[11px] text-mist">{rarityConfig[showReward.box.rarity].label}</p>
                </div>
                <p role="status" className="text-xs leading-5 text-mist">
                  {rewardSyncPending
                    ? 'The drop is confirmed. Your balance or inventory is still syncing; do not open another box to refresh it.'
                    : 'Added to your PAXI in-app account. This is not an on-chain token transfer.'}
                </p>
                <Dialog.Close asChild><Button variant="primary" size="md" fullWidth>Continue</Button></Dialog.Close>
              </div>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
};

export default MysteryBoxPage;
