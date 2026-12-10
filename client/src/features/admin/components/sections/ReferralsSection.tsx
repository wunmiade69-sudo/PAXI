// PAXI admin style: dark graphite console with restrained gold status cues.
// Referral Program v2 uses fixed, server-authoritative milestones. This panel
// may only map a matching active referral pool to a currency milestone; it
// cannot validate referrals, fund pools, grant rewards, or change thresholds.
import { useEffect, useState } from 'react';
import { Card, CardContent, Button, Select } from '@/shared/components/ui';
import { useAdminStore } from '@stores/adminStore';
import {
  listReferralData,
  saveMilestone,
  type AdminReferralMilestone,
  type AdminReferralRewardPool,
} from '../../services/referralsAdminService';

function rewardSummary(milestone: AdminReferralMilestone): string {
  if (milestone.rewardType === 'currency') {
    return `${milestone.amount.toLocaleString()} ${milestone.currency === 'points' ? 'Points' : milestone.currency?.toUpperCase() ?? ''}`;
  }
  if (milestone.rewardType === 'item') return milestone.itemName || 'Inventory reward';
  if (milestone.rewardType === 'vip_trial') return `${milestone.vipTrialTierName || 'VIP'} · ${milestone.vipTrialDays ?? 0} days`;
  return 'No configured reward';
}

interface MilestoneRowProps {
  milestone: AdminReferralMilestone;
  pools: AdminReferralRewardPool[];
  isSaving: boolean;
  onChange: (next: AdminReferralMilestone) => void;
  onSave: (milestone: AdminReferralMilestone) => void;
}

function MilestoneRow({ milestone, pools, isSaving, onChange, onSave }: MilestoneRowProps) {
  const compatiblePools = milestone.rewardType === 'currency'
    ? pools.filter((pool) => pool.isActive && pool.currency === milestone.currency)
    : [];
  const poolOptions = [
    { value: '__unassigned__', label: 'Select an active matching pool' },
    ...compatiblePools.map((pool) => ({
      value: pool.id,
      label: `${pool.name} · ${pool.available.toLocaleString()} ${pool.currency.toUpperCase()} available`,
    })),
  ];
  const poolTooSmall = milestone.rewardType === 'currency'
    && milestone.rewardPoolAvailable !== null
    && milestone.rewardPoolAvailable < milestone.amount;

  return (
    <div className="grid grid-cols-1 gap-3 rounded-lg border border-slate-700/60 bg-slate-900/40 p-3 sm:grid-cols-12 sm:items-end">
      <div className="sm:col-span-2">
        <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-mist">Verified invites</p>
        <p className="mt-1 text-lg font-semibold text-paper">{milestone.milestoneCount}</p>
      </div>
      <div className="sm:col-span-4">
        <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-mist">Canonical reward</p>
        <p className="mt-1 font-medium text-paper">{rewardSummary(milestone)}</p>
      </div>
      {milestone.rewardType === 'currency' ? (
        <div className="sm:col-span-4">
          <Select
            label="Reward pool"
            options={poolOptions}
            value={milestone.rewardPoolId ?? '__unassigned__'}
            onChange={(event) => onChange({
              ...milestone,
              rewardPoolId: event.target.value === '__unassigned__' ? null : event.target.value,
            })}
          />
          {!milestone.rewardPoolId && (
            <p className="mt-1 text-xs text-amber-300">This reward is safely blocked until a matching active pool is selected.</p>
          )}
          {poolTooSmall && (
            <p className="mt-1 text-xs text-amber-300">The selected pool is below this milestone amount; no reward can be released.</p>
          )}
        </div>
      ) : (
        <div className="sm:col-span-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-mist">Release path</p>
          <p className="mt-1 text-sm text-slate-300">Canonical inventory or VIP service only</p>
        </div>
      )}
      <div className="sm:col-span-2">
        {milestone.rewardType === 'currency' ? (
          <Button
            variant="secondary"
            size="sm"
            fullWidth
            disabled={!milestone.rewardPoolId || poolTooSmall}
            isLoading={isSaving}
            onClick={() => onSave(milestone)}
          >
            Save pool
          </Button>
        ) : (
          <span className="block rounded-md border border-slate-700/70 px-2 py-2 text-center text-xs text-mist">Fixed reward</span>
        )}
      </div>
    </div>
  );
}

