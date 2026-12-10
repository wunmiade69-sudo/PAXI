import React, { useEffect } from 'react';
import { Outlet } from 'react-router-dom';
import { BottomNavigation, type NavItem } from './BottomNavigation';
import { BrandFooter } from './BrandFooter';
import { Gift, Home, Pickaxe, UserRound, Wallet } from 'lucide-react';
// Presentation changes do not change the existing automatic-ad policy below.
import { showAutomaticInAppAd } from '@/lib/ads/monetagClient';
import { claimAutomaticAdSlot, getAutomaticAdStatus } from '@/features/ads/services/adRewardService';
import { useAuthStore } from '@/stores/authStore';
import { BootstrapDataGate } from '@/features/auth/components/BootstrapDataGate';

const NAV_ITEMS: NavItem[] = [
  { id: 'home', label: 'Home', icon: <Home className="h-5 w-5" />, path: '/' },
  { id: 'mining', label: 'Mining', icon: <Pickaxe className="h-5 w-5" />, path: '/mining' },
  { id: 'rewards', label: 'Rewards', icon: <Gift className="h-5 w-5" />, path: '/rewards' },
  { id: 'wallet', label: 'Wallet', icon: <Wallet className="h-5 w-5" />, path: '/wallet' },
  { id: 'profile', label: 'Me', icon: <UserRound className="h-5 w-5" />, path: '/profile' },
];

/**
 * PAXI - Main app shell.
 *
 * Wraps every non-admin route with the persistent bottom navigation bar.
 * Navigation occupies its own non-scrolling row. The route and attribution
 * scroll together above it, including when safe areas or text size grow.
 */
export const AppShell: React.FC = () => {
  const authStatus = useAuthStore((state) => state.status);
  const accountId = useAuthStore((state) => state.bootstrap?.profile.id);

  useEffect(() => {
    // The eligibility record is account-owned. Do not call its protected
    // server boundary while the Mini App is still resolving Telegram auth or
    // while an unauthenticated fallback route is visible.
    if (authStatus !== 'authenticated' || !accountId) return;

    let disposed = false;
    let timerId: number | undefined;
    const isCurrent = () => !disposed && useAuthStore.getState().status === 'authenticated'
      && useAuthStore.getState().bootstrap?.profile.id === accountId;

    const scheduleAutomaticAd = async () => {
      try {
        const status = await getAutomaticAdStatus();
        if (!isCurrent()) return;

        timerId = window.setTimeout(async () => {
          try {
            if (!isCurrent()) return;
            const claim = await claimAutomaticAdSlot();
            if (isCurrent() && claim.granted) {
              await showAutomaticInAppAd(isCurrent);
            }
          } catch (error) {
            // Automatic monetization is non-critical and must never disrupt
            // the app if the provider or network is unavailable.
            console.warn('Automatic Monetag slot could not be claimed', error);
          }
        }, Math.max(status.remainingMs, 0));
      } catch (error) {
        console.warn('Automatic Monetag schedule could not be initialized', error);
      }
    };

    void scheduleAutomaticAd();
    return () => {
      disposed = true;
      if (timerId !== undefined) window.clearTimeout(timerId);
    };
  }, [authStatus, accountId]);

  return (
    <div className="paxi-app-shell flex flex-col bg-ink font-sans text-paper">
      <div className="mx-auto flex h-full w-full max-w-3xl flex-1 flex-col min-h-0 min-w-0 sm:border-x sm:border-paper/10">
        <div className="paxi-shell-scroll flex-1 min-h-0 min-w-0 overflow-y-auto">
          <BootstrapDataGate><Outlet /></BootstrapDataGate>
          <BrandFooter />
        </div>
        <BottomNavigation items={NAV_ITEMS} />
      </div>
    </div>
  );
};

export default AppShell;
