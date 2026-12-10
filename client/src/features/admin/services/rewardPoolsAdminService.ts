import { callAdminFunction } from './adminFunctionClient';
export interface AdminRewardPool {
  id: string;
  name: string;
  category: string;
  currency: string;
  totalAllocated: number;
  totalDistributed: number;
  isActive: boolean;
}

export interface RewardPoolLedgerEntry {
  id: string;
  direction: 'credit' | 'debit';
  amount: number;
  referenceType: string;
  referenceId: string | null;
  createdAt: string;
  rewardClaimId: string | null;
  recipientUserId: string | null;
  recipientName: string | null;
  recipientUsername: string | null;
}

export interface RewardPoolLedgerFilters {
  startDate?: string;
  endDate?: string;
  direction?: 'credit' | 'debit';
  recipient?: string;
}

interface RewardPoolLedgerPage {
  pool: Pick<AdminRewardPool, 'id' | 'name' | 'currency'>;
  transactions: RewardPoolLedgerEntry[];
  total: number;
}

async function callFunction(body: Record<string, unknown>): Promise<any> {
  return callAdminFunction<any>('admin-reward-pools', body);
}

function mapRow(row: any): AdminRewardPool {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    currency: row.currency,
    totalAllocated: parseFloat(row.total_allocated),
    totalDistributed: parseFloat(row.total_distributed),
    isActive: row.is_active,
  };
}

export async function listRewardPools(sessionToken: string): Promise<AdminRewardPool[]> {
  const data = await callFunction({ sessionToken, mode: 'list' });
  return (data.pools ?? []).map(mapRow);
}

export async function createRewardPool(
  sessionToken: string,
  params: { name: string; category: string; currency: string; totalAllocated: number },
): Promise<void> {
  await callFunction({ sessionToken, mode: 'create', pool: params });
}

export async function topUpRewardPool(sessionToken: string, poolId: string, amount: number): Promise<void> {
  await callFunction({ sessionToken, mode: 'top_up', poolId, amount });
}

function mapLedgerRow(row: any): RewardPoolLedgerEntry {
  const payout = Array.isArray(row.reward_pool_payout_ledger)
    ? row.reward_pool_payout_ledger[0]
    : row.reward_pool_payout_ledger;
  const claim = Array.isArray(payout?.reward_claims) ? payout.reward_claims[0] : payout?.reward_claims;
  const user = Array.isArray(claim?.users) ? claim.users[0] : claim?.users;
  const name = [user?.first_name, user?.last_name].filter(Boolean).join(' ').trim();

  return {
    id: row.transaction_id ?? row.id,
    direction: row.direction,
    amount: parseFloat(row.amount),
    referenceType: row.reference_type,
    referenceId: row.reference_id ?? null,
    createdAt: row.created_at,
    rewardClaimId: row.reward_claim_id ?? payout?.reward_claim_id ?? null,
    recipientUserId: row.recipient_user_id ?? payout?.recipient_user_id ?? null,
    recipientName: row.recipient_name ?? (name || null),
    recipientUsername: row.recipient_username ?? user?.telegram_username ?? null,
  };
}

export async function listRewardPoolLedger(
  sessionToken: string,
  poolId: string,
  page = 0,
  pageSize = 250,
  filters: RewardPoolLedgerFilters = {},
): Promise<RewardPoolLedgerPage> {
  const data = await callFunction({ sessionToken, mode: 'list_ledger', poolId, page, pageSize, filters });
  return {
    pool: data.pool,
    transactions: (data.transactions ?? []).map(mapLedgerRow),
    total: Number(data.total ?? 0),
  };
}

export async function getRewardPoolLedgerForExport(
  sessionToken: string,
  poolId: string,
  filters: RewardPoolLedgerFilters = {},
): Promise<RewardPoolLedgerPage> {
  const pageSize = 500;
  const firstPage = await listRewardPoolLedger(sessionToken, poolId, 0, pageSize, filters);
  const maximumExportRows = 50_000;
  if (firstPage.total > maximumExportRows) {
    throw new Error('This pool exceeds the 50,000-row CSV safety limit. Use a date-range export before downloading the full ledger.');
  }

  const transactions = [...firstPage.transactions];
  for (let page = 1; transactions.length < firstPage.total; page += 1) {
    const nextPage = await listRewardPoolLedger(sessionToken, poolId, page, pageSize, filters);
    transactions.push(...nextPage.transactions);
  }

  return { ...firstPage, transactions };
}
