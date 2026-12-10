import { useEffect, useState, type JSX } from 'react';
import { getSecurityFlags, getManualReviewQueue, resolveSecurityFlag, updateReviewQueueItemStatus } from '@features/security/services/securityService';
import type { SecurityFlag, ManualReviewQueueItem } from '@features/security/types/security.types';
import { useAdminStore } from '@stores/adminStore';

export default function PaxiShieldSection(): JSX.Element {
  const { adminSession, hasPermission } = useAdminStore();
  const canEdit = hasPermission('paxi_shield', 'manage') || hasPermission('paxi_shield', 'edit');
  const [securityFlags, setSecurityFlags] = useState<SecurityFlag[]>([]);
  const [reviewQueue, setReviewQueue] = useState<ManualReviewQueueItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchSecurityData = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const flags = await getSecurityFlags();
      const queue = await getManualReviewQueue();
      setSecurityFlags(flags);
      setReviewQueue(queue);
    } catch (err) {
      setError('Failed to load security data.');
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void fetchSecurityData();
  }, []);

  const handleResolveFlag = async (flagId: string) => {
    if (!canEdit) return;
    if (!adminSession?.adminUserId) {
      setError('Admin user not authenticated.');
      return;
    }
    try {
      await resolveSecurityFlag(flagId, adminSession.adminUserId);
      void fetchSecurityData();
    } catch (err) {
      setError('Failed to resolve security flag.');
      console.error(err);
    }
  };

  const handleUpdateReviewStatus = async (itemId: string, status: 'pending' | 'in_review' | 'resolved') => {
    if (!canEdit) return;
    if (!adminSession?.adminUserId) {
      setError('Admin user not authenticated.');
      return;
    }
    try {
      await updateReviewQueueItemStatus(itemId, status, adminSession.adminUserId);
      void fetchSecurityData();
    } catch (err) {
      setError('Failed to update review queue status.');
      console.error(err);
    }
  };

  if (isLoading) {
    return <div className="text-center text-slate-400">Loading PAXI Shield data...</div>;
  }

  if (error) {
    return <div className="text-center text-red-400">{error}</div>;
  }

  return (
    <fieldset disabled={!canEdit} className="min-w-0 space-y-6">
      {!canEdit && <p className="text-sm text-mist">Read-only: paxi_shield.manage or paxi_shield.edit permission is required to save changes.</p>}
      <div className="rounded-lg border border-slate-700 bg-slate-800 p-6">
        <h3 className="mb-4 text-lg font-semibold text-white">Security Flags</h3>
        {securityFlags.length === 0 ? (
          <p className="text-slate-400">No active security flags.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-slate-700 text-left text-sm font-semibold text-slate-200">
                  <th className="p-2">User ID</th>
                  <th className="p-2">Flag Type</th>
                  <th className="p-2">Severity</th>
                  <th className="p-2">Description</th>
                  <th className="p-2">Triggered At</th>
                  <th className="p-2">Actions</th>
                </tr>
              </thead>
              <tbody>
                {securityFlags.map((flag) => (
                  <tr key={flag.id} className="border-b border-slate-700 text-sm text-slate-300 last:border-b-0">
                    <td className="p-2">{flag.user_id}</td>
                    <td className="p-2">{flag.flag_type}</td>
                    <td className="p-2 capitalize">{flag.severity}</td>
                    <td className="p-2">{flag.description}</td>
                    <td className="p-2">{new Date(flag.triggered_at).toLocaleString()}</td>
                    <td className="p-2">
                      {flag.is_active && (
                        <button
                          onClick={() => void handleResolveFlag(flag.id)}
                          className="rounded bg-green-600 px-2 py-1 text-xs text-white hover:bg-green-700"
                        >
                          Resolve
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="rounded-lg border border-slate-700 bg-slate-800 p-6">
        <h3 className="mb-4 text-lg font-semibold text-white">Manual Review Queue</h3>
        {reviewQueue.length === 0 ? (
          <p className="text-slate-400">No items in manual review queue.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-slate-700 text-left text-sm font-semibold text-slate-200">
                  <th className="p-2">User ID</th>
                  <th className="p-2">Reason</th>
                  <th className="p-2">Status</th>
                  <th className="p-2">Assigned To</th>
                  <th className="p-2">Created At</th>
                  <th className="p-2">Actions</th>
                </tr>
              </thead>
              <tbody>
                {reviewQueue.map((item) => (
                  <tr key={item.id} className="border-b border-slate-700 text-sm text-slate-300 last:border-b-0">
                    <td className="p-2">{item.user_id}</td>
                    <td className="p-2">{item.reason}</td>
                    <td className="p-2 capitalize">{item.status}</td>
                    <td className="p-2">{item.assigned_to || 'Unassigned'}</td>
                    <td className="p-2">{new Date(item.created_at).toLocaleString()}</td>
                    <td className="p-2 space-x-2">
                      {item.status === 'pending' && (
                        <button
                          onClick={() => void handleUpdateReviewStatus(item.id, 'in_review')}
                          className="rounded bg-yellow-600 px-2 py-1 text-xs text-white hover:bg-yellow-700"
                        >
                          Assign to Me
                        </button>
                      )}
                      {item.status !== 'resolved' && (
                        <button
                          onClick={() => void handleUpdateReviewStatus(item.id, 'resolved')}
                          className="rounded bg-green-600 px-2 py-1 text-xs text-white hover:bg-green-700"
                        >
                          Resolve
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </fieldset>
  );
}
