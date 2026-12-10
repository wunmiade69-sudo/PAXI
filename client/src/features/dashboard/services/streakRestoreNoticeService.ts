import { supabase as typedSupabase } from '@lib/supabase/supabaseClient';

// This migration is newer than the generated Database type; validate its payload below.
const supabase = typedSupabase as unknown as {
  rpc(name: 'get_my_streak_restore_notice'): PromiseLike<{ data: unknown; error: unknown }>;
};

export interface StreakRestoreNotice {
  restoredStreakCount: number;
  effectiveDate: string;
  createdAt: string;
}

export async function getMyStreakRestoreNotice(): Promise<StreakRestoreNotice | null> {
  const { data, error } = await supabase.rpc('get_my_streak_restore_notice');
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  if (!row || typeof row !== 'object') return null;
  const value = row as Record<string, unknown>;
  if (
    typeof value.restored_streak_count !== 'number' ||
    typeof value.effective_date !== 'string' ||
    typeof value.created_at !== 'string'
  ) return null;
  return {
    restoredStreakCount: value.restored_streak_count,
    effectiveDate: value.effective_date,
    createdAt: value.created_at,
  };
}
