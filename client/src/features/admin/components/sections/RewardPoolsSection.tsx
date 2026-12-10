// PAXI graphite-console style: compact treasury telemetry with blue actions and gold value cues.
import { useEffect, useMemo, useRef, useState } from 'react';
import { rewardCurrencyLabel } from '@/shared/utils/rewardCurrency';
import { Card, CardContent, Button, Input, ProgressBar } from '@/shared/components/ui';
import { useAdminStore } from '@stores/adminStore';
import {
  listRewardPools,
  createRewardPool,
  topUpRewardPool,
  listRewardPoolLedger,
  getRewardPoolLedgerForExport,
  type AdminRewardPool,
  type RewardPoolLedgerEntry,
  type RewardPoolLedgerFilters,
} from '../../services/rewardPoolsAdminService';

type LedgerViewState = {
  transactions: RewardPoolLedgerEntry[];
  total: number;
  page: number;
  isLoading: boolean;
};

function getDistributionMetrics(pool: AdminRewardPool) {
  const allocated = Math.max(pool.totalAllocated || 0, 0);
  const distributed = Math.max(pool.totalDistributed || 0, 0);
  const rawPercent = allocated > 0 ? (distributed / allocated) * 100 : 0;
  const percent = Math.min(rawPercent, 100);
  const remaining = Math.max(allocated - distributed, 0);
  const isOverAllocated = rawPercent > 100;
  const state = !pool.isActive
    ? { label: 'Paused', variant: 'default' as const, tone: 'text-mist' }
    : allocated <= 0
      ? { label: 'Unfunded', variant: 'default' as const, tone: 'text-mist' }
      : isOverAllocated
        ? { label: 'Review allocation', variant: 'danger' as const, tone: 'text-danger' }
        : percent >= 100
          ? { label: 'Fully distributed', variant: 'success' as const, tone: 'text-success' }
          : percent >= 80
            ? { label: 'Near distribution cap', variant: 'warning' as const, tone: 'text-warning' }
            : { label: 'Distribution active', variant: 'gradient' as const, tone: 'text-blue-300' };

  return { allocated, distributed, remaining, rawPercent, percent, state };
}

