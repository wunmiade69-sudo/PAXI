import React, { useState, useRef, useEffect, useCallback } from 'react';
// PAXI Spin Terminal: a deliberate dark-gold reward console. The server selects
// and credits outcomes before this SVG animates, so this page never owns chance.
import { useNavigate } from 'react-router-dom';
import { TopHeader } from '@/shared/layouts';
import { Card, CardContent, Button, SkeletonLoader, EmptyState } from '@/shared/components/ui';
import { useAuthStore } from '@stores/authStore';
import { haptics } from '@/lib/telegram/telegramClient';
import { SpinService, type SpinReward, type SpinOutcome, type WheelType } from '../services/spinService';
import { getUserFacingError } from '@/shared/utils/getUserFacingError';
import { rotationForSegment } from '../utils/wheelRotation';
import { SpinPrizeReveal } from '../components/SpinPrizeReveal';

const formatCooldown = (seconds: number) => {
  const safeSeconds = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const remainingSeconds = safeSeconds % 60;
  if (hours > 0) return `${hours}h ${String(minutes).padStart(2, '0')}m`;
  if (minutes > 0) return `${minutes}m ${String(remainingSeconds).padStart(2, '0')}s`;
  return `${remainingSeconds}s`;
};

const shortPrizeLabel = (label: string) => {
  const compact = label.replace(/\s+(points?|pts?|tokens?|paxi)$/i, '').trim();
  return compact.length > 8 ? `${compact.slice(0, 7)}…` : compact || 'Prize';
};

