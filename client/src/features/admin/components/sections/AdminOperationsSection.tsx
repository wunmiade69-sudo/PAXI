import { useCallback, useEffect, useState } from 'react';
import { useAdminStore } from '@stores/adminStore';
import {
  loadAdminOperations, requestFlagChange, reviewAdminApproval,
  type AdminFeatureFlag, type AdminApproval, type AdminEconomyReport,
} from '../../services/adminOperationsService';

const money = (value: number) => new Intl.NumberFormat(undefined, { maximumFractionDigits: 4 }).format(value);
export default function AdminOperationsSection() {
  const sessionToken = useAdminStore((s) => s.sessionToken);
  const canViewServices = useAdminStore((s) => s.hasPermission('service_controls', 'view'));
  const canRequest = useAdminStore((s) => s.hasPermission('service_controls', 'request_change')) && useAdminStore((s) => s.hasPermission('admin_approvals', 'request'));
  const canApprove = useAdminStore((s) => s.hasPermission('service_controls', 'approve_change')) && useAdminStore((s) => s.hasPermission('admin_approvals', 'approve'));
  const canViewEconomy = useAdminStore((s) => s.hasPermission('economy_reports', 'view'));
  const [flags, setFlags] = useState<AdminFeatureFlag[]>([]);
  const [approvals, setApprovals] = useState<AdminApproval[]>([]);
  const [economy, setEconomy] = useState<AdminEconomyReport | null>(null);
  const [reason, setReason] = useState<Record<string, string>>({});
  const [reviewReason, setReviewReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!sessionToken) return;
    setLoading(true); setError(null);
    try {
      const data = await loadAdminOperations(sessionToken);
      setFlags(data.flags ?? []); setApprovals(data.approvals ?? []); setEconomy(data.economy ?? null);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not load administration data.'); }
    finally { setLoading(false); }
  }, [sessionToken]);
  useEffect(() => { void refresh(); }, [refresh]);

  const request = async (flag: AdminFeatureFlag, next: boolean) => {
    if (!sessionToken || busy) return;
    const why = (reason[flag.id] ?? '').trim();
    if (why.length < 8) { setError('Explain why this service change is needed (at least 8 characters).'); return; }
    setBusy(flag.id); setError(null); setNotice(null);
    try {
      await requestFlagChange(sessionToken, flag.id, next, why);
      setNotice('Approval request submitted. The service state has not changed yet.');
      setReason((v) => ({ ...v, [flag.id]: '' }));
      await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : 'Request failed.'); }
    finally { setBusy(null); }
  };
  const review = async (item: AdminApproval, decision: 'approve' | 'reject') => {
    if (!sessionToken || busy) return;
    if (reviewReason.trim().length < 4) { setError('Enter a review reason (at least 4 characters).'); return; }
    setBusy(item.id); setError(null); setNotice(null);
    try {
      await reviewAdminApproval(sessionToken, item.id, decision, reviewReason.trim());
      setNotice(decision === 'approve' ? 'Approved change executed successfully.' : 'Request rejected.');
      setReviewReason(''); await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : 'Review failed.'); }
    finally { setBusy(null); }
  };

  if (loading) return <p className="text-sm text-mist">Loading administration operations…</p>;
  return <div className="space-y-6">
    <div>
      <h3 className="text-lg font-semibold text-white">Operations & Economy</h3>
      <p className="text-sm text-mist">Service status, maintenance controls, independent approvals and ledger reporting.</p>
    </div>
    {error && <div role="alert" className="rounded-lg border border-red-700 bg-red-950/40 p-3 text-sm text-red-300">{error}</div>}
    {notice && <div role="status" className="rounded-lg border border-emerald-700 bg-emerald-950/30 p-3 text-sm text-emerald-300">{notice}</div>}
    {canViewServices && <section className="space-y-3">
      <div className="flex items-center justify-between"><h4 className="font-semibold text-paper">Service & maintenance controls</h4><button className="text-sm text-gold" onClick={() => void refresh()}>Refresh</button></div>
      <p className="text-xs text-mist">Changes are not applied immediately. A second administrator must approve them.</p>
      {flags.map((flag) => <article key={flag.id} className="rounded-xl border border-white/10 bg-surface p-4 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div><p className="font-medium text-paper">{flag.name}</p><p className="text-xs text-mist">{flag.description || flag.key}</p><p className="text-[11px] text-mist">Key: {flag.key} · rollout {flag.rollout_percentage}%</p></div>
          <span className={`rounded-full px-3 py-1 text-xs ${flag.is_enabled ? 'bg-emerald-900/50 text-emerald-300' : 'bg-slate-700 text-slate-300'}`}>{flag.is_enabled ? 'Enabled' : 'Disabled'}</span>
        </div>
        {canRequest && <div className="space-y-2">
          <textarea aria-label={`Reason for changing ${flag.name}`} value={reason[flag.id] ?? ''} onChange={(e) => setReason((v) => ({ ...v, [flag.id]: e.target.value }))} placeholder="Reason for this change (minimum 8 characters)" rows={2} className="w-full rounded-lg border border-white/10 bg-ink p-3 text-sm text-paper" />
          <button disabled={!!busy} onClick={() => void request(flag, !flag.is_enabled)} className="rounded-lg bg-gold px-4 py-2 text-sm font-semibold text-ink disabled:opacity-50">{busy === flag.id ? 'Submitting…' : `Request ${flag.is_enabled ? 'disable' : 'enable'}`}</button>
        </div>}
      </article>)}
      {flags.length === 0 && <p className="text-sm text-mist">No service flags found.</p>}
    </section>}
    {canApprove && <section className="space-y-3">
      <h4 className="font-semibold text-paper">Approval queue</h4>
      <textarea value={reviewReason} onChange={(e) => setReviewReason(e.target.value)} rows={2} placeholder="Review reason (minimum 4 characters)" className="w-full rounded-lg border border-white/10 bg-ink p-3 text-sm text-paper" />
      {approvals.filter((a) => a.status === 'pending').map((item) => <article key={item.id} className="rounded-xl border border-amber-700/40 bg-surface p-4 space-y-2">
        <div className="flex justify-between gap-3"><p className="font-medium text-paper">{item.payload?.key ?? item.action_type}</p><span className="text-xs text-amber-300">Pending</span></div>
        <p className="text-sm text-mist">{item.reason}</p><p className="text-xs text-mist">Requested {new Date(item.created_at).toLocaleString()} · target state: {item.payload?.isEnabled ? 'Enabled' : 'Disabled'}</p>
        <div className="flex gap-2"><button disabled={!!busy} onClick={() => void review(item, 'approve')} className="rounded-lg bg-emerald-700 px-3 py-2 text-sm text-white disabled:opacity-50">{busy === item.id ? 'Working…' : 'Approve & execute'}</button><button disabled={!!busy} onClick={() => void review(item, 'reject')} className="rounded-lg border border-red-700 px-3 py-2 text-sm text-red-300 disabled:opacity-50">Reject</button></div>
      </article>)}
      {approvals.filter((a) => a.status === 'pending').length === 0 && <p className="text-sm text-mist">No pending approvals.</p>}
      <div className="space-y-1">{approvals.filter((a) => a.status !== 'pending').slice(0,8).map((a) => <p key={a.id} className="text-xs text-mist">{a.payload?.key ?? a.action_type} · {a.status} · {new Date(a.created_at).toLocaleString()}</p>)}</div>
    </section>}
    {canViewEconomy && economy && <section className="space-y-3">
      <h4 className="font-semibold text-paper">Economy report · last 30 days</h4>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl bg-surface p-3"><p className="text-xs text-mist">Wallet transactions</p><p className="text-xl font-semibold text-paper">{economy.walletTransactions.count.toLocaleString()}</p></div>
        <div className="rounded-xl bg-surface p-3"><p className="text-xs text-mist">Reward pool entries</p><p className="text-xl font-semibold text-paper">{economy.rewardPoolTransactions.count.toLocaleString()}</p></div>
        <div className="rounded-xl bg-surface p-3"><p className="text-xs text-mist">PTS issued</p><p className="text-xl font-semibold text-paper">{money(economy.pointsIssued)}</p></div>
        <div className="rounded-xl bg-surface p-3"><p className="text-xs text-mist">Wallet PTS balance</p><p className="text-xl font-semibold text-paper">{money(economy.walletBalances.points)}</p></div>
      </div>
      <div className="rounded-xl border border-white/10 bg-surface p-4 space-y-2">
        <p className="font-medium text-paper">Wallet ledger totals by currency</p>
        {Object.entries(economy.walletTransactions.byCurrency).map(([key, value]) => <div key={key} className="flex justify-between text-sm text-mist"><span>{key.toUpperCase()}</span><span className="tabular-nums">{money(value)}</span></div>)}
        <p className="pt-2 font-medium text-paper">Points by source</p>
        {Object.entries(economy.pointsBySource).map(([key, value]) => <div key={key} className="flex justify-between text-sm text-mist"><span>{key.replace(/_/g,' ')}</span><span className="tabular-nums">{money(value)} PTS</span></div>)}
        <p className="pt-2 text-xs text-mist">{economy.note}</p>
      </div>
    </section>}
    {!canViewServices && !canViewEconomy && <p className="text-sm text-mist">You do not have permission to view operations or economy reports.</p>}
  </div>;
}
