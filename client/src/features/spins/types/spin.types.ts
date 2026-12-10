/**
 * PAXI - Spin Wheel Types
 */

export interface SpinWheelSegment {
  id: string;
  label: string;
  rewardValue: number;
  color: string;
  probabilityWeight: number;
  sortOrder: number;
  isActive: boolean;
}

export interface UserDailySpin {
  id: string;
  userId: string;
  spinDate: string;
  spinsUsed: number;
  lastSpinAt: string | null;
}

export interface SpinResult {
  openingId: string;
  segmentIndex: number;
  rewardValue: number;
  rewardLabel: string;
  claimedAt: string;
}

export interface SpinWheelState {
  segments: SpinWheelSegment[];
  isSpinning: boolean;
  isClaiming: boolean;
  spinsRemaining: number;
  maxSpins: number;
  lastReward: SpinResult | null;
  nextResetAt: string | null;
}