export const SpinWheelPage: React.FC = () => {
  const navigate = useNavigate();
  const bootstrap = useAuthStore((s) => s.bootstrap);
  const refreshWallet = useAuthStore((s) => s.refreshWallet);
  const wheelRef = useRef<SVGSVGElement>(null);
  const animationFrameRef = useRef<number>(0);
  const currentRotationRef = useRef<number>(0);
  const prizeReturnFocusRef = useRef<HTMLButtonElement>(null);
  const spinPendingRef = useRef(false);
  const generationRef = useRef(0);
  const mountedRef = useRef(false);
  const animationResolveRef = useRef<(() => void) | null>(null);

  const wheelType: WheelType = 'normal';

  const [isSpinning, setIsSpinning] = useState(false);
  const [isAnimating, setIsAnimating] = useState(false);
  const [revealOpen, setRevealOpen] = useState(false);
  const [pointerTick, setPointerTick] = useState(0);
  const [lastOutcome, setLastOutcome] = useState<SpinOutcome | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [segments, setSegments] = useState<SpinReward[]>([]);
  const [wheelEnabled, setWheelEnabled] = useState(true);
  const [showConfetti, setShowConfetti] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [retryKey, setRetryKey] = useState(0);
  const [requiresTicket, setRequiresTicket] = useState(false);
  const [wheelRotation, setWheelRotation] = useState(0);
  const [cooldownMinutes, setCooldownMinutes] = useState(0);
  const [dailySpinLimit, setDailySpinLimit] = useState<number | null>(null);
  const [cooldownUntil, setCooldownUntil] = useState<number | null>(null);
  const [cooldownRemainingSeconds, setCooldownRemainingSeconds] = useState(0);
  const [pointsBalance, setPointsBalance] = useState(
    () => parseFloat(bootstrap?.wallet.balancePoints as any) || 0,
  );

  useEffect(() => {
    setPointsBalance(parseFloat(bootstrap?.wallet.balancePoints as any) || 0);
  }, [bootstrap?.wallet.balancePoints]);

  useEffect(() => {
    mountedRef.current = true;
    generationRef.current += 1;
    spinPendingRef.current = false;
    setLastOutcome(null);
    setRevealOpen(false);
    setIsSpinning(false);
    setIsAnimating(false);
    setShowConfetti(false);
    setErrorMessage(null);
    currentRotationRef.current = 0;
    setWheelRotation(0);
    return () => {
      mountedRef.current = false;
      generationRef.current += 1;
      if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
      animationResolveRef.current?.();
      animationResolveRef.current = null;
    };
  }, [bootstrap?.profile.id]);

  useEffect(() => {
    let cancelled = false;
    const init = async () => {
      setIsLoading(true);
      try {
        const [dbSegments, config, lastSpinAt] = await Promise.all([
          SpinService.getSegments(wheelType),
          SpinService.getWheelConfig(wheelType),
          SpinService.getLastSpinAt(wheelType),
        ]);
        if (cancelled) return;
        const nextCooldownMinutes = config?.cooldown_minutes ?? 0;
        const lastSpinTimestamp = lastSpinAt ? new Date(lastSpinAt).getTime() : NaN;
        const nextCooldownUntil = Number.isFinite(lastSpinTimestamp)
          ? lastSpinTimestamp + nextCooldownMinutes * 60 * 1000
          : null;
        setCooldownMinutes(nextCooldownMinutes);
        setDailySpinLimit(config?.max_daily_spins ?? null);
        setRequiresTicket(Boolean(config?.ticket_item_id));
        setCooldownUntil(nextCooldownUntil && nextCooldownUntil > Date.now() ? nextCooldownUntil : null);
        setSegments(dbSegments);
        setWheelEnabled(!!config?.is_active && dbSegments.length > 0);
      } catch (err) {
        if (cancelled) return;
        setWheelEnabled(false);
      }

      setIsLoading(false);
    };

    init();
    return () => { cancelled = true; };
  }, [bootstrap?.profile.id, retryKey]);

  useEffect(() => {
    const updateCooldown = () => {
      if (!cooldownUntil) {
        setCooldownRemainingSeconds(0);
        return;
      }
      const remaining = Math.max(0, Math.ceil((cooldownUntil - Date.now()) / 1000));
      setCooldownRemainingSeconds(remaining);
      if (remaining === 0) setCooldownUntil(null);
    };

    updateCooldown();
    const timer = window.setInterval(updateCooldown, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownUntil]);

  const cooldownActive = cooldownRemainingSeconds > 0;
  const canSpin = !isLoading && !isSpinning && !revealOpen && !cooldownActive && segments.length > 0 && wheelEnabled;

  const easeOutQuart = useCallback((t: number): number => 1 - Math.pow(1 - t, 4), []);

  const animateToSegment = useCallback(
    (segmentIndex: number, isCurrent: () => boolean) => {
      const startRotation = currentRotationRef.current;
      const endRotation = rotationForSegment(startRotation, segmentIndex, segments.length);
      const totalRotation = endRotation - startRotation;
      if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
        currentRotationRef.current = endRotation;
        setWheelRotation(endRotation);
        return Promise.resolve();
      }
      const duration = 4500;
      const startTime = performance.now();
      const animationGeneration = generationRef.current;
      let lastTick = Math.floor((startRotation + 90) / (360 / segments.length));

      return new Promise<void>((resolve) => {
        animationResolveRef.current = resolve;
        const animate = (currentTime: number) => {
          if (!isCurrent() || !mountedRef.current || generationRef.current !== animationGeneration) { resolve(); return; }
          const elapsed = currentTime - startTime;
          const progress = Math.min(elapsed / duration, 1);
          const easedProgress = easeOutQuart(progress);
          const currentAngle = startRotation + totalRotation * easedProgress;
          currentRotationRef.current = currentAngle;
          setWheelRotation(currentAngle);
          const tick = Math.floor((currentAngle + 90) / (360 / segments.length));
          if (tick !== lastTick) {
            setPointerTick((value) => value + 1);
            lastTick = tick;
          }

          if (progress < 1) {
            animationFrameRef.current = requestAnimationFrame(animate);
          } else {
            animationFrameRef.current = 0;
            animationResolveRef.current = null;
            resolve();
          }
        };
        animationFrameRef.current = requestAnimationFrame(animate);
      });
    },
    [segments.length, easeOutQuart],
  );

  // The server picks the reward FIRST - the wheel only animates to
  // whatever the server already decided and already credited. There is
  // no client-side chance of predicting or influencing the outcome.
  const handleSpin = useCallback(async () => {
    if (!canSpin || spinPendingRef.current) {
      haptics.impact('heavy');
      return;
    }

    const actorId = bootstrap?.profile.id;
    if (!actorId) return;
    spinPendingRef.current = true;
    const generation = generationRef.current;
    const isCurrent = () => mountedRef.current && generation === generationRef.current
      && useAuthStore.getState().bootstrap?.profile.id === actorId;
    haptics.impact('medium');
    setIsSpinning(true);
    setShowConfetti(false);
    setLastOutcome(null);
    setErrorMessage(null);

    try {
      const outcome = await SpinService.executeSpin(wheelType);
      if (!isCurrent()) return;

      const segmentIndex = segments.findIndex((s) => s.id === outcome.rewardConfigId);
      setIsAnimating(true);
      if (segmentIndex >= 0) await animateToSegment(segmentIndex, isCurrent);
      else setErrorMessage('The prize board changed. Your server-confirmed reward is shown below.');
      if (!isCurrent()) return;

      setIsAnimating(false);
      setLastOutcome(outcome);
      setRevealOpen(true);
      setShowConfetti(true);
      if (cooldownMinutes > 0) {
        setCooldownUntil(Date.now() + cooldownMinutes * 60 * 1000);
      }
      haptics.notification('success');
      if (outcome.currencyType === 'points' && outcome.amount !== null) {
        setPointsBalance((current) => current + outcome.amount!);
      }
      // Keep the Spin route stable after its server-confirmed result. The page
      // already updates its local reward display; only refresh the wallet
      // snapshot rather than reloading the full authenticated application state.
      void refreshWallet().catch(() => { if (isCurrent()) setErrorMessage('Spin confirmed. Your wallet is still updating; do not spin again to refresh it.'); });
    } catch (err: any) {
      if (!isCurrent()) return;
      setErrorMessage(getUserFacingError(err, 'The spin could not be completed. Please check your tickets and try again.'));
      haptics.notification('error');
    } finally {
      if (isCurrent()) {
        spinPendingRef.current = false;
        setIsSpinning(false);
        setIsAnimating(false);
      }
    }
  }, [canSpin, bootstrap?.profile.id, cooldownMinutes, segments, animateToSegment, refreshWallet]);

  useEffect(() => {
    return () => {
      if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
    };
  }, []);

  if (isLoading || !bootstrap) {
    return (
      <div className="min-h-screen bg-ink pb-24">
        <TopHeader title="Spin Wheel" showBack onBack={() => navigate('/')} />
        <main className="mx-auto max-w-2xl px-4 py-6 space-y-4">
          <SkeletonLoader count={2} variant="card" height="h-64" />
        </main>
      </div>
    );
  }

  if (!wheelEnabled) {
    return (
      <div className="min-h-screen bg-ink pb-24">
        <TopHeader title="Spin Wheel" showBack onBack={() => navigate('/')} />
        <main className="mx-auto max-w-2xl px-4 py-6">
          <EmptyState
            title="Spin Wheel Unavailable"
            description="This feature is currently under maintenance. Please check back soon!"
            icon="🎡"
            action={{ label: 'Try again', onClick: () => setRetryKey((key) => key + 1) }}
          />
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-ink pb-24">
      <TopHeader title="Spin Wheel" showBack onBack={() => navigate('/')} />

      <main className="mx-auto max-w-2xl px-4 py-6 space-y-6">
        <Card variant="default" padding="md" className="border border-white/8 bg-surface/85">
          <CardContent className="flex items-center justify-between">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-mist">Available points</p>
              <p className="text-2xl font-bold text-gold">{pointsBalance.toLocaleString()} PTS</p>
            </div>
            <div className="text-right">
              <p className="text-xs text-mist">
                    {cooldownActive ? `Next spin in ${formatCooldown(cooldownRemainingSeconds)}` : 'Server-confirmed rewards'}
              </p>
              <p className="text-sm text-tg-link">{cooldownActive ? '🔒 Spin cooldown active' : requiresTicket ? '🎡 Ticket required' : '🎡 Free Spin'}</p>
              <p className="mt-1 text-[11px] text-mist">
                {requiresTicket ? 'Uses a spin ticket' : 'Free entry'}{dailySpinLimit ? ` · Up to ${dailySpinLimit} spins per day` : ''}
              </p>
            </div>
          </CardContent>
        </Card>

        <Card variant="gradient" padding="lg" className="relative overflow-hidden border border-gold/25 text-center shadow-[0_20px_56px_rgba(3,2,12,0.30)]">
          <div aria-hidden="true" className="absolute -right-16 -top-20 h-44 w-44 rounded-full border border-violet/20 bg-violet/[0.06]" />
          <div aria-hidden="true" className="absolute -left-14 bottom-2 h-40 w-40 rounded-full border border-gold/15 bg-gold/[0.035]" />
          <CardContent className="relative space-y-5">
            <div className="flex items-start justify-between gap-3 text-left">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-gold/85">Prize wheel</p>
                <h2 className="mt-1 text-lg font-bold text-paper">Spin for your next prize</h2>
              </div>
              <span className="rounded-full border border-gold/25 bg-gold/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.11em] text-gold">{segments.length} prizes</span>
            </div>
            <div className="flex justify-center pt-1">
              <div className="relative h-[18.75rem] w-[18.75rem] max-w-[calc(100vw-4rem)] max-h-[calc(100vw-4rem)]">
                <div className="paxi-spin-pointer absolute left-1/2 top-0 z-20 -translate-x-1/2 -translate-y-1 drop-shadow-[0_5px_8px_rgba(0,0,0,0.65)]">
                  <svg key={pointerTick} className={isAnimating ? 'paxi-spin-pointer-active' : ''} width="34" height="38" viewBox="0 0 34 38" aria-hidden="true">
                    <path d="M17 35 3 5h28L17 35Z" fill="#f6c850" stroke="#fff0b3" strokeWidth="1.25" />
                    <path d="M17 29 9.5 8h15L17 29Z" fill="#c78d18" opacity=".85" />
                  </svg>
                </div>

                <div className={`absolute inset-1 rounded-full blur-2xl transition-colors ${isSpinning ? 'bg-gold/30' : 'bg-gold/10'}`} />

                {showConfetti && (
                  <div className="pointer-events-none absolute left-1/2 top-1/2 z-10 h-20 w-20" aria-hidden="true">
                    <div className="paxi-spin-burst absolute left-1/2 top-1/2 h-16 w-16 rounded-full border border-gold/80" />
                    {Array.from({ length: 8 }, (_, index) => (
                      <span key={index} className="paxi-spin-spark" style={{ animationDelay: `${index * 35}ms` }} />
                    ))}
                  </div>
                )}

                <svg
                  ref={wheelRef}
                  role="img"
                  aria-label="Prize wheel. The server selects the outcome; segment sizes do not represent prize probabilities."
                  className="relative z-[1] h-full w-full"
                  viewBox="0 0 200 200"
                  style={{
                    transform: `rotate(${wheelRotation}deg)`,
                    transformOrigin: 'center center',
                    filter: isSpinning ? 'drop-shadow(0 0 20px rgba(234, 179, 8, 0.3))' : 'none',
                  }}
                >
                  <circle cx="100" cy="100" r="98" fill="#050912" stroke="#f4c555" strokeWidth="1.5" />
                  <circle cx="100" cy="100" r="94" fill="#0c1424" stroke="#6c4c12" strokeWidth="3" />

                  {segments.map((segment, index) => {
                    const angle = (360 / segments.length) * index;
                    const nextAngle = angle + 360 / segments.length;
                    const startAngle = (angle * Math.PI) / 180;
                    const endAngle = (nextAngle * Math.PI) / 180;

                    const x1 = 100 + 88 * Math.cos(startAngle);
                    const y1 = 100 + 88 * Math.sin(startAngle);
                    const x2 = 100 + 88 * Math.cos(endAngle);
                    const y2 = 100 + 88 * Math.sin(endAngle);

                    const largeArc = 360 / segments.length > 180 ? 1 : 0;
                    const path = segments.length === 1
                      ? 'M 188 100 A 88 88 0 1 1 12 100 A 88 88 0 1 1 188 100 Z'
                      : `M 100 100 L ${x1} ${y1} A 88 88 0 ${largeArc} 1 ${x2} ${y2} Z`;

                    const midAngle = (startAngle + endAngle) / 2;
                    const iconX = 100 + 59 * Math.cos(midAngle);
                    const iconY = 100 + 59 * Math.sin(midAngle);
                    const labelX = 100 + 39 * Math.cos(midAngle);
                    const labelY = 100 + 39 * Math.sin(midAngle);

                    return (
                      <g key={segment.id}>
                        <path d={path} fill={segment.color} stroke="#07101e" strokeWidth="1.4" opacity={0.94} />
                        <path d={path} fill="none" stroke="#ffffff" strokeOpacity="0.14" strokeWidth="0.6" />
                        <text
                          x={iconX}
                          y={iconY}
                          textAnchor="middle"
                          dominantBaseline="middle"
                          className="text-[12px] font-bold fill-white"
                          style={{ pointerEvents: 'none', textShadow: '0 2px 3px rgba(0,0,0,0.65)' }}
                        >
                          {segment.icon}
                        </text>
                        <text x={labelX} y={labelY} textAnchor="middle" dominantBaseline="middle" className="fill-white text-[5.5px] font-bold" style={{ pointerEvents: 'none' }}>
                          {shortPrizeLabel(segment.label)}
                        </text>
                      </g>
                    );
                  })}

                  <circle cx="100" cy="100" r="22" fill="#07101e" stroke="#f4c555" strokeWidth="2" />
                  <circle cx="100" cy="100" r="17.5" fill="#15223b" stroke="#fff0b3" strokeOpacity="0.35" strokeWidth="0.75" />
                  <path d="M100 89l3.2 7.2 7.8.7-5.9 5 1.8 7.5-6.9-4-6.9 4 1.8-7.5-5.9-5 7.8-.7L100 89Z" fill="#f4c555" />
                </svg>
              </div>
            </div>

            {lastOutcome ? (
              <div className="rounded-2xl border border-success/30 bg-success/[0.08] px-4 py-3 text-left shadow-[0_10px_24px_rgba(16,185,129,0.08)]" role="status" aria-live="polite">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-success">Prize secured</p>
                    <p className="mt-1 text-base font-bold text-paper">You received {lastOutcome.label}</p>
                  </div>
                  <span className="text-2xl text-gold" aria-hidden="true">✦</span>
                </div>
                {(lastOutcome.bonusLuckyDrawTickets > 0 || lastOutcome.bonusBoosterName) && (
                  <p className="mt-2 text-xs text-mist">
                    {lastOutcome.bonusLuckyDrawTickets > 0 ? `+${lastOutcome.bonusLuckyDrawTickets} Lucky Draw ticket(s)` : lastOutcome.bonusBoosterName}
                  </p>
                )}
              </div>
            ) : null}

            {errorMessage && (
              <div className="rounded-lg bg-red-900/20 border border-red-700/50 p-3">
                <p className="text-xs text-red-200">⚠️ {errorMessage}</p>
              </div>
            )}

            <Button
              variant="primary"
              size="lg"
              fullWidth
              onClick={handleSpin}
              isLoading={isSpinning}
              disabled={!canSpin}
              className={canSpin ? 'shadow-[0_10px_24px_rgba(232,181,52,0.24)]' : ''}
            >
              {isSpinning ? isAnimating ? 'SPINNING…' : 'CONFIRMING YOUR PRIZE…' : cooldownActive ? `NEXT SPIN IN ${formatCooldown(cooldownRemainingSeconds)}` : 'SPIN NOW'}
            </Button>
          </CardContent>
        </Card>

        {lastOutcome && (
          <Card variant="default" padding="md" className="border border-success/20 bg-success/[0.045] text-center animate-in fade-in">
            <CardContent className="space-y-3">
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-success">Prize added to your account</p>
              {lastOutcome.bonusLuckyDrawTickets > 0 && (
                <p className="text-sm text-gold">+{lastOutcome.bonusLuckyDrawTickets} bonus Lucky Draw ticket{lastOutcome.bonusLuckyDrawTickets === 1 ? '' : 's'}</p>
              )}
              {lastOutcome.bonusBoosterName && (
                <p className="text-sm text-gold">{lastOutcome.bonusBoosterName} activated</p>
              )}
              <Button ref={prizeReturnFocusRef} variant="secondary" size="md" fullWidth onClick={() => setRevealOpen(true)}>
                View confirmed prize
              </Button>
            </CardContent>
          </Card>
        )}

        <Card variant="default" padding="md" className="border border-white/8 bg-surface/80">
          <CardContent>
            <div className="mb-3 flex items-center justify-between gap-3">
              <h4 className="text-sm font-semibold text-paper">Prize board</h4>
              <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-mist">Live drops</span>
            </div>
            <p className="mb-3 text-xs leading-5 text-mist">Prizes come from the current server configuration. Segment sizes do not show the odds of winning.</p>
            <div className="grid grid-cols-2 gap-2.5">
              {segments.map((segment) => (
                <div key={segment.id} className="flex items-center gap-2 rounded-xl border border-white/[0.06] p-2.5" style={{ backgroundColor: `${segment.color}18` }}>
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-black/20 text-sm">{segment.icon}</span>
                  <span className="text-xs leading-4 text-paper font-medium">{segment.label}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </main>
      <SpinPrizeReveal outcome={lastOutcome} open={revealOpen} onOpenChange={setRevealOpen} returnFocus={prizeReturnFocusRef} />
    </div>
  );
};

export default SpinWheelPage;
