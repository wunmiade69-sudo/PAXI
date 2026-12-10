import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '@stores/authStore';
import { showRewardedAd } from '@/lib/ads/monetagClient';
import { createStreakRecoveryFlow, type StreakRecoverySnapshot, type StreakRecoveryView } from '../services/streakRecoveryFlow';
import { cancelStreakRecovery, completeStreakRecovery, getStreakRecovery, startStreakRecovery, startStreakRecoveryAd } from '../services/streakRecoveryService';

const actionClass = 'min-h-11 rounded-xl px-4 py-3 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold disabled:cursor-not-allowed disabled:opacity-50';

function utcTime(value: string): string {
  return new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }).format(new Date(value)) + ' UTC';
}

export function recoveryStatusCopy(snapshot: StreakRecoverySnapshot): string {
  if (snapshot.restored && !snapshot.eligible) return `This ${snapshot.restoredStreak}-day streak recovery is confirmed by the server. See your daily check-in status below.`;
  if (!snapshot.available) return 'Server-side ad verification is unavailable. Recovery ads cannot be started right now.';
  if (snapshot.status === 'failed') return 'An ad was rejected or could not be verified. This attempt cannot recover your streak. You may start again only if the server still allows it.';
  if (snapshot.status === 'expired') return 'This attempt expired. Its verified views cannot be reused. Check eligibility before starting again.';
  if (snapshot.status === 'cancelled') return 'This attempt was cancelled. Its views cannot be reused. A new attempt needs three new verified ads.';
  if (snapshot.usedThisMonth >= snapshot.monthlyLimit) return 'You have used all four recoveries for this UTC calendar month.';
  if (!snapshot.eligible) return 'The server says there is no eligible missed streak to recover right now.';
  if (snapshot.pendingAd) return 'Your ad is awaiting server verification. Do not watch another ad yet. Use Check verification to refresh its status.';
  if (snapshot.pendingAd === null) return 'Pending-ad status is unavailable. Refresh status before requesting an ad; no view has been assumed.';
  if (snapshot.status === 'pending' && snapshot.verifiedAds === snapshot.requiredAds) return 'Three qualifying rewarded ad views are verified. Select Recover streak to request the final server check.';
  return 'Recovery is currently eligible. Watch each ad separately, then recover after all three are verified. Checking in first may end this recovery eligibility.';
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

  return (
    <section aria-labelledby="streak-recovery-title" aria-busy={busy} className="rounded-2xl border border-paper/10 bg-surface p-4 sm:p-5">
      <h2 id="streak-recovery-title" className="font-display text-lg font-semibold text-paper">Recover a missed streak</h2>
      <p className="mt-1 text-sm leading-6 text-mist">Three provider-confirmed rewarded ad views per recovery. Up to four recoveries per UTC calendar month. Each ad requires your tap; none run automatically.</p>

      {snapshot && <>
        <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
          <div className="rounded-xl bg-ink/40 p-3">
            <dt className="text-mist">{snapshot.status === 'completed' ? 'Last recovery verified ads' : 'Server-verified ads'}</dt>
            <dd className="mt-1 text-lg font-semibold tabular-nums text-paper" aria-label={`${verified} of ${snapshot.requiredAds} ads verified`}>{verified}/{snapshot.requiredAds}</dd>
          </div>
          <div className="rounded-xl bg-ink/40 p-3">
            <dt className="text-mist">Recoveries · {snapshot.month ? `${snapshot.month} UTC` : 'current UTC calendar month'}</dt>
            <dd className="mt-1 font-medium tabular-nums text-paper">{snapshot.usedThisMonth}/{snapshot.monthlyLimit} used · {snapshot.remainingThisMonth === null ? 'remaining unavailable' : `${snapshot.remainingThisMonth} remaining`}</dd>
          </div>
        </dl>
        {snapshot.monthlyResetsAt && <p className="mt-2 text-sm text-mist">Monthly allowance resets <time dateTime={snapshot.monthlyResetsAt}>{utcTime(snapshot.monthlyResetsAt)}</time>.</p>}
        {activeAttempt && snapshot.expiresAt && <p className="mt-2 text-sm text-mist">Attempt expires <time dateTime={snapshot.expiresAt}>{utcTime(snapshot.expiresAt)}</time>. Verification must finish before expiry.</p>}
        <p className="mt-3 text-sm leading-6 text-mist" role="status" aria-live="polite">{recoveryStatusCopy(snapshot)}</p>
        {snapshot.reason && <p className="mt-1 break-words text-sm text-mist">Server eligibility: {snapshot.reason.replaceAll('_', ' ')}.</p>}
      </>}

      {!snapshot && <p className="mt-3 text-sm text-mist" role="status">{needsStatus ? 'Server status is unavailable. Progress and monthly allowance are not assumed.' : 'Loading server eligibility and monthly allowance…'}</p>}

      <div className="mt-4 flex flex-col gap-2">
        {(!snapshot?.restored || snapshot.eligible) && <button type="button" onClick={complete ? onComplete : onWatch} disabled={!canAct || (!complete && !canWatch)} className={`${actionClass} bg-gold text-ink`}>
          {view.phase === 'starting' ? 'Preparing one ad…'
            : view.phase === 'watching' ? 'Ad open — finish or close in the provider'
              : view.phase === 'completing' ? 'Confirming recovery…'
                : complete ? 'Recover streak'
                  : activeAttempt ? 'Watch next ad' : 'Start recovery · watch one ad'}
        </button>}
        <button type="button" onClick={onRefresh} disabled={busy} className={`${actionClass} border border-paper/15 text-paper`}>
          {view.phase === 'checking' ? 'Checking server…' : needsStatus ? 'Retry status' : snapshot?.pendingAd ? 'Check verification' : 'Refresh server status'}
        </button>
        {activeAttempt && <button type="button" onClick={onCancel} disabled={busy || needsStatus} className={`${actionClass} text-mist`}>
          {view.phase === 'cancelling' ? 'Cancelling…' : 'Cancel recovery attempt'}
        </button>}
      </div>

      {view.message && <p className={`mt-3 text-sm leading-6 ${needsStatus ? 'text-danger' : 'text-mist'}`} role={needsStatus ? 'alert' : 'status'}>{view.message}</p>}
      <p className="mt-3 text-sm leading-6 text-mist">Only qualifying views confirmed by the provider on our server count; closing the ad alone is not verification. This is not proof of full-video viewing. Verification may be delayed; check status manually. Recovery ads do not award ordinary ad Points or claim today’s check-in. Cancel ends the attempt, not the provider’s open window.</p>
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
