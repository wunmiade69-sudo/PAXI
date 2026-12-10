import React, { useState, useEffect } from 'react';
import { Card, CardContent, Button, CircularProgress } from '@/shared/components/ui';
import { Link } from 'react-router-dom';
import { haptics } from '@/lib/telegram/telegramClient';
import type { MiningCurrencyLabel } from '@/features/mining/utils/miningCurrency';

// PAXI command-console mining: gold session telemetry, high-contrast earned value, and unchanged server-owned claim flow.

interface MiningStatusCardProps {
  isActive: boolean;
  startedAt?: string;
  endsAt?: string;
  earnedAmount: number;
  canClaim: boolean;
  miningPower?: number;
  miningRatePerHour?: number;
  currencyLabel?: MiningCurrencyLabel;
  vipBoost?: number;
  isClaiming?: boolean;
  claimError?: string;
  onClaim?: () => void;
}

// Render the server session's currency snapshot; do not infer rewards from tier names.
export const MiningStatusCard: React.FC<MiningStatusCardProps> = ({
  isActive,
  startedAt,
  endsAt,
  earnedAmount,
  canClaim,
  miningPower = 1,
  miningRatePerHour,
  currencyLabel = 'PTS',
  vipBoost = 1,
  isClaiming = false,
  claimError,
  onClaim,
}) => {
  const [timeLeft, setTimeLeft] = useState<string>('');
  const [percent, setPercent] = useState(0);
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    if (!endsAt) {
      setIsReady(false);
      return;
    }
    const start = startedAt ? new Date(startedAt).getTime() : null;
    const end = new Date(endsAt).getTime();

    const updateTimer = () => {
      const now = Date.now();
      const diff = end - now;

      if (diff <= 0) {
        setTimeLeft('Ready to claim!');
        setPercent(100);
        setIsReady(true);
        return;
      }

      setIsReady(false);

      const hours = Math.floor(diff / (1000 * 60 * 60));
      const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
      const seconds = Math.floor((diff % (1000 * 60)) / 1000);
      setTimeLeft(`${hours}h ${minutes}m ${seconds}s`);

      if (start) {
        const total = end - start;
        const elapsed = now - start;
        setPercent(Math.max(0, Math.min(100, (elapsed / total) * 100)));
      }
    };

    updateTimer();
    const interval = setInterval(updateTimer, 1000);
    return () => clearInterval(interval);
  }, [startedAt, endsAt]);

  return (
    <Card variant="default" padding="lg" className="relative mb-6 overflow-hidden border border-gold/20 bg-[radial-gradient(circle_at_88%_4%,rgba(242,184,75,0.18),transparent_34%),linear-gradient(145deg,rgba(23,18,42,0.98),rgba(10,10,22,0.98))] shadow-[0_18px_45px_rgba(3,2,12,0.24)]">
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-5 top-0 h-px bg-gradient-to-r from-transparent via-gold/80 to-transparent" />
      <CardContent className="relative space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-gold/80">Your earnings</p>
            <h3 className="mt-0.5 font-semibold text-paper">Mining</h3>
          </div>
          {isActive && (
            <div className="flex items-center gap-2 rounded-full border border-success/25 bg-success/10 px-2.5 py-1">
              <div className="h-1.5 w-1.5 animate-pulse rounded-full bg-success" />
              <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-success">Live session</span>
            </div>
          )}
        </div>

        {isActive ? (
          <>
            <div className="flex items-center gap-4 rounded-2xl border border-paper/5 bg-ink/40 p-3">
              <CircularProgress percent={percent} size={108} strokeWidth={8}>
                <span className="text-2xl">⛏️</span>
              </CircularProgress>

              <div className="min-w-0 flex-1 space-y-1.5">
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-mist">Session earnings</p>
                <p className="text-3xl font-bold tracking-tight text-paper tabular-nums">
                  {earnedAmount.toFixed(currencyLabel === 'PTS' ? 2 : 4)} <span className="text-sm font-normal text-gold">{currencyLabel}</span>
                </p>
                <p className="font-mono text-sm font-semibold text-gold">⏱ {timeLeft}</p>
                <p className="text-[11px] text-mist">Earnings update automatically</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 text-center">
              <div className="rounded-xl border border-paper/5 bg-ink/55 px-3 py-2.5">
                <p className="text-sm font-bold text-paper">
                  {miningRatePerHour !== undefined
                    ? `${miningRatePerHour.toLocaleString(undefined, { maximumFractionDigits: currencyLabel === 'PTS' ? 0 : 8 })} ${currencyLabel}/h`
                    : `${miningPower.toFixed(2)}x`}
                </p>
                <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-mist">{miningRatePerHour !== undefined ? 'Mining rate' : 'Mining power'}</p>
              </div>
              <div className="rounded-xl border border-gold/15 bg-gold/5 px-3 py-2.5">
                <p className="text-sm font-bold text-gold">{vipBoost.toFixed(2)}x</p>
                <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-mist">VIP boost</p>
              </div>
            </div>

            {(canClaim || isReady) && (
              <>
                <Button
                  variant="primary"
                  size="md"
                  fullWidth
                  disabled={isClaiming}
                  onClick={() => onClaim?.()}
                >
                  {isClaiming ? 'Claiming…' : '🎁 Claim Reward'}
                </Button>
                {claimError && (
                  <p className="text-center text-xs leading-5 text-danger" role="alert">
                    {claimError}
                  </p>
                )}
              </>
            )}

            <Link to="/mining" onClick={() => haptics.selection()} className="block rounded-xl border border-paper/5 bg-ink/35 py-2 text-center text-xs font-semibold text-mist transition-colors hover:border-gold/20 hover:text-gold">
              View mining details →
            </Link>
          </>
        ) : (
          <div className="rounded-2xl border border-paper/5 bg-ink/40 p-4 text-center">
            <p className="mb-1 text-sm font-semibold text-paper">No active mining session</p>
            <p className="mb-4 text-xs text-mist">Start a mining session to begin earning.</p>
            <Link to="/mining" onClick={() => haptics.selection()}>
              <Button variant="primary" size="md" fullWidth>
                Start Mining
              </Button>
            </Link>
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default MiningStatusCard;
