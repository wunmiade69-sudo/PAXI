import React, { useEffect, useState, type FormEvent } from 'react';
import { Card, CardContent, Button, Input, Badge } from '@/shared/components/ui';
import { useAdminStore } from '@stores/adminStore';
import {
  listUsers,
  banUser,
  unbanUser,
  listUserRewardPools,
  grantUserWalletReward,
  type AdminUserRow,
  type AdminUserRewardPool,
} from '../../services/usersAdminService';

type GrantCurrency = 'points' | 'tokens' | 'usdt';
type RewardDraft = { currency: GrantCurrency; amount: string; reason: string; poolId: string };

const currencyLabel: Record<GrantCurrency, string> = {
  points: 'PTS',
  tokens: 'PAXI reward tokens',
  usdt: 'USDT rewards',
};

function formatAmount(value: number, currency: GrantCurrency): string {
  return new Intl.NumberFormat(undefined, {
    maximumFractionDigits: currency === 'points' ? 0 : currency === 'usdt' ? 2 : 8,
  }).format(value);
}

function walletBalance(user: AdminUserRow, currency: GrantCurrency): number {
  if (currency === 'points') return user.wallet?.balancePoints ?? 0;
  if (currency === 'tokens') return user.wallet?.balanceTokens ?? 0;
  return user.wallet?.balanceUsdt ?? 0;
}

