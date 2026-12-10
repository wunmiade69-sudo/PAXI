import { Suspense } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { SkeletonLoader } from '@/shared/components/ui';

// Auth
import { AuthenticationPage } from '@/features/auth/pages';
import { SplashScreen, LoadingScreen } from '@/features/auth/components';

// Dashboard & Profile
import { DashboardPage } from '@/features/dashboard/pages';
import { ProfilePage } from '@/features/profile/pages';

// Wallet
import { WalletPage } from '@/features/wallet/pages';

// Mining
import { MiningPage } from '@/features/mining/pages';

// Tasks
import { TasksPage } from '@/features/tasks/pages';

// Spins
import { SpinWheelPage } from '@/features/spins/pages';

// Mystery Boxes
import { MysteryBoxPage } from '@/features/mystery-boxes/pages';

// Inventory
import { InventoryPage } from '@/features/inventory/pages';

// Marketplace
import { MarketplacePage } from '@/features/marketplace/pages';

// Achievements
import { AchievementsPage } from '@/features/achievements/pages';

// Referral
import { ReferralPage } from '@/features/referrals/pages';

// Lucky Draw
import { LuckyDrawPage } from '@/features/lucky-draw/pages';

// Jackpot
import { JackpotPage } from '@/features/jackpot/pages';

// Notifications
import { NotificationsPage } from '@/features/notifications/pages';

// Admin
import { AdminAuthPage } from '@/features/admin/pages/AdminAuthPage';
import { AdminDashboard } from '@/features/admin/pages/AdminDashboard';

const LoadingFallback = () => (
  <div className="flex h-screen items-center justify-center bg-slate-900">
    <SkeletonLoader count={3} />
  </div>
);

export const App = () => {
  return (
    <Router>
      <Suspense fallback={<LoadingFallback />}>
        <Routes>
          {/* Auth Routes */}
          <Route path="/auth" element={<AuthenticationPage />} />
          <Route path="/splash" element={<SplashScreen />} />
          <Route path="/loading" element={<LoadingScreen />} />

          {/* Main Routes */}
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/profile" element={<ProfilePage />} />

          {/* Wallet Routes */}
          <Route path="/wallet" element={<WalletPage />} />

          {/* Mining Routes */}
          <Route path="/mining" element={<MiningPage />} />

          {/* Tasks Routes */}
          <Route path="/tasks" element={<TasksPage />} />

          {/* Spins Routes */}
          <Route path="/spin-wheel" element={<SpinWheelPage />} />

          {/* Mystery Boxes Routes */}
          <Route path="/mystery-boxes" element={<MysteryBoxPage />} />

          {/* Inventory Routes */}
          <Route path="/inventory" element={<InventoryPage />} />

          {/* Marketplace Routes */}
          <Route path="/marketplace" element={<MarketplacePage />} />

          {/* Achievements Routes */}
          <Route path="/achievements" element={<AchievementsPage />} />

          {/* Referral Routes */}
          <Route path="/referral" element={<ReferralPage />} />

          {/* Lucky Draw Routes */}
          <Route path="/lucky-draw" element={<LuckyDrawPage />} />

          {/* Jackpot Routes */}
          <Route path="/jackpot" element={<JackpotPage />} />

          {/* Notifications Routes */}
          <Route path="/notifications" element={<NotificationsPage />} />

          {/* Admin Routes */}
          <Route path="/admin" element={<Navigate to="/admin/auth" replace />} />
          <Route path="/admin/auth" element={<AdminAuthPage />} />
          <Route path="/admin/dashboard" element={<AdminDashboard />} />

          {/* Default Routes */}
          <Route path="/" element={<Navigate to="/dashboard" replace />} />
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </Suspense>
    </Router>
  );
};

export default App;
