import { useEffect, useState } from 'react';
import { Card, CardContent, Button, Badge } from '@/shared/components/ui';
import { useAdminStore } from '@stores/adminStore';
import { getAirdropSummary, finalizeSeasonAirdrop, type AirdropSummary } from '../../services/airdropAdminService';

export default function AirdropSection() {
  const sessionToken = useAdminStore((s) => s.sessionToken);
  const canFinalize = useAdminStore((s) => s.hasPermission('settings', 'edit'));
  const [summary, setSummary] = useState<AirdropSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isFinalizing, setIsFinalizing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ usersCredited: number; totalPointsCredited: number } | null>(null);

  const load = async () => {
    if (!sessionToken) return;
    setIsLoading(true);
    setError(null);
    try {
      setSummary(await getAirdropSummary(sessionToken));
    } catch (err: any) {
      setSummary(null);
      setError(err.message || 'Failed to load airdrop summary');
    }
    setIsLoading(false);
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionToken]);

  const handleFinalize = async () => {
    if (!sessionToken || !summary?.season || !canFinalize || isLoading || error) return;
    if (
      !confirm(
        `Finalize ${summary.season.name}'s airdrop?\n\n` +
          `This credits ${summary.totalPoints.toLocaleString()} airdrop points across ${summary.userCount} users straight into their spendable Points balance, ends the season, and permanently unlocks Points → PAXI swapping for everyone.\n\n` +
          `This cannot be undone. Continue?`,
      )
    ) {
      return;
    }
    setIsFinalizing(true);
    setResult(null);
    setError(null);
    try {
      const res = await finalizeSeasonAirdrop(sessionToken, summary.season.id);
      setResult(res);
      await load();
    } catch (err: any) {
      setError(err.message || 'Failed to finalize airdrop');
    }
    setIsFinalizing(false);
  };

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-semibold text-white">🪂 Airdrop Points</h3>
        <p className="text-sm text-mist">
          Users earn airdrop points all season (1/spin, 1/check-in, 1/ad, 3/task, 10/referral,
          2/VIP mining claim) — separate from spendable Points. The Points → PAXI swap stays
          <strong> locked</strong> until you finalize here: that credits everyone's total straight
          into their Points balance and unlocks the swap for good.
        </p>
      </div>

      {error && <div className="rounded-lg border border-red-700 bg-red-950/40 p-3 text-sm text-red-300">{error}</div>}
      {result && (
        <div className="rounded-lg border border-green-700 bg-green-950/40 p-3 text-sm text-green-300">
          ✅ Credited {result.totalPointsCredited.toLocaleString()} points across {result.usersCredited} users. Swap is now unlocked.
        </div>
      )}

      {isLoading ? (
        <p className="text-sm text-mist">Loading…</p>
      ) : !summary?.season ? (
        <p className="text-sm text-mist">{error ? 'Airdrop data unavailable.' : 'No season found.'}</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Card variant="default" padding="md"><CardContent>
              <p className="text-xs text-mist">Season</p>
              <p className="font-bold text-paper">{summary.season.name}</p>
              <Badge variant={summary.season.status === 'active' ? 'success' : 'default'} size="sm">{summary.season.status}</Badge>
            </CardContent></Card>
            <Card variant="default" padding="md"><CardContent>
              <p className="text-xs text-mist">Participants</p>
              <p className="text-xl font-bold text-paper">{summary.userCount.toLocaleString()}</p>
            </CardContent></Card>
            <Card variant="default" padding="md"><CardContent>
              <p className="text-xs text-mist">Total Airdrop Points</p>
              <p className="text-xl font-bold text-gold">{summary.totalPoints.toLocaleString()}</p>
            </CardContent></Card>
            <Card variant="default" padding="md"><CardContent>
              <p className="text-xs text-mist">Swap Status</p>
              <Badge variant={summary.isSwapUnlocked ? 'success' : 'warning'} size="sm">
                {summary.isSwapUnlocked ? '🔓 Unlocked' : '🔒 Locked'}
              </Badge>
            </CardContent></Card>
          </div>

          {summary.season.airdropFinalizedAt ? (
            <p className="text-sm text-mist">
              ✅ Finalized {new Date(summary.season.airdropFinalizedAt).toLocaleString()}
            </p>
          ) : (
            <Button variant="danger" size="lg" fullWidth disabled={!canFinalize || Boolean(error)} isLoading={isFinalizing} onClick={handleFinalize}>
              🏁 Finalize {summary.season.name} Airdrop (irreversible)
            </Button>
          )}

          <div>
            <h4 className="mb-2 text-sm font-bold text-paper">🏆 Top Earners</h4>
            {summary.topEarners.length === 0 ? (
              <p className="text-sm text-mist">No airdrop points earned yet.</p>
            ) : (
              <div className="space-y-1">
                {summary.topEarners.map((e, idx) => (
                  <div key={e.userId} className="flex items-center justify-between rounded-lg border border-slate-700/60 bg-slate-900/40 px-3 py-2 text-sm">
                    <span className="text-mist">#{idx + 1}</span>
                    <span className="font-mono text-xs text-paper">{e.userId.slice(0, 8)}…</span>
                    <span className="text-gold">{e.points.toLocaleString()} pts</span>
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
