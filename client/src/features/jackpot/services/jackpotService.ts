import { supabase } from '@lib/supabase/supabaseClient';

export interface JackpotPool {
  id: string;
  name: string;
  currency: string;
  currentAmount: number;
  status: 'active' | 'locked' | 'distributed';
}

export interface JackpotWinner {
  id: string;
  poolName: string;
  amountWon: number;
  currency: string;
  wonAt: string;
}

export async function getActiveJackpotPools(): Promise<JackpotPool[]> {
  const { data, error } = await supabase
    .from('jackpot_pools')
    .select('id, name, currency, current_amount::text, status')
    .eq('status', 'active')
    .order('current_amount', { ascending: false });

  if (error) throw new Error(error.message);
  return (data ?? []).map((row: any) => ({
    id: row.id,
    name: row.name,
    currency: row.currency,
    currentAmount: parseFloat(row.current_amount),
    status: row.status,
  }));
}

export async function getRecentJackpotWinners(limit = 10): Promise<JackpotWinner[]> {
  const { data, error } = await supabase
    .from('jackpot_winners')
    .select('id, amount_won::text, won_at, jackpot_pools(name, currency)')
    .order('won_at', { ascending: false })
    .limit(limit);

  if (error) throw new Error(error.message);
  return (data ?? []).map((row: any) => ({
    id: row.id,
    poolName: row.jackpot_pools?.name ?? 'Jackpot',
    amountWon: parseFloat(row.amount_won),
    currency: row.jackpot_pools?.currency ?? '',
    wonAt: row.won_at,
  }));
}
