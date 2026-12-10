import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { getAchievements } from '@/features/achievements/services/achievementService';
import type { AchievementWithProgress } from '@/features/achievements/types/achievement.types';
import { SkeletonLoader } from '@/shared/components/ui';
import { buildAchievementShareText, buildTelegramAchievementShareLink } from '@/lib/achievementShare';
import { haptics } from '@/lib/telegram/telegramClient';
import { toast } from 'sonner';
import { useAuthStore } from '@stores/authStore';

const STREAK_BADGE_CODES = [
  'checkin_streak_7_badge',
  'checkin_streak_30_badge',
  'checkin_streak_100_badge',
] as const;

const BADGE_EMOJIS: Record<(typeof STREAK_BADGE_CODES)[number], string> = {
  checkin_streak_7_badge: '🌱',
  checkin_streak_30_badge: '🔥',
  checkin_streak_100_badge: '🏆',
};

export const StreakAchievementBadges: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const accountId = useAuthStore(state => state.bootstrap?.profile.id);
  const [ownerId, setOwnerId] = useState<string | undefined>();
  const [reload, setReload] = useState(0);
  const [achievements, setAchievements] = useState<AchievementWithProgress[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    if (compact || !accountId) return;
    let mounted = true;
    setIsLoading(true);
    setHasError(false);
    setAchievements([]);
    getAchievements()
      .then((items) => {
        if (!mounted) return;
        setOwnerId(accountId);
        setAchievements(items.filter((item) => STREAK_BADGE_CODES.includes(item.code as (typeof STREAK_BADGE_CODES)[number])));
        setHasError(false);
      })
      .catch(() => {
        if (mounted) setHasError(true);
      })
      .finally(() => {
        if (mounted) setIsLoading(false);
      });
    return () => { mounted = false; };
  }, [accountId, compact, reload]);

  const badges = useMemo(
    () => ownerId === accountId ? STREAK_BADGE_CODES.map((code) => achievements.find((item) => item.code === code)).filter(Boolean) as AchievementWithProgress[] : [],
    [achievements, accountId, ownerId],
  );

  const shareAchievement = async (badge: AchievementWithProgress, requirement: number) => {
    if (!accountId || useAuthStore.getState().bootstrap?.profile.id !== accountId) return;
    const text = buildAchievementShareText(badge.name, requirement);
    const appUrl = typeof window !== 'undefined' ? window.location.origin : '';
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({ title: badge.name, text, url: appUrl });
        haptics.notification('success');
        toast.success('Achievement shared');
        return;
      }

      const telegramShareUrl = buildTelegramAchievementShareLink(text, appUrl);
      const telegramWebApp = typeof window !== 'undefined' ? window.Telegram?.WebApp as any : undefined;
      if (typeof telegramWebApp?.openTelegramLink === 'function') {
        telegramWebApp.openTelegramLink(telegramShareUrl);
      } else if (typeof window !== 'undefined') {
        window.location.assign(telegramShareUrl);
      }
      haptics.notification('success');
      toast.success('Opening the share sheet');
    } catch (error) {
      if ((error as { name?: string })?.name === 'AbortError') return;
      haptics.notification('error');
      toast.error('Sharing is unavailable right now');
    }
  };

  if (compact) return (
    <Link to="/streak-badges" className="mb-4 flex min-h-12 items-center justify-between gap-3 rounded-xl border border-violet/20 bg-violet/[0.045] px-3 py-2.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold">
      <span><span className="block text-[13px] font-semibold text-paper">Streak badges</span><span className="mt-0.5 block text-[11px] leading-4 text-mist">Your check-in milestones</span></span>
      <span className="text-xs text-violet" aria-hidden="true">→</span>
    </Link>
  );
  if (hasError) return <div role="status" className="rounded-xl border border-paper/10 bg-surface p-4 text-sm text-mist">Streak badges could not be loaded. <button type="button" className="min-h-11 px-3 font-semibold text-gold" onClick={() => setReload(value => value + 1)}>Retry badges</button></div>;

  return (
    <section className="mb-5 rounded-2xl border border-violet/25 bg-violet/5 p-4" aria-labelledby="streak-badges-title">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-violet">Streak badges</p>
          <h2 id="streak-badges-title" className="mt-1 text-base font-semibold text-paper">Build your check-in run</h2>
        </div>
        <span className="text-xl" aria-hidden="true">🏅</span>
      </div>
      {isLoading || ownerId !== accountId ? (
        <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3" aria-label="Loading streak badges">
          <SkeletonLoader variant="card" height="h-24" />
          <SkeletonLoader variant="card" height="h-24" />
          <SkeletonLoader variant="card" height="h-24" />
        </div>
      ) : badges.length === 0 ? (
        <p className="mt-4 text-xs text-mist">Streak badges are being prepared. Check back after your next check-in.</p>
      ) : (
        <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
          {badges.map((badge) => {
            const requirement = Math.max(1, Number(badge.requirementValue));
            const progress = Math.min(requirement, Math.max(0, Number(badge.progress?.progress ?? 0)));
            const unlocked = Boolean(badge.progress?.unlockedAt);
            return (
              <div key={badge.code} className={`rounded-xl border p-3 text-center ${unlocked ? 'border-gold/50 bg-gold/10' : 'border-border/60 bg-ink/45'}`}>
                <div className={`text-2xl ${unlocked ? '' : 'grayscale opacity-60'}`} aria-hidden="true">{BADGE_EMOJIS[badge.code as (typeof STREAK_BADGE_CODES)[number]]}</div>
                <p className="mt-1 text-[11px] font-semibold text-paper">{requirement} days</p>
                <p className={`mt-1 text-[10px] ${unlocked ? 'text-gold' : 'text-mist'}`}>{unlocked ? 'Unlocked' : `${progress}/${requirement}`}</p>
                {unlocked && (
                  <button
                    type="button"
                    onClick={() => shareAchievement(badge, requirement)}
                    className="mt-2 min-h-11 w-full rounded-lg border border-gold/30 px-2 text-[10px] font-semibold text-gold transition-colors hover:bg-gold/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold active:scale-[0.98]"
                    aria-label={`Share ${badge.name}`}
                  >
                    Share Achievement
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
      <Link to="/achievements" className="mt-3 block text-center text-xs font-semibold text-violet hover:text-paper">View all achievements →</Link>
    </section>
  );
};
