import { getMyProfile } from '@features/profile/services/profileService';
import { getMyWallet } from '@features/wallet/services/walletService';
import { getMyVipStatus } from '@features/vip/services/vipService';
import { getMyInventorySummary } from '@features/inventory/services/inventoryService';
import { getMyXpStatus } from '@features/dashboard/services/xpService';
import { getActiveSeason } from '@services/season/seasonService';
import { getActiveMiningSession } from '@features/mining/services/miningService';
import { getTodayCheckin } from '@features/checkins/services/checkinService';
import { getTasksByFrequency } from '@features/tasks/services/taskService';
import { supabase } from '@lib/supabase/supabaseClient';
import type { InventorySummary } from '@features/inventory/types/inventory.types';
import type { VipStatus } from '@features/vip/types/vip.types';
import type { Wallet } from '@features/wallet/types/wallet.types';
import type { UserXpStatus } from '@features/dashboard/types/xp.types';
import type { BootstrapResource, UserBootstrapData } from '../types/bootstrap.types';

async function optionalBootstrapValue<T>(
  label: BootstrapResource,
  loader: () => Promise<T>,
  fallback: T,
  unavailable: Set<BootstrapResource>,
): Promise<T> {
  try {
    return await loader();
  } catch {
    // A verified Telegram session and profile are the only launch-critical
    // requirements. Keep navigation available, but the shell must gate any
    // screen using this resource rather than present its fallback as data.
    unavailable.add(label);
    console.warn(`[PAXI] Optional bootstrap '${label}' is unavailable`);
    return fallback;
  }
}

/**
 * Loads everything the app shell needs right after authentication:
 * profile, wallet, XP/level, VIP status, inventory summary, and the
 * active season. Runs in parallel since each query is independently
 * scoped by RLS to the current user (or is public config data).
 *
 * This orchestrates existing per-feature services rather than querying
 * tables directly - each feature still owns its own data access.
 */
export async function loadUserBootstrapData(): Promise<UserBootstrapData> {
  // Keep the authenticated identity authoritative. The live Paxi Season 0
  // user, Auth record, wallet, XP, and trust bootstrap rows have already
  // been provisioned by telegram-auth before this client method runs.
  const profile = await getMyProfile();
  const unavailable = new Set<BootstrapResource>();
  const optional = <T>(label: BootstrapResource, loader: () => Promise<T>, fallback: T) => (
    optionalBootstrapValue(label, loader, fallback, unavailable)
  );
  const now = new Date().toISOString();

  const emptyWallet: Wallet = {
    id: `unavailable-wallet-${profile.id}`,
    userId: profile.id,
    balancePoints: '0',
    balanceTokens: '0',
    balanceUsdt: '0',
    updatedAt: now,
  };
  const emptyXp: UserXpStatus = { currentXp: '0', currentLevel: 1 };
  const inactiveVip: VipStatus = {
    isActive: false,
    tierCode: null,
    tierName: null,
    expiresAt: null,
    miningMultiplier: null,
    xpMultiplier: null,
  };
  const emptyInventory: InventorySummary = [];

  const [wallet, xp, vip, inventorySummary, activeSeason, miningSession, checkinToday, dailyTasks, adEvents] = await Promise.all([
    optional('wallet', getMyWallet, emptyWallet),
    optional('xp', getMyXpStatus, emptyXp),
    optional('vip', getMyVipStatus, inactiveVip),
    optional('inventory', getMyInventorySummary, emptyInventory),
    optional('season', getActiveSeason, null),
    optional('miningSession', getActiveMiningSession, null),
    optional('checkinToday', getTodayCheckin, null),
    optional('dailyTasks', () => getTasksByFrequency('daily'), []),
    optional('adEvents', async () => {
      const { data, error } = await supabase.from('user_ad_events').select('id').gt('created_at', new Date(Date.now() - 86400000).toISOString());
      if (error) throw error;
      if (!Array.isArray(data)) throw new Error('Ad activity is unavailable');
      return data;
    }, []),
  ]);

  return { profile, wallet, xp, vip, inventorySummary, activeSeason, miningSession, checkinToday, completedTasksCount: dailyTasks.filter(t => t.progress?.completedAt).length, totalTasksCount: dailyTasks.length, adsWatchedToday: adEvents.length, unavailableResources: [...unavailable].sort() };
}
