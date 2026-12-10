import { describe, expect, it, vi } from 'vitest';
import { createStreakRecoveryFlow, type StreakRecoverySnapshot, type StreakRecoveryView } from './streakRecoveryFlow';

const snapshot = (overrides: Partial<StreakRecoverySnapshot> = {}): StreakRecoverySnapshot => ({
  attemptId: 'server-attempt', status: 'pending', available: true,
  eligible: true, reason: 'eligible', verifiedAds: 0, requiredAds: 3,
  usedThisMonth: 0, remainingThisMonth: 4, monthlyLimit: 4, month: '2026-12',
  monthlyResetsAt: '2027-01-01T00:00:00Z', expiresAt: '2026-12-03T00:00:00Z', restored: false, restoredStreak: null,
  pendingAd: false, adStatus: null, ...overrides,
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

function setup() {
  const read = vi.fn<() => Promise<StreakRecoverySnapshot>>().mockResolvedValue(snapshot());
  const start = vi.fn().mockResolvedValue({ trackingId: 'server-id', requestVar: 'server-binding' });
  const startAttempt = vi.fn().mockResolvedValue(snapshot());
  const complete = vi.fn().mockResolvedValue(snapshot({ status: 'completed', restored: true, restoredStreak: 10, verifiedAds: 3, eligible: false }));
  const cancel = vi.fn().mockResolvedValue(snapshot({ status: 'cancelled', eligible: true }));
  const show = vi.fn().mockResolvedValue({ reward_event_type: 'valued' });
  const onRestored = vi.fn().mockResolvedValue(undefined);
  const views: StreakRecoveryView[] = [];
  const flow = createStreakRecoveryFlow({ read, startAttempt, start, complete, cancel, show, onRestored }, view => views.push(view));
  return { flow, read, startAttempt, start, complete, cancel, show, onRestored, views, latest: () => views.at(-1)! };
}

describe('streak recovery interaction behavior', () => {
  it('never starts an ad on load or on SDK completion, and uses only server progress', async () => {
    const context = setup();
    await context.flow.refresh();
    expect(context.start).not.toHaveBeenCalled();
    context.read.mockResolvedValue(snapshot({ verifiedAds: 1 }));
    await context.flow.watch();
    expect(context.start).toHaveBeenCalledTimes(1);
    expect(context.show).toHaveBeenCalledTimes(1);
    expect(context.show).toHaveBeenCalledWith('server-id', 'server-binding');
    expect(context.latest().snapshot?.verifiedAds).toBe(1);
    expect(context.onRestored).not.toHaveBeenCalled();
    // A subsequent user action is required for each next view.
    await context.flow.refresh();
    expect(context.show).toHaveBeenCalledTimes(1);
  });

  it('SDK success without a verified callback stays pending, including after refresh', async () => {
    const context = setup();
    await context.flow.refresh();
    context.read.mockResolvedValueOnce(snapshot()).mockResolvedValue(snapshot({ pendingAd: true, adStatus: 'pending' }));
    await context.flow.watch();
    expect(context.latest().snapshot?.verifiedAds).toBe(0);
    expect(context.latest().snapshot?.restored).toBe(false);
    await context.flow.watch();
    await context.flow.refresh();
    expect(context.show).toHaveBeenCalledTimes(1);
    expect(context.onRestored).not.toHaveBeenCalled();
  });

  it('guards rapid clicks and status reads while one ad is in flight', async () => {
    const context = setup();
    await context.flow.refresh();
    const ad = deferred<unknown>();
    context.show.mockReturnValue(ad.promise);
    const first = context.flow.watch();
    const second = context.flow.watch();
    await Promise.resolve();
    await Promise.resolve();
    await context.flow.refresh();
    expect(context.start).toHaveBeenCalledTimes(1);
    ad.resolve({});
    await Promise.all([first, second]);
    expect(context.show).toHaveBeenCalledTimes(1);
  });

  it('never relaunches a returned tracking ID, even after SDK failure and a status retry', async () => {
    const context = setup();
    await context.flow.refresh();
    context.show.mockRejectedValueOnce(new Error('Provider response was ambiguous'));
    await context.flow.watch();
    expect(context.show).toHaveBeenCalledTimes(1);
    // A delayed/replayed launch response must not reopen the same ad. Server
    // progress remains authoritative; this local set is only an SDK guard.
    await context.flow.refresh();
    await context.flow.watch();
    expect(context.start).toHaveBeenCalledTimes(2);
    expect(context.show).toHaveBeenCalledTimes(1);
    expect(context.latest().phase).toBe('error');
    expect(context.latest().snapshot?.verifiedAds).toBe(0);
    await context.flow.watch();
    expect(context.start).toHaveBeenCalledTimes(2);
    // A new server-issued binding is allowed only after a deliberate status
    // refresh and fresh user action, not automatically after the failed ad.
    context.start.mockResolvedValueOnce({ trackingId: 'different-server-id', requestVar: 'server-binding' });
    await context.flow.refresh();
    await context.flow.watch();
    expect(context.show).toHaveBeenCalledTimes(2);
    expect(context.show).toHaveBeenLastCalledWith('different-server-id', 'server-binding');
  });

  it.each([
    { eligible: false, reason: 'monthly_limit', remainingThisMonth: 0 },
    { eligible: false, reason: 'expired' },
    { eligible: false, reason: 'no_missed_streak' },
    { eligible: true, pendingAd: true },
    { eligible: true, pendingAd: null },
    { available: false },
  ])('does not start for server-blocked state %j', async overrides => {
    const context = setup();
    context.read.mockResolvedValue(snapshot(overrides));
    await context.flow.refresh();
    await context.flow.watch();
    expect(context.start).not.toHaveBeenCalled();
  });

  it('rechecks eligibility before starting when another tab or expiry invalidates it', async () => {
    const context = setup();
    await context.flow.refresh();
    context.read.mockResolvedValue(snapshot({ eligible: false, reason: 'expired' }));
    await context.flow.watch();
    expect(context.start).not.toHaveBeenCalled();
    expect(context.latest().snapshot?.reason).toBe('expired');
  });

  it('handles cancellation/no-fill without losing server progress or automatically reopening', async () => {
    const context = setup();
    await context.flow.refresh();
    context.show.mockRejectedValue(new Error('no fill'));
    context.read.mockResolvedValue(snapshot({ verifiedAds: 1, adStatus: 'failed' }));
    await context.flow.watch();
    expect(context.latest().snapshot?.verifiedAds).toBe(1);
    expect(context.latest().message).toContain('cancelled');
    expect(context.start).toHaveBeenCalledTimes(1);
    expect(context.onRestored).not.toHaveBeenCalled();
  });

  it('requires a successful status retry after an ambiguous start failure', async () => {
    const context = setup();
    await context.flow.refresh();
    context.start.mockRejectedValue(new Error('network response lost'));
    await context.flow.watch();
    await context.flow.watch();
    expect(context.start).toHaveBeenCalledTimes(1);
    expect(context.latest().phase).toBe('error');
    context.read.mockRejectedValueOnce(new Error('offline'));
    await context.flow.refresh();
    await context.flow.watch();
    expect(context.start).toHaveBeenCalledTimes(1);
    context.read.mockResolvedValue(snapshot({ pendingAd: true }));
    await context.flow.refresh();
    expect(context.latest().phase).toBe('ready');
    await context.flow.watch();
    expect(context.start).toHaveBeenCalledTimes(1);
  });

  it('confirms restoration only from the server and refreshes account caches once', async () => {
    const context = setup();
    await context.flow.refresh();
    context.read.mockResolvedValueOnce(snapshot({ verifiedAds: 2 })).mockResolvedValue(snapshot({
      status: 'completed', verifiedAds: 3, restored: true, restoredStreak: 10, eligible: false,
      usedThisMonth: 1, remainingThisMonth: 3,
    }));
    context.onRestored.mockRejectedValue(new Error('cache refresh failed'));
    await context.flow.watch();
    expect(context.latest().snapshot?.restoredStreak).toBe(10);
    expect(context.latest().snapshot?.remainingThisMonth).toBe(3);
    expect(context.latest().phase).toBe('ready');
    await context.flow.refresh();
    await context.flow.watch();
    expect(context.onRestored).toHaveBeenCalledTimes(1);
    expect(context.show).toHaveBeenCalledTimes(1);
  });

  it('cleans up without publishing, opening an ad, or refreshing caches after unmount', async () => {
    const context = setup();
    await context.flow.refresh();
    const pendingStart = deferred<{ trackingId: string; requestVar: string }>();
    context.start.mockReturnValue(pendingStart.promise);
    const watch = context.flow.watch();
    await Promise.resolve();
    await Promise.resolve();
    context.flow.dispose();
    const count = context.views.length;
    pendingStart.resolve({ trackingId: 'late', requestVar: 'late' });
    await watch;
    await context.flow.refresh();
    expect(context.views).toHaveLength(count);
    expect(context.show).not.toHaveBeenCalled();
    expect(context.onRestored).not.toHaveBeenCalled();
  });

  it('starts an attempt only on a deliberate watch click, not an eligibility read', async () => {
    const context = setup();
    context.read.mockResolvedValue(snapshot({ attemptId: null, status: null }));
    await context.flow.refresh();
    expect(context.startAttempt).not.toHaveBeenCalled();
    await context.flow.watch();
    expect(context.startAttempt).toHaveBeenCalledTimes(1);
    expect(context.start).toHaveBeenCalledWith('server-attempt');
    expect(context.show).toHaveBeenCalledTimes(1);
  });

  it('requires a deliberate complete action after the third verified ad', async () => {
    const context = setup();
    context.read.mockResolvedValue(snapshot({ verifiedAds: 3 }));
    await context.flow.refresh();
    expect(context.complete).not.toHaveBeenCalled();
    await context.flow.watch();
    expect(context.start).not.toHaveBeenCalled();
    await context.flow.complete();
    expect(context.complete).toHaveBeenCalledWith('server-attempt');
    expect(context.latest().snapshot?.restored).toBe(true);
    expect(context.onRestored).toHaveBeenCalledTimes(1);
  });

  it('never completes from fewer than three verified views or unavailable verification', async () => {
    const context = setup();
    await context.flow.refresh();
    await context.flow.complete();
    context.read.mockResolvedValue(snapshot({ verifiedAds: 3, available: false }));
    await context.flow.refresh();
    await context.flow.complete();
    expect(context.complete).not.toHaveBeenCalled();
  });

  it('keeps ambiguous completion behind status retry and deduplicates double completion', async () => {
    const context = setup();
    context.read.mockResolvedValue(snapshot({ verifiedAds: 3 }));
    await context.flow.refresh();
    const completion = deferred<StreakRecoverySnapshot>();
    context.complete.mockReturnValue(completion.promise);
    const first = context.flow.complete();
    await context.flow.complete();
    completion.reject(new Error('response lost'));
    await first;
    expect(context.complete).toHaveBeenCalledTimes(1);
    expect(context.latest().phase).toBe('error');
    await context.flow.complete();
    expect(context.complete).toHaveBeenCalledTimes(1);
    expect(context.onRestored).not.toHaveBeenCalled();
  });

  it('cancels on the server without claiming restoration or reopening any ad', async () => {
    const context = setup();
    await context.flow.refresh();
    await context.flow.cancel();
    expect(context.cancel).toHaveBeenCalledWith('server-attempt');
    expect(context.latest().snapshot?.status).toBe('cancelled');
    expect(context.show).not.toHaveBeenCalled();
    expect(context.onRestored).not.toHaveBeenCalled();
  });

  it('does not claim cancellation when another tab already completed the attempt', async () => {
    const context = setup();
    await context.flow.refresh();
    context.cancel.mockResolvedValue(snapshot({ status: 'completed', verifiedAds: 3, restored: true, restoredStreak: 10, eligible: false }));
    await context.flow.cancel();
    expect(context.latest().snapshot?.restored).toBe(true);
    expect(context.latest().message).toContain('did not cancel');
    expect(context.latest().message).not.toContain('attempt cancelled');
    expect(context.onRestored).toHaveBeenCalledTimes(1);
  });

  it('stops cancel/status/ad actions while provider window is open', async () => {
    const context = setup();
    await context.flow.refresh();
    const ad = deferred<unknown>();
    context.show.mockReturnValue(ad.promise);
    const first = context.flow.watch();
    await Promise.resolve();
    await Promise.resolve();
    await context.flow.cancel();
    await context.flow.complete();
    expect(context.cancel).not.toHaveBeenCalled();
    expect(context.complete).not.toHaveBeenCalled();
    ad.resolve({});
    await first;
  });

  it('does not report completed recovery when the complete endpoint returns pending', async () => {
    const context = setup();
    context.read.mockResolvedValue(snapshot({ verifiedAds: 3 }));
    context.complete.mockResolvedValue(snapshot({ verifiedAds: 3 }));
    await context.flow.refresh();
    await context.flow.complete();
    expect(context.latest().snapshot?.restored).toBe(false);
    expect(context.onRestored).not.toHaveBeenCalled();
  });

  it('keeps controls busy until status reconciliation finishes', async () => {
    const context = setup();
    const status = deferred<StreakRecoverySnapshot>();
    context.read.mockReturnValue(status.promise);
    const refresh = context.flow.refresh();
    expect(context.latest().phase).toBe('checking');
    await context.flow.watch();
    expect(context.start).not.toHaveBeenCalled();
    status.resolve(snapshot());
    await refresh;
    expect(context.latest().phase).toBe('ready');
  });

  it('disposes an open ad without post-unmount reconciliation or success feedback', async () => {
    const context = setup();
    await context.flow.refresh();
    const ad = deferred<unknown>();
    context.show.mockReturnValue(ad.promise);
    const watch = context.flow.watch();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    context.flow.dispose();
    const views = context.views.length;
    const reads = context.read.mock.calls.length;
    ad.resolve({ reward_event_type: 'valued' });
    await watch;
    expect(context.views).toHaveLength(views);
    expect(context.read).toHaveBeenCalledTimes(reads);
    expect(context.onRestored).not.toHaveBeenCalled();
  });
});
