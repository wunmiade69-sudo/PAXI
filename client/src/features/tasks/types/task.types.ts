export type TaskFrequency = 'daily' | 'weekly' | 'one_time' | 'seasonal';
export const MANUAL_TASK_PROVIDERS = [
  'x', 'reddit', 'telegram_bot', 'website', 'linkedin', 'facebook', 'tiktok', 'youtube',
] as const;
export type ManualTaskProvider = typeof MANUAL_TASK_PROVIDERS[number];

export const MANUAL_TASK_PROVIDER_LABELS: Record<ManualTaskProvider, string> = {
  x: 'X',
  reddit: 'Reddit',
  telegram_bot: 'Telegram bot',
  website: 'Website',
  linkedin: 'LinkedIn',
  facebook: 'Facebook',
  tiktok: 'TikTok',
  youtube: 'YouTube',
};

export interface TelegramTaskTarget {
  chatId: string;
  chatLabel: string;
  joinUrl: string;
}

export interface ManualSocialTaskTarget {
  provider: ManualTaskProvider;
  targetIdentifier: string;
  targetLabel: string;
  targetUrl: string;
  instructions: string | null;
}

export interface SocialTaskEvidence {
  id: string;
  taskId: string;
  status: 'uploading' | 'pending' | 'approved' | 'rejected';
  submittedAt: string;
  reviewNote: string | null;
}

export interface Task {
  id: string;
  code: string;
  title: string;
  description: string | null;
  frequency: TaskFrequency;
  requirementType: string;
  requirementValue: string;
  rewardConfigId: string;
  rewardLabel: string;
  sortOrder: number;
  telegramTarget?: TelegramTaskTarget | null;
  manualSocialTarget?: ManualSocialTaskTarget | null;
}

export interface UserTaskProgress {
  id: string;
  userId: string;
  taskId: string;
  periodStart: string;
  periodEnd: string;
  progress: string;
  completedAt: string | null;
  claimedAt: string | null;
}

export interface TaskWithProgress extends Task {
  /** The caller's progress for the task's current server-resolved period, or null if not started. */
  progress: UserTaskProgress | null;
  /** The caller's latest server-owned manual evidence record, when applicable. */
  socialEvidence?: SocialTaskEvidence | null;
}
