import { callAdminFunction } from './adminFunctionClient';
export interface AdminWithdrawalRequest {
  id: string;
  userId: string;
  currency: string;
  amount: number;
  feeAmount: number;
  netAmount: number;
  destinationAddress: string;
  network: string;
  status: 'pending' | 'approved' | 'processing' | 'completed' | 'rejected' | 'cancelled';
  txHash: string | null;
  requestedAt: string;
  completedAt: string | null;
  rejectionReason: string | null;
  telegramId: string | null;
  telegramUsername: string | null;
  firstName: string | null;
}

async function callFunction(path: string, body: Record<string, unknown>): Promise<any> {
  return callAdminFunction<any>(path, body);
}

export async function listWithdrawalRequests(
  sessionToken: string,
  status?: string,
): Promise<AdminWithdrawalRequest[]> {
  const data = await callFunction('admin-list-withdrawals', { sessionToken, status });
  return (data.requests ?? []).map((row: any) => ({
    id: row.id,
    userId: row.user_id,
    currency: row.currency,
    amount: parseFloat(row.amount),
    feeAmount: parseFloat(row.fee_amount),
    netAmount: parseFloat(row.net_amount),
    destinationAddress: row.destination_address,
    network: row.network,
    status: row.status,
    txHash: row.tx_hash,
    requestedAt: row.requested_at,
    completedAt: row.completed_at,
    rejectionReason: row.rejection_reason,
    telegramId: row.users?.telegram_id ? String(row.users.telegram_id) : null,
    telegramUsername: row.users?.telegram_username ?? null,
    firstName: row.users?.first_name ?? null,
  }));
}

export async function reviewWithdrawal(
  sessionToken: string,
  withdrawalId: string,
  action: 'approve' | 'reject' | 'complete',
  extra?: { txHash?: string; rejectionReason?: string },
): Promise<void> {
  await callFunction('admin-review-withdrawal', {
    sessionToken,
    withdrawalId,
    action,
    txHash: extra?.txHash,
    rejectionReason: extra?.rejectionReason,
  });
}
