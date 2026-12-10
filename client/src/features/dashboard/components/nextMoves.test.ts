import { describe, expect, it } from 'vitest';
import type { UserBootstrapData } from '@/features/auth/types/bootstrap.types';
import type { TaskWithProgress } from '@/features/tasks/types/task.types';
import type { AchievementWithProgress } from '@/features/achievements/types/achievement.types';
import { getNextMoves } from './nextMoves';

const bootstrap = { profile: { id: 'account-a' }, miningSession: null, checkinToday: null } as UserBootstrapData;
const task = (id: string, completed = false, claimed = false) => ({ id, title: id, frequency: 'one_time', socialEvidence: null, progress: { userId: 'account-a', completedAt: completed ? '2026-12-04T00:00:00Z' : null, claimedAt: claimed ? '2026-12-04T00:01:00Z' : null } }) as TaskWithProgress;
const badge = (userId: string) => ({ name: 'Recorded badge', progress: { userId, unlockedAt: '2026-12-04T00:00:00Z', claimedAt: null } }) as AchievementWithProgress;

describe('personal next moves are hints, not entitlement', () => {
  it('prioritizes recorded completion and deep-links to the correct frequency/task', () => {
    const moves = getNextMoves(bootstrap, [task('available'), task('done / &', true)], []);
    expect(moves[0]?.title).toBe('Review a completed task'); expect(moves[0]?.destination).toBe('/tasks?frequency=one_time&task=done%20%2F%20%26');
    expect(moves[0]?.reason).toContain('claim checks still apply'); expect(moves.length).toBeLessThanOrEqual(3);
  });
  it('does not recommend already claimed or mismatched-owner records', () => {
    const other = task('other', true); other.progress!.userId = 'account-b';
    expect(getNextMoves(bootstrap, [other, task('claimed', true, true)], [badge('account-b')]).map(move => move.id)).toEqual(['checkin', 'wallet']);
  });
  it('treats a confirmed unlock as a board shortcut, not a collection or payout', () => {
    expect(getNextMoves(bootstrap, [], [badge('account-a')])[0]).toMatchObject({ id: 'badge', destination: '/achievements', action: 'Open board' });
    const claimed = badge('account-a'); claimed.progress!.claimedAt = '2026-12-04T01:00:00Z';
    expect(getNextMoves(bootstrap, [], [claimed]).some(move => move.id === 'badge')).toBe(false);
  });
  it('never infers mining claim eligibility from a past or future end time', () => {
    for (const endsAt of ['2000-01-01T00:00:00Z', '2100-01-01T00:00:00Z']) {
      const move = getNextMoves({ ...bootstrap, miningSession: { userId: 'account-a', status: 'active', endsAt } }, [], []).find(move => move.id === 'mining');
      expect(move?.title).toBe('Review your mining session'); expect(move?.reason).toContain('server checks');
    }
  });
  it('does not turn unavailable resources into idle or missed activity', () => {
    const moves = getNextMoves({ ...bootstrap, unavailableResources: ['miningSession', 'checkinToday'], miningSession: { userId: 'account-a', status: 'active' } }, [], []);
    expect(moves.map(move => move.id)).toEqual(['wallet']);
  });
  it.each(['pending', 'rejected', 'approved'] as const)('describes %s review state without claiming completion', status => {
    const candidate = task('review'); candidate.socialEvidence = { id: 'e', taskId: candidate.id, status, submittedAt: '2026-12-04T00:00:00Z', reviewNote: null };
    const move = getNextMoves(bootstrap, [candidate], [])[0];
    expect(move?.title).toBe(status === 'pending' ? 'Track your task review' : status === 'rejected' ? 'Revise your task evidence' : 'Check task completion');
    expect(move?.reason).not.toContain('completion recorded');
  });
});
