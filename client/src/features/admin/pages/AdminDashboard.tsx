// PAXI Design: retain the established dark administration shell while requiring
// a current server-side session in addition to the signed Telegram admin login.
import { useEffect, useState, type JSX } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAdminStore } from '@stores/adminStore';
import { logoutAdmin, verifyAdminSession } from '../services/adminAuthService';
import DashboardSection from '../components/sections/DashboardSection';
import UsersSection from '../components/sections/UsersSection';
import TreasurySection from '../components/sections/TreasurySection';
import WithdrawalsSection from '../components/sections/WithdrawalsSection';
import BscDepositsSection from '../components/sections/BscDepositsSection';
import RewardPoolsSection from '../components/sections/RewardPoolsSection';
import MiningSection from '../components/sections/MiningSection';
import SpinsSection from '../components/sections/SpinsSection';
import InventorySection from '../components/sections/InventorySection';
import MarketplaceSection from '../components/sections/MarketplaceSection';
import ReferralsSection from '../components/sections/ReferralsSection';
import LuckyDrawSection from '../components/sections/LuckyDrawSection';
import PricingSection from '../components/sections/PricingSection';
import BoostersSection from '../components/sections/BoostersSection';
import SecretCodesSection from '../components/sections/SecretCodesSection';
import AirdropSection from '../components/sections/AirdropSection';
import NotificationsSection from '../components/sections/NotificationsSection';
import EventsSection from '../components/sections/EventsSection';
import JackpotSection from '../components/sections/JackpotSection';
import SettingsSection from '../components/sections/SettingsSection';
import EmergencyControlsSection from '../components/sections/EmergencyControlsSection';
import TeamManagementSection from '../components/sections/TeamManagementSection';
import AuditLogsSection from '../components/sections/AuditLogsSection';
import PaxiShieldSection from '../components/sections/PaxiShieldSection';
import TaskManagementSection from '../components/sections/TaskManagementSection';
import PromotionsSection from '../components/sections/PromotionsSection';
import GuildVipCampaignsSection from '../components/sections/GuildVipCampaignsSection';
import StreakRestoreSection from '../components/sections/StreakRestoreSection';
import AiAssistantSection from '../components/sections/AiAssistantSection';
import AchievementsSection from '../components/sections/AchievementsSection';
import AdminOperationsSection from '../components/sections/AdminOperationsSection';

type AdminSection = 
  | 'dashboard'
  | 'users'
  | 'treasury'
  | 'withdrawals'
  | 'bsc_deposits'
  | 'reward_pools'
  | 'mining'
  | 'spins'
  | 'inventory'
  | 'marketplace'
  | 'referrals'
  | 'lucky_draw'
  | 'pricing'
  | 'boosters'
  | 'secret_codes'
  | 'airdrop'
  | 'notifications'
  | 'events'
  | 'jackpot'
  | 'settings'
  | 'team_management'
  | 'audit_logs'
  | 'paxi_shield'
  | 'tasks'
  | 'promotions'
  | 'guild_vip_campaigns'
  | 'streak_restore'
  | 'ai_assistant'
  | 'achievements'
  | 'emergency_controls'
  | 'admin_operations';

interface SectionConfig {
  id: AdminSection;
  label: string;
  icon: string;
  component: JSX.Element;
  requiredPermission?: [string, string]; // [section, action]
  // Queue visibility alternative: reviewers entitled to approve may open the
  // queue even without view access. Pool management is never an alternative.
  alternatePermission?: [string, string];
}

import { haptics } from '@/lib/telegram/telegramClient';

