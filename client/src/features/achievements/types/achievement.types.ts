export interface Achievement {
  id: string;
  code: string;
  name: string;
  description: string | null;
  category: string | null;
  requirementType: string;
  requirementValue: string;
  rewardLabel: string;
  /** A null reward configuration is a recognition badge, not a promised payout. */
  hasReward: boolean;
  sortOrder: number;
}

export interface UserAchievementProgress {
  id: string;
  userId: string;
  achievementId: string;
  progress: string;
  unlockedAt: string | null;
  claimedAt: string | null;
}

export interface AchievementWithProgress extends Achievement {
  /** The caller's own progress, or null if nothing has been recorded yet. */
  progress: UserAchievementProgress | null;
}

export interface AchievementBoardData {
  achievements: AchievementWithProgress[];
  syncStatus: 'ready' | 'not_published' | 'unavailable';
  syncedAt: string | null;
}
