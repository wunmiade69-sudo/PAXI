import { useEffect, useState } from 'react';
import { Card, CardContent, Button, Input, Select, Badge } from '@/shared/components/ui';
import { useAdminStore } from '@stores/adminStore';
import {
  listBoosters,
  saveBoosters,
  type AdminBooster,
  type BoosterEffectType,
} from '../../services/boosterAdminService';

const EFFECT_OPTIONS: { value: BoosterEffectType; label: string }[] = [
  { value: 'mining_rate', label: '⛏️ Mining Rate (multiplier)' },
  { value: 'xp_rate', label: '⚡ XP Rate (multiplier)' },
  { value: 'spin_luck', label: '🍀 Spin Luck (better odds)' },
  { value: 'lucky_draw_ticket', label: '🎟️ Grants Lucky Draw Tickets' },
  { value: 'reward_rate', label: '🎁 General Reward Rate (multiplier)' },
];

const CURRENCY_OPTIONS = [
  { value: 'points', label: 'Points' },
  { value: 'tokens', label: 'PAXI Tokens' },
  { value: 'usdt', label: 'USDT (real money)' },
];

function blankBooster(): AdminBooster {
  return {
    id: null,
    code: '',
    name: '',
    description: '',
    imageUrl: '',
    effectType: 'mining_rate',
    effectValue: 1.5,
    durationMinutes: 60,
    priceAmount: 1,
    priceCurrency: 'usdt',
    isActive: true,
    isFeatured: false,
    promoStartsAt: null,
    promoEndsAt: null,
    sortOrder: 0,
  };
}

