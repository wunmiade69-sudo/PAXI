import { describe, expect, it, vi } from 'vitest';
import { createRewardedAdFlow, type RewardedAdView } from './rewardedAdFlow';

const deferred = <T,>() => { let resolve!: (value: T) => void; const promise = new Promise<T>(done => { resolve = done; }); return { resolve, promise }; };
const session = { trackingId: 'synthetic-view', requestVar: 'synthetic-request', rewardAmount: 12, rewardCurrency: 'points', expiresAt: '2026-12-03T23:59:59Z' };
function fixture() {
  let current = true;
  const views: RewardedAdView[] = [];
  const deps = {
    start: vi.fn(async () => session), read: vi.fn(async () => ({ status: 'granted' as 'granted' | 'pending' | 'expired', rewardAmount: 12, rewardCurrency: 'points' })),
    show: vi.fn(async (_id: string, _request: string, _current: () => boolean) => ({ reward_event_type: 'valued' })),
    refreshWallet: vi.fn(async () => {}), isCurrent: () => current, wait: vi.fn(async () => {}),
  };
  const flow = createRewardedAdFlow(deps, view => views.push(view));
  return { flow, deps, views, stale() { current = false; } };
}

describe('one-click rewarded-ad state machine (synthetic server/provider doubles)', () => {
  it('finishes preflight before starting a session and locks repeated taps during preparation', async () => {
    const prepared = deferred<void>(); const order: string[] = []; const views: RewardedAdView[] = []; const f = fixture();
    const flow = createRewardedAdFlow({ ...f.deps, prepare: async () => { order.push('prepare'); await prepared.promise; }, start: async () => { order.push('start'); return f.deps.start(); } }, view => views.push(view));
    const first = flow.watch(); await flow.watch();
    expect(views.at(-1)?.phase).toBe('preparing'); expect(f.deps.start).not.toHaveBeenCalled(); expect(f.deps.show).not.toHaveBeenCalled();
    prepared.resolve(); await first; expect(order).toEqual(['prepare', 'start']); expect(f.deps.start).toHaveBeenCalledTimes(1); expect(f.deps.show).toHaveBeenCalledTimes(1);
  });

  it('creates no session or status reads after failed preparation and never automatically retries', async () => {
    const f = fixture(); const prepare = vi.fn(async () => { throw new Error('Ads could not load. Synthetic network failure.'); });
    const flow = createRewardedAdFlow({ ...f.deps, prepare }, view => f.views.push(view));
    await flow.watch(); await flow.checkStatus();
    expect(f.views.at(-1)).toMatchObject({ phase: 'error', rewardAmount: null, message: 'Ads could not load. Synthetic network failure.' });
    expect(prepare).toHaveBeenCalledTimes(1); expect(f.deps.start).not.toHaveBeenCalled(); expect(f.deps.read).not.toHaveBeenCalled(); expect(f.deps.show).not.toHaveBeenCalled(); expect(f.deps.refreshWallet).not.toHaveBeenCalled();
  });

  it.each(['dispose', 'account'] as const)('does not create a server session if %s changes during preparation', async reason => {
    const f = fixture(); const prepared = deferred<void>();
    const flow = createRewardedAdFlow({ ...f.deps, prepare: () => prepared.promise }, view => f.views.push(view));
    const run = flow.watch(); if (reason === 'dispose') flow.dispose(); else f.stale();
    const count = f.views.length; prepared.resolve(); await run;
    expect(f.views).toHaveLength(count); expect(f.deps.start).not.toHaveBeenCalled(); expect(f.deps.show).not.toHaveBeenCalled();
  });

  it('locks synchronously, uses only the server outcome and never replays after success', async () => {
    const f = fixture();
    const start = deferred<typeof session>(); f.deps.start.mockReturnValueOnce(start.promise);
    const first = f.flow.watch(); const second = f.flow.watch();
    expect(f.deps.start).toHaveBeenCalledTimes(1);
    start.resolve(session); await Promise.all([first, second]);
    expect(f.deps.show).toHaveBeenCalledTimes(1);
    expect(f.views.at(-1)?.phase).toBe('success');
    await f.flow.watch(); expect(f.deps.show).toHaveBeenCalledTimes(1);
    f.flow.reset(); expect(f.deps.show).toHaveBeenCalledTimes(1);
  });

  it('ignores a non-valued SDK payload when the server confirms a reward', async () => {
    const f = fixture(); f.deps.show.mockResolvedValueOnce({ reward_event_type: 'non_valued' });
    await f.flow.watch(); expect(f.views.at(-1)?.phase).toBe('success');
  });

  it('stops after exactly 36 pending reads and permits only a manual status check', async () => {
    const f = fixture(); f.deps.read.mockResolvedValue({ status: 'pending', rewardAmount: 12, rewardCurrency: 'points' });
    await f.flow.watch(); expect(f.deps.read).toHaveBeenCalledTimes(36);
    expect(f.views.at(-1)?.phase).toBe('pending');
    await f.flow.watch(); expect(f.deps.start).toHaveBeenCalledTimes(1);
    await f.flow.checkStatus(); expect(f.deps.read).toHaveBeenCalledTimes(37);
    expect(f.deps.show).toHaveBeenCalledTimes(1);
  });

  it('stops immediately on read failure and retains the tracking ID for manual verification', async () => {
    const f = fixture(); f.deps.read.mockRejectedValueOnce(new Error('offline'));
    await f.flow.watch(); expect(f.deps.read).toHaveBeenCalledTimes(1);
    expect(f.views.at(-1)?.phase).toBe('pending');
    await f.flow.watch(); expect(f.deps.show).toHaveBeenCalledTimes(1);
    await f.flow.checkStatus(); expect(f.views.at(-1)?.phase).toBe('success');
  });

  it('preserves confirmed success when wallet refresh fails', async () => {
    const f = fixture(); f.deps.refreshWallet.mockRejectedValueOnce(new Error('offline'));
    await f.flow.watch(); expect(f.views.at(-1)?.phase).toBe('success');
    expect(f.views.at(-1)?.message).toMatch(/Reward confirmed/);
  });

  it.each(['dispose', 'account'] as const)('ignores a session resolved after %s', async reason => {
    const f = fixture(); const start = deferred<typeof session>(); f.deps.start.mockReturnValueOnce(start.promise);
    const run = f.flow.watch();
    if (reason === 'dispose') f.flow.dispose(); else f.stale();
    const count = f.views.length; start.resolve(session); await run;
    expect(f.views).toHaveLength(count); expect(f.deps.show).not.toHaveBeenCalled();
  });

  it('ignores a granted status resolved after account loss', async () => {
    const f = fixture(); const read = deferred<Awaited<ReturnType<typeof f.deps.read>>>(); f.deps.read.mockReturnValueOnce(read.promise);
    const run = f.flow.watch();
    while (!f.deps.read.mock.calls.length) await Promise.resolve();
    f.stale(); const count = f.views.length;
    read.resolve({ status: 'granted', rewardAmount: 12, rewardCurrency: 'points' }); await run;
    expect(f.views).toHaveLength(count); expect(f.deps.refreshWallet).not.toHaveBeenCalled();
  });

  it('never treats SDK success as credit when the server expires the view', async () => {
    const f = fixture(); f.deps.read.mockResolvedValueOnce({ status: 'expired', rewardAmount: 12, rewardCurrency: 'points' });
    await f.flow.watch(); expect(f.views.at(-1)?.phase).toBe('error'); expect(f.deps.refreshWallet).not.toHaveBeenCalled();
  });
});
