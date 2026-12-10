import { callAdminFunction } from './adminFunctionClient';

export interface AdminUserWalletBalance {
  balancePoints: number;
  balanceTokens: number;
  balanceUsdt: number;
}

export interface AdminUserRow {
  id: string;
  telegramId: string;
  telegramUsername: string | null;
  firstName: string | null;
  lastName: string | null;
  isBanned: boolean;
  bannedReason: string | null;
  bannedAt: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  wallet: AdminUserWalletBalance | null;
}

export interface AdminUserRewardPool {
  id: string;
  name: string;
  category: string;
  currency: 'points' | 'tokens' | 'usdt';
  totalAllocated: number;
  totalDistributed: number;
  availableAmount: number;
}

export interface AdminUserRewardGrant {
  grantId: string;
  rewardClaimId: string;
  recipientUserId: string;
  currency: 'points' | 'tokens' | 'usdt';
  amount: number;
  reason: string;
  createdAt: string;
  replayed: boolean;
}

async function callFunction(body: Record<string, unknown>): Promise<any> {
  return callAdminFunction<any>('admin-users', body);
}

function mapUser(row: any): AdminUserRow {
  return {
    id: row.id,
    telegramId: String(row.telegram_id),
    telegramUsername: row.telegram_username,
    firstName: row.first_name,
    lastName: row.last_name,
    isBanned: row.is_banned,
    bannedReason: row.banned_reason,
    bannedAt: row.banned_at,
    lastLoginAt: row.last_login_at,
    createdAt: row.created_at,
    wallet: row.wallet ? {
      balancePoints: Number(row.wallet.balance_points ?? 0),
      balanceTokens: Number(row.wallet.balance_tokens ?? 0),
      balanceUsdt: Number(row.wallet.balance_usdt ?? 0),
    } : null,
  };
}

export async function listUsers(sessionToken: string, search?: string): Promise<AdminUserRow[]> {
  const data = await callFunction({ sessionToken, mode: 'list', search });
  return (data.users ?? []).map(mapUser);
}

export async function listUserRewardPools(sessionToken: string): Promise<AdminUserRewardPool[]> {
  const data = await callFunction({ sessionToken, mode: 'grant_catalog' });
  return (data.pools ?? []).map((pool: any) => ({
    id: pool.id,
    name: pool.name,
    category: pool.category,
    currency: pool.currency,
    totalAllocated: Number(pool.total_allocated ?? 0),
    totalDistributed: Number(pool.total_distributed ?? 0),
    availableAmount: Number(pool.available_amount ?? 0),
  }));
}

export async function grantUserWalletReward(
  sessionToken: string,
  input: {
    userId: string;
    poolId: string;
    currency: 'points' | 'tokens' | 'usdt';
    amount: number;
    reason: string;
    idempotencyKey: string;
  },
): Promise<AdminUserRewardGrant> {
  const data = await callFunction({ sessionToken, mode: 'grant_wallet_reward', ...input });
  const grant = data.grant;
  if (!grant?.rewardClaimId) {
    throw new Error('The reward ledger did not confirm this allocation. Refresh the account before retrying.');
  }
  return {
    grantId: grant.grantId,
    rewardClaimId: grant.rewardClaimId,
    recipientUserId: grant.recipientUserId,
    currency: grant.currency,
    amount: Number(grant.amount),
    reason: grant.reason,
    createdAt: grant.createdAt,
    replayed: grant.replayed === true,
  };
}

export async function banUser(sessionToken: string, userId: string, reason: string): Promise<void> {
  await callFunction({ sessionToken, mode: 'ban', userId, reason });
}

export async function unbanUser(sessionToken: string, userId: string): Promise<void> {
  await callFunction({ sessionToken, mode: 'unban', userId });
}
