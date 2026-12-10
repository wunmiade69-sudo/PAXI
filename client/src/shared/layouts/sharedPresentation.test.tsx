import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { AppShell } from './AppShell';
import { BottomNavigation } from './BottomNavigation';
import { BrandFooter } from './BrandFooter';
import { TopHeader } from './TopHeader';
import { Button } from '../components/ui/Button';
import { Card, CardTitle } from '../components/ui/Card';

// Rendering these shared components must not initialize a backend or ad SDK.
vi.mock('@/lib/ads/monetagClient', () => ({ showAutomaticInAppAd: vi.fn() }));
vi.mock('@/features/ads/services/adRewardService', () => ({
  claimAutomaticAdSlot: vi.fn(),
  getAutomaticAdStatus: vi.fn(),
}));
vi.mock('@/stores/authStore', () => ({
  useAuthStore: (select: (state: { status: string }) => unknown) => select({ status: 'idle' }),
}));
vi.mock('@/lib/telegram/telegramClient', () => ({
  haptics: { selection: vi.fn(), impact: vi.fn() },
  backBtn: { show: vi.fn(), hide: vi.fn() },
}));

const source = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');
const attribution = 'PAXI is a product of Adegoke Technologies Limited';

describe('shared PAXI presentation', () => {
  it('places the exact attribution after the live route and before the navigation row', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/wallet']}>
        <Routes>
          <Route element={<AppShell />}>
            <Route path="/wallet" element={<main>Wallet route content</main>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(html).toContain('paxi-shell-scroll');
    expect(html.indexOf('Wallet route content')).toBeLessThan(html.indexOf(attribution));
    expect(html.indexOf(attribution)).toBeLessThan(html.indexOf('<nav'));
    expect(html.match(new RegExp(attribution, 'g'))).toHaveLength(1);
    // A non-shrinking layout row does not overlap the scroll region/footer.
    expect(html).toMatch(/<nav[^>]*class="[^"]*shrink-0/);
    expect(html).not.toMatch(/<nav[^>]*class="[^"]*\bfixed\b/);
    expect(html).toContain('safe-area-inset-bottom');
  });

  it('recognizes the dashboard alias and names the active navigation destination', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/dashboard']}>
        <BottomNavigation items={[
          { id: 'home', label: 'Home', icon: <svg />, path: '/', badge: 0 },
          { id: 'wallet', label: 'Wallet', icon: <svg />, path: '/wallet', badge: 120 },
        ]} />
      </MemoryRouter>,
    );

    expect(html).toContain('aria-label="Main navigation"');
    expect(html).toMatch(/<a[^>]*aria-current="page"[^>]*href="\/"/);
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('99+');
    expect(html).not.toContain('>0<');
    expect(html).toContain('min-h-14');
  });

  it('keeps long header text visible and gives icon controls names and touch targets', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <TopHeader title="A longer account page title" subtitle="Supporting information" showBack
          rightAction={{ icon: <svg />, onClick: () => undefined, label: 'Notifications' }} />
      </MemoryRouter>,
    );

    expect(html).toContain('A longer account page title');
    expect(html).toContain('break-words');
    expect(html).not.toContain('truncate');
    expect(html).toContain('aria-label="Go back"');
    expect(html).toContain('aria-label="Notifications"');
    expect(html).toContain('h-11');
    expect(html).not.toContain('bg-gradient');
    expect(html).not.toContain('shadow-');
  });

  it('uses restrained shared controls while retaining loading/disabled semantics', () => {
    const html = renderToStaticMarkup(<Button size="sm" isLoading>Continue</Button>);
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('disabled=""');
    expect(html).toContain('min-h-11');
    expect(html).toContain('bg-gold text-ink');
    expect(html).toContain('focus-visible:outline-2');
    expect(html).not.toContain('gradient');

    const card = renderToStaticMarkup(<Card variant="gradient"><CardTitle>Account details</CardTitle></Card>);
    expect(card).toContain('font-display text-base');
    expect(card).not.toContain('bg-gradient');
  });

  it('keeps attribution factual without adding readiness or security assurances', () => {
    const html = renderToStaticMarkup(<BrandFooter />);
    expect(html).toContain(attribution);
    expect(html).not.toMatch(/verified|secure|live|guaranteed|2024/i);
  });

  it('bounds only player headings and includes focus and reduced-motion support', () => {
    const css = source('client/src/styles/index.css');
    expect(css).toContain('.paxi-app-shell :where(h1, h2, h3):is(');
    expect(css).toContain('font-size: clamp(1.25rem, 5vw, 1.5rem)');
    expect(css).toContain('height: 100dvh');
    expect(css).toContain(':focus-visible');
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
    expect(css).toContain('transition-duration: 0.01ms !important');
  });

  it('keeps the live browser sign-in page plain while preserving existing auth actions', () => {
    const auth = source('client/src/features/auth/pages/AuthenticationPage.tsx');
    expect(auth).toContain('Open your account');
    expect(auth).toContain('Open PAXI in Telegram');
    expect(auth).toContain('Sign in from this browser');
    expect(auth).toContain('<BrandFooter />');
    for (const ornament of ['access rail', 'Locked destination', 'routeInstrument', 'uppercase', 'OPERATIONS', 'text-4xl']) {
      expect(auth).not.toContain(ornament);
    }
    expect(auth).toContain('void authenticate();');
    expect(auth).toContain('void authenticateWithWidget(payload);');
    expect(auth).toContain("navigate('/dashboard')");
    expect(auth).toContain("error.code !== 'not_in_telegram'");
    expect(auth).toContain('<TelegramLoginWidget onAuth={handleWidgetAuth} />');
  });
});
