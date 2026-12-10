import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { TopHeader } from '@/shared/layouts';
import { Card, CardContent, SkeletonLoader, Badge } from '@/shared/components/ui';
import { useAuthStore } from '@stores/authStore';
import { haptics } from '@/lib/telegram/telegramClient';
import { RewardsService } from '../services/rewardsService';
import type { RewardHistoryEntry } from '../services/rewardsService';
import { formatBalance, formatUsd } from '@/shared/utils/balanceFormat';
import { getUserFacingError } from '@/shared/utils/getUserFacingError';
import {
  collectionReadStatus,
  emptyReadState,
  type ReadState,
} from '@/shared/state/uiState';

// PAXI Telegram-native dark console: preserve the approved compact rewards layout and show immutable server-settled rewards only.

const earnActions = [
  { id: 'spin', label: 'Spin Wheel', sub: 'Use Tickets', icon: '🎡', path: '/spin-wheel', color: 'violet' },
  { id: 'mystery', label: 'Mystery Box', sub: 'Open Boxes', icon: '🎁', path: '/mystery-boxes', color: 'gold' },
  { id: 'referral', label: 'Referrals', sub: 'Invite & Earn', icon: '👥', path: '/referral', color: 'success' },
  { id: 'tasks', label: 'Tasks', sub: 'Complete Tasks', icon: '📋', path: '/tasks', color: 'violet' },
  { id: 'marketplace', label: 'Marketplace', sub: 'Buy & Collect', icon: '🛍️', path: '/marketplace', color: 'gold' },
  { id: 'lucky_draw', label: 'Lucky Draw', sub: 'Win Big Rewards', icon: '🎫', path: '/lucky-draw', color: 'success' },
  { id: 'jackpot', label: 'Jackpot', sub: 'Enter the prize pool', icon: '🎰', path: '/jackpot', color: 'gold' },
] as const;

const colorClass: Record<string, string> = {
  gold: 'bg-gold/15 text-gold',
  violet: 'bg-violet/15 text-violet',
  success: 'bg-success/15 text-success',
};

const sourceIcons: Record<string, string> = {
  spin_wheel: '🎡',
  mystery_box: '🎁',
  lucky_draw: '🎫',
  mining: '⛏️',
  ad_reward: '📺',
  referral: '👥',
};

