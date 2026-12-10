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
  it('uses short plain-language directions and moves the explanation to the guide', () => {
    const html = render(snapshot());
    expect(html).toContain('Streak recovery');
    expect(html).toContain('Watch 3 ads one at a time, then restore your streak.');
    expect(html).toContain('href="/profile"');
    expect(html).not.toContain('closing the ad alone');
    expect(html).not.toContain('provider confirms');
    expect(html).not.toContain('Status: eligible');
  });

  it.each([0, 1, 2, 3])('renders the real server-confirmed ad count %i/3 during an active attempt', verifiedAds => {
    const html = render(snapshot({ verifiedAds }));
    expect(html).toContain(`${verifiedAds}/3`);
    expect(html).toContain(`aria-label="${verifiedAds} of 3 ads confirmed"`);
    expect(html).toContain('2/4 this month');
  });

  it('does not offer recovery or an empty ad counter when no missed day is eligible', () => {
    const html = render(snapshot({ status: null, eligible: false, verifiedAds: 0, attemptId: null, expiresAt: null }));
    expect(html).toContain('No missed day can be restored right now.');
    expect(html).not.toContain('Start recovery');
    expect(html).not.toContain('0/3');
  });

  it('renders server-pending as disabled, with a clear manual status action', () => {
    const html = render(snapshot({ pendingAd: true, adStatus: 'pending' }));
    expect(html).toContain('Your last ad is being checked.');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Watch next ad<\/button>/);
    expect(html).toMatch(/<button(?![^>]*\sdisabled=)[^>]*>Check status<\/button>/);
  });

  it('shows a deliberate Restore action at 3/3 without implying completion', () => {
    const html = render(snapshot({ verifiedAds: 3 }));
    expect(html).toContain('Restore streak</button>');
    expect(html).toContain('All 3 ads are confirmed.');
    expect(html).not.toContain('streak recovery is confirmed');
  });

  it('renders rejection, cancellation, expiry, and unavailable-provider states honestly', () => {
    expect(recoveryStatusCopy(snapshot({ status: 'failed' }))).toContain('couldn’t confirm');
    expect(recoveryStatusCopy(snapshot({ status: 'cancelled' }))).toContain('cancelled');
    expect(recoveryStatusCopy(snapshot({ status: 'expired' }))).toContain('expired');
    expect(recoveryStatusCopy(snapshot({ available: false }))).toContain('unavailable');
    expect(recoveryStatusCopy(snapshot({ usedThisMonth: 4, remainingThisMonth: 0 }))).toContain('all your recoveries');
    expect(render(snapshot({ available: false }))).not.toContain('Start recovery');
  });

  it('keeps stale state disabled after an error and presents Retry status as the safe action', () => {
    const html = render(snapshot(), { phase: 'error', message: 'Unable to verify.' });
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Watch next ad<\/button>/);
    expect(html).toContain('Try again</button>');
    expect(html).toContain('role="alert">Unable to verify.');
  });

  it('renders no fake 0/3 or quota during initial load/error', () => {
    const html = render(null, { phase: 'loading' });
    expect(html).toContain('aria-busy="true"');
    expect(html).not.toContain('0/3');
    expect(html).not.toContain('0/4');
    expect(render(null, { phase: 'error' })).toContain('We couldn’t load your recovery status. Try again.');
  });
});
