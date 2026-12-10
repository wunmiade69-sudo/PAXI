import { useCallback, useEffect, useState, type JSX } from 'react';
import { getAdminDashboardSummary, type AdminDashboardSummary } from '../../services/adminDashboardService';

function formatNumber(value: number): string {
  return new Intl.NumberFormat('en-US').format(value);
}

function StatCard({ label, value, icon }: { label: string; value: string | number; icon: string }) {
  return (
    <div className="rounded-lg border border-slate-700 bg-slate-800 p-6">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm text-slate-400">{label}</p>
          <p className="mt-2 text-3xl font-bold text-white">{value}</p>
        </div>
        <div className="text-4xl" aria-hidden="true">{icon}</div>
      </div>
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6" aria-label="Loading live dashboard data" role="status">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 8 }).map((_, index) => (
          <div key={index} className="h-28 animate-pulse rounded-lg border border-slate-700 bg-slate-800/80" />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="h-32 animate-pulse rounded-lg border border-slate-700 bg-slate-800/80" />
        <div className="h-32 animate-pulse rounded-lg border border-slate-700 bg-slate-800/80" />
      </div>
    </div>
  );
}

export default function DashboardSection(): JSX.Element {
  const [summary, setSummary] = useState<AdminDashboardSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadSummary = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      setSummary(await getAdminDashboardSummary());
    } catch (loadError) {
      setSummary(null);
      setError(loadError instanceof Error ? loadError.message : 'Live dashboard data is unavailable.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  if (isLoading) return <DashboardSkeleton />;

  if (error || !summary) {
    return (
      <div className="rounded-lg border border-red-900/60 bg-red-950/30 p-6 text-center">
        <h3 className="text-lg font-semibold text-red-200">Live dashboard data unavailable</h3>
        <p className="mt-2 text-sm text-red-300">{error || 'The summary response was empty.'}</p>
        <button
          type="button"
          onClick={() => void loadSummary()}
          className="mt-4 rounded-xl bg-gold px-4 py-2 text-sm font-semibold text-ink hover:brightness-110"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-slate-400">
          Live summary generated {new Date(summary.generatedAt).toLocaleString()}
        </p>
        <button
          type="button"
          onClick={() => void loadSummary()}
          className="rounded-xl border border-gold/30 px-3 py-2 text-xs font-semibold text-gold hover:bg-gold/10"
        >
          Refresh live data
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total Users" value={formatNumber(summary.totalUsers)} icon="👥" />
        <StatCard label="Active Users" value={formatNumber(summary.activeUsers)} icon="🟢" />
        <StatCard label="Daily Active" value={formatNumber(summary.dailyActiveUsers)} icon="📊" />
        <StatCard label="VIP Users" value={formatNumber(summary.vipUsers)} icon="⭐" />
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Wallets" value={formatNumber(summary.totalWallets)} icon="💳" />
        <StatCard label="Active Guilds" value={formatNumber(summary.totalGuilds)} icon="🛡" />
        <StatCard label="Guild Members" value={formatNumber(summary.totalGuildMembers)} icon="🤝" />
        <StatCard label="Active Guild Wars" value={formatNumber(summary.activeGuildWars)} icon="🏆" />
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-lg border border-slate-700 bg-slate-800 p-6">
          <h3 className="mb-4 text-lg font-semibold text-white">Operations Queue</h3>
          <div className="space-y-2 text-slate-300">
            <p>Pending broadcasts: <span className="font-bold text-white">{formatNumber(summary.pendingBroadcasts)}</span></p>
            <p>Audit events: <span className="font-bold text-white">{formatNumber(summary.auditEvents)}</span></p>
          </div>
        </div>
        <div className="rounded-lg border border-slate-700 bg-slate-800 p-6">
          <h3 className="mb-4 text-lg font-semibold text-white">Data Source</h3>
          <p className="text-sm leading-6 text-slate-300">
            These figures are read from the live Paxi season 0 database through an authorized admin Edge Function. No client-side demo totals are used.
          </p>
        </div>
      </div>
    </div>
  );
}