function csvCell(value: string | number): string {
  const text = String(value);
  const formulaSafeText = /^[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${formulaSafeText.replace(/"/g, '""')}"`;
}

export default function RewardPoolsSection() {
  const mutationLock = useRef(false);
  const sessionToken = useAdminStore((s) => s.sessionToken);
  const canEdit = useAdminStore((s) => s.hasPermission('reward_pools', 'edit'));
  const [pools, setPools] = useState<AdminRewardPool[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [ledgerExportingId, setLedgerExportingId] = useState<string | null>(null);
  const [activeLedgerPoolId, setActiveLedgerPoolId] = useState<string | null>(null);
  const [ledgerViews, setLedgerViews] = useState<Record<string, LedgerViewState>>({});
  const [ledgerFilters, setLedgerFilters] = useState<Record<string, RewardPoolLedgerFilters>>({});
  const [topUpDrafts, setTopUpDrafts] = useState<Record<string, string>>({});

  const [name, setName] = useState('');
  const [category, setCategory] = useState('mining');
  const [currency, setCurrency] = useState('tokens');
  const [totalAllocated, setTotalAllocated] = useState('0');
  const [isCreating, setIsCreating] = useState(false);

  const portfolio = useMemo(() => {
    return [...new Set(pools.map(pool => pool.currency))].map(currency => {
    const matching = pools.filter(pool => pool.currency === currency);
    const totalAllocated = matching.reduce((sum, pool) => sum + Math.max(pool.totalAllocated || 0, 0), 0);
    const totalDistributed = matching.reduce((sum, pool) => sum + Math.max(pool.totalDistributed || 0, 0), 0);
    const rawPercent = totalAllocated > 0 ? (totalDistributed / totalAllocated) * 100 : 0;

    return {
      currency,
      totalAllocated,
      totalDistributed,
      remaining: Math.max(totalAllocated - totalDistributed, 0),
      rawPercent,
      percent: Math.min(rawPercent, 100),
    };
    });
  }, [pools]);

  const load = async () => {
    if (!sessionToken) return;
    setIsLoading(true);
    try {
      setPools(await listRewardPools(sessionToken));
    } catch (err: any) {
      setError(err.message || 'Failed to load reward pools');
    }
    setIsLoading(false);
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionToken]);

  const handleCreate = async () => {
    if (!canEdit || mutationLock.current) return;
    if (!sessionToken || !name.trim()) {
      setError('Pool name is required.');
      return;
    }
    const amount = Number(totalAllocated);
    if (!totalAllocated.trim() || !Number.isFinite(amount) || amount < 0 || amount > Number.MAX_SAFE_INTEGER) {
      setError('Enter a finite initial allocation of zero or more.');
      return;
    }
    mutationLock.current = true;
    setIsCreating(true);
    setError(null);
    try {
      await createRewardPool(sessionToken, { name: name.trim(), category: category.trim(), currency, totalAllocated: amount });
      setName('');
      setTotalAllocated('0');
      await load();
    } catch (err: any) {
      setError(err.message || 'Failed to create pool');
    }
    mutationLock.current = false;
    setIsCreating(false);
  };

  const handleTopUp = async (pool: AdminRewardPool) => {
    if (!sessionToken || !canEdit || mutationLock.current) return;
    const amount = Number(topUpDrafts[pool.id] || '0');
    if (!Number.isFinite(amount) || amount <= 0 || amount > Number.MAX_SAFE_INTEGER) {
      setError('Enter a finite top-up amount greater than zero.');
      return;
    }
    mutationLock.current = true;
    setBusyId(pool.id);
    setError(null);
    try {
      await topUpRewardPool(sessionToken, pool.id, amount);
      setTopUpDrafts((p) => ({ ...p, [pool.id]: '' }));
      await load();
    } catch (err: any) {
      setError(err.message || 'Failed to top up pool');
    }
    mutationLock.current = false;
    setBusyId(null);
  };

  const handleExportCsv = () => {
    if (pools.length === 0) return;

    try {
      const exportedAt = new Date().toISOString();
      const header = [
        'Pool name',
        'Category',
        'Currency',
        'Status',
        'Allocated',
        'Distributed',
        'Available',
        'Distribution percent',
        'Exported at (UTC)',
      ];
      const rows = pools.map((pool) => {
        const metrics = getDistributionMetrics(pool);
        return [
          pool.name,
          pool.category,
          pool.currency,
          metrics.state.label,
          metrics.allocated,
          metrics.distributed,
          metrics.remaining,
          metrics.rawPercent.toFixed(2),
          exportedAt,
        ];
      });
      const csv = [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
      const url = URL.createObjectURL(new Blob([`\ufeff${csv}`], { type: 'text/csv;charset=utf-8' }));
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `paxi-reward-pools-${exportedAt.slice(0, 10)}.csv`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch {
      setError('Unable to prepare the Reward Pools CSV. Refresh the dashboard and try again.');
    }
  };

  const getLedgerFilters = (poolId: string): RewardPoolLedgerFilters => ledgerFilters[poolId] ?? {};

  const loadLedger = async (
    pool: AdminRewardPool,
    page = 0,
    append = false,
    requestedFilters?: RewardPoolLedgerFilters,
  ) => {
    if (!sessionToken) return;
    const current = ledgerViews[pool.id];
    setLedgerViews((views) => ({
      ...views,
      [pool.id]: {
        transactions: append ? (views[pool.id]?.transactions ?? []) : (views[pool.id]?.transactions ?? []),
        total: views[pool.id]?.total ?? 0,
        page,
        isLoading: true,
      },
    }));
    setError(null);
    try {
      const result = await listRewardPoolLedger(sessionToken, pool.id, page, 100, requestedFilters ?? getLedgerFilters(pool.id));
      setLedgerViews((views) => ({
        ...views,
        [pool.id]: {
          transactions: append ? [...(current?.transactions ?? []), ...result.transactions] : result.transactions,
          total: result.total,
          page,
          isLoading: false,
        },
      }));
    } catch (err: any) {
      setError(err?.message || 'Unable to load this pool ledger. Refresh and try again.');
      setLedgerViews((views) => ({
        ...views,
        [pool.id]: { ...(views[pool.id] ?? { transactions: [], total: 0, page }), isLoading: false },
      }));
    }
  };

  const toggleLedger = async (pool: AdminRewardPool) => {
    if (activeLedgerPoolId === pool.id) {
      setActiveLedgerPoolId(null);
      return;
    }
    setActiveLedgerPoolId(pool.id);
    if (!ledgerViews[pool.id]) await loadLedger(pool);
  };

  const updateLedgerFilters = (poolId: string, patch: Partial<RewardPoolLedgerFilters>) => {
    setLedgerFilters((filters) => ({ ...filters, [poolId]: { ...(filters[poolId] ?? {}), ...patch } }));
  };

  const handleLedgerExport = async (pool: AdminRewardPool) => {
    if (!sessionToken) return;
    setLedgerExportingId(pool.id);
    setError(null);
    try {
      const filters = getLedgerFilters(pool.id);
      const { transactions } = await getRewardPoolLedgerForExport(sessionToken, pool.id, filters);
      const exportedAt = new Date().toISOString();
      const header = [
        'Pool name',
        'Currency',
        'Transaction ID',
        'Direction',
        'Amount',
        'Reference type',
        'Reference ID',
        'Reward claim ID',
        'Recipient user ID',
        'Recipient display name',
        'Recipient username',
        'Recipient linkage',
        'Recorded at (UTC)',
        'Exported at (UTC)',
      ];
      const rows = transactions.map((entry: RewardPoolLedgerEntry) => [
        pool.name,
        pool.currency,
        entry.id,
        entry.direction,
        entry.amount,
        entry.referenceType,
        entry.referenceId ?? '',
        entry.rewardClaimId ?? '',
        entry.recipientUserId ?? '',
        entry.recipientName ?? '',
        entry.recipientUsername ? `@${entry.recipientUsername.replace(/^@/, '')}` : '',
        entry.rewardClaimId ? 'Canonical payout link' : 'No recipient link on this ledger entry',
        entry.createdAt,
        exportedAt,
      ]);
      const csv = [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
      const url = URL.createObjectURL(new Blob([`\ufeff${csv}`], { type: 'text/csv;charset=utf-8' }));
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `paxi-reward-pool-ledger-${pool.id}-${exportedAt.slice(0, 10)}${Object.values(filters).some(Boolean) ? '-filtered' : ''}.csv`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      setError(err?.message || 'Unable to prepare this pool ledger CSV. Refresh the dashboard and try again.');
    } finally {
      setLedgerExportingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-3xl">
          <h3 className="text-lg font-semibold text-white">🎁 Reward Pools</h3>
          <p className="text-sm text-mist">
            Each pool tracks how much has been allocated vs. actually paid out for a reward category
            (mining, spin, jackpot, referral, task…) — a budget cap and spending tracker in one. For a Guild/VIP contributor campaign, create a dedicated pool with category <code className="text-gold">guild_vip_campaign</code>; do not reuse a shared reward budget.
          </p>
        </div>
        <div className="shrink-0">
          <Button
            variant="ghost"
            size="sm"
            disabled={isLoading || pools.length === 0}
            onClick={handleExportCsv}
            aria-label="Download authorized Reward Pools summary as CSV"
            title={pools.length === 0 ? 'Load at least one reward pool before exporting' : 'Download current authorized summary data as CSV'}
          >
            Export CSV
          </Button>
          <p className="mt-1 text-right text-[10px] text-mist">Summary data only</p>
        </div>
      </div>

      <details className="rounded-xl border border-paper/10 bg-surface p-4 text-sm">
        <summary className="min-h-11 cursor-pointer font-semibold text-paper">How to create and use a reward budget</summary>
        <ol className="mt-2 list-decimal space-y-2 pl-5 leading-6 text-mist">
          <li>Name the pool for its purpose, choose a category, then select PTS, PAXI or USDT. Each pool holds one asset only.</li>
          <li>Enter the initial allocation. Zero creates an unfunded pool; allocating a budget does not deposit crypto or submit a blockchain transaction.</li>
          <li>In Tasks, select an active reward and a pool with the same asset and compatible season. Category alone does not connect a task to its pool.</li>
          <li>Review Available and the ledger before increasing allocation. A top-up increases the internal budget; it does not credit a player wallet.</li>
          <li>Use a dedicated guild_vip_campaign pool for contributor campaigns. Do not reuse shared task or mining budgets.</li>
        </ol>
        <p className="mt-3 text-xs text-mist">Reward Pools → Edit controls creation and allocation. Treasury balances and on-chain funding must be reconciled separately. Never submit again solely because a response was delayed; inspect the ledger first.</p>
      </details>

      {!isLoading && portfolio.map(portfolio => (
        <Card key={portfolio.currency} variant="default" padding="md" className="border-gold/20 bg-surface">
          <CardContent className="space-y-3">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-blue-300">Pool distribution</p>
                <p className="mt-1 text-sm font-medium text-paper">{rewardCurrencyLabel(portfolio.currency)} budgets only</p>
              </div>
              <span className="rounded-full border border-gold/30 bg-gold/10 px-2 py-1 text-xs font-semibold text-gold">
                {portfolio.rawPercent > 100 ? `${portfolio.rawPercent.toFixed(1)}% recorded` : `${portfolio.percent.toFixed(1)}% distributed`}
              </span>
            </div>
            <ProgressBar
              value={portfolio.percent}
              size="lg"
              variant={portfolio.rawPercent > 100 ? 'danger' : portfolio.percent >= 80 ? 'success' : 'gradient'}
              animated={false}
              aria-label={`${portfolio.percent.toFixed(1)} percent of allocated reward-pool budgets distributed`}
            />
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div className="rounded-lg border border-white/5 bg-black/20 p-2">
                <p className="text-mist">Allocated</p>
                <p className="mt-1 font-semibold text-paper">{portfolio.totalAllocated.toLocaleString()}</p>
              </div>
              <div className="rounded-lg border border-white/5 bg-black/20 p-2">
                <p className="text-mist">Distributed</p>
                <p className="mt-1 font-semibold text-success">{portfolio.totalDistributed.toLocaleString()}</p>
              </div>
              <div className="rounded-lg border border-white/5 bg-black/20 p-2">
                <p className="text-mist">Available</p>
                <p className="mt-1 font-semibold text-gold">{portfolio.remaining.toLocaleString()}</p>
              </div>
            </div>
          </CardContent>
        </Card>
      ))}

      {error && <div className="rounded-lg border border-red-700 bg-red-950/40 p-3 text-sm text-red-300">{error}</div>}

      {!canEdit && <p className="text-sm text-mist">Read-only: reward_pools.edit permission is required to create or fund pools.</p>}
      <fieldset disabled={!canEdit || isCreating || busyId !== null} className="min-w-0">
      <Card variant="default" padding="md">
        <CardContent className="space-y-3">
          <h4 className="font-medium text-paper">➕ New Pool</h4>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input label="Name" placeholder="Mining Rewards Pool" value={name} onChange={(e) => setName(e.target.value)} />
            <label className="space-y-1 text-xs text-mist"><span>Category</span>
              <select className="min-h-11 w-full rounded-lg border border-paper/15 bg-ink px-3 text-sm text-paper" value={category} onChange={e => setCategory(e.target.value)}>
                {['mining', 'spin', 'daily_checkin', 'jackpot', 'referral', 'task', 'guild_vip_campaign'].map(value => <option key={value} value={value}>{value.replaceAll('_', ' ')}</option>)}
              </select>
            </label>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-xs text-mist"><span>Reward asset</span>
              <select className="min-h-11 w-full rounded-lg border border-paper/15 bg-ink px-3 text-sm text-paper" value={currency} onChange={e => setCurrency(e.target.value)}>
                {['points', 'tokens', 'usdt'].map(value => <option key={value} value={value}>{rewardCurrencyLabel(value)}</option>)}
              </select>
            </label>
            <Input label={`Initial allocation (${rewardCurrencyLabel(currency)})`} type="number" min="0" step="0.00000001" value={totalAllocated} onChange={(e) => setTotalAllocated(e.target.value)} />
          </div>
          <Button variant="primary" fullWidth isLoading={isCreating} onClick={handleCreate}>Create Pool</Button>
        </CardContent>
      </Card>
      </fieldset>

      {isLoading ? (
        <p className="text-sm text-mist">Loading…</p>
      ) : (
        <div className="space-y-2">
          {pools.map((pool) => {
            const { allocated, distributed, remaining, percent, state: distributionState } = getDistributionMetrics(pool);
            return (
              <Card key={pool.id} variant="default" padding="md">
                <CardContent className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <p className="font-medium text-paper">{pool.name} <span className="text-xs text-mist">({pool.category})</span></p>
                    <span className={`shrink-0 text-xs font-semibold ${distributionState.tone}`}>{distributionState.label}</span>
                  </div>
                  <div className="flex items-end justify-between gap-3">
                    <div>
                      <p className="text-xl font-bold tabular-nums text-paper">{percent.toFixed(1)}%</p>
                      <p className="text-xs text-mist">{distributed.toLocaleString()} of {allocated.toLocaleString()} {rewardCurrencyLabel(pool.currency)} distributed</p>
                    </div>
                    <p className="text-right text-xs text-mist">
                      <span className="block">Available</span>
                      <span className="font-semibold tabular-nums text-gold">{remaining.toLocaleString()} {rewardCurrencyLabel(pool.currency)}</span>
                    </p>
                  </div>
                  <ProgressBar
                    value={percent}
                    size="md"
                    variant={distributionState.variant}
                    animated={false}
                    aria-label={`${pool.name}: ${percent.toFixed(1)} percent distributed, ${remaining.toLocaleString()} ${pool.currency} available`}
                  />
                  <div className="flex flex-wrap gap-2">
                    <Input disabled={!canEdit || isCreating || busyId !== null} aria-label={`Increase ${pool.name} allocation in ${rewardCurrencyLabel(pool.currency)}`} placeholder={`Amount (${rewardCurrencyLabel(pool.currency)})`} type="number" min="0.00000001" step="0.00000001" value={topUpDrafts[pool.id] ?? ''} onChange={(e) => setTopUpDrafts((p) => ({ ...p, [pool.id]: e.target.value }))} />
                    <Button disabled={!canEdit || isCreating || busyId !== null} variant="secondary" size="sm" isLoading={busyId === pool.id} onClick={() => handleTopUp(pool)}>Increase allocation</Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={busyId === pool.id || ledgerExportingId !== null}
                      onClick={() => toggleLedger(pool)}
                      aria-expanded={activeLedgerPoolId === pool.id}
                    >
                      {activeLedgerPoolId === pool.id ? 'Close Ledger' : 'View Ledger'}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      isLoading={ledgerExportingId === pool.id}
                      disabled={busyId === pool.id || ledgerExportingId !== null}
                      onClick={() => handleLedgerExport(pool)}
                      title="Download the authorized transaction ledger using the active filters"
                    >
                      Ledger CSV
                    </Button>
                  </div>
                  {activeLedgerPoolId === pool.id && (() => {
                    const filters = getLedgerFilters(pool.id);
                    const ledger = ledgerViews[pool.id];
                    return (
                      <section className="space-y-3 rounded-xl border border-blue-500/20 bg-[#08121c] p-3" aria-label={`${pool.name} transaction ledger`}>
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-blue-300">Transaction ledger</p>
                            <p className="mt-1 text-xs text-mist">Filters are applied on the authorized server query and reused by Ledger CSV.</p>
                          </div>
                          <span className="text-xs text-mist">{ledger?.isLoading ? 'Loading…' : `${ledger?.total ?? 0} matching records`}</span>
                        </div>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                          <Input label="From" type="date" value={filters.startDate ?? ''} onChange={(event) => updateLedgerFilters(pool.id, { startDate: event.target.value })} />
                          <Input label="To" type="date" value={filters.endDate ?? ''} onChange={(event) => updateLedgerFilters(pool.id, { endDate: event.target.value })} />
                          <label className="block space-y-1 text-xs font-medium text-mist">
                            <span>Direction</span>
                            <select value={filters.direction ?? ''} onChange={(event) => updateLedgerFilters(pool.id, { direction: event.target.value ? event.target.value as 'credit' | 'debit' : undefined })} className="h-10 w-full rounded-lg border border-white/10 bg-black/20 px-3 text-sm text-paper outline-none focus:border-blue-400">
                              <option value="">All movements</option>
                              <option value="credit">Credits</option>
                              <option value="debit">Debits</option>
                            </select>
                          </label>
                          <Input label="Recipient" placeholder="Name, @username, or user ID" value={filters.recipient ?? ''} onChange={(event) => updateLedgerFilters(pool.id, { recipient: event.target.value })} />
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <Button variant="secondary" size="sm" isLoading={ledger?.isLoading} onClick={() => loadLedger(pool)}>Apply filters</Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={ledger?.isLoading}
                            onClick={() => {
                              const clearedFilters: RewardPoolLedgerFilters = {};
                              setLedgerFilters((filters) => ({ ...filters, [pool.id]: clearedFilters }));
                              void loadLedger(pool, 0, false, clearedFilters);
                            }}
                          >
                            Clear filters
                          </Button>
                          <Button variant="ghost" size="sm" isLoading={ledgerExportingId === pool.id} disabled={ledger?.isLoading || ledgerExportingId !== null} onClick={() => handleLedgerExport(pool)}>Export filtered CSV</Button>
                        </div>
                        <div className="space-y-2">
                          {!ledger?.isLoading && (ledger?.transactions.length ?? 0) === 0 && <p className="rounded-lg border border-white/5 bg-black/10 p-3 text-xs text-mist">No authorized ledger movements match these filters.</p>}
                          {ledger?.transactions.map((entry) => (
                            <div key={entry.id} className="grid grid-cols-[1fr_auto] gap-3 rounded-lg border border-white/5 bg-black/15 p-2 text-xs">
                              <div className="min-w-0">
                                <p className="truncate font-medium text-paper">{entry.referenceType} · {entry.recipientName || (entry.recipientUsername ? `@${entry.recipientUsername}` : 'No linked recipient')}</p>
                                <p className="mt-1 truncate text-mist">{new Date(entry.createdAt).toLocaleString()} · {entry.referenceId || entry.id}</p>
                              </div>
                              <p className={entry.direction === 'debit' ? 'font-semibold text-gold' : 'font-semibold text-success'}>{entry.direction === 'debit' ? '−' : '+'}{entry.amount.toLocaleString()} {pool.currency}</p>
                            </div>
                          ))}
                        </div>
                        {ledger && ledger.transactions.length < ledger.total && (
                          <Button variant="ghost" size="sm" disabled={ledger.isLoading} onClick={() => loadLedger(pool, ledger.page + 1, true)}>Load more</Button>
                        )}
                      </section>
                    );
                  })()}
                </CardContent>
              </Card>
            );
          })}
          {pools.length === 0 && <p className="text-sm text-mist">No reward pools yet.</p>}
        </div>
      )}
    </div>
  );
}