export default function ReferralsSection() {
  const sessionToken = useAdminStore((state) => state.sessionToken);
  const canEdit = useAdminStore((state) => state.hasPermission('referrals', 'manage'));
  const [milestones, setMilestones] = useState<AdminReferralMilestone[]>([]);
  const [pools, setPools] = useState<AdminReferralRewardPool[]>([]);
  const [topReferrers, setTopReferrers] = useState<{ referrerId: string; count: number }[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savingKey, setSavingKey] = useState<string | null>(null);

  const load = async () => {
    if (!sessionToken) return;
    setIsLoading(true);
    setError(null);
    try {
      const data = await listReferralData(sessionToken);
      setMilestones(data.milestones);
      setPools(data.pools);
      setTopReferrers(data.topReferrers);
    } catch (err: any) {
      setError(err.message || 'Failed to load referral data');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // The catalog is tied to the admin session and should reload only when it changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionToken]);

  const handleSaveMilestone = async (milestone: AdminReferralMilestone) => {
    if (!sessionToken || !canEdit) return;
    setSavingKey(milestone.id);
    setError(null);
    try {
      await saveMilestone(sessionToken, milestone);
      await load();
    } catch (err: any) {
      setError(err.message || 'Failed to save the referral pool mapping');
    } finally {
      setSavingKey(null);
    }
  };

  return (
    <fieldset disabled={!canEdit} className="min-w-0 space-y-6">
      {!canEdit && <p className="text-sm text-mist">Read-only: referrals.manage permission is required to save changes.</p>}
      <div>
        <h3 className="text-lg font-semibold text-white">🎯 Referrals</h3>
        <p className="text-sm text-mist">
          Program v2 records a new invite as pending until both canonical activities complete: one daily check-in and one mining claim. The thresholds below are fixed; pool mapping only makes future currency rewards eligible for the protected reward engine.
        </p>
      </div>

      {error && <div className="rounded-lg border border-red-700 bg-red-950/40 p-3 text-sm text-red-300">{error}</div>}

      <Card variant="default" padding="md">
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="font-medium text-paper">🏁 Referral Program v2 milestones</h4>
            <span className="rounded-full border border-gold/30 bg-gold/10 px-2 py-1 text-xs font-medium text-gold">Future-only</span>
          </div>
          <p className="text-xs leading-5 text-mist">
            Saving a pool mapping never funds a pool, changes a balance, validates a referral, grants a reward, or backfills an earlier milestone. Currency milestones require an active pool with the same currency and sufficient available allocation when a future verified referral reaches the threshold.
          </p>
          {isLoading ? <p className="text-sm text-mist">Loading…</p> : milestones.map((milestone) => (
            <MilestoneRow
              key={milestone.id}
              milestone={milestone}
              pools={pools}
              isSaving={savingKey === milestone.id}
              onChange={(next) => setMilestones((previous) => previous.map((item) => item.id === milestone.id ? next : item))}
              onSave={(next) => void handleSaveMilestone(next)}
            />
          ))}
        </CardContent>
      </Card>

      <div>
        <h4 className="mb-2 text-sm font-bold text-paper">🏆 Top verified referrers</h4>
        {isLoading ? <p className="text-sm text-mist">Loading…</p> : topReferrers.length === 0 ? (
          <p className="text-sm text-mist">No verified referrals yet.</p>
        ) : (
          <div className="space-y-1">
            {topReferrers.map((referrer, index) => (
              <div key={referrer.referrerId} className="flex items-center justify-between rounded-lg border border-slate-700/60 bg-slate-900/40 px-3 py-2 text-sm">
                <span className="text-mist">#{index + 1}</span>
                <span className="font-mono text-xs text-paper">{referrer.referrerId.slice(0, 8)}…</span>
                <span className="text-gold">{referrer.count} verified</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </fieldset>
  );
}
