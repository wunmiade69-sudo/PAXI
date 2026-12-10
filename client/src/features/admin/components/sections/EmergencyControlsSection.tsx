import { useEffect, useState, type JSX } from 'react';
import { getFeatureFlags, toggleFeatureFlag } from '@features/feature-flags/services/featureFlagService';
import type { FeatureFlag } from '@features/feature-flags/types/featureFlag.types';
import { useAdminStore } from '@stores/adminStore';

export default function EmergencyControlsSection(): JSX.Element {
  const { adminSession, hasPermission } = useAdminStore();
  const [featureFlags, setFeatureFlags] = useState<FeatureFlag[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchFeatureFlags = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const flags = await getFeatureFlags();
      setFeatureFlags(flags);
    } catch (err) {
      setError('Failed to load feature flags.');
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void fetchFeatureFlags();
  }, []);

  const handleToggleFlag = async (flagId: string, isEnabled: boolean) => {
    if (!adminSession?.adminUserId) {
      setError('Admin user not authenticated.');
      return;
    }
    if (!hasPermission('settings', 'edit')) {
      setError('Permission denied: You do not have permission to edit settings.');
      return;
    }
    try {
      await toggleFeatureFlag(flagId, isEnabled, adminSession.adminUserId);
      void fetchFeatureFlags(); // Refresh flags after toggle
    } catch (err) {
      setError('Failed to toggle feature flag.');
      console.error(err);
    }
  };

  if (isLoading) {
    return <div className="text-center text-slate-400">Loading emergency controls...</div>;
  }

  if (error) {
    return <div className="text-center text-red-400">{error}</div>;
  }

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-slate-700 bg-slate-800 p-6">
        <h3 className="mb-4 text-lg font-semibold text-white">Emergency Controls (Feature Flags)</h3>
        <p className="mb-4 text-slate-400">Toggle critical system features on or off instantly.</p>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-slate-700 text-left text-sm font-semibold text-slate-200">
                <th className="p-2">Feature</th>
                <th className="p-2">Description</th>
                <th className="p-2">Status</th>
                <th className="p-2">Actions</th>
              </tr>
            </thead>
            <tbody>
              {featureFlags.map((flag) => (
                <tr key={flag.id} className="border-b border-slate-700 text-sm text-slate-300 last:border-b-0">
                  <td className="p-2">{flag.name.replace(/_/g, ' ').replace(/pause/g, 'Pause')}</td>
                  <td className="p-2">{flag.description}</td>
                  <td className="p-2">
                    <span
                      className={`inline-block rounded-full px-3 py-1 text-xs font-semibold ${
                        flag.is_enabled
                          ? 'bg-red-500/20 text-red-400'
                          : 'bg-green-500/20 text-green-400'
                      }`}
                    >
                      {flag.is_enabled ? 'Enabled' : 'Disabled'}
                    </span>
                  </td>
                  <td className="p-2">
                    <button
                      onClick={() => void handleToggleFlag(flag.id, !flag.is_enabled)}
                      className={`rounded px-2 py-1 text-xs text-white ${
                        flag.is_enabled ? 'bg-yellow-600 hover:bg-yellow-700' : 'bg-green-600 hover:bg-green-700'
                      }`}
                      disabled={!hasPermission('settings', 'edit')}
                    >
                      {flag.is_enabled ? 'Disable' : 'Enable'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
