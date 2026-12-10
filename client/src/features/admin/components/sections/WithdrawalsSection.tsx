import { useEffect, useState } from 'react';
import { Card, CardContent, Button, Input, Badge } from '@/shared/components/ui';
import { useAdminStore } from '@stores/adminStore';
import {
  listWithdrawalRequests,
  reviewWithdrawal,
  type AdminWithdrawalRequest,
} from '../../services/withdrawalsAdminService';

const STATUS_BADGE: Record<AdminWithdrawalRequest['status'], { variant: any; label: string }> = {
  pending: { variant: 'warning', label: '⏳ Pending' },
  approved: { variant: 'info', label: '👍 Approved' },
  processing: { variant: 'info', label: '⚙️ Processing' },
  completed: { variant: 'success', label: '✅ Sent' },
  rejected: { variant: 'danger', label: '❌ Rejected' },
  cancelled: { variant: 'default', label: '🚫 Cancelled' },
};

const FILTERS: { id: string; label: string }[] = [
  { id: 'pending', label: '⏳ Pending' },
  { id: 'approved', label: '👍 Approved' },
  { id: 'completed', label: '✅ Sent' },
  { id: 'rejected', label: '❌ Rejected' },
  { id: '', label: 'All' },
];

function formatReviewError(message: string): string {
  if (/different authorized administrator.*own withdrawal/i.test(message)) {
    return 'Independent approval required: you created this withdrawal. Ask another active administrator to approve, reject, or mark it as sent.';
  }
  return message;
}

export default function WithdrawalsSection() {
  const sessionToken = useAdminStore((s) => s.sessionToken);
  // Review actions require the explicit treasury approval capability. Treasury
  // view and pool management never authorize approve/reject/complete here;
  // the server independently enforces the same capability on every action.
  const canReview = useAdminStore((s) => s.hasPermission('treasury', 'approve_withdrawals'));
  const [requests, setRequests] = useState<AdminWithdrawalRequest[]>([]);
  const [filter, setFilter] = useState('pending');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [txHashDrafts, setTxHashDrafts] = useState<Record<string, string>>({});
  const [rejectDrafts, setRejectDrafts] = useState<Record<string, string>>({});

  const load = async () => {
    if (!sessionToken) return;
    setIsLoading(true);
    setError(null);
    try {
      const data = await listWithdrawalRequests(sessionToken, filter || undefined);
      setRequests(data);
    } catch (err: any) {
      setError(err.message || 'Failed to load withdrawal requests');
    }
    setIsLoading(false);
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter, sessionToken]);

  const handleAction = async (
    req: AdminWithdrawalRequest,
    action: 'approve' | 'reject' | 'complete',
  ) => {
    if (!sessionToken || !canReview) return;
    const txHash = txHashDrafts[req.id]?.trim();
    const rejectionReason = rejectDrafts[req.id]?.trim();

    if (action === 'complete' && !txHash) {
      setError('Enter the on-chain transaction hash before marking as sent.');
      return;
    }

    setBusyId(req.id);
    setError(null);
    try {
      await reviewWithdrawal(sessionToken, req.id, action, { txHash, rejectionReason });
      await load();
    } catch (err: any) {
      setError(formatReviewError(err.message || `Failed to ${action} withdrawal`));
    }
    setBusyId(null);
  };

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-semibold text-white">⬆️ Withdrawals</h3>
        <p className="text-sm text-mist">
          Funds are already held from the user's balance the moment they request a withdrawal.
          Review each request, then send the funds yourself on-chain and paste the transaction
          hash to mark it as sent — or reject to refund the user automatically.
        </p>
        {!canReview && (
          <p role="status" className="mt-2 rounded-lg bg-ink px-3 py-2 text-xs text-mist">
            Read-only access. Treasury → Approve Withdrawals is required to approve, reject, or mark a withdrawal as sent; pool management does not grant review rights.
          </p>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            onClick={() => setFilter(f.id)}
            className={`rounded-full px-3 py-1.5 text-sm font-medium transition-colors ${
              filter === f.id ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="rounded-lg border border-red-700 bg-red-950/40 p-3 text-sm text-red-300">{error}</div>
      )}

      {isLoading ? (
        <p className="text-sm text-mist">Loading withdrawal requests…</p>
      ) : requests.length === 0 ? (
        <Card variant="default" padding="md">
          <CardContent>
            <p className="text-sm text-mist">No withdrawal requests in this view.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {requests.map((req) => {
            const badge = STATUS_BADGE[req.status];
            const isPendingLike = req.status === 'pending' || req.status === 'approved' || req.status === 'processing';
            return (
              <Card key={req.id} variant="default" padding="md">
                <CardContent className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-paper">
                        ${req.netAmount.toFixed(2)} {req.currency.toUpperCase()}{' '}
                        <span className="text-xs text-mist">(fee ${req.feeAmount.toFixed(2)})</span>
                      </p>
                      <p className="text-xs text-mist">
                        @{req.telegramUsername ?? req.firstName ?? req.telegramId ?? req.userId} ·{' '}
                        {new Date(req.requestedAt).toLocaleString()}
                      </p>
                      <p className="mt-1 break-all font-mono text-xs text-mist">
                        {req.destinationAddress} <span className="uppercase">({req.network})</span>
                      </p>
                      {req.txHash && (
                        <p className="mt-1 break-all font-mono text-xs text-success">tx: {req.txHash}</p>
                      )}
                      {req.rejectionReason && (
                        <p className="mt-1 text-xs text-danger">Reason: {req.rejectionReason}</p>
                      )}
                    </div>
                    <Badge variant={badge.variant} size="sm">{badge.label}</Badge>
                  </div>

                  {isPendingLike && canReview && (
                    <div className="grid grid-cols-1 gap-2 border-t border-slate-700/60 pt-3 sm:grid-cols-2">
                      <div className="space-y-2">
                        <Input
                          placeholder="On-chain tx hash (0x...)"
                          value={txHashDrafts[req.id] ?? ''}
                          onChange={(e) => setTxHashDrafts((p) => ({ ...p, [req.id]: e.target.value }))}
                        />
                        <Button
                          variant="primary"
                          size="sm"
                          fullWidth
                          isLoading={busyId === req.id}
                          onClick={() => handleAction(req, 'complete')}
                        >
                          ✅ Mark as Sent
                        </Button>
                      </div>
                      <div className="space-y-2">
                        <Input
                          placeholder="Rejection reason (optional)"
                          value={rejectDrafts[req.id] ?? ''}
                          onChange={(e) => setRejectDrafts((p) => ({ ...p, [req.id]: e.target.value }))}
                        />
                        <Button
                          variant="danger"
                          size="sm"
                          fullWidth
                          isLoading={busyId === req.id}
                          onClick={() => handleAction(req, 'reject')}
                        >
                          ❌ Reject &amp; Refund
                        </Button>
                      </div>
                      {req.status === 'pending' && (
                        <Button
                          variant="secondary"
                          size="sm"
                          className="sm:col-span-2"
                          isLoading={busyId === req.id}
                          onClick={() => handleAction(req, 'approve')}
                        >
                          👍 Approve (no fund movement yet)
                        </Button>
                      )}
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
