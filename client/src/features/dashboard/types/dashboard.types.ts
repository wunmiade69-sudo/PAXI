export interface UserStats {
  level: number;
  xp: number;
  maxXp: number;
  vipStatus: 'none' | 'bronze' | 'silver' | 'gold' | 'platinum';
  vipExpiresAt?: string;
}

export interface WalletBalance {
  points: number;
  usdt: number;
  paxi: number;
}

export interface MiningStatus {
  isActive: boolean;
  startedAt?: string;
  endsAt?: string;
  earnedAmount: number;
  canClaim: boolean;
}

export interface ReferralSummary {
  totalReferrals: number;
  activeReferrals: number;
  totalEarned: number;
  pendingRewards: number;
}

export interface DailyProgress {
  checkInCompleted: boolean;
  tasksCompleted: number;
  totalTasks: number;
  miningActive: boolean;
  spinWheelUsed: boolean;
}

export interface QuickAction {
  id: string;
  label: string;
  icon: string;
  path: string;
  badge?: number;
  color?: string;
}

export interface DashboardData {
  stats: UserStats;
  wallet: WalletBalance;
  mining: MiningStatus;
  referral: ReferralSummary;
  dailyProgress: DailyProgress;
}
