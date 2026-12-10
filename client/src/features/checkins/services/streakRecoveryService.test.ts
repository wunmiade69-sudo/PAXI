import { beforeEach, describe, expect, it, vi } from 'vitest';

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@lib/supabase/supabaseClient', () => ({ supabase: { functions: { invoke } } }));

import { cancelStreakRecovery, completeStreakRecovery, getStreakRecovery, parseRecoveryAdSession, parseStreakRecoverySnapshot, startStreakRecovery, startStreakRecoveryAd } from './streakRecoveryService';

const response = (overrides: Record<string, unknown> = {}) => ({
  attemptId: 'server-attempt', status: 'pending', available: true, eligible: true,
  verifiedAds: 1, requiredAds: 3, monthlyUsed: 1, monthlyLimit: 4,
  expiresAt: '2026-12-02T12:30:00Z', restoredStreakCount: 12,
  ...overrides,
});

beforeEach(() => { invoke.mockReset(); });

describe('streak recovery server contract', () => {
  it('maps progress from the server without manufacturing absent quota or pending metadata', () => {
    const value = parseStreakRecoverySnapshot(response());
    expect(value.verifiedAds).toBe(1);
    expect(value.usedThisMonth).toBe(1);
    expect(value.remainingThisMonth).toBeNull();
    expect(value.month).toBeNull();
    expect(value.pendingAd).toBeNull();
    expect(value.restored).toBe(false);
    expect(value.restoredStreak).toBeNull();
  });

  it('uses UTC month/quota/eligibility/pending metadata exactly when provided by the server', () => {
    const value = parseStreakRecoverySnapshot(response({
      monthlyRemaining: 3, month: '2026-12', monthlyResetsAt: '2027-01-01T00:00:00Z',
      reason: 'pending_verification', pendingAd: true, adStatus: 'pending',
    }));
    expect(value).toMatchObject({
      remainingThisMonth: 3, month: '2026-12', monthlyResetsAt: '2027-01-01T00:00:00Z',
      reason: 'pending_verification', pendingAd: true, adStatus: 'pending',
    });
  });

  it.each([
    { verifiedAds: 4 }, { verifiedAds: '1' }, { requiredAds: 2 }, { monthlyUsed: -1 },
    { monthlyLimit: 8 }, { monthlyRemaining: 4 }, { available: undefined }, { eligible: 'true' },
    { expiresAt: 'invalid' }, { status: 'granted' }, { status: 'completed', verifiedAds: 2 },
    { attemptId: null }, { status: 'completed', verifiedAds: 3, restoredStreakCount: null },
  ])('rejects malformed/inconsistent authoritative fields %j', overrides => {
    expect(() => parseStreakRecoverySnapshot(response(overrides))).toThrow();
  });

  it('only recognizes completed server attempts as a restored streak', () => {
    expect(parseStreakRecoverySnapshot(response({ status: 'completed', verifiedAds: 3 })).restoredStreak).toBe(12);
    expect(parseStreakRecoverySnapshot(response({ status: 'failed', verifiedAds: 2 })).restored).toBe(false);
  });

  it('supports the no-attempt status response without inventing a recovery or expiry', () => {
    const value = parseStreakRecoverySnapshot(response({
      attemptId: null, status: null, verifiedAds: 0, expiresAt: null, restoredStreakCount: null,
      pendingAd: false, adStatus: null, monthlyUsed: 0, monthlyRemaining: 4,
    }));
    expect(value).toMatchObject({ attemptId: null, status: null, restored: false, verifiedAds: 0, expiresAt: null, remainingThisMonth: 4 });
  });

  it('requires a server-issued recovery ad binding and available verification', () => {
    const value = response({ pendingAd: true, adStatus: 'pending', ad: { trackingId: 'server-ad', requestVar: 'paxi_streak_recovery', expiresAt: '2026-12-02T12:05:00Z' } });
    expect(parseRecoveryAdSession(value)).toEqual({ trackingId: 'server-ad', requestVar: 'paxi_streak_recovery' });
    expect(() => parseRecoveryAdSession({ ...value, available: false })).toThrow();
    expect(() => parseRecoveryAdSession({ ...value, ad: null })).toThrow();
    expect(() => parseRecoveryAdSession({ ...value, status: 'failed' })).toThrow();
  });

  it.each([
    { eligible: false }, { pendingAd: undefined }, { pendingAd: false },
    { adStatus: undefined }, { adStatus: 'verified' }, { verifiedAds: 3 }, { monthlyUsed: 4 },
  ])('refuses an ad launch without current eligible pending state %j', overrides => {
    const value = response({
      pendingAd: true, adStatus: 'pending',
      ad: { trackingId: 'server-ad', requestVar: 'paxi_streak_recovery', expiresAt: '2026-12-02T12:05:00Z' },
      ...overrides,
    });
    expect(() => parseRecoveryAdSession(value)).toThrow('No verified recovery ad session is available');
  });

  it('uses only the dedicated recovery endpoint and sends no client counters, amounts, or identity', async () => {
    invoke.mockResolvedValue({ data: response(), error: null });
    await getStreakRecovery();
    await startStreakRecovery();
    await completeStreakRecovery('server-attempt');
    await cancelStreakRecovery('server-attempt');
    invoke.mockResolvedValue({ data: response({ pendingAd: true, adStatus: 'pending', ad: { trackingId: 'ad', requestVar: 'binding', expiresAt: '2026-12-02T12:05:00Z' } }), error: null });
    await startStreakRecoveryAd('server-attempt');
    expect(invoke.mock.calls).toEqual([
      ['streak-recovery', { body: { action: 'status' } }],
      ['streak-recovery', { body: { action: 'start', requestId: expect.any(String) } }],
      ['streak-recovery', { body: { action: 'complete', attemptId: 'server-attempt' } }],
      ['streak-recovery', { body: { action: 'cancel', attemptId: 'server-attempt' } }],
      ['streak-recovery', { body: { action: 'start_ad', attemptId: 'server-attempt', requestId: expect.any(String) } }],
    ]);
    expect(invoke.mock.calls[1]?.[1].body.requestId).not.toBe(invoke.mock.calls[4]?.[1].body.requestId);
  });

  it('does not synthesize fallback status when the authenticated read fails', async () => {
    invoke.mockResolvedValue({ data: null, error: new Error('offline') });
    await expect(getStreakRecovery()).rejects.toThrow('Recovery is unavailable');
  });
});
