import { useEffect, useState } from 'react';
import { Card, CardContent, Badge } from '@/shared/components/ui';
import { useAdminStore } from '@stores/adminStore';
import {
  listTreasuryAccounts,
  listTreasuryTransactions,
  type AdminTreasuryAccount,
  type AdminTreasuryTransaction,
} from '../../services/treasuryAdminService';

export default function TreasurySection() {
  const sessionToken = useAdminStore((s) => s.sessionToken);
  const [accounts, setAccounts] = useState<AdminTreasuryAccount[]>([]);
  const [transactions, setTransactions] = useState<AdminTreasuryTransaction[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!sessionToken) return;
    setIsLoading(true);
    Promise.all([listTreasuryAccounts(sessionToken), listTreasuryTransactions(sessionToken)])
      .then(([acc, tx]) => {
        setAccounts(acc);
        setTransactions(tx);
      })
      .catch((err) => setError(err.message || 'Failed to load treasury data'))
      .finally(() => setIsLoading(false));
  }, [sessionToken]);

  const visibleTransactions = selectedAccountId
    ? transactions.filter((t) => t.accountId === selectedAccountId)
    : transactions;

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-semibold text-white">💰 Treasury</h3>
        <p className="text-sm text-mist">
          Real balances per currency account and the transaction ledger behind them — every VIP
          purchase, withdrawal, and booster sale posts here.
        </p>
      </div>

      {error && <div className="rounded-lg border border-red-700 bg-red-950/40 p-3 text-sm text-red-300">{error}</div>}

      {isLoading ? (
        <p className="text-sm text-mist">Loading…</p>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {accounts.map((acc) => (
              <Card
                key={acc.id}
                variant="default"
                padding="md"
                className={`cursor-pointer ${selectedAccountId === acc.id ? 'ring-2 ring-blue-500' : ''}`}
                onClick={() => setSelectedAccountId(selectedAccountId === acc.id ? null : acc.id)}
              >
                <CardContent>
                  <p className="text-xs uppercase text-mist">{acc.name}</p>
                  <p className="text-xl font-bold text-paper">
                    {acc.balance.toLocaleString()} <span className="text-sm text-mist">{acc.currency}</span>
                  </p>
                  {!acc.isActive && <Badge variant="danger" size="sm">Inactive</Badge>}
                </CardContent>
              </Card>
            ))}
            {accounts.length === 0 && <p className="text-sm text-mist">No treasury accounts configured yet.</p>}
          </div>

          <div>
            <h4 className="mb-2 text-sm font-bold text-paper">
              Recent Transactions {selectedAccountId ? `— ${accounts.find((a) => a.id === selectedAccountId)?.name}` : ''}
            </h4>
            {visibleTransactions.length === 0 ? (
              <p className="text-sm text-mist">No transactions yet.</p>
            ) : (
              <div className="space-y-1">
                {visibleTransactions.map((tx) => (
                  <div key={tx.id} className="flex items-center justify-between rounded-lg border border-slate-700/60 bg-slate-900/40 px-3 py-2 text-sm">
                    <div>
                      <span className="text-paper">{tx.accountName}</span>{' '}
                      <span className="text-xs text-mist">{tx.referenceType}</span>
                    </div>
                    <div className="text-right">
                      <span className={tx.direction === 'credit' ? 'text-success' : 'text-danger'}>
                        {tx.direction === 'credit' ? '+' : '-'}{tx.amount} {tx.currency}
                      </span>
                      <p className="text-[11px] text-mist">{new Date(tx.createdAt).toLocaleString()}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
