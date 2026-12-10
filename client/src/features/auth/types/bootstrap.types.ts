import type { UserProfile } from '@features/profile/types/profile.types';
import type { Wallet } from '@features/wallet/types/wallet.types';
import type { VipStatus } from '@features/vip/types/vip.types';
import type { InventorySummary } from '@features/inventory/types/inventory.types';
import type { UserXpStatus } from '@features/dashboard/types/xp.types';
import type { Season } from '@services/season/season.types';

export type BootstrapResource = 'wallet' | 'xp' | 'vip' | 'inventory' | 'season'
  | 'miningSession' | 'checkinToday' | 'dailyTasks' | 'adEvents';

export interface UserBootstrapData {
  /** Failed reads are not confirmed zero/empty/inactive values. */
  unavailableResources?: BootstrapResource[];
  profile: UserProfile;
  wallet: Wallet;
  xp: UserXpStatus;
  vip: VipStatus;
  inventorySummary: InventorySummary;
  activeSeason: Season | null;
  miningSession: any | null;
  checkinToday: any | null;
  completedTasksCount: number;
  totalTasksCount: number;
  adsWatchedToday: number;
}
