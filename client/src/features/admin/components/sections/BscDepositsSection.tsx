// Design: preserve PAXI's compact dark-console treasury language; all deposit data and decisions remain server-authoritative.
import { useEffect, useState } from 'react';
import { Badge, Button, Card, CardContent, Input } from '@/shared/components/ui';
import { useAdminStore } from '@stores/adminStore';
import {
  listBscDeposits,
  reviewBscDeposit,
  type AdminBscDeposit,
  type BscDepositReviewStatus,
} from '../../services/bscDepositsAdminService';

const STATUS_BADGE: Record<BscDepositReviewStatus, { variant: any; label: string }> = {
  pending: { variant: 'warning', label: 'Review required' },
  awaiting_confirmations: { variant: 'info', label: 'Awaiting confirmations' },
  approved: { variant: 'success', label: 'Approved & credited' },
  rejected: { variant: 'danger', label: 'Rejected' },
  duplicate: { variant: 'default', label: 'Duplicate blocked' },
};

const FILTERS: { id: BscDepositReviewStatus | ''; label: string }[] = [
  { id: 'pending', label: 'Review required' },
  { id: 'awaiting_confirmations', label: 'Awaiting confirmations' },
  { id: 'approved', label: 'Approved' },
  { id: 'rejected', label: 'Rejected' },
  { id: 'duplicate', label: 'Duplicates' },
  { id: '', label: 'All' },
];

function formatError(message: string): string {
  if (/different authorized administrator/i.test(message)) {
    return 'Independent review required: a different authorized administrator must decide this deposit.';
  }
  if (/already reviewed|already approved|not pending/i.test(message)) {
    return 'This deposit has already been decided. Refresh the list to view its current server status.';
  }
  return message;
}

function formatHistoryError(message: string): string {
  if (/sessionToken is required|session.*expired|unauthorized/i.test(message)) {
    return 'Your administrator session has expired. Sign in again before viewing BSC deposit history.';
  }
  if (/permission|forbidden|not authorized/i.test(message)) {
    return 'Your administrator role is not permitted to view BSC deposit history.';
  }
  return 'BSC deposit history is temporarily unavailable. Retry the read-only request; pending deposits and balances are unchanged.';
}

function userLabel(deposit: AdminBscDeposit): string {
  return deposit.telegramUsername
    ? `@${deposit.telegramUsername}`
    : deposit.firstName ?? deposit.telegramId ?? deposit.userId;
}

