import type { JSX } from 'react';
import { useAuthStore } from '@stores/authStore';
import {
  useActiveMiningSession,
  useAvailableMiningTiers,
  useClaimMining,
  useMiningHistory,
  useStartMining,
} from '../hooks/useMining';
import { useCountdown } from '../hooks/useCountdown';
import type { MiningSession } from '../types/mining.types';
import { SkeletonLoader, EmptyState } from '@/shared/components/ui';
import { haptics } from '@/lib/telegram/telegramClient';
import { getAccruedMiningAmount } from '../services/miningService';
import { getUserFacingError } from '@/shared/utils/getUserFacingError';
import { getMiningCurrencyLabel } from '../utils/miningCurrency';

function formatDuration(ms: number): string {
  const totalSeconds = Math.ceil(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n: number) => n.toString().padStart(2, '0');
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${minutes}:${pad(seconds)}`;
}

function MiningProgressRing({ session }: { session: MiningSession }): JSX.Element {
  const { remainingMs, isFinished } = useCountdown(session.endsAt);
  const totalMs = new Date(session.endsAt).getTime() - new Date(session.startedAt).getTime();
  const progress = totalMs > 0 ? 1 - remainingMs / totalMs : 1;

  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - Math.min(1, Math.max(0, progress)));

  return (
    <div className="relative flex h-36 w-36 items-center justify-center">
      <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
        <circle cx="60" cy="60" r={radius} fill="none" stroke="#2A2640" strokeWidth="8" />
        <circle
          cx="60"
          cy="60"
          r={radius}
          fill="none"
          stroke="#F2B84B"
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-[stroke-dashoffset] duration-1000 ease-linear"
        />
      </svg>
      <div className="absolute flex flex-col items-center">
        <span className="font-display text-lg font-semibold text-paper">
          {isFinished ? 'Ready' : formatDuration(remainingMs)}
        </span>
        <span className="text-xs text-mist">{isFinished ? 'to claim' : 'remaining'}</span>
      </div>
    </div>
  );
}

export function MiningDashboardPage(): JSX.Element {
  const bootstrap = useAuthStore((s) => s.bootstrap);
  const { data: activeSession, isLoading: isLoadingSession, isError: sessionError, refetch: refetchSession } = useActiveMiningSession();
  const { data: tiers, isLoading: tiersLoading, isError: tiersError, refetch: refetchTiers } = useAvailableMiningTiers();
  const { data: history, isLoading: historyLoading, isError: historyError, refetch: refetchHistory } = useMiningHistory();
  const startMining = useStartMining();
  const claimMining = useClaimMining();

  const isVip = bootstrap?.vip.isActive ?? false;
  const currentTier = tiers?.find((tier) => tier.isVip === isVip) ?? tiers?.[0];

  const { isFinished } = useCountdown(activeSession?.endsAt ?? null);
  const rewardCurrency = activeSession?.currencySnapshot ?? currentTier?.rewardCurrency ?? 'points';
  const currencyLabel = getMiningCurrencyLabel(rewardCurrency);
  const liveEarnedAmount = activeSession ? getAccruedMiningAmount(activeSession) : 0;

  return (
    <main className="flex h-full flex-col gap-6 overflow-y-auto bg-ink p-6 pb-10">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold text-paper">⛏️ Mining</h1>
          <p className="mt-1 text-sm text-mist">
            {isVip ? 'VIP mining rate active' : 'Free tier mining'}
          </p>
        </div>
        {isVip && (
          <span className="flex items-center gap-1 rounded-xl border border-gold/40 bg-gold/10 px-3 py-1.5 text-sm font-semibold text-gold">
            👑 VIP
          </span>
        )}
      </header>

      <section className="flex flex-col items-center gap-5 rounded-2xl bg-surface p-6">
        {sessionError || !activeSession && tiersError ? (
          <EmptyState title="Mining unavailable" description="Your session or mining rate could not be loaded. Check again before starting or claiming." icon="⚠️" action={{ label: 'Try again', onClick: () => { void refetchSession(); void refetchTiers(); } }} />
        ) : isLoadingSession || !activeSession && tiersLoading ? (
          <div className="flex w-full flex-col items-center gap-4">
            <SkeletonLoader variant="circle" height="h-36" width="w-36" />
            <SkeletonLoader variant="text" height="h-10" width="w-full" className="rounded-full" />
          </div>
        ) : activeSession ? (
          <>
            <MiningProgressRing session={activeSession} />
            <div className="text-center">
              <p className="text-xs uppercase tracking-[0.18em] text-mist">Currently earning</p>
              <p className="mt-1 text-2xl font-semibold text-paper">
                {liveEarnedAmount.toFixed(rewardCurrency === 'points' ? 2 : 8)}{' '}
                <span className="text-sm font-normal text-gold">{currencyLabel}</span>
              </p>
            </div>
            <button
              type="button"
              disabled={!isFinished || claimMining.isPending}
              onClick={() => {
                haptics.impact('medium');
                claimMining.mutate(activeSession.id);
              }}
              className="w-full rounded-full bg-gold px-8 py-3 text-sm font-semibold text-ink transition-transform duration-150 enabled:hover:brightness-105 enabled:active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
            >
              {claimMining.isPending ? 'Claiming…' : 'Claim reward'}
            </button>
            {claimMining.isError && (
              <p className="text-center text-xs leading-5 text-danger" role="alert">
                {getUserFacingError(claimMining.error, 'Your mining reward could not be claimed. Please try again.')}
              </p>
            )}
          </>
        ) : (
          <>
            <div className="flex flex-col items-center gap-1 text-center">
              <span className="font-display text-lg text-paper">
                {currentTier ? `${Number(currentTier.baseRatePerHour).toLocaleString(undefined, { maximumFractionDigits: currentTier.rewardCurrency === 'points' ? 0 : 8 })} ${getMiningCurrencyLabel(currentTier.rewardCurrency)} / hour` : 'No tier available'}
              </span>
              {currentTier && (
                <span className="text-xs text-mist">
                  {currentTier.sessionDurationMinutes} minute session
                </span>
              )}
            </div>
            <button
              type="button"
              disabled={startMining.isPending || !currentTier}
              onClick={() => {
                haptics.impact('medium');
                startMining.mutate();
              }}
              className="w-full rounded-full bg-gold px-8 py-3 text-sm font-semibold text-ink transition-transform duration-150 enabled:hover:brightness-105 enabled:active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
            >
              {startMining.isPending ? 'Starting…' : 'Start mining'}
            </button>
            {startMining.isError && (
              <p className="text-xs text-danger">{startMining.error.message}</p>
            )}
          </>
        )}
      </section>

      <section className="grid grid-cols-3 gap-3 rounded-2xl bg-surface p-4 text-center">
        <div>
          <p className="text-sm font-bold text-paper">
            {currentTier ? `${Number(currentTier.baseRatePerHour).toLocaleString(undefined, { maximumFractionDigits: currentTier.rewardCurrency === 'points' ? 0 : 8 })} ${getMiningCurrencyLabel(currentTier.rewardCurrency)}/h` : '—'}
          </p>
          <p className="text-xs text-mist">Mining Rate</p>
        </div>
        <div>
          <p className="text-sm font-bold text-gold">{isVip ? 'VIP' : 'Base'}</p>
          <p className="text-xs text-mist">Tier</p>
        </div>
        <div>
          <p className="text-sm font-bold text-violet">
            {currentTier ? `${currentTier.sessionDurationMinutes}m` : '—'}
          </p>
          <p className="text-xs text-mist">Cycle</p>
        </div>
      </section>

      <section>
        <h2 className="mb-2 font-display text-sm font-semibold text-paper">History</h2>
        {historyLoading ? <SkeletonLoader variant="card" height="h-20" /> : historyError ? (
          <EmptyState title="Mining history unavailable" description="Your history could not be loaded. Please try again." icon="⚠️" action={{ label: 'Try again', onClick: () => { void refetchHistory(); } }} />
        ) : !history || history.length === 0 ? (
          <EmptyState
            title="No history"
            description="Your mining history will appear here."
            icon="⛏️"
            className="py-8"
          />
        ) : (
          <ul className="flex flex-col gap-2">
            {history.map((session) => (
              <li
                key={session.id}
                className="flex items-center justify-between rounded-xl bg-surface px-4 py-3 text-sm"
              >
                <div className="flex items-center gap-3">
                  <span
                    className={`flex h-8 w-8 items-center justify-center rounded-full text-xs ${
                      session.status === 'claimed' ? 'bg-success/15 text-success' : 'bg-gold/15 text-gold'
                    }`}
                  >
                    {session.status === 'claimed' ? '✓' : '⏳'}
                  </span>
                  <div className="flex flex-col">
                    <span className="text-paper">{session.tierCodeSnapshot}</span>
                    <span className="text-xs text-mist">
                      {new Date(session.startedAt).toLocaleString()}
                    </span>
                  </div>
                </div>
                <div className="flex flex-col items-end">
                  <span className="text-gold">
                    {session.status === 'claimed' && session.tokensEarned
                      ? `+${session.tokensEarned} ${getMiningCurrencyLabel(session.currencySnapshot)}`
                      : '—'}
                  </span>
                  <span className="text-xs capitalize text-mist">{session.status}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