export function AdminDashboard(): JSX.Element {
  const navigate = useNavigate();
  const { isAdminMode, sessionToken, clearAdminSession, hasPermission } = useAdminStore();
  const [activeSection, setActiveSection] = useState<AdminSection>('dashboard');
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isVerifyingSession, setIsVerifyingSession] = useState(Boolean(isAdminMode && sessionToken));

  useEffect(() => {
    let cancelled = false;

    if (!isAdminMode || !sessionToken) {
      setIsVerifyingSession(false);
      return () => { cancelled = true; };
    }

    setIsVerifyingSession(true);
    verifyAdminSession(sessionToken)
      .then((isValid) => {
        if (cancelled) return;
        if (!isValid) {
          clearAdminSession();
          navigate('/admin/auth', { replace: true });
          return;
        }
        setIsVerifyingSession(false);
      })
      .catch(() => {
        if (!cancelled) {
          clearAdminSession();
          navigate('/admin/auth', { replace: true });
        }
      });

    return () => { cancelled = true; };
  }, [clearAdminSession, isAdminMode, navigate, sessionToken]);

  if (!isAdminMode || !sessionToken) {
    return <Navigate to="/admin/auth" replace />;
  }

  if (isVerifyingSession) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-ink px-4 text-center text-paper">
        <div className="rounded-xl border border-gold/20 bg-surface px-5 py-4 text-sm">
          Verifying secure administrator session…
        </div>
      </div>
    );
  }

  const sections: SectionConfig[] = [
    { id: 'dashboard', label: 'Dashboard', icon: '📊', component: <DashboardSection /> },
    { id: 'users', label: 'Users', icon: '👥', component: <UsersSection />, requiredPermission: ['users', 'view'] },
    { id: 'treasury', label: 'Treasury', icon: '💰', component: <TreasurySection />, requiredPermission: ['treasury', 'view'] },
    // Review queues: visible with treasury.view OR the approval capability.
    // An explicitly entitled reviewer does not additionally need view access.
    { id: 'withdrawals', label: 'Withdrawals', icon: '⬆️', component: <WithdrawalsSection />, requiredPermission: ['treasury', 'view'], alternatePermission: ['treasury', 'approve_withdrawals'] },
    { id: 'bsc_deposits', label: 'BSC Deposits', icon: '⬇️', component: <BscDepositsSection />, requiredPermission: ['treasury', 'view'], alternatePermission: ['treasury', 'approve_withdrawals'] },
    { id: 'reward_pools', label: 'Reward Pools', icon: '🎁', component: <RewardPoolsSection />, requiredPermission: ['reward_pools', 'view'] },
    { id: 'mining', label: 'Mining', icon: '⛏', component: <MiningSection />, requiredPermission: ['mining', 'view'] },
    { id: 'spins', label: 'Spins', icon: '🎡', component: <SpinsSection />, requiredPermission: ['spins', 'view'] },
    { id: 'inventory', label: 'Inventory', icon: '🎒', component: <InventorySection />, requiredPermission: ['inventory', 'view'] },
    { id: 'marketplace', label: 'Marketplace', icon: '🛒', component: <MarketplaceSection />, requiredPermission: ['marketplace', 'view'] },
    { id: 'referrals', label: 'Referrals', icon: '🎯', component: <ReferralsSection />, requiredPermission: ['referrals', 'view'] },
    { id: 'lucky_draw', label: 'Lucky Draw', icon: '🎟', component: <LuckyDrawSection />, requiredPermission: ['lucky_draw', 'view'] },
    { id: 'pricing', label: 'Pricing', icon: '💵', component: <PricingSection />, requiredPermission: ['settings', 'view'] },
    { id: 'boosters', label: 'Boosters', icon: '🚀', component: <BoostersSection />, requiredPermission: ['marketplace', 'view'] },
    { id: 'secret_codes', label: 'Secret Codes', icon: '🔐', component: <SecretCodesSection />, requiredPermission: ['settings', 'view'] },
    { id: 'airdrop', label: 'Airdrop', icon: '🪂', component: <AirdropSection />, requiredPermission: ['settings', 'view'] },
    { id: 'notifications', label: 'Notifications', icon: '📢', component: <NotificationsSection />, requiredPermission: ['settings', 'view'] },
    { id: 'events', label: 'Events', icon: '🎉', component: <EventsSection />, requiredPermission: ['settings', 'view'] },
    // Task management can spend funded reward pools, so it has an explicit
    // permission scope rather than inheriting broad settings access.
    { id: 'tasks', label: 'Tasks', icon: '✅', component: <TaskManagementSection />, requiredPermission: ['tasks', 'view'] },
    { id: 'achievements', label: 'Achievements', icon: '🏅', component: <AchievementsSection />, requiredPermission: ['settings', 'view'] },
    { id: 'promotions', label: 'Promotions', icon: '✨', component: <PromotionsSection />, requiredPermission: ['settings', 'view'] },
    { id: 'guild_vip_campaigns', label: 'Guild / VIP Campaigns', icon: '🏆', component: <GuildVipCampaignsSection />, requiredPermission: ['reward_pools', 'view'] },
    { id: 'streak_restore', label: 'Streak Restore', icon: '🔥', component: <StreakRestoreSection />, requiredPermission: ['streaks', 'view'] },
    // Both dedicated capabilities are required; no broad settings/dashboard grant.
    ...(hasPermission('ai_assistant', 'ask') ? [{ id: 'ai_assistant' as const, label: 'Public AI Help', icon: '💬', component: <AiAssistantSection />, requiredPermission: ['ai_assistant', 'view'] as [string, string] }] : []),
    { id: 'jackpot', label: 'Jackpot', icon: '💎', component: <JackpotSection />, requiredPermission: ['jackpot', 'view'] },
    { id: 'settings', label: 'Settings', icon: '⚙️', component: <SettingsSection />, requiredPermission: ['settings', 'view'] },
    { id: 'team_management', label: 'Team Management', icon: '🛡', component: <TeamManagementSection />, requiredPermission: ['team_management', 'view'] },
    { id: 'audit_logs', label: 'Audit Logs', icon: '📜', component: <AuditLogsSection />, requiredPermission: ['audit_logs', 'view'] },
    { id: 'paxi_shield', label: 'PAXI Shield', icon: '🛡️', component: <PaxiShieldSection />, requiredPermission: ['paxi_shield', 'view'] },
    { id: 'emergency_controls', label: 'Emergency Controls', icon: '🚨', component: <EmergencyControlsSection />, requiredPermission: ['settings', 'edit'] },
    { id: 'admin_operations', label: 'Operations & Economy', icon: '🧭', component: <AdminOperationsSection />, requiredPermission: ['service_controls', 'view'], alternatePermission: ['economy_reports', 'view'] },
  ];

  const visibleSections = sections.filter(section => {
    if (!section.requiredPermission) return true;
    const [sectionName, action] = section.requiredPermission;
    if (hasPermission(sectionName, action)) return true;
    if (section.alternatePermission) {
      const [alternateSection, alternateAction] = section.alternatePermission;
      return hasPermission(alternateSection, alternateAction);
    }
    return false;
  });

  const currentSection = visibleSections.find(s => s.id === activeSection) || visibleSections[0];

  const handleLogout = async () => {
    haptics.impact('medium');
    if (sessionToken) {
      await logoutAdmin(sessionToken);
    }
    clearAdminSession();
    navigate('/');
  };

  return (
    <div className="flex h-screen flex-col bg-ink">
      {/* Header */}
      <header className="border-b border-gold/20 bg-surface px-4 py-4 sm:px-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setIsMobileMenuOpen((open) => !open)}
              className="rounded-lg p-2 text-paper hover:bg-ink md:hidden"
              aria-label="Toggle menu"
            >
              ☰
            </button>
            <h1 className="text-xl font-bold text-paper sm:text-2xl">PAXI Admin Panel</h1>
          </div>
          <button
            onClick={handleLogout}
            className="rounded-xl bg-danger px-4 py-2 text-sm font-semibold text-paper hover:brightness-110"
          >
            Logout
          </button>
        </div>
      </header>

      <div className="relative flex flex-1 min-h-0 overflow-hidden">
        {/* Mobile backdrop - closes the drawer on tap outside it */}
        {isMobileMenuOpen && (
          <div
            className="fixed inset-0 z-20 bg-ink/70 md:hidden"
            onClick={() => setIsMobileMenuOpen(false)}
          />
        )}

        {/* Sidebar Navigation - static column on desktop, slide-in drawer on mobile */}
        <aside
          className={`fixed inset-y-0 left-0 z-30 w-64 min-h-0 overflow-y-auto border-r border-gold/20 bg-surface transition-transform duration-200 md:static md:z-auto md:translate-x-0 ${
            isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          <nav className="space-y-2 p-4">
            {visibleSections.map(section => (
              <button
                key={section.id}
                onClick={() => {
                  haptics.selection();
                  setActiveSection(section.id);
                  setIsMobileMenuOpen(false);
                }}
                className={`w-full rounded-xl px-4 py-3 text-left text-sm font-medium transition-colors ${
                  activeSection === section.id
                    ? 'bg-gold text-ink'
                    : 'text-mist hover:bg-ink'
                }`}
              >
                <span className="mr-2">{section.icon}</span>
                {section.label}
              </button>
            ))}
          </nav>
        </aside>

        {/* Main Content Area */}
        <main className="flex-1 min-h-0 overflow-y-auto bg-ink p-4 sm:p-6">
          <div className="mx-auto max-w-6xl">
            <h2 className="mb-6 text-2xl font-bold text-paper sm:text-3xl">{currentSection?.label}</h2>
            {currentSection?.component}
          </div>
        </main>
      </div>
    </div>
  );
}
