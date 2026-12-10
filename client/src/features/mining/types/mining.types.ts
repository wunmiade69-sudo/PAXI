export type MiningSessionStatus = 'active' | 'claimed' | 'expired' | 'cancelled';

export interface MiningSession {
  id: string;
  userId: string;
  miningConfigId: string;
  tierCodeSnapshot: string;
  rateSnapshot: string;
  currencySnapshot: 'points' | 'tokens' | 'usdt';
  startedAt: string;
  endsAt: string;
  claimedAt: string | null;
  tokensEarned: string | null;
  status: MiningSessionStatus;
}

export interface MiningTier {
  id: string;
  tierCode: string;
  baseRatePerHour: string;
  rewardCurrency: 'points' | 'tokens' | 'usdt';
  sessionDurationMinutes: number;
  cooldownMinutes: number;
  maxDailySessions: number | null;
  isVip: boolean;
}

export interface MiningHistory {
  id: string;
  userId: string;
  amount: number;
  claimedAt: string;
  createdAt: string;
}

export interface CheckInReward {
  day: number;
  amount: number;
  multiplier: number;
  isClaimed: boolean;
}

export interface CheckInStreak {
  current: number;
  longest: number;
  lastCheckInAt?: string;
}
