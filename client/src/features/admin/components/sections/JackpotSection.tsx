import { useEffect, useState } from 'react';
import { Card, CardContent, Button, Input, Select, Badge } from '@/shared/components/ui';
import { useAdminStore } from '@stores/adminStore';
import {
  listJackpotPools,
  listJackpotWinners,
  createJackpotPool,
  lockJackpotPool,
  drawJackpotWinner,
  type AdminJackpotPool,
  type AdminJackpotWinner,
} from '../../services/jackpotAdminService';

const CURRENCY_OPTIONS = [
  { value: 'points', label: 'Points' },
  { value: 'tokens', label: 'PAXI Tokens' },
  { value: 'usdt', label: 'USDT' },
];

const STATUS_BADGE: Record<string, any> = { active: 'success', locked: 'warning', distributed: 'default' };

export default function JackpotSection() {
  const sessionToken = useAdminStore((s) => s.sessionToken);
  const canEdit = useAdminStore((s) => s.hasPermission('jackpot', 'manage') || s.hasPermission('jackpot', 'edit'));
  const [pools, setPools] = useState<AdminJackpotPool[]>([]);
  const [winners, setWinners] = useState<AdminJackpotWinner[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [currency, setCurrency] = useState('usdt');
  const [seedAmount, setSeedAmount] = useState('0');
  const [isCreating, setIsCreating] = useState(false);

  const load = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [poolData, winnerData] = await Promise.all([listJackpotPools(), listJackpotWinners()]);
      setPools(poolData);
      setWinners(winnerData);
    } catch (err: any) {
      setError(err.message || 'Failed to load jackpot data');
    }
    setIsLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async () => {
    if (!canEdit) return;
    if (!sessionToken || !name.trim()) {
      setError('Pool name is required.');
      return;
    }
    setIsCreating(true);
    setError(null);
    try {
      await createJackpotPool(sessionToken, { name: name.trim(), currency, seedAmount: parseFloat(seedAmount) || 0 });
      setName('');
      setSeedAmount('0');
      await load();
    } catch (err: any) {
      setError(err.message || 'Failed to create pool');
    }
    setIsCreating(false);
  };

  const handleLock = async (pool: AdminJackpotPool) => {
    if (!sessionToken || !canEdit) return;
    setBusyId(pool.id);
    setError(null);
    try {
      await lockJackpotPool(sessionToken, pool.id);
      await load();
    } catch (err: any) {
      setError(err.message || 'Failed to lock pool');
    }
    setBusyId(null);
  };

  const handleDraw = async (pool: AdminJackpotPool) => {
    if (!sessionToken || !canEdit) return;
    if (!confirm(`Draw a winner for "${pool.name}"? This pays out ${pool.currentAmount} ${pool.currency} immediately and can't be undone.`)) return;
    setBusyId(pool.id);
    setError(null);
    try {
      await drawJackpotWinner(sessionToken, pool.id);
      await load();
    } catch (err: any) {
      setError(err.message || 'Failed to draw winner');
    }
    setBusyId(null);
  };

  return (
    <fieldset disabled={!canEdit} className="min-w-0 space-y-6">
      {!canEdit && <p className="text-sm text-mist">Read-only: jackpot.manage or jackpot.edit permission is required to save changes.</p>}
      <div>
        <h3 className="text-lg font-semibold text-white">💎 Jackpot</h3>
        <p className="text-sm text-mist">
          Pools fill up from spin fees, marketplace purchases, and other contributions automatically.
          Lock a pool once you're ready, then draw — the winner is picked weighted by their
          contribution share and paid out instantly.
        </p>
      </div>

      {error && <div className="rounded-lg border border-red-700 bg-red-950/40 p-3 text-sm text-red-300">{error}</div>}

      <Card variant="default" padding="md">
        <CardContent className="space-y-3">
          <h4 className="font-medium text-paper">➕ New Jackpot Pool</h4>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Input label="Name" placeholder="Weekly Jackpot" value={name} onChange={(e) => setName(e.target.value)} />
            <Select label="Currency" options={CURRENCY_OPTIONS} value={currency} onChange={(e) => setCurrency(e.target.value)} />
            <Input label="Seed amount" type="number" step="0.01" value={seedAmount} onChange={(e) => setSeedAmount(e.target.value)} />
          </div>
          <Button variant="primary" fullWidth isLoading={isCreating} onClick={handleCreate}>Create Pool</Button>
        </CardContent>
      </Card>

      {isLoading ? (
        <p className="text-sm text-mist">Loading…</p>
      ) : (
        <div className="space-y-2">
          {pools.map((pool) => (
            <Card key={pool.id} variant="default" padding="md">
              <CardContent className="space-y-2">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-medium text-paper">{pool.name}</p>
                    <p className="text-xl font-bold text-gold">{pool.currentAmount.toLocaleString()} {pool.currency}</p>
                  </div>
                  <Badge variant={STATUS_BADGE[pool.status]} size="sm">{pool.status}</Badge>
                </div>
                <div className="flex gap-2">
                  {pool.status === 'active' && (
                    <Button variant="secondary" size="sm" isLoading={busyId === pool.id} onClick={() => handleLock(pool)}>
                      🔒 Lock Pool
                    </Button>
                  )}
                  {pool.status !== 'distributed' && (
                    <Button variant="primary" size="sm" isLoading={busyId === pool.id} onClick={() => handleDraw(pool)}>
                      🎲 Draw Winner
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
          {pools.length === 0 && <p className="text-sm text-mist">No jackpot pools yet.</p>}
        </div>
      )}

      <div>
        <h4 className="mb-2 text-sm font-bold text-paper">🏆 Recent Winners</h4>
        {winners.length === 0 ? (
          <p className="text-sm text-mist">No winners yet.</p>
        ) : (
          <div className="space-y-1">
            {winners.map((w) => (
              <div key={w.id} className="flex items-center justify-between rounded-lg border border-slate-700/60 bg-slate-900/40 px-3 py-2 text-sm">
                <span className="font-mono text-xs text-mist">{w.userId.slice(0, 8)}…</span>
                <span className="text-gold">+{w.amountWon.toLocaleString()}</span>
                <span className="text-[11px] text-mist">{new Date(w.wonAt).toLocaleString()}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </fieldset>
  );
}