export default function UsersSection() {
  const sessionToken = useAdminStore((s) => s.sessionToken);
  const canView = useAdminStore((s) => s.hasPermission('users', 'view'));
  const canBan = useAdminStore((s) => s.hasPermission('users', 'ban'));
  const canGrant = useAdminStore((s) => s.hasPermission('users', 'view') && s.hasPermission('reward_pools', 'edit'));

  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [rewardPools, setRewardPools] = useState<AdminUserRewardPool[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [banReasonDrafts, setBanReasonDrafts] = useState<Record<string, string>>({});
  const [rewardDrafts, setRewardDrafts] = useState<Record<string, RewardDraft>>({});
  const [confirmGrantUserId, setConfirmGrantUserId] = useState<string | null>(null);
  const [requestKeys, setRequestKeys] = useState<Record<string, string>>({});

  const load = async (term?: string) => {
    if (!sessionToken || !canView) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const [nextUsers, nextPools] = await Promise.all([
        listUsers(sessionToken, term),
        canGrant ? listUserRewardPools(sessionToken) : Promise.resolve([]),
      ]);
      setUsers(nextUsers);
      setRewardPools(nextPools);
    } catch (err: any) {
      setError(err.message || 'Failed to load PAXI accounts');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionToken, canView, canGrant]);

  const handleSearch = (e: FormEvent) => {
    e.preventDefault();
    setNotice(null);
    void load(search.trim() || undefined);
  };

  const getDraft = (userId: string): RewardDraft => {
    const existing = rewardDrafts[userId];
    if (existing) return existing;
    const defaultPool = rewardPools.find((pool) => pool.currency === 'points' && pool.availableAmount > 0);
    return { currency: 'points', amount: '', reason: '', poolId: defaultPool?.id ?? '' };
  };

  const poolsForCurrency = (currency: GrantCurrency) =>
    rewardPools.filter((pool) => pool.currency === currency && pool.availableAmount > 0);

  const updateRewardDraft = (userId: string, patch: Partial<RewardDraft>) => {
    // Once a reward request has an idempotency key, keep its payload fixed until
    // the server confirms the outcome. This prevents retrying the same key with
    // a different amount or recipient after a dropped response.
    if (requestKeys[userId]) return;
    if (confirmGrantUserId === userId) setConfirmGrantUserId(null);
    setRewardDrafts((previous) => {
      const current = previous[userId] ?? getDraft(userId);
      const next = { ...current, ...patch };
      if (patch.currency && patch.currency !== current.currency) {
        const nextPool = poolsForCurrency(patch.currency).find((pool) => pool.id === current.poolId)
          ?? poolsForCurrency(patch.currency)[0];
        next.poolId = nextPool?.id ?? '';
        next.amount = '';
      }
      return { ...previous, [userId]: next };
    });
  };

  const handleGrant = async (user: AdminUserRow) => {
    if (!sessionToken || !canGrant || user.isBanned) return;
    const draft = getDraft(user.id);
    const amount = Number(draft.amount);
    if (!draft.poolId || !Number.isFinite(amount) || amount <= 0) {
      setError('Choose a funded reward pool and enter a valid amount.');
      return;
    }
    if (draft.reason.trim().length < 3 || draft.reason.trim().length > 120) {
      setError('Enter an allocation reason between 3 and 120 characters.');
      return;
    }

    if (confirmGrantUserId !== user.id) {
      setConfirmGrantUserId(user.id);
      setError(null);
      setNotice(`Review the ${formatAmount(amount, draft.currency)} ${currencyLabel[draft.currency]} allocation for ${user.telegramUsername ? `@${user.telegramUsername}` : user.telegramId}, then confirm.`);
      return;
    }

    let idempotencyKey = requestKeys[user.id];
    if (!idempotencyKey) {
      idempotencyKey = window.crypto.randomUUID();
      setRequestKeys((previous) => ({ ...previous, [user.id]: idempotencyKey }));
    }

    setBusyId(user.id);
    setError(null);
    setNotice(null);
    try {
      const grant = await grantUserWalletReward(sessionToken, {
        userId: user.id,
        poolId: draft.poolId,
        currency: draft.currency,
        amount,
        reason: draft.reason.trim(),
        idempotencyKey,
      });
      setRequestKeys((previous) => {
        const next = { ...previous };
        delete next[user.id];
        return next;
      });
      setConfirmGrantUserId(null);
      setRewardDrafts((previous) => ({
        ...previous,
        [user.id]: { ...draft, amount: '', reason: '' },
      }));
      setNotice(`${grant.replayed ? 'Existing allocation confirmed' : 'Reward allocated'}: ${formatAmount(grant.amount, grant.currency)} ${currencyLabel[grant.currency]} credited to the PAXI in-app wallet.`);
      await load(search.trim() || undefined);
    } catch (err: any) {
      // Keep the idempotency key after an uncertain network result. Retrying the
      // same allocation cannot credit the user twice.
      setError(err.message || 'Reward allocation could not be confirmed. Refresh the account before trying again.');
    } finally {
      setBusyId(null);
    }
  };

  const handleBan = async (user: AdminUserRow) => {
    if (!sessionToken || !canBan) return;
    setBusyId(user.id);
    setError(null);
    try {
      await banUser(sessionToken, user.id, banReasonDrafts[user.id] || 'Banned by admin');
      await load(search.trim() || undefined);
    } catch (err: any) {
      setError(err.message || 'Failed to ban user');
    } finally {
      setBusyId(null);
    }
  };

  const handleUnban = async (user: AdminUserRow) => {
    if (!sessionToken || !canBan) return;
    setBusyId(user.id);
    setError(null);
    try {
      await unbanUser(sessionToken, user.id);
      await load(search.trim() || undefined);
    } catch (err: any) {
      setError(err.message || 'Failed to unban user');
    } finally {
      setBusyId(null);
    }
  };

  if (!canView) {
    return <p className="text-sm text-mist">Access denied: users.view permission is required to view PAXI accounts.</p>;
  }

  return (
    <div className="space-y-5">
      <div>
        <h3 className="text-lg font-semibold text-white">PAXI accounts</h3>
        <p className="mt-1 text-sm text-mist">Find registered accounts, review their in-app wallet balances, and allocate funded airdrop or event rewards.</p>
      </div>

      <form onSubmit={handleSearch} className="flex gap-2">
        <Input placeholder="Telegram ID, PAXI account ID, @username or name" value={search} onChange={(e) => setSearch(e.target.value)} />
        <Button type="submit" variant="secondary" disabled={isLoading}>Search</Button>
      </form>

      {!canBan && <p className="text-xs text-mist">Account access is read-only for ban controls. Reward allocation is separately permissioned.</p>}
      {canGrant && <p className="text-xs leading-5 text-mist">Reward allocations are credited through the funded PAXI reward-pool ledger. They update the in-app wallet and do not send an on-chain transaction.</p>}
      {!canGrant && <p className="text-xs text-mist">Read-only: users.view and reward_pools.edit permissions are required to allocate rewards.</p>}

      {error && <div role="alert" className="rounded-lg border border-red-700 bg-red-950/40 p-3 text-sm text-red-300">{error}</div>}
      {notice && <div role="status" className="rounded-lg border border-success/20 bg-success/5 p-3 text-sm text-paper">{notice}</div>}

      {canGrant && rewardPools.length === 0 && !isLoading && (
        <p className="rounded-lg border border-warning/20 bg-warning/5 p-3 text-xs text-mist">No funded reward pools are currently available. Fund a pool in Reward Pools before allocating airdrop or event rewards.</p>
      )}

      {isLoading ? (
        <p className="text-sm text-mist">Loading accounts…</p>
      ) : users.length === 0 ? (
        <p className="text-sm text-mist">No matching PAXI accounts found.</p>
      ) : (
        <div className="space-y-3">
          {users.map((user) => {
            const draft = getDraft(user.id);
            const isRequestLocked = Boolean(requestKeys[user.id]);
            const availablePools = poolsForCurrency(draft.currency);
            const selectedPool = availablePools.find((pool) => pool.id === draft.poolId);
            const fullName = [user.firstName, user.lastName].filter(Boolean).join(' ').trim();
            return (
              <Card key={user.id} variant="default" padding="md">
                <CardContent className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="break-words font-medium text-paper">
                        {fullName || 'PAXI user'} {user.telegramUsername && <span className="text-mist">@{user.telegramUsername}</span>}
                      </p>
                      <p className="mt-1 text-xs text-mist">Telegram ID: {user.telegramId}</p>
                      <p className="mt-1 break-all font-mono text-[10px] text-mist/75">PAXI account: {user.id}</p>
                      <p className="mt-1 text-[10px] text-mist">Joined {new Date(user.createdAt).toLocaleDateString()}{user.lastLoginAt ? ` · Active ${new Date(user.lastLoginAt).toLocaleDateString()}` : ''}</p>
                      {user.isBanned && user.bannedReason && <p className="mt-1 text-xs text-danger">Banned: {user.bannedReason}</p>}
                    </div>
                    <Badge variant={user.isBanned ? 'danger' : 'success'} size="sm">{user.isBanned ? 'Banned' : 'Active'}</Badge>
                  </div>

                  <div className="grid grid-cols-3 gap-2 rounded-xl bg-ink/55 p-3">
                    <div><p className="text-[9px] font-semibold uppercase text-mist">PTS</p><p className="mt-1 text-xs font-semibold tabular-nums text-gold">{formatAmount(user.wallet?.balancePoints ?? 0, 'points')}</p></div>
                    <div><p className="text-[9px] font-semibold uppercase text-mist">PAXI rewards</p><p className="mt-1 text-xs font-semibold tabular-nums text-violet">{formatAmount(user.wallet?.balanceTokens ?? 0, 'tokens')}</p></div>
                    <div><p className="text-[9px] font-semibold uppercase text-mist">USDT</p><p className="mt-1 text-xs font-semibold tabular-nums text-success">{formatAmount(user.wallet?.balanceUsdt ?? 0, 'usdt')}</p></div>
                  </div>

                  {canGrant && (
                    <details className="rounded-xl border border-white/8 bg-ink/30 p-3" onToggle={(event) => { if (!(event.currentTarget as HTMLDetailsElement).open && confirmGrantUserId === user.id) setConfirmGrantUserId(null); }}>
                      <summary className="cursor-pointer list-none text-sm font-semibold text-gold">Allocate airdrop / event reward</summary>
                      <form
                        className="mt-3 space-y-3"
                        onSubmit={(event) => { event.preventDefault(); void handleGrant(user); }}
                      >
                        <div>
                          <label className="mb-1 block text-xs font-medium text-mist">Reward asset</label>
                          <select
                            className="h-10 w-full rounded-lg border border-white/10 bg-ink px-3 text-sm text-paper"
                            value={draft.currency}
                            onChange={(event) => updateRewardDraft(user.id, { currency: event.target.value as GrantCurrency })}
                            disabled={user.isBanned || busyId === user.id || isRequestLocked}
                          >
                            <option value="points">PTS</option>
                            <option value="tokens">PAXI reward tokens</option>
                            <option value="usdt">USDT rewards</option>
                          </select>
                        </div>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <div>
                            <label className="mb-1 block text-xs font-medium text-mist">Amount</label>
                            <Input
                              inputMode="decimal"
                              type="number"
                              min="0"
                              step={draft.currency === 'points' ? '1' : draft.currency === 'usdt' ? '0.01' : '0.00000001'}
                              placeholder={draft.currency === 'points' ? 'e.g. 500' : draft.currency === 'usdt' ? 'e.g. 10.00' : 'e.g. 250.00000000'}
                              value={draft.amount}
                              onChange={(event) => updateRewardDraft(user.id, { amount: event.target.value })}
                              disabled={user.isBanned || busyId === user.id || isRequestLocked}
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-xs font-medium text-mist">Funded reward pool</label>
                            <select
                              className="h-10 w-full rounded-lg border border-white/10 bg-ink px-3 text-xs text-paper"
                              value={draft.poolId}
                              onChange={(event) => updateRewardDraft(user.id, { poolId: event.target.value })}
                              disabled={user.isBanned || busyId === user.id || isRequestLocked || availablePools.length === 0}
                            >
                              <option value="">Select reward pool</option>
                              {availablePools.map((pool) => (
                                <option key={pool.id} value={pool.id}>
                                  {pool.name} · available {formatAmount(pool.availableAmount, draft.currency)}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-medium text-mist">Reason / campaign reference</label>
                          <Input
                            maxLength={120}
                            placeholder="e.g. December community airdrop"
                            value={draft.reason}
                            onChange={(event) => updateRewardDraft(user.id, { reason: event.target.value })}
                            disabled={user.isBanned || busyId === user.id || isRequestLocked}
                          />
                        </div>
                        {selectedPool && <p className="text-[10px] text-mist">Selected pool remaining: {formatAmount(selectedPool.availableAmount, draft.currency)} {currencyLabel[draft.currency]}.</p>}
                        {isRequestLocked && <p role="status" className="rounded-lg border border-warning/20 bg-warning/5 p-2 text-[11px] leading-5 text-mist">A previous request has an unconfirmed outcome. Retry this exact allocation; its request ID prevents duplicate credits. Inputs are locked until confirmation.</p>}
                        {user.isBanned ? (
                          <p className="text-xs text-danger">Unban this account before allocating a reward.</p>
                        ) : confirmGrantUserId === user.id ? (
                          <div className="space-y-2 rounded-lg border border-warning/20 bg-warning/5 p-3">
                            <p className="text-xs leading-5 text-paper">Confirm credit of <strong>{formatAmount(Number(draft.amount), draft.currency)} {currencyLabel[draft.currency]}</strong> to this account’s in-app wallet from the selected pool?</p>
                            <div className="flex gap-2">
                              <Button type="submit" size="sm" isLoading={busyId === user.id} disabled={busyId === user.id}>Confirm allocation</Button>
                              <Button type="button" variant="secondary" size="sm" disabled={busyId === user.id} onClick={() => setConfirmGrantUserId(null)}>Cancel</Button>
                            </div>
                          </div>
                        ) : (
                          <Button type="submit" size="sm" block disabled={busyId === user.id || !selectedPool}>Review allocation</Button>
                        )}
                      </form>
                    </details>
                  )}

                  {canBan && (user.isBanned ? (
                    <Button variant="secondary" size="sm" disabled={busyId === user.id} isLoading={busyId === user.id} onClick={() => void handleUnban(user)}>Unban account</Button>
                  ) : (
                    <div className="flex gap-2">
                      <Input placeholder="Ban reason" value={banReasonDrafts[user.id] ?? ''} onChange={(event) => setBanReasonDrafts((previous) => ({ ...previous, [user.id]: event.target.value }))} />
                      <Button variant="danger" size="sm" disabled={busyId === user.id} isLoading={busyId === user.id} onClick={() => void handleBan(user)}>Ban</Button>
                    </div>
                  ))}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
