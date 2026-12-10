import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppShell } from './AppShell';

type Effect = () => void | (() => void);
type Timer = () => Promise<void>;
const fixture = vi.hoisted(() => ({
  status: 'authenticated',
  accountId: 'offline-account-a',
  effects: [] as Effect[],
  timers: [] as Timer[],
  getStatus: vi.fn(),
  claim: vi.fn(),
  show: vi.fn(),
  setTimeout: vi.fn(),
  clearTimeout: vi.fn(),
}));

// Capture the real shell's effect for explicit offline lifecycle execution.
// No actual browser, provider SDK, Supabase client or authenticated user is used.
vi.mock('react', async (importOriginal) => ({
  ...await importOriginal<typeof import('react')>(),
  useEffect: (effect: Effect) => { fixture.effects.push(effect); },
}));
vi.mock('@/stores/authStore', () => ({
  useAuthStore: Object.assign((select: (value: unknown) => unknown) => select({ status: fixture.status, bootstrap: { profile: { id: fixture.accountId } } }), {
    getState: () => ({ status: fixture.status, bootstrap: { profile: { id: fixture.accountId } } }),
  }),
}));
vi.mock('@/features/ads/services/adRewardService', () => ({
  getAutomaticAdStatus: fixture.getStatus,
  claimAutomaticAdSlot: fixture.claim,
}));
vi.mock('@/lib/ads/monetagClient', () => ({ showAutomaticInAppAd: fixture.show }));
vi.mock('./BottomNavigation', () => ({ BottomNavigation: () => null }));

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

function mountEffect() {
  AppShell({});
  const effect = fixture.effects[0];
  if (!effect) throw new Error('Shell did not register its scheduling effect');
  return effect();
}

function fireTimer() {
  const callback = fixture.timers[0];
  if (!callback) throw new Error('Shell did not schedule an automatic-ad timer');
  return callback();
}

beforeEach(() => {
  vi.clearAllMocks();
  fixture.status = 'authenticated';
  fixture.accountId = 'offline-account-a';
  fixture.effects.length = 0;
  fixture.timers.length = 0;
  fixture.getStatus.mockResolvedValue({ remainingMs: 250 });
  fixture.claim.mockResolvedValue({ granted: true });
  fixture.show.mockResolvedValue(undefined);
  fixture.setTimeout.mockImplementation((callback: Timer) => {
    fixture.timers.push(callback);
    return 42;
  });
  vi.stubGlobal('window', { setTimeout: fixture.setTimeout, clearTimeout: fixture.clearTimeout });
});

afterEach(() => { vi.unstubAllGlobals(); });

describe('actual AppShell automatic-ad effect lifecycle (offline doubles)', () => {
  it.each(['idle', 'authenticating', 'error'])(
    'does not request an account-owned slot before authentication: %s', (status) => {
      fixture.status = status;
      expect(mountEffect()).toBeUndefined();
      expect(fixture.getStatus).not.toHaveBeenCalled();
      expect(fixture.claim).not.toHaveBeenCalled();
      expect(fixture.show).not.toHaveBeenCalled();
    },
  );

  it('retains the existing one-shot provider launch for a mounted granted slot', async () => {
    mountEffect();
    await Promise.resolve();
    expect(fixture.setTimeout).toHaveBeenCalledWith(expect.any(Function), 250);
    await fireTimer();
    expect(fixture.getStatus).toHaveBeenCalledTimes(1);
    expect(fixture.claim).toHaveBeenCalledTimes(1);
    expect(fixture.show).toHaveBeenCalledTimes(1);
    expect(fixture.setTimeout).toHaveBeenCalledTimes(1);
  });

  it('does not schedule after unmount while status is loading', async () => {
    const status = deferred<{ remainingMs: number }>();
    fixture.getStatus.mockReturnValueOnce(status.promise);
    const cleanup = mountEffect();
    cleanup?.();
    status.resolve({ remainingMs: 0 });
    await Promise.resolve();
    expect(fixture.setTimeout).not.toHaveBeenCalled();
    expect(fixture.claim).not.toHaveBeenCalled();
    expect(fixture.show).not.toHaveBeenCalled();
  });

  it('clears the pending timer and ignores even an already-queued stale callback', async () => {
    const cleanup = mountEffect();
    await Promise.resolve();
    cleanup?.();
    expect(fixture.clearTimeout).toHaveBeenCalledWith(42);
    await fireTimer();
    expect(fixture.claim).not.toHaveBeenCalled();
    expect(fixture.show).not.toHaveBeenCalled();
  });

  it('does not launch an ad when an in-flight claim resolves after unmount/auth loss', async () => {
    const claim = deferred<{ granted: boolean }>();
    fixture.claim.mockReturnValueOnce(claim.promise);
    const cleanup = mountEffect();
    await Promise.resolve();
    const callback = fireTimer();
    expect(fixture.claim).toHaveBeenCalledTimes(1);
    cleanup?.();
    claim.resolve({ granted: true });
    await callback;
    expect(fixture.show).not.toHaveBeenCalled();
  });

  it('does not launch or reschedule a denied slot', async () => {
    fixture.claim.mockResolvedValueOnce({ granted: false });
    mountEffect();
    await Promise.resolve();
    await fireTimer();
    expect(fixture.show).not.toHaveBeenCalled();
    expect(fixture.setTimeout).toHaveBeenCalledTimes(1);
  });

  it('rejects a queued slot from another account before effect cleanup', async () => {
    mountEffect();
    await Promise.resolve();
    fixture.accountId = 'offline-account-b';
    await fireTimer();
    expect(fixture.claim).not.toHaveBeenCalled();
    expect(fixture.show).not.toHaveBeenCalled();
  });
});
