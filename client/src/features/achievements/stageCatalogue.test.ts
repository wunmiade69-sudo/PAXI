import { describe, expect, it } from 'vitest';
import { buildStageCards, formatMilestone, STAGE_CATALOGUE, STAGE_TRACKS } from './stageCatalogue';
import type { AchievementWithProgress } from './types/achievement.types';

const owner = 'account-a';
function record(index = 0, value = 0, unlockedAt: string | null = null): AchievementWithProgress {
  const stage = STAGE_CATALOGUE[index]!;
  return { id: `id-${index}`, code: stage.code, name: stage.name, description: null, category: 'stage_v1',
    requirementType: stage.requirementType, requirementValue: String(stage.threshold), rewardLabel: 'Recognition badge',
    hasReward: false, sortOrder: index, progress: {
      id: `progress-${index}`, userId: owner, achievementId: `id-${index}`, progress: String(value), unlockedAt, claimedAt: null,
    } };
}

describe('server-confirmed recognition stages', () => {
  it('defines twelve distinct stages, including 10 tasks and 100,000 mined PTS, without financial conditions', () => {
    expect(STAGE_CATALOGUE).toHaveLength(12);
    expect(new Set(STAGE_CATALOGUE.map(stage => stage.code)).size).toBe(12);
    expect(STAGE_TRACKS.map(track => track.thresholds)).toEqual([[1, 10, 50, 100], [1000, 10000, 100000, 1000000], [1, 10, 50, 100]]);
    expect(STAGE_CATALOGUE.map(stage => stage.requirementType)).not.toContain('deposit');
  });
  it.each(STAGE_CATALOGUE.map((stage, index) => [stage.code, index, stage.threshold] as const))('does not infer unlocks at the boundary: %s', (_code, index, threshold) => {
    expect(buildStageCards([record(index, threshold - 0.01)], owner)[index]).toMatchObject({ state: 'in_progress', percent: 99 });
    expect(buildStageCards([record(index, threshold)], owner)[index]).toMatchObject({ state: 'verifying', percent: 99 });
    expect(buildStageCards([record(index, threshold + 1)], owner)[index]).toMatchObject({ state: 'verifying', value: threshold });
    const earned = record(index, threshold, '2026-12-04T00:00:00Z');
    expect(buildStageCards([earned], owner)[index]).toMatchObject({ state: 'earned', percent: 100 });
    earned.progress!.claimedAt = '2026-12-04T00:01:00Z';
    expect(buildStageCards([earned], owner)[index]?.state).toBe('collected');
  });
  it('never substitutes account B progress for account A', () => {
    const item = record(0, 1, '2026-12-04T00:00:00Z');
    expect(buildStageCards([item], 'account-b')[0]).toMatchObject({ state: 'locked', value: 0, percent: 0 });
  });
  it('renders missing catalogue rows as unpublished designs, not earned or zero-progress live stages', () => {
    expect(buildStageCards([], owner).every(stage => stage.state === 'preview' && stage.achievementId === null)).toBe(true);
  });
  it.each(['requirementType', 'requirementValue', 'category', 'hasReward'] as const)('fails closed on conflicting %s', key => {
    const item = { ...record(), [key]: key === 'hasReward' ? true : 'different' };
    expect(buildStageCards([item], owner)[0]).toMatchObject({ state: 'mismatch', achievementId: null });
  });
  it('fails closed on duplicate definitions', () => {
    expect(buildStageCards([record(), record()], owner)[0]?.state).toBe('mismatch');
  });
  it.each(['NaN', 'Infinity', '-50'])('bounds invalid persisted progress: %s', value => {
    const item = record(); item.progress!.progress = value;
    expect(buildStageCards([item], owner)[0]).toMatchObject({ value: 0, percent: 0, state: 'locked' });
  });
  it('does not trust invalid timestamps or a claimed timestamp without an unlock', () => {
    const item = record(0, 1, 'not-a-date'); item.progress!.claimedAt = '2026-12-04T00:01:00Z';
    expect(buildStageCards([item], owner)[0]?.state).toBe('verifying');
  });
  it('does not round a saved near-threshold PTS amount up into the milestone label', () => {
    expect(formatMilestone(999.9999)).toBe('999.9999');
  });
});
