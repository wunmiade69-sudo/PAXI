import type { JSX } from 'react';
import { Link } from 'react-router-dom';
import {
  useCheckinHistory,
  useCheckinRewardTable,
  useClaimCheckin,
  useTodayCheckin,
} from '../hooks/useCheckin';
import { SkeletonLoader, EmptyState } from '@/shared/components/ui';
import { haptics } from '@/lib/telegram/telegramClient';
import { StreakRecoveryCard } from '../components/StreakRecoveryCard';
import { DailyCheckinCountdown } from '@/features/dashboard/components/DailyCheckinCountdown';
import { rewardCurrencyLabel } from '@/shared/utils/rewardCurrency';

// PAXI Telegram-native dark console: check-in rewards are displayed as a clear,
// progressive streak ritual while the server remains the only reward authority.

function previewNextStreak(lastCheckinDate: string | undefined): number {
  if (!lastCheckinDate) return 1;
  const today = new Date().toISOString().slice(0, 10);
  const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  if (lastCheckinDate === today) return 0;
  return lastCheckinDate === yesterday ? -1 : 1;
}

function formatPoints(amount: number): string {
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(amount);
}

export function CheckInPage(): JSX.Element {
  const { data: today, isLoading: isLoadingToday, isError, refetch } = useTodayCheckin();
  const { data: history } = useCheckinHistory();
  const { data: rewardTable } = useCheckinRewardTable();
  const claimCheckin = useClaimCheckin();

  const alreadyClaimedToday = Boolean(today);
  const lastStreak = today?.streakCount ?? history?.[0]?.streakCount ?? 0;
  const previewMode = previewNextStreak(history?.[0]?.checkinDate);
  const nextStreak = alreadyClaimedToday
    ? lastStreak
    : previewMode === -1
      ? lastStreak + 1
      : 1;

  const maxDay = rewardTable && rewardTable.length > 0
    ? Math.max(...rewardTable.map((reward) => reward.dayNumber))
    : 0;
  const highlightedCycleDay = maxDay > 0
    ? (((alreadyClaimedToday ? lastStreak : nextStreak) - 1) % maxDay) + 1
    : 0;
  const baseRewardAmount = rewardTable?.find((reward) => reward.dayNumber === 1)?.amount;
  const nextRewardAmount = baseRewardAmount === undefined ? null : nextStreak * baseRewardAmount;

  if (isLoadingToday) {
    return (
      <main className="flex h-full flex-col gap-6 overflow-y-auto bg-ink p-6 pb-10">
        <header>
          <SkeletonLoader variant="text" height="h-8" width="w-48" />
          <SkeletonLoader variant="text" height="h-4" width="w-64" className="mt-2" />
        </header>
        <SkeletonLoader variant="card" height="h-64" />
        <SkeletonLoader variant="card" height="h-32" />
      </main>
    );
  }

  return (
    <main className="flex h-full flex-col gap-6 overflow-y-auto bg-ink p-6 pb-10">
      <header>
        <h1 className="font-display text-2xl font-semibold text-paper">Daily Check-in</h1>
        <p className="mt-1 text-sm text-mist">
          {alreadyClaimedToday
            ? `Checked in - ${lastStreak} day streak`
            : 'Check in once a day to keep your streak alive'}
        </p>
      </header>

      {!isError && <DailyCheckinCountdown checkinDate={today?.checkinDate} showAction={false} />}
      {isError && <div className="rounded-xl border border-danger/25 bg-danger/5 p-4 text-sm text-mist" role="alert">
        Check-in status could not be confirmed. This status check did not submit a new claim.
        <button type="button" onClick={() => void refetch()} className="mt-2 block min-h-11 font-semibold text-gold">Retry status</button>
      </div>}

      <StreakRecoveryCard />
      <Link to="/streak-badges" className="flex min-h-11 items-center justify-between rounded-xl border border-violet/25 px-4 py-3 text-sm font-semibold text-violet">View your streak badges <span aria-hidden="true">→</span></Link>

      <section className="flex flex-col items-center gap-5 rounded-2xl bg-surface p-6">
        <div className="flex flex-col items-center gap-1 text-center">
          <span className="font-display text-4xl font-semibold text-gold">{nextStreak}</span>
          <span className="text-xs text-mist">day streak</span>
        </div>

        <div className="w-full rounded-xl border border-gold/15 bg-gold/5 px-4 py-3 text-center">
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-mist">
            {alreadyClaimedToday ? 'Today’s base reward estimate' : 'Next base reward estimate'}
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-gold">{nextRewardAmount === null ? 'Reward unavailable' : `+${formatPoints(nextRewardAmount)} PTS`}</p>
          <p className="mt-1 text-xs text-mist">{baseRewardAmount === undefined ? 'Reward configuration could not be loaded.' : `+${formatPoints(baseRewardAmount)} PTS for every consecutive check-in day. Final rewards are confirmed by PAXI.`}</p>
        </div>

        <button
          type="button"
          disabled={isError || alreadyClaimedToday || claimCheckin.isPending}
          onClick={() => {
            haptics.impact('medium');
            claimCheckin.mutate();
          }}
          className="w-full rounded-full bg-gold px-8 py-3 text-sm font-semibold text-ink transition-transform duration-150 enabled:hover:brightness-105 enabled:active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
        >
          {claimCheckin.isPending
            ? 'Checking in…'
            : alreadyClaimedToday
              ? 'Come back tomorrow'
              : 'Check in'}
        </button>

        {claimCheckin.isSuccess && claimCheckin.data?.reward && (
          <div className="w-full rounded-xl border border-success/30 bg-success/10 px-4 py-3 text-center" role="status">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-success">Reward added</p>
            <p className="mt-1 text-xl font-bold tabular-nums text-paper">
              +{formatPoints(claimCheckin.data.reward.amount)} {rewardCurrencyLabel(claimCheckin.data.reward.currencyType)}
            </p>
            <p className="mt-1 text-xs text-mist">Confirmed by the PAXI reward ledger</p>
          </div>
        )}

        {claimCheckin.isError && (
          <p className="text-xs text-danger" role="alert">{claimCheckin.error.message}</p>
        )}
      </section>

      {rewardTable && rewardTable.length > 0 && (
        <section>
          <div className="mb-2 flex items-end justify-between gap-3">
            <div>
              <h2 className="font-display text-sm font-semibold text-paper">Reward cycle</h2>
              <p className="mt-1 text-xs text-mist">The streak keeps increasing beyond this preview.</p>
            </div>
            {!alreadyClaimedToday && (
              <span className="shrink-0 text-xs font-semibold tabular-nums text-gold">Day {nextStreak}</span>
            )}
          </div>
          <ul className="flex gap-2 overflow-x-auto pb-1">
            {rewardTable.map((reward) => {
              const isCurrent = reward.dayNumber === highlightedCycleDay && !alreadyClaimedToday;
              const isPast = reward.dayNumber <= highlightedCycleDay && alreadyClaimedToday
                || reward.dayNumber < highlightedCycleDay;
              return (
                <li
                  key={reward.dayNumber}
                  className={`flex min-w-[96px] flex-col items-center gap-1 rounded-xl px-3 py-3 text-center ${
                    isCurrent
                      ? 'bg-gold text-ink'
                      : isPast
                        ? 'bg-surface text-mist'
                        : 'bg-surface/50 text-mist'
                  }`}
                >
                  <span className="text-xs font-semibold">Day {reward.dayNumber}</span>
                  <span className="text-[11px] font-bold leading-tight">+{formatPoints(reward.amount)} PTS</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section>
        <h2 className="mb-2 font-display text-sm font-semibold text-paper">History</h2>
        {!history || history.length === 0 ? (
          <EmptyState
            title="No history"
            description="Your check-in history will appear here."
            icon="📅"
            className="py-8"
          />
        ) : (
          <ul className="flex flex-col gap-2">
            {history.map((checkin) => (
              <li
                key={checkin.id}
                className="flex items-center justify-between rounded-xl bg-surface px-4 py-3 text-sm"
              >
                <span className="text-paper">{checkin.checkinDate}</span>
                <span className="text-xs text-mist">Streak {checkin.streakCount}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
