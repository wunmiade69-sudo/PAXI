import { useState, useEffect } from 'react';
import { Card, CardContent, Button, Input, Badge, Select, Tabs } from '@/shared/components/ui';
import { GlobalSettingsService } from '../../services/globalSettingsService';
import { callAdminFunction } from '../../services/adminFunctionClient';
import { useAdminStore } from '@stores/adminStore';
import { listVipTiers, saveVipTiers, type AdminVipTier } from '../../services/vipPricingAdminService';
import {
  listMarketplacePricing,
  saveMarketplacePricing,
  type AdminMarketplaceItem,
  type MarketplaceCurrency,
} from '../../services/marketplacePricingAdminService';

interface ConversionConfig {
  id: string;
  ratePointsPerPaxi: number;
  minPointsPerConversion: number;
  isUnlocked: boolean;
}

async function fetchConversionConfig(sessionToken: string): Promise<ConversionConfig | null> {
  const data = await callAdminFunction<{ config: { id: string; rate_points_per_paxi: string; min_points_per_conversion: string; is_unlocked: boolean } | null }>('admin-points-conversion', { sessionToken, mode: 'get' });
  if (!data.config) return null;
  return {
    id: data.config.id,
    ratePointsPerPaxi: parseFloat(data.config.rate_points_per_paxi),
    minPointsPerConversion: parseFloat(data.config.min_points_per_conversion),
    isUnlocked: data.config.is_unlocked,
  };
}

async function saveConversionConfig(
  sessionToken: string,
  ratePointsPerPaxi: number,
  minPointsPerConversion: number,
): Promise<void> {
  await callAdminFunction('admin-points-conversion', {
    sessionToken,
    mode: 'update',
    ratePointsPerPaxi,
    minPointsPerConversion,
  });
}

function PointsConversionEditor() {
  const sessionToken = useAdminStore((s) => s.sessionToken);
  const canEdit = useAdminStore((s) => s.hasPermission('settings', 'edit'));
  const [rate, setRate] = useState('');
  const [minAmount, setMinAmount] = useState('');
  const [isUnlocked, setIsUnlocked] = useState<boolean | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    setLoadFailed(false);
    setSavedAt(null);
    setError(null);
    if (!sessionToken) { setIsLoading(false); setLoadFailed(true); return; }
    fetchConversionConfig(sessionToken)
      .then((cfg) => {
        if (!active) return;
        setRate(''); setMinAmount(''); setIsUnlocked(null);
        if (cfg) {
          setRate(cfg.ratePointsPerPaxi.toString());
          setMinAmount(cfg.minPointsPerConversion.toString());
          setIsUnlocked(cfg.isUnlocked);
        }
      })
      .catch((err: unknown) => { if (active) { setLoadFailed(true); setError(err instanceof Error ? err.message : 'Failed to load conversion configuration'); } })
      .finally(() => { if (active) setIsLoading(false); });
    return () => { active = false; };
  }, [sessionToken]);

  const handleSave = async () => {
    if (!sessionToken || !canEdit || isLoading || loadFailed || isSaving) return;
    setIsSaving(true);
    setSavedAt(null);
    setError(null);
    try {
      await saveConversionConfig(sessionToken, parseFloat(rate) || 0, parseFloat(minAmount) || 0);
      setSavedAt(new Date().toLocaleTimeString());
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save');
    }
    setIsSaving(false);
  };

  if (isLoading) {
    return (
      <Card variant="default" padding="md">
        <CardContent><p className="text-sm text-mist">Loading…</p></CardContent>
      </Card>
    );
  }

  return (
    <fieldset disabled={!canEdit || loadFailed || isSaving} className="min-w-0 space-y-4">
      {!canEdit && <p className="text-sm text-mist">Read-only: settings.edit permission is required to save changes.</p>}
      <Card variant="default" padding="md">
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <h4 className="font-medium text-paper">🔁 Points → PAXI Conversion Rate</h4>
            <div className="flex items-center gap-2">
              <Badge variant={isUnlocked ? 'success' : 'warning'} size="sm">
                {isUnlocked === null ? 'Not configured' : isUnlocked ? '🔓 Unlocked' : '🔒 Locked'}
              </Badge>
              {savedAt && <Badge variant="success" size="sm">Saved {savedAt}</Badge>}
            </div>
          </div>
          <p className="text-xs text-mist">
            Controls the Wallet → Swap tab in the mini app. Users convert their Points balance
            into real PAXI tokens at this rate — but the swap itself stays{' '}
            <strong>locked until you finalize Season 0's airdrop</strong> (see the 🪂 Airdrop tab).
            This form only sets the rate ahead of time; it doesn't unlock anything.
          </p>
          {error && <p className="text-xs text-red-400">{error}</p>}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input label="Points per 1 PAXI" type="number" value={rate} onChange={(e) => setRate(e.target.value)} />
            <Input label="Minimum points per conversion" type="number" value={minAmount} onChange={(e) => setMinAmount(e.target.value)} />
          </div>
        </CardContent>
      </Card>
      <Button variant="primary" size="lg" fullWidth isLoading={isSaving} onClick={handleSave}>
        💾 Save Conversion Rate
      </Button>
    </fieldset>
  );
}

