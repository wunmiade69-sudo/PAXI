import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useAuthStore } from '@stores/authStore';
import { showRewardedAd } from '@/lib/ads/monetagClient';
import { createStreakRecoveryFlow, type StreakRecoverySnapshot, type StreakRecoveryView } from '../services/streakRecoveryFlow';
import { cancelStreakRecovery, completeStreakRecovery, getStreakRecovery, startStreakRecovery, startStreakRecoveryAd } from '../services/streakRecoveryService';

const actionClass = 'min-h-11 rounded-xl px-4 py-3 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold disabled:cursor-not-allowed disabled:opacity-50';

function utcTime(value: string): string {
  return new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
}

export function recoveryStatusCopy(snapshot: StreakRecoverySnapshot): string {
  if (snapshot.restored && !snapshot.eligible) return `Your ${snapshot.restoredStreak}-day streak has been restored. Check your daily check-in below.`;
  if (!snapshot.available) return 'Streak recovery is unavailable right now. Please try again later.';
  if (snapshot.status === 'failed') return 'We couldn’t confirm the ads, so this attempt did not restore your streak.';
  if (snapshot.status === 'expired') return 'This recovery expired. Any ads from that attempt can’t be reused.';
  if (snapshot.status === 'cancelled') return 'This recovery was cancelled. You can start again when a recovery is available.';
  if (snapshot.usedThisMonth >= snapshot.monthlyLimit) return 'You’ve used all your recoveries this month. They reset next month.';
  if (!snapshot.eligible && !snapshot.pendingAd) return 'No missed day can be restored right now. Keep your daily check-ins going.';
  if (snapshot.pendingAd) return 'Your last ad is being checked. Tap Check status to update your progress.';
  if (snapshot.pendingAd === null) return 'We can’t check your last ad yet. Refresh your progress before continuing.';
  if (snapshot.status === 'pending' && snapshot.verifiedAds === snapshot.requiredAds) return 'All 3 ads are confirmed. Tap Restore streak to finish.';
  return 'Watch 3 ads one at a time, then restore your streak.';
}

