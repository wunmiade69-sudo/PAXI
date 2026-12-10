import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextMoves } from './NextMoves';

const fixture = vi.hoisted(() => ({
  ownerId: 'account-a', status: 'authenticated', error: false, fetching: false,
  query: null as { queryKey: unknown[]; queryFn: () => Promise<unknown>; enabled: boolean; retry: boolean } | null,
  read: vi.fn(), refetch: vi.fn(),
}));
vi.mock('@stores/authStore', () => ({ useAuthStore: (select: (state: unknown) => unknown) => select({ status: fixture.status, bootstrap: { profile: { id: fixture.ownerId }, miningSession: null, checkinToday: null } }) }));
vi.mock('@/features/achievements/services/achievementService', () => ({ getAchievements: fixture.read }));
vi.mock('@/features/tasks/hooks/useTasks', () => ({ useTasksByFrequency: () => ({ isError: fixture.error, isFetching: fixture.fetching, refetch: fixture.refetch, data: [{ id: 'task', title: 'Cached completed task', frequency: 'daily', progress: { userId: fixture.ownerId, completedAt: '2026-12-04T00:00:00Z', claimedAt: null } }] }) }));
vi.mock('@tanstack/react-query', () => ({ useQuery: (query: NonNullable<typeof fixture.query>) => { fixture.query = query; return { isError: fixture.error, isFetching: fixture.fetching, refetch: fixture.refetch, data: [] }; } }));
const render = () => renderToStaticMarkup(<MemoryRouter><NextMoves /></MemoryRouter>);
beforeEach(() => { vi.clearAllMocks(); fixture.ownerId = 'account-a'; fixture.status = 'authenticated'; fixture.error = false; fixture.fetching = false; });

describe('dashboard next actions presentation', () => {
  it('only sets up a scoped read-only achievements query and navigation links', async () => {
    const html = render();
    expect(html).toContain('Your next move'); expect(html).toContain('frequency=daily'); expect(html).toContain('Nothing is claimed automatically');
    expect(fixture.read).not.toHaveBeenCalled(); expect(fixture.refetch).not.toHaveBeenCalled();
    expect(fixture.query).toMatchObject({ queryKey: ['achievements', 'account-a', 'legacy'], enabled: true, retry: false });
    await fixture.query!.queryFn(); expect(fixture.read).toHaveBeenCalledWith('account-a');
  });
  it('suppresses cached actionable hints when reads fail and keeps safe navigation', () => {
    fixture.error = true; const html = render();
    expect(html).toContain('Some activity could not be refreshed'); expect(html).not.toContain('Cached completed task'); expect(html).toContain('View wallet');
  });
  it('labels fetching and prevents repeated refresh through the disabled control', () => {
    fixture.fetching = true; const html = render();
    expect(html).toContain('Loading your recorded activity'); expect(html).toContain('disabled=""');
  });
  it('changes the query scope when accounts change and renders nothing when signed out', () => {
    render(); const old = fixture.query!;
    fixture.ownerId = 'account-b'; render(); expect(fixture.query!.queryKey).toEqual(['achievements', 'account-b', 'legacy']); expect(old.queryKey).toContain('account-a');
    fixture.status = 'unauthenticated'; expect(render()).toBe(''); expect(fixture.query!.enabled).toBe(false);
  });
});