export const RewardsPage: React.FC = () => {
  const navigate = useNavigate();
  const bootstrap = useAuthStore((s) => s.bootstrap);
  const [historyState, setHistoryState] = useState<ReadState<RewardHistoryEntry[]>>(
    () => emptyReadState<RewardHistoryEntry[]>(),
  );

  const loadRewardHistory = useCallback(async () => {
    setHistoryState((previous) => ({
      ...previous,
      status: previous.data === null ? 'loading' : 'refreshing',
      error: null,
    }));

    try {
      const rewards = await RewardsService.getRewardHistory();
      setHistoryState({
        status: collectionReadStatus(rewards),
        data: rewards,
        error: null,
        lastUpdatedAt: Date.now(),
      });
    } catch (err) {
      console.error('Failed to load reward history:', err);
      setHistoryState((previous) => ({
        ...previous,
        // Keep the last successful snapshot visible, but never call it empty.
        status: 'unavailable',
        error: getUserFacingError(
          err,
          'Reward history is temporarily unavailable. Please try again shortly.',
        ),
      }));
    }
  }, []);

  useEffect(() => {
    if (!bootstrap) return;
    void loadRewardHistory();
  }, [bootstrap, loadRewardHistory]);

  if (!bootstrap) {
    return (
      <div className="min-h-screen bg-ink pb-24">
        <TopHeader title="Rewards" showBack onBack={() => navigate('/')} />
        <main className="mx-auto max-w-2xl space-y-4 px-4 py-6">
          <SkeletonLoader count={3} variant="card" height="h-32" />
        </main>
      </div>
    );
  }

  const { wallet, vip, xp } = bootstrap;
  const rewardHistory = historyState.data ?? [];
  const historyUnavailable = historyState.status === 'unavailable';
  const historyLoading = historyState.status === 'loading' && historyState.data === null;

  return (
    <div className="min-h-screen bg-ink pb-24">
      <TopHeader title="Rewards" showBack onBack={() => navigate('/')} />

      <main className="mx-auto max-w-2xl space-y-6 px-4 py-6">
        <Card variant="gradient" padding="lg">
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-paper/65">PTS balance</p>
                <p className="text-3xl font-bold text-gold">
                  {formatBalance(wallet.balancePoints, 0)}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-paper/65">PAXI rewards</p>
                <p className="text-xl font-bold tabular-nums text-violet">{formatBalance(wallet.balanceTokens)}</p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-paper/65">USDT rewards</p>
                <p className="text-xl font-bold tabular-nums text-success">{formatUsd(wallet.balanceUsdt)}</p>
              </div>
              {vip.isActive && (
                <Badge variant="vip" size="sm">
                  👑 {vip.tierName ?? 'VIP'}
                </Badge>
              )}
            </div>

            <div className="border-t border-gold/10 pt-3">
              <div className="mb-1 flex items-center justify-between text-xs text-paper/70">
                <span>Level {xp.currentLevel}</span>
                <span>{formatBalance(xp.currentXp, 0)} XP</span>
              </div>
              <Link to="/level" className="text-xs font-medium text-gold hover:underline">View level progress →</Link>
            </div>
          </CardContent>
        </Card>

        <div>
          <h3 className="mb-3 text-sm font-semibold text-paper">Explore reward activities</h3>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {earnActions.map((action) => (
              <Link
                key={action.id}
                to={action.path}
                onClick={() => haptics.selection()}
                className="flex min-h-14 items-center gap-3 rounded-xl border border-white/8 bg-surface px-3 py-2.5 transition-colors hover:bg-ink"
              >
                <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-base ${colorClass[action.color]}`}>
                  {action.icon}
                </span>
                <div>
                  <p className="text-sm font-medium text-paper">{action.label}</p>
                </div>
              </Link>
            ))}
          </div>
        </div>

        {historyLoading ? (
          <SkeletonLoader variant="card" height="h-40" />
        ) : (
          <>
            {historyUnavailable && (
              <Card variant="default" padding="lg" className="border border-danger/25 bg-danger/5">
                <CardContent className="space-y-3">
                  <div role="alert">
                    <p className="font-semibold text-paper">Reward history is unavailable</p>
                    <p className="mt-1 text-sm text-mist">{historyState.error}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void loadRewardHistory()}
                    className="rounded-lg border border-gold/30 px-3 py-2 text-sm font-semibold text-gold transition-colors hover:bg-gold/10"
                  >
                    Try again
                  </button>
                </CardContent>
              </Card>
            )}

            {rewardHistory.length > 0 ? (
              <Card variant="default" padding="lg">
                <CardContent className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-semibold text-paper">Reward activity</p>
                      <p className="text-xs text-mist">
                        {historyUnavailable
                          ? 'Showing your last saved history while we reconnect.'
                          : 'Completed reward credits and their source.'}
                      </p>
                    </div>
                    {historyState.status === 'refreshing' && (
                      <span className="text-[11px] text-mist" role="status">Updating…</span>
                    )}
                  </div>

                  <div className="space-y-2">
                    {rewardHistory.map((reward) => (
                      <div
                        key={reward.id}
                        className="flex items-center justify-between rounded-lg border border-gold/10 bg-surface p-3"
                      >
                        <div className="flex items-center gap-3">
                          <span className="text-xl">{sourceIcons[reward.source] || '🎁'}</span>
                          <div>
                            <p className="text-sm font-medium text-paper">{reward.label}</p>
                            <p className="text-xs text-mist">{reward.source.replace('_', ' ')}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="text-sm font-bold text-gold">
                            +{reward.value} {reward.currencyType.toUpperCase()}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            ) : !historyUnavailable ? (
              <Card variant="default" padding="lg">
                <CardContent className="space-y-2 text-center">
                  <span className="text-3xl">🎁</span>
                  <p className="font-semibold text-paper">No reward activity yet</p>
                  <p className="text-sm text-mist">
                    Your completed tasks, check-ins, campaigns and other eligible activities will appear here.
                  </p>
                </CardContent>
              </Card>
            ) : null}
          </>
        )}
      </main>
    </div>
  );
};

export default RewardsPage;
