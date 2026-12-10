import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { TopHeader } from '@/shared/layouts';
import { Card, CardContent, Badge, SkeletonLoader, EmptyState } from '@/shared/components/ui';
import { haptics } from '@/lib/telegram/telegramClient';
import { EquippedIdentityAvatar } from '@/shared/components/common/EquippedIdentityAvatar';
import { getEquippedAvatarCosmetics, type EquippedAvatarCosmetic } from '@/shared/services/equippedCosmeticService';
import {
  getLeaderboard,
  getMyLeaderboardRank,
  type LeaderboardEntry,
  type LeaderboardMetric,
} from '../services/leaderboardService';

const TABS: { id: LeaderboardMetric; label: string; icon: string; unit: string }[] = [
  { id: 'xp', label: 'XP', icon: '⚡', unit: 'XP' },
  { id: 'paxi_balance', label: 'PAXI', icon: '💎', unit: 'PAXI' },
  { id: 'referrals', label: 'Referrals', icon: '🎯', unit: 'invites' },
  { id: 'airdrop_points', label: 'Airdrop', icon: '🪂', unit: 'pts' },
];

const MEDALS = ['🥇', '🥈', '🥉'];

export const LeaderboardPage: React.FC = () => {
  const navigate = useNavigate();
  const [metric, setMetric] = useState<LeaderboardMetric>('xp');
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [myRank, setMyRank] = useState<{ rank: number | null; value: number } | null>(null);
  const [equippedAvatars, setEquippedAvatars] = useState<Map<string, EquippedAvatarCosmetic>>(new Map());
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    let isMounted = true;
    setIsLoading(true);
    setLoadError(false);
    setEntries([]);
    setMyRank(null);
    Promise.all([getLeaderboard(metric), getMyLeaderboardRank(metric)])
      .then(async ([list, mine]) => {
        const frames = await getEquippedAvatarCosmetics(list.map((entry) => entry.userId)).catch((error) => {
          console.warn('Could not load public equipped leaderboard cosmetics', error);
          return new Map<string, EquippedAvatarCosmetic>();
        });
        if (isMounted) {
          setEntries(list);
          setMyRank(mine);
          setEquippedAvatars(frames);
        }
      })
      .catch(() => { if (isMounted) setLoadError(true); })
      .finally(() => isMounted && setIsLoading(false));
    return () => {
      isMounted = false;
    };
  }, [metric, retryKey]);

  const activeTab = TABS.find((t) => t.id === metric)!;

  return (
    <div className="min-h-screen bg-ink pb-24">
      <TopHeader title="Leaderboard" showBack onBack={() => navigate('/')} />
      <main className="mx-auto max-w-2xl px-4 py-6 space-y-4">
        <div className="flex gap-2 overflow-x-auto pb-1">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => {
                haptics.selection();
                setMetric(tab.id);
              }}
              className={`shrink-0 rounded-full px-4 py-2 text-sm font-medium transition-colors ${
                metric === tab.id ? 'bg-gold text-ink' : 'bg-surface text-mist'
              }`}
            >
              {tab.icon} {tab.label}
            </button>
          ))}
        </div>

        {!isLoading && !loadError && myRank && myRank.rank !== null && (
          <Card variant="gradient" padding="md">
            <CardContent className="flex items-center justify-between">
              <p className="text-sm text-paper/80">Your Rank</p>
              <p className="text-xl font-bold text-paper">
                #{myRank.rank} <span className="text-sm font-normal text-paper/70">· {myRank.value.toLocaleString()} {activeTab.unit}</span>
              </p>
            </CardContent>
          </Card>
        )}

        {isLoading ? (
          <SkeletonLoader count={6} variant="card" height="h-14" />
        ) : loadError ? (
          <EmptyState title="Leaderboard unavailable" description="Rankings could not be loaded. Please try again." icon="⚠️" action={{ label: 'Try again', onClick: () => setRetryKey((key) => key + 1) }} />
        ) : entries.length === 0 ? (
          <EmptyState title="No rankings yet" description="Be the first to climb this leaderboard!" icon={activeTab.icon} />
        ) : (
          <div className="space-y-2">
            {entries.map((entry) => (
              <Card key={entry.userId} variant="default" padding="sm">
                <CardContent className="flex items-center gap-3">
                  <div className="w-8 text-center">
                    {entry.rank <= 3 ? (
                      <span className="text-xl">{MEDALS[entry.rank - 1]}</span>
                    ) : (
                      <span className="text-sm font-semibold text-mist">#{entry.rank}</span>
                    )}
                  </div>
                  <EquippedIdentityAvatar
                    displayName={entry.displayName}
                    photoUrl={entry.photoUrl}
                    cosmetic={equippedAvatars.get(entry.userId)}
                    className="h-9 w-9"
                  />
                  <p className="flex-1 truncate font-medium text-paper">{entry.displayName}</p>
                  <Badge variant="secondary" size="sm">{entry.value.toLocaleString()} {activeTab.unit}</Badge>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </main>
    </div>
  );
};

export default LeaderboardPage;
