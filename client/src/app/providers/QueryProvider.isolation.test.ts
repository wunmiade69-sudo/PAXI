import { isValidElement } from 'react';
import type { QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryProvider } from './QueryProvider';

const fixture = vi.hoisted(() => ({
  status: 'authenticated', profileId: 'account-a' as string | null,
  memo: null as { deps: unknown[]; value: unknown } | null,
  ref: { current: null as unknown },
  effects: [] as Array<() => void>,
}));

// Execute the actual provider's account-lifecycle logic and real QueryClients.
// Hook storage is explicit: this is not a real browser/account-switch test.
vi.mock('react', async (importOriginal) => ({
  ...await importOriginal<typeof import('react')>(),
  useMemo: (create: () => unknown, deps: unknown[]) => {
    if (!fixture.memo || deps.some((dep, index) => !Object.is(dep, fixture.memo?.deps[index]))) {
      fixture.memo = { deps: [...deps], value: create() };
    }
    return fixture.memo.value;
  },
  useRef: () => fixture.ref,
  useEffect: (effect: () => void) => { fixture.effects.push(effect); },
}));
vi.mock('@stores/authStore', () => ({
  useAuthStore: (select: (value: { status: string; bootstrap: { profile: { id: string } } | null }) => unknown) => (
    select({ status: fixture.status, bootstrap: fixture.profileId ? { profile: { id: fixture.profileId } } : null })
  ),
}));
vi.mock('@config/env', () => ({ isDevelopment: false }));
vi.mock('@tanstack/react-query-devtools', () => ({ ReactQueryDevtools: () => null }));

const clients = new Set<QueryClient>();
function renderProvider() {
  const element = QueryProvider({ children: null });
  if (!isValidElement<{ client: QueryClient }>(element)) throw new Error('Expected a QueryClientProvider');
  const client = element.props.client;
  clients.add(client);
  fixture.effects.splice(0).forEach((effect) => { effect(); });
  return { client, key: element.key };
}

beforeEach(() => {
  fixture.status = 'authenticated';
  fixture.profileId = 'account-a';
  fixture.memo = null;
  fixture.ref.current = null;
  fixture.effects.length = 0;
});
afterEach(() => {
  clients.forEach((client) => { client.clear(); });
  clients.clear();
});

describe('actual QueryProvider account isolation with real caches', () => {
  it('retains the current account cache across ordinary bootstrap refreshes', () => {
    const first = renderProvider();
    first.client.setQueryData(['tasks', 'daily'], ['account-a-progress']);
    const next = renderProvider();
    expect(next.client).toBe(first.client);
    expect(next.key).toBe(first.key);
    expect(next.client.getQueryData(['tasks', 'daily'])).toEqual(['account-a-progress']);
  });

  it('does not reuse account-owned keys when a different profile becomes active', () => {
    const first = renderProvider();
    first.client.setQueryData(['mining', 'active-session'], { owner: 'account-a' });
    fixture.profileId = 'account-b';
    const next = renderProvider();
    expect(next.client).not.toBe(first.client);
    expect(next.key).not.toBe(first.key);
    expect(next.client.getQueryData(['mining', 'active-session'])).toBeUndefined();
    expect(first.client.getQueryCache().getAll()).toHaveLength(0);
  });

  it('retires account data before showing an unauthenticated scope', () => {
    const first = renderProvider();
    first.client.setQueryData(['checkins', 'today'], { owner: 'account-a' });
    fixture.status = 'error';
    const unauthenticated = renderProvider();
    expect(unauthenticated.client).not.toBe(first.client);
    expect(unauthenticated.key).toBe('unauthenticated');
    expect(unauthenticated.client.getQueryData(['checkins', 'today'])).toBeUndefined();
    expect(first.client.getQueryCache().getAll()).toHaveLength(0);
  });

  it('does not restore an earlier account cache when that account returns', () => {
    const first = renderProvider();
    first.client.setQueryData(['achievements'], ['old-account-a-data']);
    fixture.profileId = 'account-b';
    renderProvider();
    fixture.profileId = 'account-a';
    const returned = renderProvider();
    expect(returned.client).not.toBe(first.client);
    expect(returned.client.getQueryData(['achievements'])).toBeUndefined();
  });

  it('cancels a retired in-flight query and cannot populate the new cache with its late result', async () => {
    let complete!: (value: string) => void;
    const response = new Promise<string>((resolve) => { complete = resolve; });
    const first = renderProvider();
    const pending = first.client.fetchQuery({ queryKey: ['xp', 'level-progress'], queryFn: () => response }).catch(() => null);
    fixture.profileId = 'account-b';
    const next = renderProvider();
    complete('account-a-private-progress');
    expect(await pending).toBeNull();
    expect(next.client.getQueryData(['xp', 'level-progress'])).toBeUndefined();
    expect(first.client.getQueryCache().getAll()).toHaveLength(0);
  });

  it('does not retire the active client when an effect is set up again', () => {
    const first = renderProvider();
    first.client.setQueryData(['tasks', 'weekly'], ['current-progress']);
    const repeat = renderProvider();
    expect(repeat.client.getQueryData(['tasks', 'weekly'])).toEqual(['current-progress']);
  });

  it('preserves the existing query and zero-mutation-retry defaults', () => {
    const { client } = renderProvider();
    expect(client.getDefaultOptions()).toEqual({
      queries: { staleTime: 30_000, retry: 2, refetchOnWindowFocus: false },
      mutations: { retry: 0 },
    });
  });
});
