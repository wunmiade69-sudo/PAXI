import { callAdminFunction } from './adminFunctionClient';

export interface AdminStreakRestoreResult {
  id: string;
  userId: string;
  restoredStreakCount: number;
  effectiveDate: string;
  reason: string;
  createdAt: string;
}

export async function restoreUserStreak(
  sessionToken: string,
  userId: string,
  streakCount: number,
  reason: string,
): Promise<AdminStreakRestoreResult> {
  const data = await callAdminFunction<any>('admin-streak-restore', {
    sessionToken,
    userId,
    streakCount,
    reason,
  });
  const row = data.restore;
  return {
    id: row.id,
    userId: row.user_id,
    restoredStreakCount: Number(row.restored_streak_count),
    effectiveDate: row.effective_date,
    reason: row.reason,
    createdAt: row.created_at,
  };
}