export default function BoostersSection() {
  const sessionToken = useAdminStore((s) => s.sessionToken);
  const canEdit = useAdminStore((s) => s.hasPermission('marketplace', 'edit'));
  const [boosters, setBoosters] = useState<AdminBooster[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<AdminBooster>(blankBooster());

  const load = async () => {
    if (!sessionToken) return;
    setIsLoading(true);
    try {
      setBoosters(await listBoosters(sessionToken));
    } catch (err: any) {
      setError(err.message || 'Failed to load boosters');
    }
    setIsLoading(false);
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionToken]);

  const updateExisting = (id: string, patch: Partial<AdminBooster>) => {
    setBoosters((prev) => prev.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  };

  const saveOne = async (booster: AdminBooster) => {
    if (!sessionToken || !canEdit) return;
    if (!booster.code.trim() || !booster.name.trim()) {
      setError('Code and name are required.');
      return;
    }
    setSavingId(booster.id ?? 'draft');
    setError(null);
    try {
      await saveBoosters(sessionToken, [booster]);
      await load();
      if (!booster.id) setDraft(blankBooster());
    } catch (err: any) {
      setError(err.message || 'Failed to save booster');
    }
    setSavingId(null);
  };

  return (
    <fieldset disabled={!canEdit} className="min-w-0 space-y-6">
      {!canEdit && <p className="text-sm text-mist">Read-only: marketplace.edit permission is required to save changes.</p>}
      <div>
        <h3 className="text-lg font-semibold text-white">🚀 Boosters</h3>
        <p className="text-sm text-mist">
          Boosters temporarily boost mining rate, XP rate, spin odds, or grant bonus Lucky Draw
          tickets. Set a price and picture below — toggle <strong>Featured</strong> to make one
          pop up as a promo banner on the Home tab (optionally scoped to a start/end window for
          limited-time events).
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-red-700 bg-red-950/40 p-3 text-sm text-red-300">{error}</div>
      )}

      {/* Create new booster */}
      <Card variant="default" padding="md">
        <CardContent className="space-y-3">
          <h4 className="font-medium text-paper">➕ New Booster</h4>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input label="Code (unique)" placeholder="mining_booster_60" value={draft.code} onChange={(e) => setDraft((d) => ({ ...d, code: e.target.value }))} />
            <Input label="Name" placeholder="Mining Surge" value={draft.name} onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))} />
          </div>
          <Input label="Description" placeholder="+50% mining rewards for 1 hour" value={draft.description} onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))} />
          <Input label="Image URL" placeholder="https://…" value={draft.imageUrl} onChange={(e) => setDraft((d) => ({ ...d, imageUrl: e.target.value }))} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select label="Effect" options={EFFECT_OPTIONS} value={draft.effectType} onChange={(e) => setDraft((d) => ({ ...d, effectType: e.target.value as BoosterEffectType }))} />
            <Input
              label={draft.effectType === 'lucky_draw_ticket' ? 'Tickets granted' : 'Multiplier (e.g. 1.5 = +50%)'}
              type="number"
              step="0.1"
              value={draft.effectValue.toString()}
              onChange={(e) => setDraft((d) => ({ ...d, effectValue: parseFloat(e.target.value) || 0 }))}
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Input
              label="Duration (minutes, blank = instant)"
              type="number"
              value={draft.durationMinutes?.toString() ?? ''}
              onChange={(e) => setDraft((d) => ({ ...d, durationMinutes: e.target.value === '' ? null : parseInt(e.target.value, 10) }))}
            />
            <Input label="Price" type="number" step="0.01" value={draft.priceAmount.toString()} onChange={(e) => setDraft((d) => ({ ...d, priceAmount: parseFloat(e.target.value) || 0 }))} />
            <Select label="Currency" options={CURRENCY_OPTIONS} value={draft.priceCurrency} onChange={(e) => setDraft((d) => ({ ...d, priceCurrency: e.target.value as any }))} />
          </div>
          <label className="flex items-center gap-2 text-sm text-paper">
            <input type="checkbox" checked={draft.isFeatured} onChange={(e) => setDraft((d) => ({ ...d, isFeatured: e.target.checked }))} />
            Feature on Home tab promo banner
          </label>
          {draft.isFeatured && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Input label="Promo starts (optional)" type="datetime-local" value={draft.promoStartsAt ?? ''} onChange={(e) => setDraft((d) => ({ ...d, promoStartsAt: e.target.value || null }))} />
              <Input label="Promo ends (optional)" type="datetime-local" value={draft.promoEndsAt ?? ''} onChange={(e) => setDraft((d) => ({ ...d, promoEndsAt: e.target.value || null }))} />
            </div>
          )}
          <Button variant="primary" fullWidth isLoading={savingId === 'draft'} onClick={() => saveOne(draft)}>
            💾 Create Booster
          </Button>
        </CardContent>
      </Card>

      {/* Existing boosters */}
      {isLoading ? (
        <p className="text-sm text-mist">Loading boosters…</p>
      ) : (
        <div className="space-y-3">
          {boosters.map((b) => (
            <Card key={b.id} variant="default" padding="md">
              <CardContent className="space-y-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-slate-800">
                    {b.imageUrl ? <img src={b.imageUrl} alt={b.name} className="h-full w-full object-cover" /> : <span>🚀</span>}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-paper">{b.name}</p>
                    <p className="text-[11px] uppercase text-mist">{b.code}</p>
                  </div>
                  {b.isFeatured && <Badge variant="vip" size="sm">🔥 Featured</Badge>}
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <Input label="Price" type="number" step="0.01" value={b.priceAmount.toString()} onChange={(e) => updateExisting(b.id!, { priceAmount: parseFloat(e.target.value) || 0 })} />
                  <Select label="Currency" options={CURRENCY_OPTIONS} value={b.priceCurrency} onChange={(e) => updateExisting(b.id!, { priceCurrency: e.target.value as any })} />
                  <Input label="Image URL" value={b.imageUrl} onChange={(e) => updateExisting(b.id!, { imageUrl: e.target.value })} />
                </div>

                <div className="flex flex-wrap items-center gap-4">
                  <label className="flex items-center gap-2 text-sm text-paper">
                    <input type="checkbox" checked={b.isActive} onChange={(e) => updateExisting(b.id!, { isActive: e.target.checked })} />
                    Active (purchasable)
                  </label>
                  <label className="flex items-center gap-2 text-sm text-paper">
                    <input type="checkbox" checked={b.isFeatured} onChange={(e) => updateExisting(b.id!, { isFeatured: e.target.checked })} />
                    Featured on Home
                  </label>
                  <Button variant="secondary" size="sm" isLoading={savingId === b.id} onClick={() => saveOne(b)}>
                    Save Changes
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </fieldset>
  );
}
