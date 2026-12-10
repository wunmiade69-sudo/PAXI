import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthGate } from '@/features/auth/components/AuthGate';
import { isAdminPathname } from '@/features/auth/utils/isAdminPathname';
import { AppRouter } from './AppRouter';

const state = vi.hoisted(() => ({ status: 'idle', shellRenders: 0 }));

// Exercise the actual gate and route table without creating backend/SDK clients.
vi.mock('@/features/auth/hooks/useAuth', () => ({
  useAuth: () => ({ status: state.status, error: null, authenticate: vi.fn(), retry: vi.fn() }),
}));
vi.mock('@/features/auth/hooks/useSessionHeartbeat', () => ({ useSessionHeartbeat: vi.fn() }));
vi.mock('@stores/authStore', () => ({
  useAuthStore: (select: (value: { isAdmin: boolean }) => unknown) => select({ isAdmin: false }),
}));
vi.mock('@stores/adminStore', () => ({
  useAdminStore: (select: (value: { isAdminMode: boolean }) => unknown) => select({ isAdminMode: false }),
}));
vi.mock('@/lib/telegram/telegramClient', () => ({ isTelegramMiniAppContext: () => true }));
vi.mock('@/features/auth/components/AuthLoadingScreen', () => ({
  AuthLoadingScreen: () => <span>player-auth-loading</span>,
}));
vi.mock('@/features/auth/components/AuthErrorScreen', () => ({
  AuthErrorScreen: () => <span>player-auth-error</span>,
}));
vi.mock('react-router-dom', async (importOriginal) => ({
  ...await importOriginal<typeof import('react-router-dom')>(),
  Navigate: ({ to, replace }: { to: string; replace?: boolean }) => (
    <span data-redirect={to} data-replace={String(replace)} />
  ),
}));
vi.mock('@/shared/layouts', async () => {
  const { Outlet } = await import('react-router-dom');
  return {
    AppShell: () => {
      state.shellRenders += 1;
      return <main data-player-shell="true"><Outlet /></main>;
    },
  };
});

const renderAt = (pathname: string, child = <span>protected-player-content</span>) => (
  renderToStaticMarkup(<MemoryRouter initialEntries={[pathname]}><AuthGate>{child}</AuthGate></MemoryRouter>)
);

beforeEach(() => {
  state.status = 'idle';
  state.shellRenders = 0;
});

describe('administrator pathname classification', () => {
  it.each(['/admin', '/admin/', '/admin/auth', '/admin/dashboard', '/admin/unknown/deep', '/ADMIN', '/AdMiN/Auth'])(
    'recognizes the real administrator segment: %s', (pathname) => {
      expect(isAdminPathname(pathname)).toBe(true);
    },
  );

  it.each(['/', '/dashboard', '/administrator', '/admin-tools', '/admins', '/administer/path', '/AdminProfile', '/player/admin'])(
    'does not exempt a player or similarly prefixed path: %s', (pathname) => {
      expect(isAdminPathname(pathname)).toBe(false);
    },
  );
});

describe('actual AuthGate rendering boundary (offline SSR)', () => {
  it.each(['/administrator', '/admin-tools', '/admins', '/AdminProfile'])(
    'keeps unauthenticated prefixed player paths gated: %s', (pathname) => {
      const html = renderAt(pathname);
      expect(html).toContain('player-auth-loading');
      expect(html).not.toContain('protected-player-content');
    },
  );

  it.each(['/admin', '/admin/auth', '/ADMIN/dashboard', '/admin/unknown'])(
    'leaves administrator authentication to its separate route: %s', (pathname) => {
      expect(renderAt(pathname)).toContain('protected-player-content');
    },
  );

  it('does not bypass the player authentication error on a similar prefix', () => {
    state.status = 'error';
    expect(renderAt('/administrator')).toContain('player-auth-error');
    expect(renderAt('/administrator')).not.toContain('protected-player-content');
  });

  it('retains normal authenticated player rendering', () => {
    state.status = 'authenticated';
    expect(renderAt('/wallet')).toContain('protected-player-content');
  });
});

describe('actual AppRouter unknown-route selection (offline SSR)', () => {
  it.each(['/admin/unknown', '/admin/unknown/deep', '/ADMIN/not-a-page'])(
    'redirects unknown admin paths without mounting the player shell: %s', (pathname) => {
      const html = renderAt(pathname, <AppRouter />);
      expect(html).toContain('data-redirect="/admin/auth"');
      expect(html).toContain('data-replace="true"');
      expect(html).not.toContain('data-player-shell');
      expect(state.shellRenders).toBe(0);
    },
  );

  it('retains the authenticated player wildcard and dashboard redirect', () => {
    state.status = 'authenticated';
    const html = renderAt('/administrator', <AppRouter />);
    expect(html).toContain('data-player-shell');
    expect(html).toContain('data-redirect="/dashboard"');
    expect(state.shellRenders).toBe(1);
  });
});