export function StreakRecoveryContent({ view, onWatch, onRefresh, onComplete, onCancel }: {
  view: StreakRecoveryView;
  onWatch: () => void;
  onRefresh: () => void;
  onComplete: () => void;
  onCancel: () => void;
}) {
  const snapshot = view.snapshot;
  const busy = !['ready', 'error'].includes(view.phase);
  const needsStatus = view.phase === 'error';
  const activeAttempt = snapshot?.status === 'pending';
  const verified = snapshot?.verifiedAds;
  const complete = activeAttempt && verified === snapshot.requiredAds;
  const canAct = !busy && !needsStatus && snapshot?.available && snapshot.eligible && snapshot.pendingAd === false;
  const canWatch = canAct && !complete;
  const canStart = Boolean(snapshot?.available && snapshot.eligible && !snapshot.restored);
  const showAdProgress = Boolean(activeAttempt || snapshot?.restored || snapshot?.status === 'completed');

  return (
    <section aria-labelledby="streak-recovery-title" aria-busy={busy} className="rounded-2xl border border-paper/10 bg-surface p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="streak-recovery-title" className="font-display text-base font-semibold text-paper">Streak recovery</h2>
          <p className="mt-1 text-xs leading-5 text-mist">A second chance when you miss a day.</p>
        </div>
        {snapshot && <span className="shrink-0 rounded-full border border-paper/10 bg-ink/50 px-2.5 py-1 text-[10px] font-semibold tabular-nums text-mist">{snapshot.usedThisMonth}/{snapshot.monthlyLimit} this month</span>}
      </div>

      {snapshot && <>
        {showAdProgress && <div className="mt-3 rounded-xl bg-ink/45 p-3">
          <div className="flex items-center justify-between gap-2 text-xs"><span className="text-mist">Ads confirmed</span><strong className="tabular-nums text-paper">{verified}/{snapshot.requiredAds}</strong></div>
          <div className="mt-2 flex gap-1.5" aria-label={`${verified} of ${snapshot.requiredAds} ads confirmed`}>
            {Array.from({ length: snapshot.requiredAds }, (_, index) => <span key={index} className={`h-1.5 flex-1 rounded-full ${index < (verified ?? 0) ? 'bg-success' : 'bg-white/10'}`} />)}
          </div>
        </div>}
        <p className="mt-3 text-sm leading-6 text-mist" role="status" aria-live="polite">{recoveryStatusCopy(snapshot)}</p>
        {activeAttempt && snapshot.expiresAt && <p className="mt-1 text-xs text-mist">Finish before {utcTime(snapshot.expiresAt)}.</p>}
      </>}

      {!snapshot && <p className="mt-3 text-sm text-mist" role="status">{needsStatus ? 'We couldn’t load your recovery status. Try again.' : 'Loading recovery status…'}</p>}

      <div className="mt-3 flex flex-col gap-2">
        {canStart && <button type="button" onClick={complete ? onComplete : onWatch} disabled={!canAct} className={`${actionClass} bg-gold text-ink`}>
          {view.phase === 'starting' ? 'Opening an ad…'
            : view.phase === 'watching' ? 'Finish or close the ad'
              : view.phase === 'completing' ? 'Restoring streak…'
                : complete ? 'Restore streak'
                  : activeAttempt ? 'Watch next ad' : 'Start recovery'}
        </button>}
        <button type="button" onClick={onRefresh} disabled={busy} className={`${actionClass} border border-paper/15 text-paper`}>
          {view.phase === 'checking' ? 'Checking…' : needsStatus ? 'Try again' : snapshot?.pendingAd ? 'Check status' : 'Refresh status'}
        </button>
        {activeAttempt && <button type="button" onClick={onCancel} disabled={busy || needsStatus} className={`${actionClass} text-mist`}>
          {view.phase === 'cancelling' ? 'Cancelling…' : 'Cancel attempt'}
        </button>}
      </div>

      {view.message && <p className={`mt-2 text-xs leading-5 ${needsStatus ? 'text-danger' : 'text-mist'}`} role={needsStatus ? 'alert' : 'status'}>{view.message}</p>}
      <p className="mt-2 text-[11px] text-mist">Missed a day? See the <Link to="/profile" className="font-semibold text-gold underline-offset-2 hover:underline">Guide</Link> for how recovery works.</p>
    </section>
  );
}

export function StreakRecoveryCard() {
  const queryClient = useQueryClient();
  const sessionId = useAuthStore(state => state.sessionId);
  const [view, setView] = useState<StreakRecoveryView>({ snapshot: null, phase: 'loading', message: null });
  const flow = useRef<ReturnType<typeof createStreakRecoveryFlow> | null>(null);

  useEffect(() => {
    setView({ snapshot: null, phase: 'loading', message: null });
    const current = createStreakRecoveryFlow({
      read: getStreakRecovery,
      startAttempt: startStreakRecovery,
      start: startStreakRecoveryAd,
      complete: completeStreakRecovery,
      cancel: cancelStreakRecovery,
      show: showRewardedAd,
      onRestored: () => Promise.all([
        queryClient.invalidateQueries({ queryKey: ['checkins'] }),
        queryClient.invalidateQueries({ queryKey: ['tasks'] }),
        useAuthStore.getState().refreshBootstrap(),
      ]),
    }, setView);
    flow.current = current;
    void current.refresh();
    return () => {
      current.dispose();
      if (flow.current === current) flow.current = null;
    };
  }, [queryClient, sessionId]);

  return <StreakRecoveryContent view={view} onWatch={() => void flow.current?.watch()} onRefresh={() => void flow.current?.refresh()} onComplete={() => void flow.current?.complete()} onCancel={() => void flow.current?.cancel()} />;
}
