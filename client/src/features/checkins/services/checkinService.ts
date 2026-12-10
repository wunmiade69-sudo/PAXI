import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from '@lib/supabase/supabaseClient';
import type { CheckinRewardPreview, UserCheckin } from '../types/checkin.types';

interface UserCheckinRow {
  id: string;
  user_id: string;
  checkin_date: string;
  streak_count: number;
  reward_config_id: string | null;
  claimed_at: string;
  reward?: {
    amount: number | string;
    currency_type: 'points' | 'tokens' | 'usdt';
    label: string;
  };
}

function mapCheckinRow(row: UserCheckinRow): UserCheckin {
  return {
    id: row.id,
    userId: row.user_id,
    checkinDate: row.checkin_date,
    streakCount: row.streak_count,
    rewardConfigId: row.reward_config_id,
    claimedAt: row.claimed_at,
    reward: row.reward
      ? {
          amount: Number(row.reward.amount),
          currencyType: row.reward.currency_type,
          label: row.reward.label,
        }
      : undefined,
  };
}

const CHECKIN_COLUMNS =
  'id, user_id, checkin_date, streak_count, reward_config_id, claimed_at, reward:reward_config_id(label, amount, currency_type)';

/** Today's (UTC) check-in, or null if the user hasn't claimed one yet. */
export async function getTodayCheckin(): Promise<UserCheckin | null> {
  const today = new Date().toISOString().slice(0, 10);

  const { data, error } = await supabase
    .from('user_checkins')
    .select(CHECKIN_COLUMNS)
    .eq('checkin_date', today)
    .maybeSingle();

  if (error) throw new Error(error.message);
  return data ? mapCheckinRow(data as UserCheckinRow) : null;
}

/** Past check-ins, most recent first - used to render streak history. */
export async function getCheckinHistory(limit = 30): Promise<UserCheckin[]> {
  const { data, error } = await supabase
    .from('user_checkins')
    .select(CHECKIN_COLUMNS)
    .order('checkin_date', { ascending: false })
    .limit(limit);

  if (error) throw new Error(error.message);
  return ((data ?? []) as UserCheckinRow[]).map(mapCheckinRow);
}

interface CheckinConfigRow {
  day_number: number;
  reward_config: {
    id: string;
    label: string;
    amount: number | string;
    currency_type: 'points' | 'tokens' | 'usdt';
  } | null;
}

/** The full configured streak-day -> reward table, for the "what's next" strip. */
export async function getCheckinRewardTable(): Promise<CheckinRewardPreview[]> {
  const { data, error } = await supabase
    .from('checkin_config')
    .select('day_number, reward_config:reward_config_id(id, label, amount, currency_type)')
    .eq('is_active', true)
    .order('day_number', { ascending: true });

  if (error) throw new Error(error.message);

  return ((data ?? []) as unknown as CheckinConfigRow[])
    .filter((row) => row.reward_config !== null)
    .map((row) => ({
      dayNumber: row.day_number,
        rewardConfigId: row.reward_config!.id,
        rewardLabel: row.reward_config!.label,
        amount: Number(row.reward_config!.amount),
        currencyType: row.reward_config!.currency_type,
      }));
}

interface CheckinActionErrorBody {
  error: string;
  code: string;
}

/** Claims today's check-in. All rules (once per UTC day, streak math) are server-side. */
export async function claimCheckin(): Promise<UserCheckin> {
  const { data, error } = await supabase.functions.invoke<{ checkin: UserCheckinRow }>(
    'checkin-claim',
    { body: { idempotencyKey: crypto.randomUUID() } },
  );

  if (error) {
    let message = error.message;
    if (error instanceof FunctionsHttpError) {
      try {
        const parsed = (await error.context.json()) as CheckinActionErrorBody;
        if (parsed?.error) message = parsed.error;
      } catch {
        // Response wasn't JSON - fall back to the generic invoke error message.
      }
    }
    throw new Error(message);
  }

  if (!data?.checkin) {
    throw new Error('Check-in returned no data.');
  }

  return mapCheckinRow(data.checkin);
}