export default function BscDepositsSection() {
  const sessionToken = useAdminStore((state) => state.sessionToken);
  // Deposit decisions use the same explicit treasury approval capability as
  // withdrawals. Treasury view and pool management never grant review rights;
  // the server independently enforces this on each approve/reject request.
  const canApprove = useAdminStore((state) => state.hasPermission('treasury', 'approve_withdrawals'));
  const [deposits, setDeposits] = useState<AdminBscDeposit[]>([]);
  const [filter, setFilter] = useState<BscDepositReviewStatus | ''>('pending');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectionDrafts, setRejectionDrafts] = useState<Record<string, string>>({});
  const [approvalEvidenceDrafts, setApprovalEvidenceDrafts] = useState<Record<string, string>>({});

  const load = async () => {
    if (!sessionToken) return;
    setIsLoading(true);
    setError(null);
    try {
      setDeposits(await listBscDeposits(sessionToken, filter || undefined));
    } catch (err: any) {
      setError(formatHistoryError(err.message || ''));
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // The session token and filter are the only server query inputs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter, sessionToken]);

  const handleReview = async (deposit: AdminBscDeposit, action: 'approve' | 'reject') => {
    if (!sessionToken || !canApprove) return;
    const approvalEvidenceReference = approvalEvidenceDrafts[deposit.id]?.trim();
    if (action === 'approve' && (!approvalEvidenceReference || approvalEvidenceReference.length < 24)) {
      setError('Approval requires a specific independent ownership-evidence reference (at least 24 characters). A transaction hash alone is not ownership proof.');
      return;
    }
    setBusyId(deposit.id);
    setError(null);
    try {
      await reviewBscDeposit(
        sessionToken,
        deposit.id,
        action,
        rejectionDrafts[deposit.id]?.trim(),
        action === 'approve' ? approvalEvidenceReference : undefined,
      );
      await load();
    } catch (err: any) {
      setError(formatError(err.message || `Unable to ${action} the BSC deposit.`));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-semibold text-white">BSC USDT deposits</h3>
        <p className="text-sm text-mist">
          BSC/BEP-20 USDT only. Blockchain verification records a pending review; no balance changes
          until a different authorized administrator verifies independent ownership evidence and approves through the locked server path.
        </p>
        {!canApprove && (
          <p role="status" className="mt-2 rounded-lg bg-ink px-3 py-2 text-xs text-mist">
            Read-only access. Treasury → Approve Withdrawals is required to approve or reject a deposit; pool management does not grant review rights.
          </p>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {FILTERS.map((item) => (
          <button
            key={item.id || 'all'}
            onClick={() => setFilter(item.id)}
            className={`rounded-full px-3 py-1.5 text-sm font-medium transition-colors ${
              filter === item.id ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {error && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-700 bg-red-950/40 p-3 text-sm text-red-300">
          <p>{error}</p>
          <Button variant="secondary" size="sm" disabled={isLoading} onClick={() => void load()}>
            Retry history
          </Button>
        </div>
      )}

      {isLoading ? (
        <p className="text-sm text-mist">Loading verified BSC deposit records…</p>
      ) : deposits.length === 0 ? (
        <Card variant="default" padding="md">
          <CardContent><p className="text-sm text-mist">No BSC USDT deposits in this view.</p></CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {deposits.map((deposit) => {
            const canReview = canApprove && deposit.reviewStatus === 'pending';
            const badge = STATUS_BADGE[deposit.reviewStatus];
            return (
              <Card key={deposit.id} variant="default" padding="md">
                <CardContent className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold text-paper">
                        {deposit.verifiedAmount.toFixed(6)} USDT <span className="text-xs text-mist">BSC/BEP-20</span>
                      </p>
                      <p className="mt-1 text-xs text-mist">{userLabel(deposit)} · {new Date(deposit.detectedAt).toLocaleString()}</p>
                      <p className="mt-2 break-all font-mono text-xs text-mist">tx: {deposit.txHash ?? 'Not available'}</p>
                      <p className="mt-1 break-all font-mono text-xs text-mist">from: {deposit.sender ?? 'Not available'}</p>
                      <p className="mt-1 break-all font-mono text-xs text-mist">to: {deposit.recipient ?? 'Not available'}</p>
                      <p className="mt-2 text-xs text-mist">
                        Block {deposit.blockNumber ?? '—'} · {deposit.confirmations} confirmations · log {deposit.transferLogIndex ?? '—'}
                      </p>
                      {deposit.rejectionReason && <p className="mt-2 text-xs text-danger">Reason: {deposit.rejectionReason}</p>}
                      {deposit.reviewEvidenceReference && <p className="mt-2 break-words text-xs text-success">Evidence reference: {deposit.reviewEvidenceReference}</p>}
                      {deposit.reviewedAt && <p className="mt-1 text-xs text-mist">Reviewed {new Date(deposit.reviewedAt).toLocaleString()}</p>}
                    </div>
                    <Badge variant={badge.variant} size="sm">{badge.label}</Badge>
                  </div>

                  {canReview && (
                    <div className="grid grid-cols-1 gap-2 border-t border-slate-700/60 pt-3 sm:grid-cols-2">
                      <div className="space-y-2">
                        <Input
                          placeholder="Independent ownership-evidence reference (required)"
                          value={approvalEvidenceDrafts[deposit.id] ?? ''}
                          onChange={(event) => setApprovalEvidenceDrafts((previous) => ({ ...previous, [deposit.id]: event.target.value }))}
                          aria-label="Independent ownership-evidence reference"
                        />
                        <p className="text-[11px] leading-4 text-mist">Record the external evidence/case reference used to confirm this claimant. A submitted transaction hash alone is not proof.</p>
                        <Button
                          variant="primary"
                          size="sm"
                          fullWidth
                          isLoading={busyId === deposit.id}
                          onClick={() => handleReview(deposit, 'approve')}
                        >
                          Approve verified USDT
                        </Button>
                      </div>
                      <div className="space-y-2">
                        <Input
                          placeholder="Rejection reason (optional)"
                          value={rejectionDrafts[deposit.id] ?? ''}
                          onChange={(event) => setRejectionDrafts((previous) => ({ ...previous, [deposit.id]: event.target.value }))}
                        />
                        <Button
                          variant="danger"
                          size="sm"
                          fullWidth
                          isLoading={busyId === deposit.id}
                          onClick={() => handleReview(deposit, 'reject')}
                        >
                          Reject (no credit)
                        </Button>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
