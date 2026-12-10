import { supabase } from '@lib/supabase/supabaseClient';
import type { LevelConfig, LevelProgress, LevelUpEntry, UserXpStatus } from '../types/xp.types';

interface UserXpRow {
  current_xp: string;
  current_level: number;
}

/**
 * Loads the signed-in user's XP/level. Placed under the dashboard
 * feature (rather than its own "xp" feature) since XP & Levels has no
 * dedicated feature folder in the approved architecture and is
 * primarily surfaced on the dashboard/home screen.
 */
export async function getMyXpStatus(): Promise<UserXpStatus> {
  // Dev bypass
  if (import.meta.env.VITE_APP_ENV === 'development' && !window.Telegram?.WebApp?.initData) {
    return {
      currentXp: '0',
      currentLevel: 1,
    };
  }

  const { data, error } = await supabase
    .from('user_xp')
    .select('current_xp::text, current_level')
    .single();

  if (error || !data) {
    throw new Error(error?.message ?? 'Failed to load XP status');
  }

  const row = data as UserXpRow;

  return {
    currentXp: row.current_xp,
    currentLevel: row.current_level,
  };
}

interface LevelConfigRow {
  level_number: number;
  xp_required: string;
  title: string | null;
}

/** Public, active level thresholds - used to compute "next level" progress. */
export async function getLevelsConfig(): Promise<LevelConfig[]> {
  // Dev bypass
  if (import.meta.env.VITE_APP_ENV === 'development' && !window.Telegram?.WebApp?.initData) {
    return [
      { levelNumber: 1, xpRequired: '0', title: 'Novice' },
      { levelNumber: 2, xpRequired: '1000', title: 'Beginner' },
    ];
  }

  const { data, error } = await supabase
    .from('levels_config')
    .select('level_number, xp_required::text, title')
    .eq('is_active', true)
    .order('level_number', { ascending: true });

  if (error) throw new Error(error.message);

  return ((data ?? []) as LevelConfigRow[]).map((row) => ({
    levelNumber: row.level_number,
    xpRequired: row.xp_required,
    title: row.title,
  }));
}

interface LevelUpRow {
  id: string;
  previous_level: number;
  new_level: number;
  xp_at_levelup: string;
  created_at: string;
}

/** The signed-in user's level-up history, most recent first. */
export async function getLevelUpHistory(limit = 10): Promise<LevelUpEntry[]> {
  const { data, error } = await supabase
    .from('user_level_ups')
    .select('id, previous_level, new_level, xp_at_levelup::text, created_at')
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) throw new Error(error.message);

  return ((data ?? []) as LevelUpRow[]).map((row) => ({
    id: row.id,
    previousLevel: row.previous_level,
    newLevel: row.new_level,
    xpAtLevelup: row.xp_at_levelup,
    createdAt: row.created_at,
  }));
}

/**
 * Combines XP status with level config into ready-to-render progress
 * data. All the actual level-up detection already happened server-side
 * (credit_xp) - this only computes a display percentage from data the
 * server has already committed.
 */
export async function getLevelProgress(): Promise<LevelProgress> {
  const [xp, levels] = await Promise.all([getMyXpStatus(), getLevelsConfig()]);

  const currentLevelConfig = levels.find((l) => l.levelNumber === xp.currentLevel) ?? null;
  const nextLevelConfig =
    levels
      .filter((l) => l.levelNumber > xp.currentLevel)
      .sort((a, b) => a.levelNumber - b.levelNumber)[0] ?? null;

  let progressPercent = 100;
  if (nextLevelConfig) {
    const currentXpNum = Number(xp.currentXp);
    const currentReq = Number(currentLevelConfig?.xpRequired ?? '0');
    const nextReq = Number(nextLevelConfig.xpRequired);
    const span = nextReq - currentReq;
    progressPercent =
      span > 0 ? Math.min(100, Math.max(0, ((currentXpNum - currentReq) / span) * 100)) : 100;
  }

  return { xp, currentLevelConfig, nextLevelConfig, progressPercent };
}

