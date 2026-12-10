import { useEffect, useState } from 'react';
import { Card, CardContent, Button, Input, Select, Badge } from '@/shared/components/ui';
import { useAdminStore } from '@stores/adminStore';
import {
  listSecretCodeCatalog,
  createSecretCode,
  setSecretCodeActive,
  type AdminSecretCode,
  type AdminRewardItem,
} from '../../services/secretCodesAdminService';

const CURRENCY_OPTIONS = [
  { value: 'points', label: 'Points' },
  { value: 'tokens', label: 'PAXI Tokens' },
  { value: 'usdt', label: 'USDT' },
];

export default function SecretCodesSection() {
  const sessionToken = useAdminStore((s) => s.sessionToken);
  const canEdit = useAdminStore((s) => s.hasPermission('settings', 'edit'));
  const [codes, setCodes] = useState<AdminSecretCode[]>([]);
  const [items, setItems] = useState<AdminRewardItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [code, setCode] = useState('');
  const [rewardType, setRewardType] = useState<'currency' | 'item'>('currency');
  const [currency, setCurrency] = useState('points');
  const [amount, setAmount] = useState('100');
  const [itemId, setItemId] = useState('');
  const [itemQuantity, setItemQuantity] = useState('1');
  const [maxClaims, setMaxClaims] = useState('200');
  const [expiresAt, setExpiresAt] = useState('');
  const [isCreating, setIsCreating] = useState(false);

  const load = async () => {
    if (!sessionToken) return;
    setIsLoading(true);
    try {
      const catalog = await listSecretCodeCatalog(sessionToken);
      setCodes(catalog.codes);
      setItems(catalog.items);
      if (!itemId && catalog.items[0]) setItemId(catalog.items[0].id);
    } catch (err: any) {
      setError(err.message || 'Failed to load secret codes');
    }
    setIsLoading(false);
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionToken]);

  const handleCreate = async () => {
    if (!canEdit) return;
    if (!sessionToken || !code.trim()) {
      setError('Code is required.');
      return;
    }
    setIsCreating(true);
    setError(null);
    try {
      await createSecretCode(sessionToken, {
        code: code.trim(),
        rewardType,
        ...(rewardType === 'currency'
          ? { currency, amount: parseFloat(amount) || 0 }
          : { itemId, itemQuantity: parseFloat(itemQuantity) || 0 }),
        maxClaims: maxClaims === '' ? null : parseInt(maxClaims, 10),
        expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null,
      });
      setCode('');
      setAmount('100');
      setItemQuantity('1');
      await load();
    } catch (err: any) {
      setError(err.message || 'Failed to create code');
    }
    setIsCreating(false);
  };

  const handleToggle = async (c: AdminSecretCode) => {
    if (!sessionToken || !canEdit) return;
    setBusyId(c.id);
    setError(null);
    try {
      await setSecretCodeActive(sessionToken, c.id, !c.isActive);
      await load();
    } catch (err: any) {
      setError(err.message || 'Failed to update code');
    }
    setBusyId(null);
  };

  return (
    <fieldset disabled={!canEdit} className="min-w-0 space-y-6">
      {!canEdit && <p className="text-sm text-mist">Read-only: settings.edit permission is required to save changes.</p>}
      <div>
        <h3 className="text-lg font-semibold text-white">🔐 Secret Codes</h3>
        <p className="text-sm text-mist">
          Create a code, post it in Telegram/X, users redeem it once each from the Home tab.
          Payout comes out of the Secret Codes reward pool. This form covers currency rewards
          (Points/Tokens/USDT) or grant one of the active items from the shared inventory catalog.
        </p>
      </div>

      {error && <div className="rounded-lg border border-red-700 bg-red-950/40 p-3 text-sm text-red-300">{error}</div>}

      <Card variant="default" padding="md">
        <CardContent className="space-y-3">
          <h4 className="font-medium text-paper">➕ New Code</h4>
          <Input label="Code" placeholder="PAXI100" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} />
          <Select
            label="Reward type"
            options={[{ value: 'currency', label: 'Currency' }, { value: 'item', label: 'Inventory item' }]}
            value={rewardType}
            onChange={(e) => setRewardType(e.target.value as 'currency' | 'item')}
          />
          {rewardType === 'currency' ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Input label="Amount" type="number" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} />
              <Select label="Currency" options={CURRENCY_OPTIONS} value={currency} onChange={(e) => setCurrency(e.target.value)} />
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Select
                label="Item"
                options={items.map((item) => ({ value: item.id, label: `${item.name} · ${item.code}` }))}
                value={itemId}
                onChange={(e) => setItemId(e.target.value)}
              />
              <Input label="Quantity" type="number" min="0" step="0.01" value={itemQuantity} onChange={(e) => setItemQuantity(e.target.value)} />
            </div>
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input label="Max claims (blank = unlimited)" type="number" value={maxClaims} onChange={(e) => setMaxClaims(e.target.value)} />
            <Input label="Expires (optional)" type="datetime-local" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} />
          </div>
          <Button variant="primary" fullWidth isLoading={isCreating} onClick={handleCreate}>Create Code</Button>
        </CardContent>
      </Card>

      {isLoading ? (
        <p className="text-sm text-mist">Loading…</p>
      ) : (
        <div className="space-y-2">
          {codes.map((c) => (
            <Card key={c.id} variant="default" padding="md">
              <CardContent className="flex items-center justify-between gap-2">
                <div>
                  <p className="font-mono font-bold text-paper">{c.code}</p>
                  <p className="text-xs text-mist">
                    {c.rewardType === 'item'
                      ? `${c.itemName || c.itemCode || 'Inventory item'} × ${c.itemQuantity}`
                      : c.rewardType === 'currency'
                        ? `${c.amount} ${c.currency}`
                        : c.label}
                    {' · '}{c.claimsCount}/{c.maxClaims ?? '∞'} claimed
                    {c.expiresAt && ` · expires ${new Date(c.expiresAt).toLocaleDateString()}`}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={c.isActive ? 'success' : 'default'} size="sm">{c.isActive ? 'Active' : 'Disabled'}</Badge>
                  <Button variant="secondary" size="sm" isLoading={busyId === c.id} onClick={() => handleToggle(c)}>
                    {c.isActive ? 'Disable' : 'Enable'}
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
          {codes.length === 0 && <p className="text-sm text-mist">No secret codes yet.</p>}
        </div>
      )}
    </fieldset>
  );
}
