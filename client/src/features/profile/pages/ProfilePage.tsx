/**
 * PAXI style reminder: keep Profile compact, dark, gold-accented, and Telegram-native.
 * Guild standings and transaction activity are read-only projections of authoritative server records.
 */
import { useState, useEffect } from 'react';
import { GettingStarted } from '@/features/onboarding/GettingStarted';
import { useNavigate, Link } from 'react-router-dom';
import { TopHeader } from '@/shared/layouts';
import { Card, CardContent, Badge, SkeletonLoader } from '@/shared/components/ui';
import { ProfilePhotoEditor } from '../components/ProfilePhotoEditor';
import { useAuthStore } from '@stores/authStore';
import { haptics } from '@/lib/telegram/telegramClient';
import { getMyAirdropPoints } from '@/features/wallet/services/airdropPointsService';
import {
  getMyDeposits,
  getMyWalletTransactions,
  type DepositRecord,
  type WalletTransactionRecord,
} from '@/features/wallet/services/walletHistoryService';
import {
  getMyWithdrawalRequests,
  type WithdrawalRequestRecord,
} from '@/features/wallet/services/withdrawService';
import { getMyInventory, type InventoryItem } from '@/features/inventory/services/inventoryService';
import { getMiningStatistics, type MiningStatistics } from '@/features/mining/services/miningService';
import { getMiningCurrencyLabel } from '@/features/mining/utils/miningCurrency';
import { GuildWarContributorCard } from '@/features/dashboard/components/GuildWarContributorCard';

interface AccountLink {
  id: string;
  label: string;
  sub: string;
  icon: string;
  color: string;
  path: string;
}

const accountLinks: AccountLink[] = [
  { id: 'referral', label: 'Referral Program', sub: 'Invite friends and earn more', icon: '👥', color: 'violet', path: '/referral' },
  { id: 'achievements', label: 'Achievements', sub: 'Your unlocked achievements', icon: '🏅', color: 'success', path: '/achievements' },
  { id: 'notifications', label: 'Notifications', sub: 'Manage your alerts', icon: '🔔', color: 'gold', path: '/notifications' },
  { id: 'vip', label: 'VIP Membership', sub: 'View plans and mining benefits', icon: '👑', color: 'gold', path: '/vip' },
  { id: 'boosters', label: 'Boosters', sub: 'Manage your active boosts', icon: '⚡', color: 'violet', path: '/boosters' },
];

const inventoryLinks: AccountLink[] = [
  { id: 'inventory', label: 'My Inventory', sub: 'View tickets, keys, boxes', icon: '🎒', color: 'violet', path: '/inventory' },
  { id: 'leaderboard', label: 'Leaderboard', sub: 'See how you rank', icon: '🏆', color: 'gold', path: '/leaderboard' },
  { id: 'guilds', label: 'Guild Board', sub: 'Join Guild Wars and syndicate chat', icon: '🛡️', color: 'gold', path: '/guilds' },
];

const colorClass: Record<string, string> = {
  gold: 'bg-gold/15 text-gold',
  violet: 'bg-violet/15 text-violet',
  success: 'bg-success/15 text-success',
};

const formatMiningAmount = (value: number, currency: MiningStatistics['activeCurrency']): string => {
  if (!Number.isFinite(value) || value === 0) return '0';
  return value.toLocaleString(undefined, {
    maximumFractionDigits: currency === 'points' ? 2 : 8,
  });
};

const formatSlot = (slot: string | null): string =>
  slot ? slot.replace(/[_-]+/g, ' ').replace(/\b\w/g, (character) => character.toUpperCase()) : 'Cosmetic';

