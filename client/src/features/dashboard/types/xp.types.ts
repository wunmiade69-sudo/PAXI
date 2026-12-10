export interface UserXpStatus {
  currentXp: string;
  currentLevel: number;
}

export interface LevelConfig {
  levelNumber: number;
  xpRequired: string;
  title: string | null;
}

export interface LevelProgress {
  xp: UserXpStatus;
  currentLevelConfig: LevelConfig | null;
  nextLevelConfig: LevelConfig | null;
  /** 0-100 toward the next level; 100 if there is no higher configured level. */
  progressPercent: number;
}

export interface LevelUpEntry {
  id: string;
  previousLevel: number;
  newLevel: number;
  xpAtLevelup: string;
  createdAt: string;
}
