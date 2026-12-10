import type { JSX } from 'react';
import { useLevelProgress, useLevelUpHistory } from '../hooks/useLevelProgress';
import { SkeletonLoader, EmptyState } from '@/shared/components/ui';

export function LevelProgressPage(): JSX.Element {
  const { data: progress, isLoading, isError, refetch } = useLevelProgress();
  const { data: history, isLoading: historyLoading, isError: historyError, refetch: refetchHistory } = useLevelUpHistory();

  return (
    <main className="flex h-full flex-col gap-6 overflow-y-auto bg-ink p-6 pb-10">
      <header>
        <h1 className="font-display text-2xl font-semibold text-paper">Level</h1>
        <p className="mt-1 text-sm text-mist">Earn XP from mining, tasks, and check-ins</p>
      </header>

      <section className="flex flex-col gap-4 rounded-2xl bg-surface p-6">
        {isError ? (
          <EmptyState title="Level progress unavailable" description="Your XP could not be loaded. Please try again." icon="⚠️" action={{ label: 'Try again', onClick: () => { void refetch(); } }} />
        ) : isLoading || !progress ? (
          <div className="space-y-4">
            <div className="flex justify-between items-end">
              <SkeletonLoader variant="text" height="h-10" width="w-16" />
              <SkeletonLoader variant="text" height="h-4" width="w-20" />
            </div>
            <SkeletonLoader variant="text" height="h-2" width="w-full" className="rounded-full" />
            <SkeletonLoader variant="text" height="h-4" width="w-48" />
          </div>
        ) : (
          <>
            <div className="flex items-end justify-between">
              <div>
                <span className="font-display text-3xl font-semibold text-gold">
                  {progress.xp.currentLevel}
                </span>
                <span className="ml-2 text-sm text-mist">
                  {progress.currentLevelConfig?.title ?? 'Level'}
                </span>
              </div>
              <span className="text-xs text-mist">{progress.xp.currentXp} XP</span>
            </div>

            <div className="h-2 w-full overflow-hidden rounded-full bg-ink">
              <div
                className="h-full rounded-full bg-violet transition-[width] duration-500 ease-out"
                style={{ width: `${progress.progressPercent}%` }}
              />
            </div>

            <p className="text-xs text-mist">
              {progress.nextLevelConfig
                ? `${progress.nextLevelConfig.xpRequired} XP for level ${progress.nextLevelConfig.levelNumber}`
                : 'Maximum configured level reached'}
            </p>
          </>
        )}
      </section>

      <section>
        <h2 className="mb-2 font-display text-sm font-semibold text-paper">Level-up history</h2>
        {historyLoading ? <SkeletonLoader variant="card" height="h-20" /> : historyError ? (
          <EmptyState title="Level history unavailable" description="Your history could not be loaded. Please try again." icon="⚠️" action={{ label: 'Try again', onClick: () => { void refetchHistory(); } }} />
        ) : !history || history.length === 0 ? (
          <EmptyState
            title="No level-ups yet"
            description="Your level-up history will appear here."
            icon="⭐"
            className="py-8"
          />
        ) : (
          <ul className="flex flex-col gap-2">
            {history.map((entry) => (
              <li
                key={entry.id}
                className="flex items-center justify-between rounded-xl bg-surface px-4 py-3 text-sm"
              >
                <span className="text-paper">
                  Level {entry.previousLevel} → {entry.newLevel}
                </span>
                <span className="text-xs text-mist">
                  {new Date(entry.createdAt).toLocaleDateString()}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
