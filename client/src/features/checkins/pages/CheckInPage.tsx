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

function utcDayOffset(offset: number): string {
  return new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
}

function previewNextStreak(lastCheckinDate: string | undefined): number {
  if (!lastCheckinDate) return 1;
  const today = utcDayOffset(0);
  const yesterday = utcDayOffset(-1);
  if (lastCheckinDate === today) return 0;
  return lastCheckinDate === yesterday ? -1 : 1;
}

function formatRewardAmount(amount: number, currency: string): string {
  const maximumFractionDigits = currency === 'usdt' ? 2 : currency === 'tokens' ? 8 : 0;
  return new Intl.NumberFormat('en-US', { maximumFractionDigits }).format(amount);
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
  const maxDay = rewardTable?.length ? Math.max(...rewardTable.map((reward) => reward.dayNumber)) : 0;
  const highlightedCycleDay = maxDay > 0
    ? (((alreadyClaimedToday ? lastStreak : nextStreak) - 1) % maxDay) + 1
    : 0;
  const nextConfiguredReward = rewardTable?.find((reward) => reward.dayNumber === highlightedCycleDay) ?? null;
  const cycleProgress = maxDay > 0 ? Math.min(100, (highlightedCycleDay / maxDay) * 100) : 0;

  if (isLoadingToday) {
    return (
      <main className="flex h-full min-w-0 flex-col gap-5 overflow-y-auto bg-ink px-4 py-5 pb-10 sm:px-6">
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
    <main className="flex h-full min-w-0 flex-col gap-5 overflow-y-auto bg-ink px-4 py-5 pb-10 sm:px-6">
      <header className="flex min-w-0 flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-gold">Daily reward ritual</p>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-paper">Daily Check-in</h1>
          <p className="mt-1 text-sm text-mist">One check-in each UTC day keeps your streak moving.</p>
        </div>
        <Link to="/streak-badges" className="inline-flex min-h-11 shrink-0 items-center rounded-full border border-violet/25 px-3 text-xs font-semibold text-violet transition-colors hover:bg-violet/10">
          Streak badges <span className="ml-1" aria-hidden="true">→</span>
        </Link>
      </header>

      {isError ? (
        <div className="rounded-xl border border-danger/25 bg-danger/5 p-4 text-sm text-mist" role="alert">
          <p>Check-in status could not be confirmed. No new claim has been submitted.</p>
          <button type="button" onClick={() => void refetch()} className="mt-2 inline-flex min-h-10 items-center font-semibold text-gold">Retry status</button>
        </div>
      ) : (
        <DailyCheckinCountdown checkinDate={today?.checkinDate} showAction={false} />
      )}

      <StreakRecoveryCard />

      <section className="paxi-checkin-card relative isolate overflow-hidden rounded-3xl border border-gold/20 bg-gradient-to-br from-[#241d32] via-surface to-[#11101f] p-5 shadow-[0_18px_54px_rgba(0,0,0,0.24)] sm:p-6" aria-labelledby="checkin-streak-title">
        <div className="paxi-checkin-glow pointer-events-none absolute -right-16 -top-20 -z-10 h-56 w-56 rounded-full bg-gold/10 blur-3xl" aria-hidden="true" />
        <div className="flex min-w-0 flex-col gap-5 sm:flex-row sm:items-center">
          <div className="flex shrink-0 items-center justify-center sm:w-40">
            <div className="paxi-checkin-orbit relative flex h-36 w-36 items-center justify-center rounded-full border border-gold/15 bg-ink/50">
              <svg viewBox="0 0 120 120" className="absolute inset-0 h-full w-full -rotate-90" aria-hidden="true">
                <circle cx="60" cy="60" r="49" fill="none" stroke="rgba(242,184,75,.13)" strokeWidth="3" />
                <circle cx="60" cy="60" r="49" fill="none" stroke="var(--paxi-gold)" strokeWidth="3" strokeLinecap="round" strokeDasharray="307.9" strokeDashoffset={307.9 * (1 - cycleProgress / 100)} className="paxi-checkin-ring" />
              </svg>
              <div className="relative z-10 text-center">
                <p className="font-display text-4xl font-semibold leading-none tabular-nums text-gold">{alreadyClaimedToday ? lastStreak : nextStreak}</p>
                <p className="mt-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-mist">day streak</p>
              </div>
              <span className="absolute right-1 top-5 h-2.5 w-2.5 rounded-full bg-gold shadow-[0_0_16px_rgba(242,184,75,.85)]" aria-hidden="true" />
            </div>
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-gold/25 bg-gold/10 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-gold">
                {alreadyClaimedToday ? 'Today complete' : 'Next check-in'}
              </span>
              {maxDay > 0 && <span className="text-[10px] font-medium text-mist">Cycle day {highlightedCycleDay} of {maxDay}</span>}
            </div>
            <h2 id="checkin-streak-title" className="mt-3 font-display text-xl font-semibold text-paper">
              {alreadyClaimedToday ? 'Your streak is secured' : lastStreak > 0 && previewMode === -1 ? 'Keep the momentum' : 'Start your streak'}
            </h2>
            <p className="mt-1 max-w-md text-sm leading-6 text-mist">
              {alreadyClaimedToday
                ? 'Your check-in has been recorded for today. Come back after the UTC reset to continue.'
                : 'Confirm your daily check-in to record today’s progress and receive the reward configured for this streak day.'}
            </p>
            {maxDay > 0 && (
              <div className="mt-4 max-w-sm">
                <div className="mb-1.5 flex items-center justify-between text-[10px] font-semibold text-mist"><span>Reward cycle</span><span>{highlightedCycleDay}/{maxDay}</span></div>
                <div className="h-1.5 overflow-hidden rounded-full bg-ink/80" role="progressbar" aria-valuemin={0} aria-valuemax={maxDay} aria-valuenow={highlightedCycleDay} aria-label={`Reward cycle day ${highlightedCycleDay} of ${maxDay}`}>
                  <div className="paxi-checkin-cycle-fill h-full rounded-full bg-gradient-to-r from-gold to-amber-200" style={{ width: `${cycleProgress}%` }} />
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="mt-5 grid min-w-0 gap-3 rounded-2xl border border-white/8 bg-ink/45 p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:p-4">
          <div className="min-w-0">
            {alreadyClaimedToday ? (
              <>
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-success">Check-in recorded</p>
                <p className="mt-1 break-words text-sm font-semibold text-paper">{today?.reward?.label ?? 'Today’s reward is recorded in your PAXI account.'}</p>
                {today?.reward && <p className="mt-1 text-xs font-semibold text-success">+{formatRewardAmount(today.reward.amount, today.reward.currencyType)} {rewardCurrencyLabel(today.reward.currencyType)}</p>}
              </>
            ) : nextConfiguredReward ? (
              <>
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-mist">Configured reward for this day</p>
                <p className="mt-1 break-words text-base font-semibold text-gold">+{formatRewardAmount(nextConfiguredReward.amount, nextConfiguredReward.currencyType)} {rewardCurrencyLabel(nextConfiguredReward.currencyType)}</p>
                <p className="mt-0.5 break-words text-xs text-mist">{nextConfiguredReward.rewardLabel}</p>
              </>
            ) : (
              <>
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-mist">Next reward</p>
                <p className="mt-1 text-sm font-semibold text-paper">Reward details are not available</p>
                <p className="mt-0.5 text-xs text-mist">PAXI will confirm the configured reward when you check in.</p>
              </>
            )}
          </div>
          <button
            type="button"
            disabled={isError || alreadyClaimedToday || claimCheckin.isPending}
            onClick={() => { haptics.impact('medium'); claimCheckin.mutate(); }}
            className="min-h-12 w-full rounded-full bg-gold px-6 py-3 text-sm font-semibold text-ink shadow-[0_8px_24px_rgba(242,184,75,.16)] transition-all duration-200 enabled:hover:-translate-y-0.5 enabled:hover:brightness-105 enabled:active:scale-[.98] disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold sm:w-auto sm:min-w-44"
          >
            {claimCheckin.isPending ? 'Recording check-in…' : alreadyClaimedToday ? 'Completed today' : 'Check in now'}
          </button>
        </div>

        {claimCheckin.isSuccess && claimCheckin.data?.reward && (
          <div className="mt-3 rounded-xl border border-success/30 bg-success/10 px-4 py-3" role="status" aria-live="polite">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-success">Reward confirmed</p>
            <p className="mt-1 text-lg font-bold tabular-nums text-paper">+{formatRewardAmount(claimCheckin.data.reward.amount, claimCheckin.data.reward.currencyType)} {rewardCurrencyLabel(claimCheckin.data.reward.currencyType)}</p>
            <p className="mt-0.5 text-xs text-mist">Credited to your PAXI in-app account.</p>
          </div>
        )}
        {claimCheckin.isError && <p className="mt-3 text-xs text-danger" role="alert">{claimCheckin.error.message}</p>}
      </section>

      {rewardTable && rewardTable.length > 0 && (
        <section className="min-w-0" aria-labelledby="checkin-cycle-title">
          <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
            <div><h2 id="checkin-cycle-title" className="font-display text-sm font-semibold text-paper">Reward cycle</h2><p className="mt-1 text-xs text-mist">Rewards follow the active server configuration.</p></div>
            <span className="text-xs font-semibold tabular-nums text-gold">Day {highlightedCycleDay || '—'}</span>
          </div>
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {rewardTable.map((reward) => {
              const isCurrent = reward.dayNumber === highlightedCycleDay;
              const isPast = reward.dayNumber < highlightedCycleDay || (alreadyClaimedToday && reward.dayNumber === highlightedCycleDay);
              return (
                <li key={reward.dayNumber} className={`min-w-0 rounded-xl border px-3 py-3 ${isCurrent ? 'border-gold/45 bg-gold/10 shadow-[0_6px_22px_rgba(242,184,75,.08)]' : isPast ? 'border-success/20 bg-success/5' : 'border-white/8 bg-surface/65'}`}>
                  <div className="flex items-center justify-between gap-2"><span className={`text-xs font-semibold ${isCurrent ? 'text-gold' : 'text-mist'}`}>Day {reward.dayNumber}</span>{isPast && <span className="text-[10px] text-success" aria-label="Completed">✓</span>}</div>
                  <p className={`mt-2 break-words text-sm font-bold tabular-nums ${isCurrent ? 'text-paper' : 'text-mist'}`}>+{formatRewardAmount(reward.amount, reward.currencyType)} {rewardCurrencyLabel(reward.currencyType)}</p>
                  <p className="mt-1 line-clamp-2 text-[10px] leading-4 text-mist">{reward.rewardLabel}</p>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section aria-labelledby="checkin-history-title">
        <h2 id="checkin-history-title" className="mb-3 font-display text-sm font-semibold text-paper">Recent activity</h2>
        {!history || history.length === 0 ? (
          <EmptyState title="No check-ins yet" description="Your confirmed daily check-ins will appear here." icon="📅" className="py-8" />
        ) : (
          <ul className="flex flex-col gap-2">
            {history.map((checkin) => (
              <li key={checkin.id} className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-white/6 bg-surface/70 px-4 py-3 text-sm">
                <span className="text-paper">{checkin.checkinDate}</span>
                <span className="text-xs text-mist">Streak {checkin.streakCount} days</span>
                {checkin.reward && <span className="w-full text-xs font-semibold text-success sm:w-auto">+{formatRewardAmount(checkin.reward.amount, checkin.reward.currencyType)} {rewardCurrencyLabel(checkin.reward.currencyType)}</span>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
