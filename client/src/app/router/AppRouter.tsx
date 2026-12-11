import { lazy, Suspense, type JSX } from 'react';
import { Navigate, Routes, Route } from 'react-router-dom';
import { AppShell } from '@/shared/layouts';

// PAXI Telegram-native dark console: defer feature routes until requested, retaining a compact in-shell loading state.
const route = <T extends Record<string, unknown>>(load: () => Promise<T>, name: keyof T) => lazy(async () => ({ default: (await load())[name] as React.ComponentType }));
const DashboardPage = route(() => import('@features/dashboard/pages/DashboardPage'), 'DashboardPage');
const FoundationStatusPage = route(() => import('@app/pages/FoundationStatusPage'), 'FoundationStatusPage');
const MiningDashboardPage = route(() => import('@features/mining/pages/MiningDashboardPage'), 'MiningDashboardPage');
const CheckInPage = route(() => import('@features/checkins/pages/CheckInPage'), 'CheckInPage');
const StreakBadgesPage = route(() => import('@features/checkins/pages/StreakBadgesPage'), 'StreakBadgesPage');
const TasksPage = route(() => import('@features/tasks/pages/TasksPage'), 'TasksPage');
const AchievementsPage = route(() => import('@features/achievements/pages/AchievementsPage'), 'AchievementsPage');
const LevelProgressPage = route(() => import('@features/dashboard/pages/LevelProgressPage'), 'LevelProgressPage');
const NotificationsPage = route(() => import('@features/notifications/pages/NotificationsPage'), 'NotificationsPage');
const WalletPage = route(() => import('@features/wallet/pages/WalletPage'), 'WalletPage');
const RewardsPage = route(() => import('@features/rewards/pages/RewardsPage'), 'RewardsPage');
const SpinWheelPage = route(() => import('@features/spins/pages/SpinWheelPage'), 'SpinWheelPage');
const MarketplacePage = route(() => import('@features/marketplace/pages/MarketplacePage'), 'MarketplacePage');
const ReferralPage = route(() => import('@features/referrals/pages/ReferralPage'), 'ReferralPage');
const MysteryBoxPage = route(() => import('@features/mystery-boxes/pages/MysteryBoxPage'), 'MysteryBoxPage');
const JackpotPage = route(() => import('@features/jackpot/pages/JackpotPage'), 'JackpotPage');
const LuckyDrawPage = route(() => import('@features/lucky-draw/pages/LuckyDrawPage'), 'LuckyDrawPage');
const InventoryPage = route(() => import('@features/inventory/pages/InventoryPage'), 'InventoryPage');
const ProfilePage = route(() => import('@features/profile/pages/ProfilePage'), 'ProfilePage');
const PrivacySafetyPage = route(() => import('@features/privacy/pages/PrivacySafetyPage'), 'PrivacySafetyPage');
const VipPage = route(() => import('@features/vip/pages/VipPage'), 'VipPage');
const BoostersPage = route(() => import('@features/boosters/pages/BoostersPage'), 'BoostersPage');
const LeaderboardPage = route(() => import('@features/leaderboard/pages/LeaderboardPage'), 'LeaderboardPage');
const GuildBoardPage = route(() => import('@features/guilds/pages/GuildBoardPage'), 'GuildBoardPage');
const AdminAuthPage = route(() => import('@features/admin/pages/AdminAuthPage'), 'AdminAuthPage');
const AdminDashboard = route(() => import('@features/admin/pages/AdminDashboard'), 'AdminDashboard');

const RouteLoadingFallback = () => <div className="min-h-[45vh] animate-pulse px-4 py-6"><div className="mx-auto h-28 max-w-lg rounded-2xl border border-paper/5 bg-surface/50" /></div>;

/**
 * PAXI - Route table.
 *
 * Main app routes are nested under AppShell so the bottom navigation bar
 * (previously built but never mounted anywhere) actually renders around
 * every page. `/` now shows the real Dashboard - the old diagnostic dump
 * (FoundationStatusPage) moved to /debug/status for troubleshooting
 * rather than being what users land on first.
 *
 * Admin routes intentionally sit outside AppShell - the admin panel has
 * its own layout/sidebar and shouldn't show the player-facing tab bar.
 */
export function AppRouter(): JSX.Element {
  return (
    <Suspense fallback={<RouteLoadingFallback />}>
    <Routes>
      <Route element={<AppShell />}>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/mining" element={<MiningDashboardPage />} />
        <Route path="/checkin" element={<CheckInPage />} />
        <Route path="/streak-badges" element={<StreakBadgesPage />} />
        <Route path="/tasks" element={<TasksPage />} />
        <Route path="/achievements" element={<AchievementsPage />} />
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/level" element={<LevelProgressPage />} />
        <Route path="/notifications" element={<NotificationsPage />} />
        <Route path="/wallet" element={<WalletPage />} />
        <Route path="/rewards" element={<RewardsPage />} />
        <Route path="/spin-wheel" element={<SpinWheelPage />} />
        <Route path="/marketplace" element={<MarketplacePage />} />
        <Route path="/referral" element={<ReferralPage />} />
        <Route path="/mystery-boxes" element={<MysteryBoxPage />} />
        <Route path="/jackpot" element={<JackpotPage />} />
        <Route path="/lucky-draw" element={<LuckyDrawPage />} />
        <Route path="/inventory" element={<InventoryPage />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/privacy" element={<PrivacySafetyPage />} />
        <Route path="/vip" element={<VipPage />} />
        <Route path="/boosters" element={<BoostersPage />} />
        <Route path="/leaderboard" element={<LeaderboardPage />} />
        <Route path="/guilds" element={<GuildBoardPage />} />
        <Route path="/debug/status" element={<FoundationStatusPage />} />
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Route>

      {/* Keep the administrator entry point outside the player shell so its first
          locked state always foregrounds permission and treasury responsibility. */}
      <Route path="/admin" element={<Navigate to="/admin/auth" replace />} />
      <Route path="/admin/auth" element={<AdminAuthPage />} />
      <Route path="/admin/dashboard" element={<AdminDashboard />} />
      <Route path="/admin/*" element={<Navigate to="/admin/auth" replace />} />
    </Routes>
    </Suspense>
  );
}
