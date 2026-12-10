import { callAdminFunction } from './adminFunctionClient';

export interface AdminFeatureFlag {
  id: string; key: string; name: string; description: string | null;
  is_enabled: boolean; is_public: boolean; rollout_percentage: number; updated_at: string;
}
export interface AdminApproval {
  id: string; action_type: string; payload: { flagId: string; key?: string; isEnabled: boolean };
  reason: string; status: string; requested_by: string; reviewed_by: string | null;
  reviewed_at: string | null; created_at: string;
}
export interface AdminEconomyReport {
  period: string;
  walletTransactions: { count: number; byCurrency: Record<string, number>; byDirection: Record<string, number> };
  rewardPoolTransactions: { count: number; byDirection: Record<string, number> };
  pointsIssued: number; pointsBySource: Record<string, number>;
  walletBalances: { points: number; tokens: number; usdt: number };
  note: string;
}
export async function loadAdminOperations(sessionToken: string) {
  return callAdminFunction<{ flags?: AdminFeatureFlag[]; approvals?: AdminApproval[]; economy?: AdminEconomyReport }>(
    'admin-operations', { sessionToken, mode: 'overview' },
  );
}
export async function requestFlagChange(sessionToken: string, flagId: string, isEnabled: boolean, reason: string) {
  return callAdminFunction<{ approval: { id: string; status: string } }>(
    'admin-operations', { sessionToken, mode: 'request_flag_change', flagId, isEnabled, reason },
  );
}
export async function reviewAdminApproval(sessionToken: string, approvalId: string, decision: 'approve' | 'reject', reason: string) {
  return callAdminFunction<{ approval?: { id: string; status: string }; result?: unknown }>(
    'admin-operations', { sessionToken, mode: 'review', approvalId, decision, reason },
  );
}
