import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BootstrapResource, UserBootstrapData } from '../types/bootstrap.types';
import { BootstrapDataGate } from './BootstrapDataGate';
import { unavailablePageResources } from '../utils/bootstrapAvailability';
import { AppShell } from '@/shared/layouts/AppShell';

const fixture = vi.hoisted(() => ({ unavailable: [] as BootstrapResource[] }));
vi.mock('@stores/authStore', () => ({
  useAuthStore: (select: (state: unknown) => unknown) => select({
    bootstrap: { profile: { id: 'account-a' }, unavailableResources: fixture.unavailable },
    refreshBootstrap: vi.fn(),
  }),
}));
vi.mock('@/lib/ads/monetagClient', () => ({ showAutomaticInAppAd: vi.fn() }));
vi.mock('@/features/ads/services/adRewardService', () => ({ getAutomaticAdStatus: vi.fn(), claimAutomaticAdSlot: vi.fn() }));
vi.mock('@/lib/telegram/telegramClient', () => ({ haptics: { selection: vi.fn() } }));

const renderAt = (path: string) => renderToStaticMarkup(
  <MemoryRouter initialEntries={[path]}><BootstrapDataGate><span>confirmed-page-content</span></BootstrapDataGate></MemoryRouter>,
);
beforeEach(() => { fixture.unavailable = []; });

describe('bootstrap-backed page availability (actual gate, offline SSR)', () => {
  it('retains confirmed page content without adding an error state', () => {
    expect(renderAt('/wallet')).toContain('confirmed-page-content');
    expect(renderAt('/wallet')).not.toContain('Page data is unavailable');
  });

  it.each(['/wallet', '/dashboard', '/', '/profile', '/rewards', '/marketplace', '/vip', '/spin-wheel', '/lucky-draw', '/WALLET/'])(
    'does not render fake wallet data or its dependent actions at %s', (path) => {
      fixture.unavailable = ['wallet'];
      const html = renderAt(path);
      expect(html).not.toContain('confirmed-page-content');
      expect(html).toContain('Wallet balances');
      expect(html).toContain('Retry page data');
      expect(html).toContain('still signed in');
    },
  );

  it.each(['/checkin', '/tasks', '/achievements', '/notifications', '/inventory', '/leaderboard'])(
    'does not block an independently loaded page for an unrelated wallet failure: %s', (path) => {
      fixture.unavailable = ['wallet'];
      expect(renderAt(path)).toContain('confirmed-page-content');
    },
  );

  it.each([
    ['/dashboard', 'xp'], ['/profile', 'checkinToday'], ['/mining', 'vip'], ['/guilds', 'season'],
    ['/dashboard', 'dailyTasks'], ['/dashboard', 'adEvents'], ['/dashboard', 'miningSession'], ['/debug/status', 'inventory'],
  ] as const)('guards the actual %s dependency %s', (path, resource) => {
    fixture.unavailable = [resource];
    expect(renderAt(path)).not.toContain('confirmed-page-content');
  });

  it('does not mutate the failure markers while selecting route dependencies', () => {
    const bootstrap = { unavailableResources: ['wallet', 'inventory'] } as UserBootstrapData;
    expect(unavailablePageResources('/wallet', bootstrap)).toEqual(['wallet']);
    expect(bootstrap.unavailableResources).toEqual(['wallet', 'inventory']);
  });

  it('keeps real shell navigation and attribution while withholding the affected route', () => {
    fixture.unavailable = ['wallet'];
    const html = renderToStaticMarkup(<MemoryRouter initialEntries={['/wallet']}><Routes>
      <Route element={<AppShell />}><Route path="/wallet" element={<span>unconfirmed-wallet-data</span>} /></Route>
    </Routes></MemoryRouter>);
    expect(html).toContain('Page data is unavailable');
    expect(html).not.toContain('unconfirmed-wallet-data');
    expect(html).toContain('Main navigation');
    expect(html).toContain('href="/mining"');
    expect(html).toContain('PAXI is a product of Adegoke Technologies Limited');
  });
});
