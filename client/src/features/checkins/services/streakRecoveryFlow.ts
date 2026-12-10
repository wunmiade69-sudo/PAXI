/** UI projection of server state. None of these values are incremented locally. */
export interface StreakRecoverySnapshot {
  attemptId: string | null;
  status: 'pending' | 'completed' | 'cancelled' | 'failed' | 'expired' | null;
  available: boolean;
  eligible: boolean;
  reason: string | null;
  verifiedAds: number;
  requiredAds: number;
  usedThisMonth: number;
  remainingThisMonth: number | null;
  monthlyLimit: number;
  month: string | null;
  monthlyResetsAt: string | null;
  expiresAt: string | null;
  restored: boolean;
  restoredStreak: number | null;
  pendingAd: boolean | null;
  adStatus: 'pending' | 'verified' | 'consumed' | 'failed' | 'expired' | null;
}

export interface RecoveryAdSession {
  trackingId: string;
  requestVar: string;
}

export interface StreakRecoveryDependencies {
  read: () => Promise<StreakRecoverySnapshot>;
  startAttempt: () => Promise<StreakRecoverySnapshot>;
  start: (attemptId: string) => Promise<RecoveryAdSession>;
  complete: (attemptId: string) => Promise<StreakRecoverySnapshot>;
  cancel: (attemptId: string) => Promise<StreakRecoverySnapshot>;
  show: (trackingId: string, requestVar: string) => Promise<unknown>;
  onRestored: () => Promise<unknown>;
}

export interface StreakRecoveryView {
  snapshot: StreakRecoverySnapshot | null;
  phase: 'loading' | 'ready' | 'starting' | 'watching' | 'checking' | 'completing' | 'cancelling' | 'error';
  message: string | null;
}

/**
 * One explicit click opens at most one ad. Verification is deliberately manual:
 * there are no watch loops, polling timers, or browser-owned progress counters.
 */
export function createStreakRecoveryFlow(
  dependencies: StreakRecoveryDependencies,
  publish: (view: StreakRecoveryView) => void,
) {
  let view: StreakRecoveryView = { snapshot: null, phase: 'loading', message: null };
  let busy = false;
  let disposed = false;
  let notifiedAttempt: string | null = null;
  // Launch deduplication only, never evidence of completion or earned progress.
  // Even an SDK error cannot make the same server-issued ad safe to relaunch.
  const launchedTrackingIds = new Set<string>();

  function update(patch: Partial<StreakRecoveryView>) {
    if (disposed) return;
    view = { ...view, ...patch };
    publish(view);
  }

  async function apply(snapshot: StreakRecoverySnapshot) {
    if (disposed) return;
    update({ snapshot });
    if (snapshot.restored && snapshot.attemptId && notifiedAttempt !== snapshot.attemptId) {
      notifiedAttempt = snapshot.attemptId;
      // A cache-refresh error cannot undo a confirmed server restoration.
      try { await dependencies.onRestored(); } catch { /* Retry via normal page refresh. */ }
    }
  }

  async function reconcile() {
    await apply(await dependencies.read());
  }

  function canWatch() {
    const snapshot = view.snapshot;
    return snapshot?.available && snapshot.eligible && snapshot.pendingAd === false
      && (snapshot.status !== 'pending' || snapshot.verifiedAds < snapshot.requiredAds);
  }

  function release() {
    busy = false;
    if (view.phase !== 'error') update({ phase: 'ready' });
  }

  return {
    async refresh() {
      if (busy || disposed) return;
      busy = true;
      update({ phase: 'checking', message: null });
      try {
        await reconcile();
      } catch {
        update({ phase: 'error', message: 'Could not verify recovery status. Check your connection and retry status; no progress has been assumed.' });
      } finally {
        release();
      }
    },
    async watch() {
      if (busy || disposed || view.phase === 'error' || !canWatch()) return;
      busy = true; // Synchronous guard also covers double taps before React renders.
      update({ phase: 'starting', message: null });
      try {
        // Eligibility may have changed in another tab or at UTC midnight.
        await reconcile();
        if (disposed || !canWatch()) return;
        update({ phase: 'starting' });
        if (view.snapshot?.status !== 'pending') {
          await apply(await dependencies.startAttempt());
          if (disposed || !canWatch()) return;
          update({ phase: 'starting' });
        }
        const attemptId = view.snapshot?.attemptId;
        if (!attemptId) throw new Error('Server returned no recovery attempt');
        const session = await dependencies.start(attemptId);
        if (disposed) return;
        if (launchedTrackingIds.has(session.trackingId)) {
          throw new Error('This ad was already opened; reconcile server status');
        }
        launchedTrackingIds.add(session.trackingId);
        update({ phase: 'watching' });
        let interrupted = false;
        try {
          await dependencies.show(session.trackingId, session.requestVar);
        } catch {
          interrupted = true;
        }
        if (disposed) return;
        update({ phase: 'checking' });
        // SDK resolve/reject is never proof of a verified view or recovery.
        await reconcile();
        if (!disposed && interrupted && !view.snapshot?.restored) {
          update({ message: 'The ad was closed, cancelled or unavailable, so it may not count. Refresh your progress before trying again.' });
        }
      } catch {
        // A start request may have reached the server despite a lost response.
        // Do not retry an ad blindly; require successful status reconciliation.
        update({ phase: 'error', message: 'We couldn’t confirm your recovery. Refresh your progress before opening another ad.' });
      } finally {
        release();
      }
    },
    async complete() {
      const snapshot = view.snapshot;
      if (busy || disposed || view.phase === 'error' || !snapshot?.available || !snapshot.eligible
        || !snapshot.attemptId || snapshot.status !== 'pending' || snapshot.pendingAd !== false
        || snapshot.verifiedAds !== snapshot.requiredAds) return;
      busy = true;
      update({ phase: 'completing', message: null });
      try {
        await apply(await dependencies.complete(snapshot.attemptId));
      } catch {
        update({ phase: 'error', message: 'Recovery is not confirmed. Retry status before attempting to recover again.' });
      } finally {
        release();
      }
    },
    async cancel() {
      const snapshot = view.snapshot;
      if (busy || disposed || view.phase === 'error' || !snapshot?.attemptId || snapshot.status !== 'pending') return;
      busy = true;
      update({ phase: 'cancelling', message: null });
      try {
        const response = await dependencies.cancel(snapshot.attemptId);
        await apply(response);
        update({ message: response.status === 'cancelled'
          ? 'Recovery attempt cancelled. Its ads cannot be reused for another attempt.'
          : 'The server did not cancel this attempt. Its latest status is shown above.' });
      } catch {
        update({ phase: 'error', message: 'Cancellation could not be confirmed. Retry status before continuing.' });
      } finally {
        release();
      }
    },
    dispose() { disposed = true; },
  };
}