const VIP_TIER_ICONS: Record<string, string> = {
  bronze: '🥉',
  silver: '🥈',
  gold: '🥇',
  platinum: '💠',
  diamond: '💎',
};

function VipTierEditor() {
  const sessionToken = useAdminStore((s) => s.sessionToken);
  const canEdit = useAdminStore((s) => s.hasPermission('settings', 'edit'));
  const [tiers, setTiers] = useState<AdminVipTier[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setTiers([]); setIsLoading(true); setLoadFailed(false); setSavedAt(null); setError(null);
    if (!sessionToken) { setIsLoading(false); setLoadFailed(true); return; }
    (async () => {
      try {
        const existing = await listVipTiers(sessionToken);
        if (active) setTiers(existing);
      } catch (err: unknown) {
        if (active) { setLoadFailed(true); setError(err instanceof Error ? err.message : 'Failed to load VIP tiers'); }
      }
      if (active) setIsLoading(false);
    })();
    return () => { active = false; };
  }, [sessionToken]);

  const updateTier = (code: string, patch: Partial<AdminVipTier>) => {
    setTiers((prev) => prev.map((t) => (t.code === code ? { ...t, ...patch } : t)));
  };

  const handleSave = async () => {
    if (!sessionToken || !canEdit || isLoading || loadFailed || tiers.length === 0 || isSaving) return;
    setIsSaving(true);
    setSavedAt(null);
    setError(null);
    try {
      const saved = await saveVipTiers(
        sessionToken,
        tiers.map((tier) => ({ ...tier, durationDays: 30 })),
      );
      setTiers(saved);
      setSavedAt(new Date().toLocaleTimeString());
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save VIP tiers');
    }
    setIsSaving(false);
  };

  if (isLoading) {
    return (
      <Card variant="default" padding="md">
        <CardContent>
          <p className="text-sm text-mist">Loading VIP tiers…</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <fieldset disabled={!canEdit || loadFailed || tiers.length === 0 || isSaving} className="min-w-0 space-y-4">
      {!canEdit && <p className="text-sm text-mist">Read-only: settings.edit permission is required to save changes.</p>}
      <Card variant="default" padding="md">
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <h4 className="font-medium text-paper">👑 VIP Tiers — Real Money Prices (USDT)</h4>
            {savedAt && <Badge variant="success" size="sm">Saved {savedAt}</Badge>}
          </div>
          <p className="text-xs text-mist">
            These write directly to the live <code>vip_tiers</code> table used by the in-app
            purchase flow — changes take effect immediately for new purchases. Each VIP
            membership is a fixed 30-day term; only pricing, reward multipliers, and availability
            can be changed here.
          </p>
          {error && (
            <p className="rounded-lg border border-red-700 bg-red-950/40 p-2 text-xs text-red-300">{error}</p>
          )}
          {!loadFailed && tiers.length === 0 && <p className="text-sm text-mist">No persisted VIP tiers found. No template pricing has been loaded or saved.</p>}

          <div className="space-y-3">
            {tiers.map((tier) => (
              <div
                key={tier.code}
                className="grid grid-cols-1 gap-2 rounded-lg border border-slate-700/60 bg-slate-900/40 p-3 sm:grid-cols-12 sm:items-end sm:gap-3"
              >
                <div className="sm:col-span-3 flex items-center gap-2">
                  <span className="text-xl leading-none">{VIP_TIER_ICONS[tier.code] ?? '⭐'}</span>
                  <div>
                    <p className="text-sm font-medium text-paper">{tier.name}</p>
                    <p className="text-[11px] uppercase tracking-wide text-mist">{tier.code}</p>
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <Input
                    label="Price (USDT)"
                    type="number"
                    min="0"
                    step="0.01"
                    value={(tier.priceUsdt ?? 0).toString()}
                    onChange={(e) => updateTier(tier.code, { priceUsdt: parseFloat(e.target.value) || 0 })}
                  />
                </div>
                <div className="sm:col-span-2">
                  <Input
                    label="Membership term"
                    value="30 days"
                    readOnly
                    aria-label={`${tier.name} membership term: 30 days`}
                  />
                </div>
                <div className="sm:col-span-2">
                  <Input
                    label="Mining x"
                    type="number"
                    min="1"
                    step="0.1"
                    value={(tier.miningMultiplier ?? 1).toString()}
                    onChange={(e) => updateTier(tier.code, { miningMultiplier: parseFloat(e.target.value) || 1 })}
                  />
                </div>
                <div className="sm:col-span-2">
                  <Input
                    label="XP x"
                    type="number"
                    min="1"
                    step="0.1"
                    value={(tier.xpMultiplier ?? 1).toString()}
                    onChange={(e) => updateTier(tier.code, { xpMultiplier: parseFloat(e.target.value) || 1 })}
                  />
                </div>
                <div className="sm:col-span-1 flex items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => updateTier(tier.code, { isActive: !tier.isActive })}
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                      tier.isActive ? 'bg-green-500' : 'bg-slate-600'
                    }`}
                    aria-label={`Toggle ${tier.name}`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                        tier.isActive ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Button variant="primary" size="lg" fullWidth isLoading={isSaving} onClick={handleSave}>
        💾 Save VIP Tiers
      </Button>
    </fieldset>
  );
}

const CATEGORY_LABELS: Record<string, string> = {
  ticket: '🎡 Spin Tickets',
  key: '🗝️ Mystery Box Keys',
  mystery_box: '📦 Mystery Boxes',
  cosmetic: '🎨 Cosmetics',
  badge: '🏅 Badges',
  material: '🧱 Materials',
  other: '💠 Other Items',
};

const MARKETPLACE_CURRENCY_OPTIONS = [
  { value: 'points', label: 'Points (soft currency)' },
  { value: 'tokens', label: 'PAXI Tokens' },
  { value: 'usdt', label: 'USDT (real money)' },
];

function MarketplacePricingEditor() {
  const sessionToken = useAdminStore((s) => s.sessionToken);
  const canEdit = useAdminStore((s) => s.hasPermission('marketplace', 'edit'));
  const [items, setItems] = useState<AdminMarketplaceItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  const load = async () => {
    if (!sessionToken) return;
    setIsLoading(true);
    setLoadFailed(false);
    setError(null);
    try {
      const data = await listMarketplacePricing(sessionToken);
      setItems(data);
    } catch (err: unknown) {
      setLoadFailed(true);
      setError(err instanceof Error ? err.message : 'Failed to load marketplace pricing');
    }
    setIsLoading(false);
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionToken]);

  const updateItem = (marketplaceItemId: string, patch: Partial<AdminMarketplaceItem>) => {
    setItems((prev) => prev.map((i) => (i.marketplaceItemId === marketplaceItemId ? { ...i, ...patch } : i)));
  };

  const handleSave = async () => {
    if (!sessionToken || !canEdit || isLoading || loadFailed || items.length === 0 || isSaving) return;
    setIsSaving(true);
    setSavedAt(null);
    setError(null);
    try {
      const saved = await saveMarketplacePricing(sessionToken, items);
      setItems(saved);
      setSavedAt(new Date().toLocaleTimeString());
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save marketplace pricing');
    }
    setIsSaving(false);
  };

  if (isLoading) {
    return (
      <Card variant="default" padding="md">
        <CardContent>
          <p className="text-sm text-mist">Loading marketplace pricing…</p>
        </CardContent>
      </Card>
    );
  }

  const grouped = items.reduce<Record<string, AdminMarketplaceItem[]>>((acc, item) => {
    (acc[item.category] ??= []).push(item);
    return acc;
  }, {});

  return (
    <fieldset disabled={!canEdit || loadFailed || isSaving} className="min-w-0 space-y-4">
      {!canEdit && <p className="text-sm text-mist">Read-only: marketplace.edit permission is required to save changes.</p>}
      <p className="text-xs text-mist">
        This is the price catalog spin tickets, mystery box keys, mystery boxes, and cosmetics
        actually pull from at purchase time (<code>marketplace_items</code>) — no separate
        "preview" step needed. Items only appear here once they exist in the catalog; adding brand
        new items still needs a developer.
      </p>
      {error && (
        <p className="rounded-lg border border-red-700 bg-red-950/40 p-2 text-xs text-red-300">{error}</p>
      )}
      {savedAt && !error && <Badge variant="success" size="sm">Saved {savedAt}</Badge>}
      {items.length === 0 && !error && (
        <p className="rounded-lg border border-dashed border-slate-700 p-4 text-center text-sm text-mist">
          No marketplace items found yet.
        </p>
      )}

      {Object.entries(grouped).map(([category, categoryItems]) => (
        <Card key={category} variant="default" padding="md">
          <CardContent className="space-y-3">
            <h4 className="font-medium text-paper">{CATEGORY_LABELS[category] ?? category}</h4>
            {categoryItems.map((item) => (
              <div
                key={item.marketplaceItemId}
                className="grid grid-cols-1 gap-2 rounded-lg border border-slate-700/60 bg-slate-900/40 p-3 sm:grid-cols-12 sm:items-end sm:gap-3"
              >
                <div className="sm:col-span-3">
                  <p className="text-sm font-medium text-paper">{item.name}</p>
                  <p className="text-[11px] uppercase tracking-wide text-mist">
                    {item.code}{item.rarity ? ` · ${item.rarity}` : ''}
                  </p>
                </div>
                <div className="sm:col-span-2">
                  <Input
                    label="Price"
                    type="number"
                    min="0"
                    step="0.01"
                    value={item.priceAmount.toString()}
                    onChange={(e) =>
                      updateItem(item.marketplaceItemId, { priceAmount: parseFloat(e.target.value) || 0 })
                    }
                  />
                </div>
                <div className="sm:col-span-3">
                  <Select
                    label="Currency"
                    options={MARKETPLACE_CURRENCY_OPTIONS}
                    value={item.priceCurrency}
                    onChange={(e) =>
                      updateItem(item.marketplaceItemId, {
                        priceCurrency: e.target.value as MarketplaceCurrency,
                      })
                    }
                  />
                </div>
                <div className="sm:col-span-2">
                  <Input
                    label="Stock (blank=∞)"
                    type="number"
                    min="0"
                    step="1"
                    value={item.stockQuantity?.toString() ?? ''}
                    onChange={(e) =>
                      updateItem(item.marketplaceItemId, {
                        stockQuantity: e.target.value === '' ? null : parseInt(e.target.value, 10),
                      })
                    }
                  />
                </div>
                <div className="sm:col-span-1 flex items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => updateItem(item.marketplaceItemId, { isActive: !item.isActive })}
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                      item.isActive ? 'bg-green-500' : 'bg-slate-600'
                    }`}
                    aria-label={`Toggle ${item.name}`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                        item.isActive ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      ))}

      <Button variant="primary" size="lg" fullWidth isLoading={isSaving} onClick={handleSave}>
        💾 Save Marketplace Prices
      </Button>
    </fieldset>
  );
}

