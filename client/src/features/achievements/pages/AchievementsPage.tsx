import { useState, type JSX } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useAchievementBoard, useClaimAchievement } from '../hooks/useAchievements';
import type { AchievementWithProgress } from '../types/achievement.types';
import { SkeletonLoader, EmptyState } from '@/shared/components/ui';
import { haptics } from '@/lib/telegram/telegramClient';
import { useAuthStore } from '@stores/authStore';
import { buildStageCards, isStageCode, STAGE_TRACKS } from '../stageCatalogue';
import { StageAchievementCard } from '../components/StageAchievementCard';
import { ReferralProgressBoard } from '@/features/referrals/components/ReferralProgressBoard';
import { getMyReferrals } from '@/features/referrals/services/referralService';

function AchievementRow({ achievement }: { achievement: AchievementWithProgress }): JSX.Element {
  const claimAchievement = useClaimAchievement();

  const progress = Number(achievement.progress?.progress ?? 0);
  const requirement = Number(achievement.requirementValue);
  const percent = requirement > 0 ? Math.min(100, Math.round((progress / requirement) * 100)) : 0;
  const isUnlocked = Boolean(achievement.progress?.unlockedAt);
  const isClaimed = Boolean(achievement.progress?.claimedAt);

  return (
    <li className="flex flex-col gap-3 rounded-xl bg-surface px-4 py-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-sm font-medium text-paper">{achievement.name}</span>
          {achievement.description && (
            <span className="text-xs text-mist">{achievement.description}</span>
          )}
          <span className="text-xs text-gold">{achievement.rewardLabel}</span>
        </div>
        <button
          type="button"
          disabled={!isUnlocked || isClaimed || claimAchievement.isPending}
          onClick={() => {
            haptics.impact('medium');
            claimAchievement.mutate(achievement.id);
          }}
          className="min-h-11 shrink-0 rounded-full bg-gold px-4 py-2 text-xs font-semibold text-ink motion-safe:transition-transform motion-safe:duration-150 enabled:hover:brightness-105 enabled:active:scale-95 disabled:cursor-not-allowed disabled:bg-mist/30 disabled:text-mist"
        >
          {isClaimed
            ? 'Claimed'
            : isUnlocked
              ? claimAchievement.isPending
                 ? 'Claiming…'
                 : achievement.hasReward ? 'Claim reward' : 'Collect badge'
              : `${percent}%`}
        </button>
      </div>

      {!isClaimed && (
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-ink">
          <div
              className="h-full rounded-full bg-violet motion-safe:transition-[width] motion-safe:duration-500 ease-out"
            style={{ width: `${percent}%` }}
          />
        </div>
      )}

      {claimAchievement.isError && claimAchievement.variables === achievement.id && (
        <p className="text-xs text-danger">{claimAchievement.error.message}</p>
      )}
    </li>
  );
}

