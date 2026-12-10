export interface UserCheckin {
  id: string;
  userId: string;
  checkinDate: string;
  streakCount: number;
  rewardConfigId: string | null;
  claimedAt: string;
  reward?: CheckinRewardDetails;
}

export interface CheckinRewardDetails {
  amount: number;
  currencyType: 'points' | 'tokens' | 'usdt';
  label: string;
}

export interface CheckinRewardPreview {
  dayNumber: number;
  rewardConfigId: string;
  rewardLabel: string;
  amount: number;
  currencyType: 'points' | 'tokens' | 'usdt';
}