type Currency = 'USDT' | 'TON' | 'STARS';

const CURRENCY_OPTIONS = [
  { value: 'USDT', label: 'USDT' },
  { value: 'TON', label: 'TON' },
  { value: 'STARS', label: 'Telegram Stars ⭐' },
];

interface PriceRow {
  key: string;
  label: string;
  icon: string;
  price: number;
  currency: Currency;
  enabled: boolean;
}

const DEFAULT_LUCKY_DRAW_PRICES: PriceRow[] = [
  { key: 'daily_ticket', label: 'Daily Draw Ticket', icon: '🎟️', price: 0.5, currency: 'USDT', enabled: true },
  { key: 'weekly_ticket', label: 'Weekly Draw Ticket', icon: '🎫', price: 1.5, currency: 'USDT', enabled: true },
  { key: 'monthly_ticket', label: 'Monthly Draw Ticket', icon: '🏅', price: 3, currency: 'USDT', enabled: true },
  { key: 'seasonal_ticket', label: 'Seasonal Draw Ticket', icon: '🌟', price: 5, currency: 'USDT', enabled: true },
  { key: 'special_event_ticket', label: 'Special Event Ticket', icon: '🎆', price: 4, currency: 'USDT', enabled: true },
];

const SECTIONS: { settingKey: string; title: string; defaults: PriceRow[] }[] = [
  { settingKey: 'pricing_lucky_draw', title: 'Lucky Draw', defaults: DEFAULT_LUCKY_DRAW_PRICES },
];

