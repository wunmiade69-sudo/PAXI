import { callAdminFunction } from './adminFunctionClient';

export type BscDepositReviewStatus =
  | 'pending'
  | 'awaiting_confirmations'
  | 'approved'
  | 'rejected'
  | 'duplicate';

export interface AdminBscDeposit {
  id: string;
  userId: string;
  currency: string;
  verifiedAmount: number;
  txHash: string | null;
  sender: string | null;
  recipient: string | null;
  network: 'BSC';
  confirmations: number;
  status: string;
  reviewStatus: BscDepositReviewStatus;
  rejectionReason: string | null;
  chainId: number | null;
  tokenContract: string | null;
  transferLogIndex: number | null;
  receiptStatus: number | null;
  blockNumber: number | null;
  detectedAt: string;
  confirmedAt: string | null;
  reviewedAt: string | null;
  reviewEvidenceReference: string | null;
  telegramId: string | null;
  telegramUsername: string | null;
  firstName: string | null;
}

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function mapDeposit(row: any): AdminBscDeposit {
  return {
    id: row.id,
    userId: row.user_id,
    currency: String(row.currency ?? 'usdt'),
    verifiedAmount: Number(row.amount ?? 0),
    txHash: row.tx_hash ?? null,
    sender: row.from_address ?? null,
    recipient: row.to_address ?? null,
    network: 'BSC',
    confirmations: Number(row.confirmations ?? 0),
    status: String(row.status ?? 'pending'),
    reviewStatus: row.review_status as BscDepositReviewStatus,
    rejectionReason: row.rejection_reason ?? null,
    chainId: toNumber(row.chain_id),
    tokenContract: row.token_contract ?? null,
    transferLogIndex: toNumber(row.transfer_log_index),
    receiptStatus: toNumber(row.receipt_status),
    blockNumber: toNumber(row.block_number),
    detectedAt: row.detected_at ?? row.created_at,
    confirmedAt: row.confirmed_at ?? null,
    reviewedAt: row.reviewed_at ?? null,
    reviewEvidenceReference: row.review_evidence_reference ?? null,
    telegramId: row.users?.telegram_id ? String(row.users.telegram_id) : null,
    telegramUsername: row.users?.telegram_username ?? null,
    firstName: row.users?.first_name ?? null,
  };
}

export async function listBscDeposits(
  sessionToken: string,
  reviewStatus?: BscDepositReviewStatus,
): Promise<AdminBscDeposit[]> {
  const data = await callAdminFunction<{ deposits?: unknown[] }>('admin-list-bsc-deposits', {
    sessionToken,
    reviewStatus,
  });
  return (data.deposits ?? []).map(mapDeposit);
}

export async function reviewBscDeposit(
  sessionToken: string,
  depositId: string,
  action: 'approve' | 'reject',
  rejectionReason?: string,
  approvalEvidenceReference?: string,
): Promise<void> {
  await callAdminFunction('admin-review-bsc-deposit', {
    sessionToken,
    depositId,
    action,
    rejectionReason,
    approvalEvidenceReference,
  });
}
