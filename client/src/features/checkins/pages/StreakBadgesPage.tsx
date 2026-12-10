import { Link } from 'react-router-dom';
import { TopHeader } from '@/shared/layouts';
import { StreakAchievementBadges } from '@/features/dashboard/components/StreakAchievementBadges';

export function StreakBadgesPage() {
  return (
    <div className="min-h-full bg-ink">
      <TopHeader title="Streak badges" showBack />
      <main className="mx-auto max-w-2xl space-y-5 px-4 py-6">
        <p className="text-sm leading-6 text-mist">Your check-in milestones have their own home. Progress and unlocked badges come from your account’s achievement records, not a browser counter.</p>
        <StreakAchievementBadges />
        <Link to="/checkin" className="flex min-h-11 items-center justify-center rounded-xl bg-gold px-4 py-3 text-sm font-semibold text-ink">Go to daily check-in</Link>
        <p className="text-xs leading-5 text-mist">A badge is an in-app achievement, not a tradeable token or on-chain asset. Sharing is optional and does not grant a reward.</p>
      </main>
    </div>
  );
}
