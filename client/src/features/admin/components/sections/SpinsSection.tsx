import { useEffect, useState } from 'react';
import { Card, CardContent, Button, Input, Badge } from '@/shared/components/ui';
import { useAdminStore } from '@stores/adminStore';
import {
  listSpinRewards,
  updateSpinRewardWeight,
  setSpinRewardActive,
  type AdminSpinReward,
} from '../../services/spinRewardsAdminService';

const WHEEL_TABS: { id: 'normal' | 'vip' | 'seasonal'; label: string }[] = [
  { id: 'normal', label: '🎡 Normal' },
  { id: 'vip', label: '👑 VIP' },
  { id: 'seasonal', label: '🌟 Seasonal' },
];

export default function SpinsSection() {
  const sessionToken = useAdminStore((s) => s.sessionToken);
  // The existing handler uses settings capabilities, not spins.edit.
  const canView = useAdminStore((s) => s.hasPermission('settings', 'view'));
  const canEdit = useAdminStore((s) => s.hasPermission('settings', 'edit'));
  const [wheelType, setWheelType] = useState<'normal' | 'vip' | 'seasonal'>('normal');
  const [rewards, setRewards] = useState<AdminSpinReward[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [weightDrafts, setWeightDrafts] = useState<Record<string, string>>({});

  const load = async () => {
    if (!sessionToken || !canView) { setRewards([]); setIsLoading(false); return; }
    setIsLoading(true);
    setError(null);
    try {
      const data = await listSpinRewards(sessionToken, wheelType);
      setRewards(data);
      setWeightDrafts(Object.fromEntries(data.map((r) => [r.id, r.weight.toString()])));
    } catch (err: any) {
      setError(err.message || 'Failed to load spin rewards');
    }
    setIsLoading(false);
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionToken, wheelType, canView]);

  const totalWeight = rewards.filter((r) => r.isActive).reduce((sum, r) => sum + r.weight, 0);

  const handleSaveWeight = async (reward: AdminSpinReward) => {
    if (!sessionToken || !canEdit) return;
    const weight = parseFloat(weightDrafts[reward.id] ?? '');
    if (isNaN(weight) || weight < 0) {
      setError('Weight must be a non-negative number.');
      return;
    }
    setBusyId(reward.id);
    setError(null);
    try {
      await updateSpinRewardWeight(sessionToken, reward.id, weight);
      await load();
    } catch (err: any) {
      setError(err.message || 'Failed to save weight');
    }
    setBusyId(null);
  };

  const handleToggle = async (reward: AdminSpinReward) => {
    if (!sessionToken || !canEdit) return;
    setBusyId(reward.id);
    setError(null);
    try {
      await setSpinRewardActive(sessionToken, reward.id, !reward.isActive);
      await load();
    } catch (err: any) {
      setError(err.message || 'Failed to update reward');
    }
    setBusyId(null);
  };

  if (!canView) return <p className="text-sm text-mist">The current spin rewards endpoint requires settings.view permission to load this catalog. No additional access is granted here.</p>;

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-semibold text-white">🎡 Spin Wheel Rewards</h3>
        <p className="text-sm text-mist">
          Each prize's odds are its weight divided by the total weight of all active prizes on
          this wheel. Higher weight = more common. A "Spin Luck" booster or event skews the odds
          toward higher-value prizes automatically at spin time — these weights are the baseline.
        </p>
      </div>

      <div className="flex gap-2">
        {WHEEL_TABS.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setWheelType(tab.id)}
            className={`rounded-full px-3 py-1.5 text-sm font-medium ${wheelType === tab.id ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-400'}`}
          >
            {tab.label}
          </button>
        ))}
      </div>
      {!canEdit && <p className="text-sm text-mist">Read-only: settings.edit permission is required to save changes.</p>}

      {error && <div className="rounded-lg border border-red-700 bg-red-950/40 p-3 text-sm text-red-300">{error}</div>}

      {isLoading ? (
        <p className="text-sm text-mist">Loading…</p>
      ) : rewards.length === 0 ? (
        <p className="text-sm text-mist">No prizes configured for this wheel yet.</p>
      ) : (
        <div className="space-y-2">
          {rewards.map((reward) => {
            const chance = reward.isActive && totalWeight > 0 ? ((reward.weight / totalWeight) * 100).toFixed(1) : '0.0';
            return (
              <Card key={reward.id} variant="default" padding="md">
                <CardContent className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-3">
                    <span className="text-2xl">{reward.icon}</span>
                    <div>
                      <p className="font-medium text-paper">{reward.label}</p>
                      <p className="text-xs text-mist">
                        {reward.boosterName ? `+ activates ${reward.boosterName}` : reward.rewardType}
                        {reward.isActive && ` · ~${chance}% chance`}
                      </p>
                    </div>
                  </div>
                  <fieldset disabled={!canEdit} className="flex min-w-0 items-center gap-2">
                    <Input
                      type="number"
                      min="0"
                      step="0.5"
                      value={weightDrafts[reward.id] ?? ''}
                      onChange={(e) => setWeightDrafts((p) => ({ ...p, [reward.id]: e.target.value }))}
                    />
                    <Button variant="secondary" size="sm" isLoading={busyId === reward.id} onClick={() => handleSaveWeight(reward)}>
                      Save
                    </Button>
                    <Badge variant={reward.isActive ? 'success' : 'default'} size="sm">
                      {reward.isActive ? 'Active' : 'Off'}
                    </Badge>
                    <Button variant="ghost" size="sm" isLoading={busyId === reward.id} onClick={() => handleToggle(reward)}>
                      {reward.isActive ? 'Disable' : 'Enable'}
                    </Button>
                  </fieldset>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
