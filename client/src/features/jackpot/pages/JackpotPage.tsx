import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { TopHeader } from '@/shared/layouts';
import { Card, CardContent, SkeletonLoader, EmptyState } from '@/shared/components/ui';
import { getActiveJackpotPools, getRecentJackpotWinners, type JackpotPool, type JackpotWinner } from '../services/jackpotService';

export const JackpotPage: React.FC = () => {
  const navigate = useNavigate();
  const [pools, setPools] = useState<JackpotPool[]>([]);
  const [winners, setWinners] = useState<JackpotWinner[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    let isMounted = true;
    setIsLoading(true);
    setLoadError(false);
    Promise.all([getActiveJackpotPools(), getRecentJackpotWinners()])
      .then(([p, w]) => {
        if (isMounted) {
          setPools(p);
          setWinners(w);
        }
      })
      .catch(() => { if (isMounted) setLoadError(true); })
      .finally(() => isMounted && setIsLoading(false));
    return () => {
      isMounted = false;
    };
  }, [retryKey]);

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 to-slate-800 pb-24">
      <TopHeader title="Jackpot" showBack onBack={() => navigate('/')} />

      <main className="mx-auto max-w-2xl px-4 py-6 space-y-6">
        {isLoading ? (
          <SkeletonLoader count={3} variant="card" height="h-32" />
        ) : loadError ? (
          <EmptyState title="Jackpot unavailable" description="Pools and recent winners could not be loaded. Please try again." icon="⚠️" action={{ label: 'Try again', onClick: () => setRetryKey((key) => key + 1) }} />
        ) : pools.length === 0 ? (
          <EmptyState
            title="No Active Jackpot"
            description="There's no jackpot pool running right now. Check back soon!"
            icon="💎"
          />
        ) : (
          pools.map((pool) => (
            <Card key={pool.id} variant="gradient" padding="lg" className="text-center">
              <CardContent className="space-y-2">
                <p className="text-sm text-slate-400">{pool.name}</p>
                <div className="break-words text-3xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-yellow-400 to-orange-400 sm:text-5xl">
                  {pool.currentAmount.toLocaleString()} {pool.currency.toUpperCase()}
                </div>
                <p className="text-xs text-slate-500">Growing from spins, purchases &amp; special events</p>
              </CardContent>
            </Card>
          ))
        )}

        <Card variant="default" padding="lg">
          <CardContent className="space-y-3">
            <h3 className="font-semibold text-white">How It Works</h3>
            <div className="space-y-2 text-sm text-slate-400">
              <p>✓ Spin fees, marketplace purchases, and special events fund the pool</p>
              <p>✓ Admin locks the pool and draws a winner when it's ready</p>
              <p>✓ Odds are weighted by how much you've contributed</p>
              <p>✓ Winner receives the full jackpot amount instantly</p>
            </div>
          </CardContent>
        </Card>

        <div>
          <h3 className="mb-4 font-semibold text-white">🏆 Recent Winners</h3>
          {isLoading ? <SkeletonLoader variant="card" height="h-20" /> : loadError ? <p className="text-sm text-slate-400">Recent winners are unavailable.</p> : winners.length === 0 ? (
            <p className="text-sm text-slate-400">No winners yet — be the first!</p>
          ) : (
            <div className="space-y-3">
              {winners.map((winner) => (
                <Card key={winner.id} variant="default" padding="md">
                  <CardContent className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 rounded-full bg-purple-600/20 flex items-center justify-center">
                        <span className="text-lg">🏆</span>
                      </div>
                      <div>
                        <p className="font-medium text-white">{winner.poolName}</p>
                        <p className="text-xs text-slate-400">{new Date(winner.wonAt).toLocaleString()}</p>
                      </div>
                    </div>
                    <p className="font-bold text-yellow-400">
                      +{winner.amountWon.toLocaleString()} {winner.currency.toUpperCase()}
                    </p>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
  );
};

export default JackpotPage;