function PriceEditor({
  settingKey,
  title,
  defaults,
}: {
  settingKey: string;
  title: string;
  defaults: PriceRow[];
}) {
  const [rows, setRows] = useState<PriceRow[]>(defaults);
  const [isSaving, setIsSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [customLabel, setCustomLabel] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const canEdit = useAdminStore((s) => s.hasPermission('settings', 'edit'));

  useEffect(() => {
    let isMounted = true;
    (async () => {
      const setting = await GlobalSettingsService.getSetting(settingKey);
      if (isMounted) {
        const loadError = GlobalSettingsService.getLastError();
        setError(loadError || null);
        setLoadFailed(Boolean(loadError));
      }
      if (isMounted && setting?.value?.items) {
        setRows(setting.value.items as PriceRow[]);
      }
      if (isMounted) setIsLoading(false);
    })();
    return () => {
      isMounted = false;
    };
  }, [settingKey]);

  const updateRow = (key: string, patch: Partial<PriceRow>) => {
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  };

  const removeRow = (key: string) => {
    setRows((prev) => prev.filter((r) => r.key !== key));
  };

  const addRow = () => {
    if (!customLabel.trim()) return;
    const key = customLabel.trim().toLowerCase().replace(/\s+/g, '_');
    setRows((prev) => [
      ...prev,
      { key, label: customLabel.trim(), icon: '💰', price: 0, currency: 'USDT', enabled: true },
    ]);
    setCustomLabel('');
  };

  const handleSave = async () => {
    if (!canEdit || loadFailed) return;
    setIsSaving(true);
    setSavedAt(null);
    setError(null);
    try {
      const saved = await GlobalSettingsService.updateSetting(
        settingKey,
        { items: rows },
        `Real-money pricing for ${title}`
      );
      if (!saved) throw new Error(GlobalSettingsService.getLastError() || 'Pricing draft was not saved.');
      setSavedAt(new Date().toLocaleTimeString());
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Pricing draft was not saved.');
    }
    setIsSaving(false);
  };

  if (isLoading) {
    return (
      <Card variant="default" padding="md">
        <CardContent>
          <p className="text-sm text-mist">Loading {title.toLowerCase()} pricing…</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <fieldset disabled={!canEdit || loadFailed || isSaving} className="min-w-0 space-y-4">
      {!canEdit && <p className="text-sm text-mist">Read-only: settings.edit permission is required to save changes.</p>}
      <Card variant="default" padding="md">
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <h4 className="font-medium text-paper">💵 {title} — Real Money Prices</h4>
            {savedAt && (
              <Badge variant="success" size="sm">
                Saved {savedAt}
              </Badge>
            )}
          </div>
          {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
          <p className="text-xs text-amber-400">
            ⚠️ Preview only for now — these values aren't yet read by the {title.toLowerCase()}
            purchase flow. Use this to plan pricing; ask your dev to wire it to the real config
            table before launch (see VIP tab for the pattern already fully wired).
          </p>

          <div className="space-y-3">
            {rows.map((row) => (
              <div
                key={row.key}
                className="grid grid-cols-1 gap-2 rounded-lg border border-slate-700/60 bg-slate-900/40 p-3 sm:grid-cols-12 sm:items-end sm:gap-3"
              >
                <div className="sm:col-span-4 flex items-center gap-2">
                  <span className="text-xl leading-none">{row.icon}</span>
                  <div className="w-full">
                    <p className="text-sm font-medium text-paper">{row.label}</p>
                    <p className="text-[11px] uppercase tracking-wide text-mist">{row.key}</p>
                  </div>
                </div>

                <div className="sm:col-span-3">
                  <Input
                    label="Price"
                    type="number"
                    min="0"
                    step="0.01"
                    value={row.price.toString()}
                    onChange={(e) => updateRow(row.key, { price: parseFloat(e.target.value) || 0 })}
                  />
                </div>

                <div className="sm:col-span-3">
                  <Select
                    label="Currency"
                    options={CURRENCY_OPTIONS}
                    value={row.currency}
                    onChange={(e) => updateRow(row.key, { currency: e.target.value as Currency })}
                  />
                </div>

                <div className="sm:col-span-1 flex items-center gap-2 sm:justify-center">
                  <button
                    type="button"
                    onClick={() => updateRow(row.key, { enabled: !row.enabled })}
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                      row.enabled ? 'bg-green-500' : 'bg-slate-600'
                    }`}
                    aria-label={`Toggle ${row.label}`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                        row.enabled ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                <div className="sm:col-span-1 flex sm:justify-end">
                  <button
                    type="button"
                    onClick={() => removeRow(row.key)}
                    className="rounded-lg px-2 py-1 text-xs text-red-400 hover:bg-red-500/10"
                    aria-label={`Remove ${row.label}`}
                  >
                    🗑️
                  </button>
                </div>
              </div>
            ))}

            {rows.length === 0 && (
              <p className="rounded-lg border border-dashed border-slate-700 p-4 text-center text-sm text-mist">
                No priced items yet. Add one below.
              </p>
            )}
          </div>

          <div className="flex flex-col gap-2 border-t border-slate-700/60 pt-4 sm:flex-row sm:items-end">
            <div className="flex-1">
              <Input
                label="➕ Add custom priced item"
                placeholder="e.g. Legendary Frame"
                value={customLabel}
                onChange={(e) => setCustomLabel(e.target.value)}
              />
            </div>
            <Button variant="secondary" onClick={addRow} disabled={!customLabel.trim()}>
              Add Item
            </Button>
          </div>
        </CardContent>
      </Card>

      <Button variant="primary" size="lg" fullWidth disabled={!canEdit || loadFailed} isLoading={isSaving} onClick={handleSave}>
        💾 Save {title} Prices
      </Button>
    </fieldset>
  );
}

export default function PricingSection() {
  const tabs = [
    { id: 'vip', label: 'VIP Tiers', icon: <span>👑</span>, content: <VipTierEditor /> },
    { id: 'marketplace', label: 'Marketplace', icon: <span>🛒</span>, content: <MarketplacePricingEditor /> },
    { id: 'conversion', label: 'Points → PAXI', icon: <span>🔁</span>, content: <PointsConversionEditor /> },
    ...SECTIONS.map((s) => ({
      id: s.settingKey,
      label: s.title,
      icon: <span>{s.defaults[0]?.icon ?? '💰'}</span>,
      content: <PriceEditor settingKey={s.settingKey} title={s.title} defaults={s.defaults} />,
    })),
  ];

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-semibold text-white">💵 Pricing Management</h3>
        <p className="text-sm text-mist">
          <strong>VIP Tiers</strong> and <strong>Marketplace</strong> (spin tickets, mystery box
          keys/boxes, cosmetics) write straight to the tables the app actually charges from.
          Boosters now have their own full admin section (with pictures) — see{' '}
          <strong>🚀 Boosters</strong> in the sidebar. <strong>Lucky Draw</strong> event pricing
          lives in its own section too — this "Lucky Draw" tab here is planning-only.
        </p>
      </div>

      <Tabs tabs={tabs} variant="pills" />
    </div>
  );
}
