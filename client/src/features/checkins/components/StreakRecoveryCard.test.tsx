import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { StreakRecoverySnapshot, StreakRecoveryView } from '../services/streakRecoveryFlow';

vi.mock('@stores/authStore', () => ({ useAuthStore: vi.fn() }));
vi.mock('@/lib/ads/monetagClient', () => ({ showRewardedAd: vi.fn() }));
vi.mock('../services/streakRecoveryService', () => ({
  cancelStreakRecovery: vi.fn(), completeStreakRecovery: vi.fn(), getStreakRecovery: vi.fn(),
  startStreakRecovery: vi.fn(), startStreakRecoveryAd: vi.fn(),
}));

import { recoveryStatusCopy, StreakRecoveryContent } from './StreakRecoveryCard';

const snapshot = (patch: Partial<StreakRecoverySnapshot> = {}): StreakRecoverySnapshot => ({
  attemptId: 'server-attempt', status: 'pending', available: true, eligible: true,
  verifiedAds: 1, requiredAds: 3, usedThisMonth: 2, remainingThisMonth: 2, monthlyLimit: 4,
  month: '2026-12', monthlyResetsAt: '2027-01-01T00:00:00Z', expiresAt: '2026-12-02T12:30:00Z',
  restored: false, restoredStreak: null, pendingAd: false, adStatus: 'verified', reason: 'eligible', ...patch,
});

const render = (value: StreakRecoverySnapshot | null, patch: Partial<StreakRecoveryView> = {}) => renderToStaticMarkup(
  <StreakRecoveryContent view={{ snapshot: value, phase: 'ready', message: null, ...patch }}
    onWatch={vi.fn()} onRefresh={vi.fn()} onComplete={vi.fn()} onCancel={vi.fn()} />,
);

describe('streak recovery accessible presentation', () => {
  it('describes provider-qualified views without claiming full-video completion', () => {
    const html = render(snapshot());
    expect(html).toContain('Three provider-confirmed rewarded ad views per recovery');
    expect(html).toContain('Only qualifying views confirmed by the provider on our server count');
    expect(html).toContain('closing the ad alone is not verification');
    expect(html).toContain('This is not proof of full-video viewing');
    expect(html).not.toContain('server-verified ad completions');
    expect(recoveryStatusCopy(snapshot({ verifiedAds: 3 }))).toContain('qualifying rewarded ad views are verified');
  });

  it.each([0, 1, 2, 3])('renders the actual server %i/3 count and monthly allowance', verifiedAds => {
    const html = render(snapshot({ verifiedAds }));
    expect(html).toContain(`${verifiedAds}/3`);
    expect(html).toContain(`aria-label="${verifiedAds} of 3 ads verified"`);
    expect(html).toContain('2/4 used · 2 remaining');
    expect(html).toContain('2026-12 UTC');
    expect(html).toMatch(/dateTime="2026-12-02T12:30:00Z"/i);
    expect(html).toContain('1 Jan 2027, 00:00 UTC');
    expect(html).toContain('none run automatically');
  });

  it('renders server-pending as disabled, with a clear manual verification action', () => {
    const html = render(snapshot({ pendingAd: true, adStatus: 'pending' }));
    expect(html).toContain('awaiting server verification');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Watch next ad<\/button>/);
    expect(html).toMatch(/<button(?![^>]*\sdisabled=)[^>]*>Check verification<\/button>/);
    expect(html).not.toContain('recovery is confirmed');
  });

  it('does not invent missing monthly or pending values', () => {
    const html = render(snapshot({ remainingThisMonth: null, month: null, monthlyResetsAt: null, pendingAd: null }));
    expect(html).toContain('remaining unavailable');
    expect(html).toContain('Pending-ad status is unavailable');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Watch next ad<\/button>/);
  });

  it('shows a deliberate Recover action at 3/3 without implying completed recovery', () => {
    const html = render(snapshot({ verifiedAds: 3 }));
    expect(html).toContain('Recover streak</button>');
    expect(html).toContain('request the final server check');
    expect(html).not.toContain('streak recovery is confirmed');
  });

  it('renders rejection, cancellation, expiry, and unavailable-provider states honestly', () => {
    expect(recoveryStatusCopy(snapshot({ status: 'failed' }))).toContain('rejected');
    expect(recoveryStatusCopy(snapshot({ status: 'cancelled' }))).toContain('cancelled');
    expect(recoveryStatusCopy(snapshot({ status: 'expired' }))).toContain('expired');
    expect(recoveryStatusCopy(snapshot({ available: false }))).toContain('unavailable');
    expect(recoveryStatusCopy(snapshot({ usedThisMonth: 4, remainingThisMonth: 0 }))).toContain('all four');
    expect(render(snapshot({ available: false }))).toMatch(/<button[^>]*disabled=""[^>]*>Watch next ad<\/button>/);
  });

  it('keeps stale state disabled after an error and presents Retry status as the safe action', () => {
    const html = render(snapshot(), { phase: 'error', message: 'Unable to verify.' });
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Watch next ad<\/button>/);
    expect(html).toContain('Retry status</button>');
    expect(html).toContain('role="alert">Unable to verify.');
  });

  it('renders no fake 0/3 or quota during initial load/error', () => {
    const html = render(null, { phase: 'loading' });
    expect(html).toContain('aria-busy="true"');
    expect(html).not.toContain('0/3');
    expect(html).not.toContain('0/4');
    expect(render(null, { phase: 'error' })).toContain('Progress and monthly allowance are not assumed');
  });
});
