import { useEffect, useState } from 'react';
import { Card, CardContent, Button, Input, Select } from '@/shared/components/ui';
import { useAdminStore } from '@stores/adminStore';
import { listMiningConfigs, saveMiningConfigs, type AdminMiningConfig } from '../../services/miningAdminService';

const CURRENCY_OPTIONS = [
  { value: 'points', label: 'Points' },
  { value: 'tokens', label: 'PAXI Tokens' },
  { value: 'usdt', label: 'USDT' },
];

function blankConfig(): AdminMiningConfig {
  return {
    id: null,
    tierCode: '',
    vipTierId: null,
    vipTierName: null,
    baseRatePerHour: 10,
    rewardCurrency: 'tokens',
    sessionDurationMinutes: 240,
    cooldownMinutes: 0,
    maxDailySessions: null,
    isActive: true,
  };
}

export default function MiningSection() {
  const sessionToken = useAdminStore((s) => s.sessionToken);
  const canEdit = useAdminStore((s) => s.hasPermission('mining', 'configure'));
  const [configs, setConfigs] = useState<AdminMiningConfig[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [draft, setDraft] = useState<AdminMiningConfig>(blankConfig());

  const load = async () => {
    if (!sessionToken) return;
    setIsLoading(true);
    try {
      setConfigs(await listMiningConfigs(sessionToken));
    } catch (err: any) {
      setError(err.message || 'Failed to load mining config');
    }
    setIsLoading(false);
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionToken]);

  const handleSave = async (config: AdminMiningConfig) => {
    if (!sessionToken || !canEdit) return;
    if (!config.tierCode.trim()) {
      setError('Tier code is required.');
      return;
    }
    setSavingKey(config.id ?? 'draft');
    setError(null);
    try {
      await saveMiningConfigs(sessionToken, [config]);
      await load();
      if (!config.id) setDraft(blankConfig());
    } catch (err: any) {
      setError(err.message || 'Failed to save mining config');
    }
    setSavingKey(null);
  };

  const updateExisting = (id: string, patch: Partial<AdminMiningConfig>) => {
    setConfigs((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  };

  return (
    <fieldset disabled={!canEdit} className="min-w-0 space-y-6">
      {!canEdit && <p className="text-sm text-mist">Read-only: mining.configure permission is required to save changes.</p>}
      <div>
        <h3 className="text-lg font-semibold text-white">⛏️ Mining</h3>
        <p className="text-sm text-mist">
          One row per mining tier (e.g. "free", or matching a VIP tier code). Rate is per hour;
          sessions run for the fixed duration below and pay out that rate × duration when claimed.
          VIP mining/XP multipliers (set on the VIP Tiers pricing tab) stack on top of this.
        </p>
      </div>

      {error && <div className="rounded-lg border border-red-700 bg-red-950/40 p-3 text-sm text-red-300">{error}</div>}

      <Card variant="default" padding="md">
        <CardContent className="space-y-3">
          <h4 className="font-medium text-paper">➕ New Tier</h4>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input label="Tier code (unique)" placeholder="free" value={draft.tierCode} onChange={(e) => setDraft((d) => ({ ...d, tierCode: e.target.value }))} />
            <Select label="Reward currency" options={CURRENCY_OPTIONS} value={draft.rewardCurrency} onChange={(e) => setDraft((d) => ({ ...d, rewardCurrency: e.target.value as any }))} />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Input label="Rate/hour" type="number" step="0.01" value={draft.baseRatePerHour.toString()} onChange={(e) => setDraft((d) => ({ ...d, baseRatePerHour: parseFloat(e.target.value) || 0 }))} />
            <Input label="Session (min)" type="number" value={draft.sessionDurationMinutes.toString()} onChange={(e) => setDraft((d) => ({ ...d, sessionDurationMinutes: parseInt(e.target.value, 10) || 0 }))} />
            <Input label="Cooldown (min)" type="number" value={draft.cooldownMinutes.toString()} onChange={(e) => setDraft((d) => ({ ...d, cooldownMinutes: parseInt(e.target.value, 10) || 0 }))} />
          </div>
          <Input label="Max daily sessions (blank = unlimited)" type="number" value={draft.maxDailySessions?.toString() ?? ''} onChange={(e) => setDraft((d) => ({ ...d, maxDailySessions: e.target.value === '' ? null : parseInt(e.target.value, 10) }))} />
          <Button variant="primary" fullWidth isLoading={savingKey === 'draft'} onClick={() => handleSave(draft)}>💾 Create Tier</Button>
        </CardContent>
      </Card>

      {isLoading ? (
        <p className="text-sm text-mist">Loading…</p>
      ) : (
        <div className="space-y-2">
          {configs.map((config) => (
            <Card key={config.id} variant="default" padding="md">
              <CardContent className="space-y-2">
                <p className="font-medium text-paper">{config.tierCode}{config.vipTierName && ` (${config.vipTierName})`}</p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                  <Input label="Rate/hour" type="number" step="0.01" value={config.baseRatePerHour.toString()} onChange={(e) => updateExisting(config.id!, { baseRatePerHour: parseFloat(e.target.value) || 0 })} />
                  <Input label="Session (min)" type="number" value={config.sessionDurationMinutes.toString()} onChange={(e) => updateExisting(config.id!, { sessionDurationMinutes: parseInt(e.target.value, 10) || 0 })} />
                  <Input label="Cooldown (min)" type="number" value={config.cooldownMinutes.toString()} onChange={(e) => updateExisting(config.id!, { cooldownMinutes: parseInt(e.target.value, 10) || 0 })} />
                  <Input label="Max/day" type="number" value={config.maxDailySessions?.toString() ?? ''} onChange={(e) => updateExisting(config.id!, { maxDailySessions: e.target.value === '' ? null : parseInt(e.target.value, 10) })} />
                </div>
                <div className="flex items-center gap-3">
                  <label className="flex items-center gap-2 text-sm text-paper">
                    <input type="checkbox" checked={config.isActive} onChange={(e) => updateExisting(config.id!, { isActive: e.target.checked })} />
                    Active
                  </label>
                  <Button variant="secondary" size="sm" isLoading={savingKey === config.id} onClick={() => handleSave(config)}>Save</Button>
                </div>
              </CardContent>
            </Card>
          ))}
          {configs.length === 0 && <p className="text-sm text-mist">No mining tiers yet.</p>}
        </div>
      )}
    </fieldset>
  );
}
