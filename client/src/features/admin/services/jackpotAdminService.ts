import { callAdminFunction } from './adminFunctionClient';
import { useAdminStore } from '@stores/adminStore';

export interface AdminJackpotPool {
  id: string;
  name: string;
  currency: string;
  currentAmount: number;
  seedAmount: number;
  status: 'active' | 'locked' | 'distributed';
}

export interface AdminJackpotWinner {
  id: string;
  poolId: string;
  userId: string;
  amountWon: number;
  wonAt: string;
}

// NOTE: previously read jackpot_pools/jackpot_winners directly via the
// browser client. Those tables do allow "authenticated" SELECT, but the
// admin panel never holds a real Supabase Auth session (admin login is
// a separate admin_sessions token) - so those reads evaluated as anon
// and were silently broken. Routed through admin-jackpot (service role)
// like the write actions already were.
async function callFunction(body: Record<string, unknown>): Promise<any> {
  const sessionToken = body.sessionToken ?? useAdminStore.getState().sessionToken;
  if (!sessionToken) throw new Error('Administrator session is missing or expired.');
  return callAdminFunction<any>('admin-jackpot', { ...body, sessionToken });
}

export async function listJackpotPools(): Promise<AdminJackpotPool[]> {
  const data = await callFunction({ mode: 'list_pools' });
  return (data.pools ?? []).map((row: any) => ({
    id: row.id,
    name: row.name,
    currency: row.currency,
    currentAmount: parseFloat(row.current_amount),
    seedAmount: parseFloat(row.seed_amount),
    status: row.status,
  }));
}

export async function listJackpotWinners(poolId?: string): Promise<AdminJackpotWinner[]> {
  const data = await callFunction({ mode: 'list_winners', poolId });
  return (data.winners ?? []).map((row: any) => ({
    id: row.id,
    poolId: row.pool_id,
    userId: row.user_id,
    amountWon: parseFloat(row.amount_won),
    wonAt: row.won_at,
  }));
}

export async function createJackpotPool(
  sessionToken: string,
  params: { name: string; currency: string; seedAmount: number },
): Promise<void> {
  await callFunction({ sessionToken, mode: 'create_pool', pool: params });
}

export async function lockJackpotPool(sessionToken: string, poolId: string): Promise<void> {
  await callFunction({ sessionToken, mode: 'lock_pool', poolId });
}

export async function drawJackpotWinner(sessionToken: string, poolId: string): Promise<void> {
  await callFunction({ sessionToken, mode: 'draw_winner', poolId, idempotencyKey: crypto.randomUUID() });
}
