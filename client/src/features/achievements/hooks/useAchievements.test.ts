import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useAchievementBoard, useClaimAchievement, useCollectStageBadge } from './useAchievements';

const fixture = vi.hoisted(() => ({
  ownerId: 'account-a', status: 'authenticated', query: null as Record<string, unknown> | null,
  mutation: null as { mutationFn: (id: string) => Promise<unknown>; onSuccess: () => Promise<void> } | null,
  invalidate: vi.fn(), refresh: vi.fn(), claim: vi.fn(), collect: vi.fn(), board: vi.fn(),
}));
vi.mock('@stores/authStore', () => {
  const getState = () => ({ bootstrap: { profile: { id: fixture.ownerId } }, status: fixture.status, refreshBootstrap: fixture.refresh });
  return { useAuthStore: Object.assign((select: (value: ReturnType<typeof getState>) => unknown) => select(getState()), { getState }) };
});
vi.mock('@tanstack/react-query', () => ({
  useQuery: (options: Record<string, unknown>) => { fixture.query = options; return options; },
  useQueryClient: () => ({ invalidateQueries: fixture.invalidate }),
  useMutation: (options: NonNullable<typeof fixture.mutation>) => { fixture.mutation = options; return options; },
}));
vi.mock('../services/achievementService', () => ({ claimAchievementReward: fixture.claim, collectStageBadge: fixture.collect, getAchievementBoard: fixture.board, getAchievements: vi.fn() }));

beforeEach(() => {
  fixture.ownerId = 'account-a'; fixture.status = 'authenticated'; fixture.query = null; fixture.mutation = null;
  fixture.invalidate.mockReset().mockResolvedValue(undefined); fixture.refresh.mockReset().mockResolvedValue(null);
  fixture.claim.mockReset().mockResolvedValue({ userId: 'account-a' }); fixture.collect.mockReset().mockResolvedValue({ userId: 'account-a' }); fixture.board.mockReset();
});
describe('account-scoped board hooks and late claim responses', () => {
  it('uses distinct account keys, has no focus/reconnect polling, and does not retry reconciliation automatically', () => {
    useAchievementBoard(); const a = fixture.query;
    expect(a).toMatchObject({ queryKey: ['achievements', 'account-a', 'board'], retry: false, refetchOnWindowFocus: false, refetchOnReconnect: false });
    fixture.ownerId = 'account-b'; useAchievementBoard();
    expect(fixture.query?.queryKey).toEqual(['achievements', 'account-b', 'board']);
  });
  it('does not load a board before authentication', () => {
    fixture.status = 'loading_profile'; useAchievementBoard(); expect(fixture.query?.enabled).toBe(false);
  });
  it('does not issue a stale-account collection', async () => {
    useClaimAchievement(); fixture.ownerId = 'account-b';
    expect(() => fixture.mutation!.mutationFn('achievement')).toThrow(/account changed/);
    expect(fixture.claim).not.toHaveBeenCalled();
  });
  it('ignores a late account-A response after switching to account B', async () => {
    useClaimAchievement(); fixture.ownerId = 'account-b'; await fixture.mutation!.onSuccess();
    expect(fixture.invalidate).not.toHaveBeenCalled(); expect(fixture.refresh).not.toHaveBeenCalled();
  });
  it('refreshes only the current owner on a successful collection', async () => {
    useClaimAchievement(); await fixture.mutation!.onSuccess();
    expect(fixture.invalidate).toHaveBeenCalledWith({ queryKey: ['achievements', 'account-a'] });
    expect(fixture.refresh).toHaveBeenCalledTimes(1);
  });
  it('keeps stage collection separate from financial claims/bootstrap refresh', async () => {
    useCollectStageBadge(); await fixture.mutation!.mutationFn('stage'); await fixture.mutation!.onSuccess();
    expect(fixture.collect).toHaveBeenCalledWith('stage', 'account-a');
    expect(fixture.claim).not.toHaveBeenCalled(); expect(fixture.refresh).not.toHaveBeenCalled();
  });
  it('does not collect or invalidate stage data after an account switch', async () => {
    useCollectStageBadge(); fixture.ownerId = 'account-b';
    expect(() => fixture.mutation!.mutationFn('stage')).toThrow(/account changed/);
    await fixture.mutation!.onSuccess(); expect(fixture.collect).not.toHaveBeenCalled(); expect(fixture.invalidate).not.toHaveBeenCalled();
  });
});
