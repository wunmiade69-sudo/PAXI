import { supabase } from '@/lib/supabase/supabaseClient';

/**
 * PAXI wallet history contract: browser reads immutable, RLS-scoped records only.
 * All balance mutations remain in server-authoritative RPCs and Edge Functions.
 */
export interface WalletTransactionRecord {
  id: string;
  currency: string;
  direction: 'credit' | 'debit';
  amount: number;
  balanceAfter: number;
  referenceType: string;
  description: string | null;
  createdAt: string;
}

export interface DepositRecord {
  id: string;
  currency: string;
  amount: number;
  txHash: string;
  network: string;
  confirmations: number;
  status: string;
  reviewStatus: string | null;
  detectedAt: string;
  confirmedAt: string | null;
  reviewedAt: string | null;
  rejectionReason: string | null;
}

interface WalletTransactionRow {
  id: string;
  currency: string;
  direction: WalletTransactionRecord['direction'];
  amount: string;
  balance_after: string;
  reference_type: string;
  description: string | null;
  created_at: string;
}

interface DepositRow {
  id: string;
  currency: string;
  amount: string;
  tx_hash: string;
  network: string;
  confirmations: number;
  status: string;
  review_status: string | null;
  detected_at: string;
  confirmed_at: string | null;
  reviewed_at: string | null;
  rejection_reason: string | null;
}

export async function getMyWalletTransactions(limit = 20): Promise<WalletTransactionRecord[]> {
  const { data, error } = await supabase
    .from('wallet_transactions')
    .select('id, currency, direction, amount::text, balance_after::text, reference_type, description, created_at')
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) throw new Error(error.message);

  return ((data ?? []) as WalletTransactionRow[]).map((row) => ({
    id: row.id,
    currency: row.currency,
    direction: row.direction,
    amount: Number(row.amount) || 0,
    balanceAfter: Number(row.balance_after) || 0,
    referenceType: row.reference_type,
    description: row.description,
    createdAt: row.created_at,
  }));
}

export async function getMyDeposits(limit = 20): Promise<DepositRecord[]> {
  const { data, error } = await supabase
    .from('deposits')
    .select('id, currency, amount::text, tx_hash, network, confirmations, status, review_status, detected_at, confirmed_at, reviewed_at, rejection_reason')
    .order('detected_at', { ascending: false })
    .limit(limit);

  if (error) throw new Error(error.message);

  return ((data ?? []) as unknown as DepositRow[]).map((row) => ({
    id: row.id,
    currency: row.currency,
    amount: Number(row.amount) || 0,
    txHash: row.tx_hash,
    network: row.network,
    confirmations: row.confirmations,
    status: row.status,
    reviewStatus: row.review_status,
    detectedAt: row.detected_at,
    confirmedAt: row.confirmed_at,
    reviewedAt: row.reviewed_at,
    rejectionReason: row.rejection_reason,
  }));
}
