/**
 * PAXI - Rewards Types
 */

export interface RewardClaim {
  id: string;
  userId: string;
  source: 'spin_wheel' | 'mystery_box' | 'lucky_draw' | 'mining' | 'ad_reward' | 'referral';
  label: string;
  value: number;
  currencyType: 'points' | 'usdt' | 'paxi';
  claimedAt: string | null;
  createdAt: string;
  expiresAt: string | null;
}

export interface RewardSummary {
  pendingCount: number;
  claimedCount: number;
  totalValueClaimed: number;
  totalValuePending: number;
}
