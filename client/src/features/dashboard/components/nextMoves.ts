import type { UserBootstrapData } from '@/features/auth/types/bootstrap.types';
import type { TaskWithProgress } from '@/features/tasks/types/task.types';
import type { AchievementWithProgress } from '@/features/achievements/types/achievement.types';

export interface NextMove { id: string; title: string; reason: string; destination: string; action: string }

/** Navigation hints only: no clock-based entitlement, reconciliation or financial actions. */
export function getNextMoves(bootstrap: UserBootstrapData, tasks: TaskWithProgress[], achievements: AchievementWithProgress[]): NextMove[] {
  const ownerId = bootstrap.profile.id;
  const moves: NextMove[] = [];
  const candidates = tasks.filter(task => (!task.progress || task.progress.userId === ownerId) && !task.progress?.claimedAt);
  const task = candidates.find(task => task.progress?.completedAt)
    ?? candidates.find(task => task.socialEvidence?.status === 'rejected')
    ?? candidates.find(task => !task.socialEvidence)
    ?? candidates[0];
  if (task) {
    const status = task.socialEvidence?.status;
    moves.push({
      id: 'task', title: task.progress?.completedAt ? 'Review a completed task' : status === 'rejected' ? 'Revise your task evidence' : status === 'pending' ? 'Track your task review' : status === 'approved' ? 'Check task completion' : 'Continue a task',
      reason: `${task.title} — ${task.progress?.completedAt ? 'completion recorded; claim checks still apply.' : status === 'pending' ? 'evidence is awaiting review.' : status === 'rejected' ? 'review feedback is available.' : status === 'approved' ? 'evidence approved; completion still needs confirmation.' : 'open the instructions and recorded progress.'}`,
      destination: `/tasks?frequency=${task.frequency}&task=${encodeURIComponent(task.id)}`, action: 'Open task',
    });
  }
  const badge = achievements.find(item => item.progress?.userId === ownerId && item.progress.unlockedAt && !item.progress.claimedAt);
  if (badge) moves.push({ id: 'badge', title: 'Review an earned achievement', reason: `${badge.name} — unlock recorded. Open the board to see the available action.`, destination: '/achievements', action: 'Open board' });
  if (!bootstrap.unavailableResources?.includes('miningSession') && bootstrap.miningSession?.userId === ownerId && bootstrap.miningSession?.status === 'active') {
    moves.push({ id: 'mining', title: 'Review your mining session', reason: 'A timed in-app session is recorded. The server checks whether it can be claimed.', destination: '/mining', action: 'Open mining' });
  }
  if (!bootstrap.unavailableResources?.includes('checkinToday')) moves.push({ id: 'checkin', title: 'Open check-in', reason: 'See your recorded streak and check today’s availability. No check-in is automatic.', destination: '/checkin', action: 'Open check-in' });
  moves.push({ id: 'wallet', title: 'Understand your balances', reason: 'Keep PTS, PAXI account credits and USDT separate. Account records are not proof of an on-chain transfer.', destination: '/wallet', action: 'View wallet' });
  return moves.slice(0, 3);
}
