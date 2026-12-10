import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { GettingStarted } from '@/features/onboarding/GettingStarted';
import { NextMoves } from '../components/NextMoves';
import { SkeletonLoader } from '@/shared/components/ui';
import { AdRewardCard } from '@/features/ads/components/AdRewardCard';
import { BoosterPromoBanner } from '@/features/boosters/components/BoosterPromoBanner';
import { SecretCodeInput } from '@/features/rewards/components/SecretCodeInput';
import { TopHeader } from '@/shared/layouts';
import {
  UserProfileCard,
  WalletOverviewCard,
  MiningStatusCard,
  QuickActionsGrid,
  DailyProgressCard,
  ReferralStatsCard,
  GuildWarContributorCard,
} from '../components';
import { useAuthStore } from '@stores/authStore';
import { useClaimMining } from '@/features/mining/hooks/useMining';
import { getAccruedMiningAmount } from '@/features/mining/services/miningService';
import { getMiningCurrencyLabel } from '@/features/mining/utils/miningCurrency';
import { getUserFacingError } from '@/shared/utils/getUserFacingError';
import { haptics } from '@/lib/telegram/telegramClient';
import { AnnouncementTicker } from '../components/AnnouncementTicker';
import { ManagedPromotionBanner } from '../components/ManagedPromotionBanner';
import { StreakRestoreNotice } from '../components/StreakRestoreNotice';
import { DailyCheckinCountdown } from '../components/DailyCheckinCountdown';
import { ConnectionStatusBanner } from '../components/ConnectionStatusBanner';
import { StreakAchievementBadges } from '../components/StreakAchievementBadges';
import { getEquippedAvatarCosmetics, type EquippedAvatarCosmetic } from '@/shared/services/equippedCosmeticService';

