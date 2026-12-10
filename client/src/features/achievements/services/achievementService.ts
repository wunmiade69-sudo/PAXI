import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from '@lib/supabase/supabaseClient';
import type {
  Achievement,
  AchievementWithProgress,
  UserAchievementProgress,
  AchievementBoardData,
} from '../types/achievement.types';

interface AchievementRow {
  id: string;
  code: string;
  name: string;
  description: string | null;
  category: string | null;
  requirement_type: string;
  requirement_value: string;
  sort_order: number;
  reward_config: { label: string } | null;
  reward_config_id: string | null;
  reward_pool_id: string | null;
}

function mapAchievementRow(row: AchievementRow): Achievement {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    description: row.description,
    category: row.category,
    requirementType: row.requirement_type,
    requirementValue: row.requirement_value,
    rewardLabel: row.reward_config?.label ?? (row.reward_config_id ? 'Configured reward' : 'Recognition badge'),
    hasReward: Boolean(row.reward_config_id || row.reward_pool_id),
    sortOrder: row.sort_order,
  };
}

interface ProgressRow {
  id: string;
  user_id: string;
  achievement_id: string;
  progress: string;
  unlocked_at: string | null;
  claimed_at: string | null;
}

function mapProgressRow(row: ProgressRow): UserAchievementProgress {
  return {
    id: row.id,
    userId: row.user_id,
    achievementId: row.achievement_id,
    progress: row.progress,
    unlockedAt: row.unlocked_at,
    claimedAt: row.claimed_at,
  };
}

/**
 * All active achievements, merged with the caller's own progress (if
 * any has been recorded yet). Unlike Tasks, achievements have no
 * period concept - progress is one permanent row per (user,
 * achievement), so no client-side period resolution is needed here.
 */
export async function getAchievements(ownerId?: string): Promise<AchievementWithProgress[]> {
  const { data: achievementRows, error: achievementError } = await supabase
    .from('achievements')
    .select(
      'id, code, name, description, category, requirement_type, requirement_value::text, sort_order, reward_config_id, reward_pool_id, reward_config:reward_config_id(label)',
    )
    .eq('is_active', true)
    .order('sort_order', { ascending: true });

  if (achievementError) throw new Error(achievementError.message);

  const achievements = ((achievementRows ?? []) as unknown as AchievementRow[]).map(
    mapAchievementRow,
  );
  if (achievements.length === 0) return [];

  let progressQuery = supabase
    .from('user_achievements')
    .select('id, user_id, achievement_id, progress::text, unlocked_at, claimed_at')
    .in(
      'achievement_id',
      achievements.map((a) => a.id),
    );

  if (ownerId) progressQuery = progressQuery.eq('user_id', ownerId);
  const { data: progressRows, error: progressError } = await progressQuery;

  if (progressError) throw new Error(progressError.message);

  const progressByAchievementId = new Map(
    ((progressRows ?? []) as ProgressRow[]).filter(row => !ownerId || row.user_id === ownerId)
      .map((row) => [row.achievement_id, mapProgressRow(row)]),
  );

  return achievements.map((achievement) => ({
    ...achievement,
    progress: progressByAchievementId.get(achievement.id) ?? null,
  }));
}

/** No client counters, amounts or identities are sent to the reconciliation endpoint. */
export async function getAchievementBoard(ownerId: string): Promise<AchievementBoardData> {
  if (!ownerId) throw new Error('Sign in to view your achievement board.');

  // The catalogue and already-recorded progress are the board's primary data.
  // Optional stage reconciliation must never hide these achievements when a
  // function is briefly unavailable or returns an older response shape.
  let achievements = await getAchievements(ownerId);
  let syncStatus: AchievementBoardData['syncStatus'] = 'unavailable';
  let syncedAt: string | null = null;

  try {
    const { data, error } = await supabase.functions.invoke<{
      ownerId: string; syncedAt?: string; activeStages: number;
    }>('achievement-board', { body: {} });

    if (!error && data?.ownerId === ownerId
      && Number.isInteger(data.activeStages) && data.activeStages >= 0 && data.activeStages <= 12) {
      syncStatus = data.activeStages === 12 ? 'ready' : 'not_published';
      syncedAt = typeof data.syncedAt === 'string' && Number.isFinite(Date.parse(data.syncedAt))
        ? data.syncedAt : null;
      // Re-read only after a successful reconciliation so newly committed stage
      // progress appears immediately. If this refresh fails, keep the first list.
      try { achievements = await getAchievements(ownerId); } catch { /* keep the valid primary list */ }
    }
  } catch {
    // Recognition sync is optional; existing achievements remain visible.
  }

  return { achievements, syncStatus, syncedAt };
}

interface AchievementActionErrorBody {
  error: string;
  code: string;
}

/** Recognition-only collection. Does not call the legacy reward claim engine. */
export async function collectStageBadge(achievementId: string, ownerId: string): Promise<UserAchievementProgress> {
  const { data, error } = await supabase.functions.invoke<{ progress: ProgressRow }>('achievement-board', {
    body: { mode: 'collect_badge', achievementId },
  });
  if (error || !data?.progress || data.progress.user_id !== ownerId
    || data.progress.achievement_id !== achievementId || !data.progress.unlocked_at || !data.progress.claimed_at) {
    throw new Error('Badge collection was not confirmed. Refresh your board before trying again.');
  }
  return mapProgressRow(data.progress);
}

/** Claims an unlocked achievement's reward. */
export async function claimAchievementReward(
  achievementId: string,
): Promise<UserAchievementProgress> {
  const { data, error } = await supabase.functions.invoke<{ progress: ProgressRow }>(
    'achievement-claim',
    { body: { achievementId, idempotencyKey: crypto.randomUUID() } },
  );

  if (error) {
    let message = error.message;
    if (error instanceof FunctionsHttpError) {
      try {
        const parsed = (await error.context.json()) as AchievementActionErrorBody;
        if (parsed?.error) message = parsed.error;
      } catch {
        // Response wasn't JSON - fall back to the generic invoke error message.
      }
    }
    throw new Error(message);
  }

  if (!data?.progress) {
    throw new Error('Achievement claim returned no data.');
  }

  return mapProgressRow(data.progress);
}