export function AchievementsPage(): JSX.Element {
  const ownerId = useAuthStore(state => state.bootstrap?.profile.id);
  const { data, isLoading, isError, isFetching, refetch } = useAchievementBoard();
  const [filter, setFilter] = useState<'all' | 'earned' | 'next'>('all');
  const referralProgress = useQuery({
    queryKey: ['referrals', ownerId, 'onboarding-progress'],
    queryFn: getMyReferrals,
    enabled: Boolean(ownerId),
    staleTime: 15_000,
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  });
  const stages = buildStageCards(data?.achievements ?? [], ownerId ?? '');
  const earned = stages.filter(stage => stage.state === 'earned' || stage.state === 'collected');
  const legacy = data?.achievements.filter(achievement => !isStageCode(achievement.code)) ?? [];
  const visibleStages = stages.filter(stage => filter === 'all' || (filter === 'earned'
    ? earned.includes(stage)
    : STAGE_TRACKS.some(track => stages.find(item => item.trackId === track.id
      && item.state !== 'earned' && item.state !== 'collected') === stage)));

  return (
    <main className="flex min-w-0 flex-col gap-6 bg-ink p-4 pb-10 sm:p-6">
      <header>
        <p className="mb-1 text-xs font-semibold uppercase tracking-widest text-gold">Your journey</p>
        <h1 className="font-display text-2xl font-semibold text-paper">Achievement board</h1>
        <p className="mt-2 text-sm text-mist">Small steps, lasting milestones. Progress at your own pace.</p>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1">
          <Link to="/streak-badges" className="inline-flex min-h-11 items-center text-sm font-semibold text-gold">Streak badges →</Link>
          <Link to="/level" className="inline-flex min-h-11 items-center text-sm font-semibold text-paper">Level progress →</Link>
        </div>
      </header>

      {ownerId && (
        <section className="space-y-3 rounded-2xl border border-white/8 bg-surface/55 p-4" aria-labelledby="achievement-referrals-title">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-gold">Referral milestones</p>
              <h2 id="achievement-referrals-title" className="mt-1 text-base font-semibold text-paper">Invite onboarding progress</h2>
              <p className="mt-1 text-xs leading-5 text-mist">Every invite needs one daily check-in and one mining claim. The steps below update from server-confirmed activity.</p>
            </div>
            <Link to="/referral" className="inline-flex min-h-11 shrink-0 items-center text-xs font-semibold text-gold">Open referrals →</Link>
          </div>
          {referralProgress.isLoading ? (
            <SkeletonLoader count={2} variant="card" height="h-24" />
          ) : referralProgress.isError ? (
            <div className="rounded-xl border border-danger/25 bg-danger/5 p-3 text-xs text-mist" role="alert">
              <p>Referral activity could not be loaded. It has not been counted as zero.</p>
              <button type="button" onClick={() => void referralProgress.refetch()} className="mt-2 inline-flex min-h-10 items-center font-semibold text-gold">Retry referral progress</button>
            </div>
          ) : (
            <ReferralProgressBoard referrals={referralProgress.data ?? []} maxItems={3} />
          )}
          {referralProgress.isFetching && !referralProgress.isLoading && <p role="status" className="text-[10px] text-mist">Refreshing referral activity…</p>}
        </section>
      )}

      <section>
        {!ownerId ? <EmptyState title="Sign in to view achievements" description="Your board belongs to your PAXI account." icon="🏅" /> : isLoading ? (
          <div className="space-y-3">
            <SkeletonLoader count={4} variant="card" height="h-24" />
          </div>
        ) : isError ? (
          <EmptyState title="We couldn’t load your achievements" description="Your progress is safe. Check your connection and try again." icon="⚠️" action={{ label: 'Try again', onClick: () => { void refetch(); } }} />
        ) : (
          <div className="space-y-6">
            <section aria-label="Stage overview" className="rounded-2xl border border-gold/25 bg-gold/5 p-4">
              <p className="text-lg font-semibold text-paper">{earned.length} of 12 stage badges earned</p>
              <p className="mt-2 text-sm leading-relaxed text-mist">These new stage badges are recognition only, not tokens, NFTs or cash. No purchase is required, and they do not expire.</p>
              <p role="status" className="mt-3 text-xs leading-relaxed text-mist">{isFetching ? 'Checking server-confirmed progress…'
                : data?.syncStatus === 'ready' ? `Last checked ${new Date(data.syncedAt!).toLocaleString()}. Only server-recorded progress counts.`
                  : data?.syncStatus === 'not_published' ? 'Some stages are not published yet. Preview artwork does not mean a badge has been earned.'
                    : 'Stage refresh is unavailable. Showing saved server records and unpublished previews; recent activity may not appear yet.'}</p>
              <button type="button" onClick={() => { void refetch(); }} disabled={isFetching}
                className="mt-3 min-h-11 rounded-xl border border-gold/30 px-4 text-sm font-semibold text-gold disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold">
                {isFetching ? 'Refreshing…' : 'Refresh progress'}
              </button>
            </section>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Filter achievement stages">
              {([['all', 'All stages'], ['earned', 'Earned'], ['next', 'Next stages']] as const).map(([value, label]) => <button type="button" key={value}
                aria-pressed={filter === value} onClick={() => setFilter(value)}
                className={`min-h-11 rounded-full border px-4 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold ${filter === value ? 'border-gold bg-gold text-ink' : 'border-paper/15 bg-surface text-paper'}`}>
                {label}
              </button>)}
            </div>
            {visibleStages.length === 0 && <p role="status" className="rounded-xl bg-surface p-4 text-sm text-mist">{filter === 'earned'
              ? 'Your earned stage badges will appear here. Explore tasks or mining when it suits you.' : 'All published stages are complete. Your badges remain on your board.'}</p>}
            {STAGE_TRACKS.map(track => {
              const items = visibleStages.filter(stage => stage.trackId === track.id);
              if (!items.length) return null;
              return <section key={track.id} aria-labelledby={`track-${track.id}`} className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 id={`track-${track.id}`} className="font-display text-lg font-semibold text-paper">{track.title}</h2>
                  <Link to={track.href} className="inline-flex min-h-11 items-center text-sm font-semibold text-gold">{track.action} →</Link>
                </div>
                <p className="text-sm leading-relaxed text-mist">{track.description}</p>
                <ol aria-label={`${track.title} stages`} className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  {items.map(stage => <StageAchievementCard key={`${ownerId}:${stage.code}`} stage={stage} />)}
                </ol>
              </section>;
            })}
            {legacy.length > 0 && <section aria-labelledby="other-achievements" className="space-y-3">
              <h2 id="other-achievements" className="font-display text-lg font-semibold text-paper">More achievements</h2>
              <p className="text-sm text-mist">Your existing streak and other achievements are preserved. Any existing reward follows its own published configuration.</p>
              <ul className="flex flex-col gap-3">{legacy.map(achievement => <AchievementRow key={`${ownerId}:${achievement.id}`} achievement={achievement} />)}</ul>
            </section>}
          </div>
        )}
      </section>
    </main>
  );
}