export const ProfilePage: React.FC = () => {
  const navigate = useNavigate();
  const { bootstrap, isAdmin } = useAuthStore();
  const [, setAirdropPoints] = useState<number | null>(null);
  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>([]);
  const [miningStats, setMiningStats] = useState<MiningStatistics | null>(null);
  const [recentWalletActivity, setRecentWalletActivity] = useState<WalletTransactionRecord[]>([]);
  const [recentDeposits, setRecentDeposits] = useState<DepositRecord[]>([]);
  const [recentWithdrawals, setRecentWithdrawals] = useState<WithdrawalRequestRecord[]>([]);
  const [detailsLoading, setDetailsLoading] = useState(true);
  const [detailsError, setDetailsError] = useState<string | null>(null);
  const [detailsRetryKey, setDetailsRetryKey] = useState(0);

  useEffect(() => {
    getMyAirdropPoints()
      .then(setAirdropPoints)
      .catch((err) => console.error('Failed to load airdrop points', err));
  }, [detailsRetryKey]);

  useEffect(() => {
    let cancelled = false;
    const loadDetails = () => {
      setDetailsLoading(true);
      setDetailsError(null);

      Promise.all([
        getMyInventory(),
        getMiningStatistics(),
        getMyWalletTransactions(3),
        getMyDeposits(6),
        getMyWithdrawalRequests(6),
      ])
        .then(([items, stats, activity, deposits, withdrawals]) => {
          if (cancelled) return;
          setInventoryItems(items);
          setMiningStats(stats);
          setRecentWalletActivity(activity);
          setRecentDeposits(deposits);
          setRecentWithdrawals(withdrawals);
        })
        .catch((err) => {
          if (cancelled) return;
          console.error('Failed to load profile details:', err);
          setDetailsError('Could not load equipment and statistics.');
        })
        .finally(() => {
          if (!cancelled) setDetailsLoading(false);
        });
    };

    loadDetails();
    window.addEventListener('paxi:inventory-updated', loadDetails);

    return () => {
      cancelled = true;
      window.removeEventListener('paxi:inventory-updated', loadDetails);
    };
  }, [detailsRetryKey]);

  if (!bootstrap) {
    return (
      <div className="min-h-screen bg-ink pb-24">
        <TopHeader title="My Profile" />
        <main className="mx-auto max-w-2xl px-4 py-6 space-y-4">
          <SkeletonLoader count={3} variant="card" height="h-28" />
        </main>
      </div>
    );
  }

  const equippedItems = inventoryItems.filter((item) => item.isEquipped);
  const profileTransactions = [
    ...recentDeposits.map((deposit) => ({
      id: `deposit-${deposit.id}`,
      kind: 'Deposit' as const,
      amount: deposit.amount,
      currency: deposit.currency,
      status: deposit.status,
      timestamp: deposit.detectedAt,
      network: deposit.network,
      reference: deposit.txHash,
      confirmations: deposit.confirmations,
      note: null as string | null,
    })),
    ...recentWithdrawals.map((withdrawal) => ({
      id: `withdrawal-${withdrawal.id}`,
      kind: 'Withdrawal' as const,
      amount: withdrawal.netAmount,
      currency: withdrawal.currency,
      status: withdrawal.status,
      timestamp: withdrawal.requestedAt,
      network: withdrawal.network,
      reference: withdrawal.txHash,
      confirmations: null as number | null,
      note: withdrawal.rejectionReason,
    })),
  ].sort((left, right) => new Date(right.timestamp).getTime() - new Date(left.timestamp).getTime());

  return (
    <div className="min-h-screen bg-ink pb-24 text-paper">
      <TopHeader title="My Profile" />

      <main className="mx-auto max-w-2xl px-4 py-6 space-y-6">
        {detailsError && <div role="alert" className="rounded-xl border border-danger/25 p-3 text-sm text-danger"><p>Profile details could not be refreshed. Previously loaded details may be out of date.</p><button type="button" className="mt-2 rounded-lg border border-gold/30 px-3 py-2 text-gold hover:bg-gold/10" onClick={() => setDetailsRetryKey((key) => key + 1)}>Try again</button></div>}
        {/* User Card */}
        <Card variant="gradient" padding="lg">
          <CardContent>
            <div className="space-y-4">
              <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
                <ProfilePhotoEditor
                  ownerId={bootstrap.profile.id}
                  displayName={`${bootstrap.profile.firstName ?? ''} ${bootstrap.profile.lastName ?? ''}`.trim() || bootstrap.profile.telegramUsername || 'PAXI Player'}
                  telegramPhotoUrl={bootstrap.profile.photoUrl}
                />
                <span className="shrink-0 rounded-full bg-violet/15 px-2.5 py-1 text-[10px] font-bold text-violet">Level {bootstrap.xp.currentLevel}</span>
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="max-w-full truncate text-lg font-bold text-white">
                    {bootstrap.profile.firstName} {bootstrap.profile.lastName || ''}
                  </h2>
                  {bootstrap.vip.isActive && bootstrap.vip.tierName && (
                    <Badge variant="premium" className="text-[10px] uppercase">
                      {bootstrap.vip.tierName} VIP
                    </Badge>
                  )}
                </div>
                <p className="mt-0.5 truncate font-mono text-xs text-slate-400">
                  @{bootstrap.profile.telegramUsername || `id_${bootstrap.profile.telegramId}`}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-300">
                  <span className="flex items-center gap-1">
                    ⚡ XP: <strong className="text-white">{Number(bootstrap.xp.currentXp).toLocaleString()}</strong>
                  </span>
                  <span className="flex items-center gap-1">
                    ✓ Check-in: <strong className="text-white">{bootstrap.checkinToday ? 'Done' : 'Pending'}</strong>
                  </span>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        <GettingStarted ownerId={bootstrap.profile.id} autoStart={false} />

        {/* Currently Equipped Items Section */}
        <Card variant="default" padding="md">
          <CardContent>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                <span>🛡️</span> Currently Equipped Items
              </h3>
              <Link to="/inventory" className="text-xs text-gold hover:underline">
                Manage Inventory →
              </Link>
            </div>
            {detailsLoading ? (
              <div className="py-4 text-center text-xs text-slate-400">Loading equipment...</div>
            ) : equippedItems.length > 0 ? (
              <div className="grid grid-cols-2 gap-2">
                {equippedItems.map((item) => (
                  <div
                    key={item.itemId}
                    className="group flex items-center gap-3 rounded-xl border border-gold/15 bg-[linear-gradient(135deg,rgba(240,188,70,.09),rgba(255,255,255,.035)_42%,rgba(117,78,255,.08))] p-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,.06)]"
                  >
                    <div aria-label="Artwork coming soon" title="Artwork coming soon" className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-lg border border-white/8 bg-ink/70 text-gold/80">
                      <span aria-hidden="true" className="text-base">✦</span>
                      <span className="text-[6px] font-semibold uppercase text-mist">Soon</span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-white truncate">{item.name}</p>
                      <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.11em] text-gold/90">
                        {formatSlot(item.cosmeticSlot)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-border/60 p-4 text-center">
                <p className="text-xs text-slate-400">{detailsError ? 'Equipment is unavailable.' : 'No items currently equipped.'}</p>
                <Link to="/inventory" className="mt-1 inline-block text-xs font-semibold text-gold hover:underline">
                  Equip items from inventory
                </Link>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Overall Mining Statistics Section */}
        <Card variant="default" padding="md">
          <CardContent>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                <span>⛏️</span> Mining Statistics
              </h3>
              <Link to="/mining" className="text-xs text-gold hover:underline">
                Mining Center →
              </Link>
            </div>
            {detailsLoading ? (
              <div className="py-4 text-center text-xs text-slate-400">Loading mining statistics...</div>
            ) : miningStats ? (
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-lg bg-white/5 p-3 border border-border/60">
                  <p className="text-[11px] text-slate-400">Recent Sessions</p>
                  <p className="text-base font-bold text-white mt-0.5">{miningStats.totalSessions}</p>
                </div>
                <div className="rounded-lg bg-white/5 p-3 border border-border/60">
                  <p className="text-[11px] text-slate-400">Recorded Points</p>
                  <p className="text-base font-bold text-gold mt-0.5">
                    {formatMiningAmount(miningStats.totalPoints, 'points')} PTS
                  </p>
                </div>
                <div className="rounded-lg bg-white/5 p-3 border border-border/60">
                  <p className="text-[11px] text-slate-400">Recorded PAXI</p>
                  <p className="text-base font-bold text-emerald-400 mt-0.5">
                    {formatMiningAmount(miningStats.totalTokens, 'tokens')} PAXI
                  </p>
                </div>
                <div className="rounded-lg bg-white/5 p-3 border border-border/60">
                  <p className="text-[11px] text-slate-400">Recorded USDT</p>
                  <p className="text-base font-bold text-emerald-400 mt-0.5">
                    {formatMiningAmount(miningStats.totalUsdt, 'usdt')} USDT
                  </p>
                </div>
                <div className="rounded-lg bg-white/5 p-3 border border-border/60">
                  <p className="text-[11px] text-slate-400">Active Rate</p>
                  <p className="text-base font-bold text-white mt-0.5">
                    {miningStats.activeRatePerHour > 0 && miningStats.activeCurrency
                      ? `${formatMiningAmount(miningStats.activeRatePerHour, miningStats.activeCurrency)} ${getMiningCurrencyLabel(miningStats.activeCurrency)}/hr`
                      : 'Idle'}
                  </p>
                </div>
                <p className="col-span-2 text-[11px] text-slate-400">
                  Recorded totals cover up to 1,000 recent closed sessions. Live accrual is not included.
                </p>
              </div>
            ) : (
              <div className="py-4 text-center text-xs text-slate-400">
                {detailsError || 'No mining statistics available.'}
              </div>
            )}
          </CardContent>
        </Card>

        <GuildWarContributorCard seasonId={bootstrap.activeSeason?.id} />

        {/* Server-recorded reward and wallet activity; no client-side balance calculations. */}
        <Card variant="default" padding="md">
          <CardContent>
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-white">Reward & wallet activity</h3>
                <p className="mt-0.5 text-xs text-slate-400">Your latest wallet activity</p>
              </div>
              <Link to="/wallet" className="shrink-0 text-xs font-semibold text-gold hover:underline">
                View wallet →
              </Link>
            </div>

            {detailsLoading ? (
              <div className="mt-3 space-y-2">
                <SkeletonLoader count={2} variant="card" height="h-14" />
              </div>
            ) : recentWalletActivity.length > 0 ? (
              <div className="mt-3 space-y-2">
                {recentWalletActivity.map((entry) => {
                  const isCredit = entry.direction === 'credit';
                  const amount = Number.isFinite(entry.amount)
                    ? entry.amount.toLocaleString(undefined, { maximumFractionDigits: entry.currency === 'tokens' ? 8 : 2 })
                    : '0';
                  return (
                    <div key={entry.id} className="flex items-center justify-between gap-3 rounded-xl border border-border/60 bg-white/5 px-3 py-2.5">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-white">{entry.description || entry.referenceType.replace(/_/g, ' ')}</p>
                        <p className="mt-0.5 text-[11px] text-slate-400">{new Date(entry.createdAt).toLocaleString()}</p>
                      </div>
                      <p className={`shrink-0 text-sm font-bold tabular-nums ${isCredit ? 'text-success' : 'text-danger'}`}>
                        {isCredit ? '+' : '−'}{amount} {entry.currency.toUpperCase()}
                      </p>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="mt-3 rounded-xl border border-dashed border-border/60 px-3 py-4 text-center text-xs text-slate-400">
                {detailsError ? 'Wallet activity is unavailable.' : 'Rewards, deposits, and withdrawals will appear here.'}
              </div>
            )}
          </CardContent>
        </Card>

        {/* User-scoped BSC deposit and withdrawal records. Status is rendered from server data only. */}
        <Card variant="default" padding="md">
          <CardContent>
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-white">Deposits &amp; withdrawals</h3>
                <p className="mt-0.5 text-xs text-slate-400">Recent deposits and withdrawals</p>
              </div>
              <Link to="/wallet" className="shrink-0 text-xs font-semibold text-gold hover:underline">
                Full wallet →
              </Link>
            </div>

            {detailsLoading ? (
              <div className="mt-3 space-y-2">
                <SkeletonLoader count={3} variant="card" height="h-16" />
              </div>
            ) : profileTransactions.length > 0 ? (
              <div className="mt-3 space-y-2">
                {profileTransactions.map((transaction) => {
                  const status = transaction.status.replace(/_/g, ' ');
                  const isFinal = ['confirmed', 'completed'].includes(transaction.status);
                  const needsAttention = ['failed', 'rejected', 'cancelled'].includes(transaction.status);
                  const statusClass = isFinal
                    ? 'border-success/25 bg-success/10 text-success'
                    : needsAttention
                      ? 'border-danger/25 bg-danger/10 text-danger'
                      : 'border-gold/25 bg-gold/10 text-gold';
                  const amount = transaction.amount.toLocaleString(undefined, {
                    maximumFractionDigits: transaction.currency.toLowerCase() === 'usdt' ? 2 : 8,
                  });
                  return (
                    <div key={transaction.id} className="rounded-xl border border-border/60 bg-white/5 px-3 py-2.5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-white">{transaction.kind} · {amount} {transaction.currency.toUpperCase()}</p>
                          <p className="mt-0.5 text-[11px] text-slate-400">
                            {new Date(transaction.timestamp).toLocaleString()} · {transaction.network === 'BSC' ? 'BNB Smart Chain' : transaction.network}
                            
                          </p>
                        </div>
                        <span className={`shrink-0 rounded-full border px-2 py-1 text-[10px] font-semibold capitalize ${statusClass}`}>
                          {status}
                        </span>
                      </div>
                      {transaction.reference && (
                        <p className="mt-1.5 truncate font-mono text-[10px] text-slate-500">Transaction ID: {transaction.reference}</p>
                      )}
                      {transaction.note && (
                        <p className="mt-1.5 text-[11px] text-danger">{transaction.note}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="mt-3 rounded-xl border border-dashed border-border/60 px-3 py-4 text-center text-xs text-slate-400">
                {detailsError ? 'Deposit and withdrawal history is unavailable.' : 'Your completed deposits and withdrawal requests will appear here.'}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Balances Quick Overview */}
        <div className="grid grid-cols-3 gap-3">
          <Card variant="default" padding="sm" className="text-center">
            <CardContent>
              <p className="text-[11px] text-slate-400">Points</p>
              <p className="text-sm font-bold text-gold mt-0.5">
                {Number(bootstrap.wallet.balancePoints).toLocaleString()}
              </p>
            </CardContent>
          </Card>
          <Card variant="default" padding="sm" className="text-center">
            <CardContent>
              <p className="text-[11px] text-slate-400">PAXI Tokens</p>
              <p className="text-sm font-bold text-white mt-0.5">
                {Number(bootstrap.wallet.balanceTokens).toLocaleString()}
              </p>
            </CardContent>
          </Card>
          <Card variant="default" padding="sm" className="text-center">
            <CardContent>
              <p className="text-[11px] text-slate-400">USDT</p>
              <p className="text-sm font-bold text-success mt-0.5">
                ${Number(bootstrap.wallet.balanceUsdt).toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </p>
            </CardContent>
          </Card>
        </div>

        {/* Navigation Sections */}
        <div className="space-y-4">
          <div>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
              Inventory & Ranking
            </h3>
            <div className="space-y-2">
              {inventoryLinks.map((link) => (
                <Link
                  key={link.id}
                  to={link.path}
                  onClick={() => {
                    haptics.selection();
                  }}
                  className="flex items-center justify-between rounded-xl border border-border bg-card p-3.5 transition-all hover:bg-card/80 cursor-pointer active:scale-[0.98]"
                >
                  <div className="flex items-center gap-3">
                    <span className={`flex h-9 w-9 items-center justify-center rounded-lg ${colorClass[link.color] || 'bg-gold/15 text-gold'}`}>
                      {link.icon}
                    </span>
                    <div>
                      <h4 className="text-sm font-medium text-white">{link.label}</h4>
                      <p className="text-xs text-slate-400">{link.sub}</p>
                    </div>
                  </div>
                  <span className="text-slate-500">→</span>
                </Link>
              ))}
            </div>
          </div>

          <div>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
              Activity & Rewards
            </h3>
            <div className="space-y-2">
              {accountLinks.map((link) => (
                <Link
                  key={link.id}
                  to={link.path}
                  onClick={() => {
                    haptics.selection();
                  }}
                  className="flex items-center justify-between rounded-xl border border-border bg-card p-3.5 transition-all hover:bg-card/80 cursor-pointer active:scale-[0.98]"
                >
                  <div className="flex items-center gap-3">
                    <span className={`flex h-9 w-9 items-center justify-center rounded-lg ${colorClass[link.color] || 'bg-gold/15 text-gold'}`}>
                      {link.icon}
                    </span>
                    <div>
                      <h4 className="text-sm font-medium text-white">{link.label}</h4>
                      <p className="text-xs text-slate-400">{link.sub}</p>
                    </div>
                  </div>
                  <span className="text-slate-500">→</span>
                </Link>
              ))}
            </div>
          </div>

          <div>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
              Help &amp; Safety
            </h3>
            <Link
              to="/privacy"
              onClick={() => haptics.selection()}
              className="flex items-center justify-between rounded-xl border border-border bg-card p-3.5 transition-all hover:bg-card/80 active:scale-[0.98]"
            >
              <span className="flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-violet/15 text-violet">🔒</span>
                <span>
                  <span className="block text-sm font-medium text-white">Privacy &amp; Safety</span>
                  <span className="block text-xs text-slate-400">Account security and screenshot guidance</span>
                </span>
              </span>
              <span className="text-slate-500">→</span>
            </Link>
          </div>

          {isAdmin && (
            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                Administration
              </h3>
              <button
                type="button"
                onClick={() => {
                  haptics.selection();
                  navigate('/admin/dashboard');
                }}
                className="flex w-full items-center justify-between rounded-xl border border-gold/25 bg-card p-3.5 text-left transition-all hover:bg-card/80 active:scale-[0.98]"
              >
                <span className="flex items-center gap-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-gold/15 text-gold">
                    🛠️
                  </span>
                  <span>
                    <span className="block text-sm font-medium text-white">Admin Dashboard</span>
                    <span className="block text-xs text-slate-400">Manage PAXI operations</span>
                  </span>
                </span>
                <span className="text-slate-500">→</span>
              </button>
            </div>
          )}
        </div>
      </main>
    </div>
  );
};
