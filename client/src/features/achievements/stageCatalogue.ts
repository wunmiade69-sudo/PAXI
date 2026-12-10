import type { AchievementWithProgress } from './types/achievement.types';

/** Recognition-only catalogue. Publication and unlocks are controlled by the server. */
export const STAGE_TIERS = ['Foundation', 'Momentum', 'Distinction', 'Mastery'] as const;
export const STAGE_TRACKS = [
  { id: 'tasks', title: 'Task trail', unit: 'tasks', href: '/tasks', action: 'View tasks',
    requirementType: 'stage_v1_tasks_completed', thresholds: [1, 10, 50, 100],
    description: 'Server-confirmed task completions. Recurring tasks count once per completed period; pending evidence does not count.' },
  { id: 'points', title: 'PTS explorer', unit: 'PTS', href: '/mining', action: 'View mining',
    requirementType: 'stage_v1_mined_points', thresholds: [1_000, 10_000, 100_000, 1_000_000],
    description: 'PTS from successfully claimed timed mining sessions only. Running timers, purchases, PAXI and USDT do not count.' },
  { id: 'sessions', title: 'Session builder', unit: 'sessions', href: '/mining', action: 'View mining',
    requirementType: 'stage_v1_mining_claims', thresholds: [1, 10, 50, 100],
    description: 'Successfully claimed mining sessions, counted once per session. Starting or opening a session is not completion.' },
] as const;

export const STAGE_CATALOGUE = STAGE_TRACKS.flatMap(track => track.thresholds.map((threshold, index) => ({
  code: `paxi_stage_v1_${track.id}_${index + 1}`,
  trackId: track.id,
  trackTitle: track.title,
  requirementType: track.requirementType,
  threshold,
  stage: index + 1,
  tier: STAGE_TIERS[index]!,
  name: `${track.title}: ${STAGE_TIERS[index]}`,
  unit: track.unit,
  description: track.description,
  image: `/images/achievements/stage-${index + 1}.svg`,
})));

export type StageDefinition = (typeof STAGE_CATALOGUE)[number];
export type StageState = 'preview' | 'mismatch' | 'locked' | 'in_progress' | 'verifying' | 'earned' | 'collected';
export interface StageCardModel extends StageDefinition {
  state: StageState;
  value: number;
  percent: number;
  achievementId: string | null;
}

export const isStageCode = (code: string): boolean => code.startsWith('paxi_stage_v1_');
export const formatMilestone = (value: number): string => new Intl.NumberFormat('en-US', { maximumFractionDigits: 4 }).format(value);

/** Numeric progress is display-only. A threshold never substitutes for unlockedAt. */
export function buildStageCards(achievements: AchievementWithProgress[], ownerId: string): StageCardModel[] {
  return STAGE_CATALOGUE.map(definition => {
    const matches = achievements.filter(item => item.code === definition.code);
    const achievement = matches[0];
    const valid = matches.length === 1 && achievement?.category === 'stage_v1'
      && achievement.requirementType === definition.requirementType
      && Number(achievement.requirementValue) === definition.threshold
      && achievement.hasReward === false;
    const base = { ...definition, value: 0, percent: 0, achievementId: null };
    if (!achievement) return { ...base, state: 'preview' };
    if (!valid) return { ...base, state: 'mismatch' };
    const progress = achievement.progress?.userId === ownerId ? achievement.progress : null;
    const parsed = Number(progress?.progress ?? 0);
    const value = Number.isFinite(parsed) ? Math.min(definition.threshold, Math.max(0, parsed)) : 0;
    const earned = Boolean(progress?.unlockedAt && Number.isFinite(Date.parse(progress.unlockedAt)));
    const collected = earned && Boolean(progress?.claimedAt && Number.isFinite(Date.parse(progress.claimedAt)));
    return {
      ...definition, value, achievementId: achievement.id,
      // Do not round 9.99/10 into a misleading 100% or a browser-side unlock.
      percent: earned ? 100 : Math.min(99, Math.floor(value / definition.threshold * 100)),
      state: collected ? 'collected' : earned ? 'earned' : value >= definition.threshold ? 'verifying' : value > 0 ? 'in_progress' : 'locked',
    };
  });
}
