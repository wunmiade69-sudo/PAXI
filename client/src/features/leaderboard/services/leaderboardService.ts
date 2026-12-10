import { supabase } from '@lib/supabase/supabaseClient';

export type LeaderboardMetric = 'xp' | 'paxi_balance' | 'referrals' | 'airdrop_points';

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  displayName: string;
  photoUrl: string | null;
  value: number;
}

export interface MyRank {
  rank: number | null;
  value: number;
}

export async function getLeaderboard(metric: LeaderboardMetric, limit = 50): Promise<LeaderboardEntry[]> {
  const { data, error } = await supabase.rpc('get_leaderboard', { p_metric: metric, p_limit: limit });
  if (error) throw new Error(error.message);
  return (data ?? []).map((row: any) => ({
    rank: Number(row.rank),
    userId: row.user_id,
    displayName: row.display_name,
    photoUrl: row.photo_url,
    value: parseFloat(row.value),
  }));
}

export async function getMyLeaderboardRank(metric: LeaderboardMetric): Promise<MyRank> {
  const { data, error } = await supabase.rpc('get_my_leaderboard_rank', { p_metric: metric }).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return { rank: null, value: 0 };
  return { rank: data.rank ? Number(data.rank) : null, value: Number(data.value ?? 0) };
}