export const DashboardPage: React.FC = () => {
  const bootstrap = useAuthStore((s) => s.bootstrap);
  const claimMining = useClaimMining();
  const [isLoading, setIsLoading] = useState(true);
  const [equippedAvatarCosmetic, setEquippedAvatarCosmetic] = useState<EquippedAvatarCosmetic | null>(null);

  useEffect(() => {
    if (!bootstrap) {
      setIsLoading(true);
      return;
    }
    setIsLoading(false);
  }, [bootstrap]);

  useEffect(() => {
    const userId = bootstrap?.profile.id;
    if (!userId) {
      setEquippedAvatarCosmetic(null);
      return;
    }

    let isMounted = true;
    const loadEquippedAvatar = () => {
      getEquippedAvatarCosmetics([userId])
        .then((frames) => {
          if (isMounted) setEquippedAvatarCosmetic(frames.get(userId) ?? null);
        })
        .catch((error) => {
          console.warn('Could not refresh equipped avatar cosmetic', error);
          if (isMounted) setEquippedAvatarCosmetic(null);
        });
    };

    loadEquippedAvatar();
    window.addEventListener('paxi:inventory-updated', loadEquippedAvatar);
    return () => {
      isMounted = false;
      window.removeEventListener('paxi:inventory-updated', loadEquippedAvatar);
    };
  }, [bootstrap?.profile.id]);

  const quickActions = [
    { id: 'spin', label: 'Spin Wheel', icon: '🎡', path: '/spin-wheel', color: 'violet' },
    { id: 'mystery', label: 'Mystery Box', icon: '🎁', path: '/mystery-boxes', color: 'gold' },
    { id: 'marketplace', label: 'Marketplace', icon: '🛍️', path: '/marketplace', color: 'success' },
    { id: 'lucky_draw', label: 'Lucky Draw', icon: '🎫', path: '/lucky-draw', color: 'gold' },
    { id: 'referral', label: 'Referrals', icon: '👥', path: '/referral', color: 'violet' },
    { id: 'guilds', label: 'Guild Board', icon: '🛡️', path: '/guilds', color: 'violet' },
  ];

  if (!bootstrap) {
    return (
      <div className="min-h-screen bg-ink pb-24">
        <TopHeader title="Dashboard" showBack={false} />
        <main className="mx-auto max-w-2xl space-y-4 px-4 py-6">
          <SkeletonLoader variant="card" height="h-16" />
          <SkeletonLoader variant="card" height="h-32" />
          <SkeletonLoader variant="card" height="h-24" />
        </main>
      </div>
    );
  }

  const username = bootstrap.profile.firstName
    ? `${bootstrap.profile.firstName}${bootstrap.profile.lastName ? ' ' + bootstrap.profile.lastName : ''}`
    : (bootstrap.profile.telegramUsername || 'Player');

  const balancePoints = parseInt(bootstrap.wallet.balancePoints as any) || 0;
  const balanceUsdt = parseFloat(bootstrap.wallet.balanceUsdt as any) || 0;
  const balancePaxi = parseFloat(bootstrap.wallet.balanceTokens as any) || 0;
  const miningSession = bootstrap.miningSession;
  const isMiningActive = miningSession?.status === 'active';
  const miningCurrency = getMiningCurrencyLabel(miningSession?.currencySnapshot ?? 'points');
  const miningRatePerHour = Number(miningSession?.rateSnapshot ?? 0);
  const miningEarnedAmount = miningSession
    ? miningSession.status === 'active'
      ? getAccruedMiningAmount(miningSession)
      : Number(miningSession.tokensEarned ?? 0)
    : 0;

  const handleClaimMining = () => {
    if (!miningSession?.id || claimMining.isPending) return;
    haptics.impact('medium');
    claimMining.mutate(miningSession.id, {
      onSuccess: () => haptics.notification('success'),
      onError: () => haptics.notification('error'),
    });
  };

  return (
    <div className="min-h-screen bg-ink pb-24">
      <TopHeader title="Dashboard" showBack={false} />

      <main className="mx-auto max-w-2xl space-y-4 px-4 py-5">
        <AnnouncementTicker />
        <ConnectionStatusBanner />
        {isLoading ? (
          <div className="space-y-4">
            <SkeletonLoader variant="card" height="h-16" />
            <SkeletonLoader variant="card" height="h-32" />
            <SkeletonLoader variant="card" height="h-24" />
          </div>
        ) : (
          <>
            <UserProfileCard
              ownerId={bootstrap.profile.id}
              username={username}
              level={bootstrap.xp.currentLevel}
              xp={parseInt(bootstrap.xp.currentXp as any) || 0}
              vipStatus={bootstrap.vip.isActive ? bootstrap.vip.tierName : 'none'}
              avatar={bootstrap.profile.photoUrl ?? undefined}
              equippedCosmetic={equippedAvatarCosmetic}
              streakDays={bootstrap.checkinToday?.streakCount ?? 0}
              notificationCount={0}
            />

            <WalletOverviewCard points={balancePoints} usdt={balanceUsdt} paxi={balancePaxi} />
            <DailyCheckinCountdown checkinDate={bootstrap?.checkinToday?.checkinDate} compact />

            {isMiningActive && (
              <MiningStatusCard
                isActive={isMiningActive}
                startedAt={miningSession?.startedAt ?? undefined}
                endsAt={miningSession?.endsAt ?? undefined}
                earnedAmount={miningEarnedAmount}
                currencyLabel={miningCurrency}
                canClaim={Boolean(miningSession && new Date(miningSession.endsAt).getTime() <= Date.now() && !miningSession.claimedAt)}
                miningRatePerHour={Number.isFinite(miningRatePerHour) ? miningRatePerHour : undefined}
                vipBoost={1}
                isClaiming={claimMining.isPending}
                claimError={claimMining.isError ? getUserFacingError(claimMining.error, 'Your mining reward could not be claimed. Please try again.') : undefined}
                onClaim={handleClaimMining}
              />
            )}

            <details className="overflow-hidden rounded-xl border border-white/8 bg-surface/65">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3.5 text-sm font-semibold text-paper">
                <span>Updates & next steps</span>
                <span className="text-xs font-medium text-mist">Streak · activity · offers</span>
              </summary>
              <div className="space-y-3 border-t border-white/8 p-3">
                <StreakRestoreNotice />
                <NextMoves key={bootstrap.profile.id} />
                <ManagedPromotionBanner />
              </div>
            </details>

            <details className="overflow-hidden rounded-xl border border-white/8 bg-surface/65">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3.5 text-sm font-semibold text-paper">
                <span>Progress & achievements</span>
                <span className="text-xs font-medium text-mist">Tasks · streaks · XP</span>
              </summary>
              <div className="space-y-3 border-t border-white/8 p-3">
                <DailyProgressCard
                  checkInCompleted={!!bootstrap.checkinToday}
                  tasksCompleted={bootstrap.completedTasksCount ?? 0}
                  totalTasks={bootstrap.totalTasksCount ?? 0}
                  miningActive={!!bootstrap.miningSession && bootstrap.miningSession.status === 'active'}
                  adsWatchedToday={bootstrap.adsWatchedToday ?? 0}
                />
                <StreakAchievementBadges compact />
                <Link to="/achievements" className="flex min-h-12 items-center justify-between gap-3 rounded-xl bg-ink/60 px-3 py-2.5 text-sm font-medium text-paper">
                  <span>Achievement board</span><span className="text-gold" aria-hidden="true">→</span>
                </Link>
                <Link to="/level" className="flex min-h-12 items-center justify-between gap-3 rounded-xl bg-ink/60 px-3 py-2.5 text-sm font-medium text-paper">
                  <span>Level & XP progress</span><span className="text-gold" aria-hidden="true">→</span>
                </Link>
              </div>
            </details>

            <details className="overflow-hidden rounded-xl border border-white/8 bg-surface/65">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3.5 text-sm font-semibold text-paper">
                <span>More ways to earn</span>
                <span className="text-xs font-medium text-mist">Referrals · ads · events</span>
              </summary>
              <div className="space-y-3 border-t border-white/8 p-3">
                <QuickActionsGrid actions={quickActions} />
                <ReferralStatsCard />
                <GuildWarContributorCard seasonId={bootstrap.activeSeason?.id} />
                <AdRewardCard />
                <BoosterPromoBanner />
                <SecretCodeInput />
              </div>
            </details>

            <details className="overflow-hidden rounded-xl border border-white/8 bg-surface/65">
              <summary className="cursor-pointer list-none px-4 py-3.5 text-sm font-semibold text-paper">Getting started & app tips</summary>
              <div className="space-y-3 border-t border-white/8 p-3">
                <GettingStarted ownerId={bootstrap.profile.id} />
              </div>
            </details>
          </>
        )}
      </main>
    </div>
  );
};

export default DashboardPage;
