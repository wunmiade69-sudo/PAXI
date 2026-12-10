import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useClaimTask, useSubmitSocialTaskEvidence, useTasksByFrequency, useVerifyTelegramTask } from './useTasks';

const fixture = vi.hoisted(() => ({ ownerId: 'account-a', status: 'authenticated', query: null as Record<string, any> | null, mutation: null as Record<string, any> | null, read: vi.fn(), claim: vi.fn(), verify: vi.fn(), submit: vi.fn(), invalidate: vi.fn(), refresh: vi.fn() }));
vi.mock('@stores/authStore', () => {
  const state = () => ({ bootstrap: { profile: { id: fixture.ownerId } }, status: fixture.status, refreshBootstrap: fixture.refresh });
  return { useAuthStore: Object.assign((select: (value: ReturnType<typeof state>) => unknown) => select(state()), { getState: state }) };
});
vi.mock('@tanstack/react-query', () => ({ useQuery: (options: Record<string, unknown>) => { fixture.query = options; return options; }, useQueryClient: () => ({ invalidateQueries: fixture.invalidate }), useMutation: (options: Record<string, unknown>) => { fixture.mutation = options; return options; } }));
vi.mock('../services/taskService', () => ({ getTasksByFrequency: fixture.read, claimTaskReward: fixture.claim, verifyTelegramTask: fixture.verify, submitSocialTaskEvidence: fixture.submit }));
beforeEach(() => { vi.clearAllMocks(); fixture.ownerId = 'account-a'; fixture.status = 'authenticated'; });

describe('account-scoped task queries', () => {
  it('keys by owner, passes a read filter, and keeps an old callback bound to its owner', async () => {
    useTasksByFrequency('daily'); const old = fixture.query!;
    expect(old.queryKey).toEqual(['tasks', 'daily', 'account-a']);
    fixture.ownerId = 'account-b'; useTasksByFrequency('daily');
    expect(fixture.query!.queryKey).toEqual(['tasks', 'daily', 'account-b']);
    await old.queryFn(); expect(fixture.read).toHaveBeenCalledWith('daily', 'account-a');
    expect(old.retry).toBe(false); expect(old.refetchOnWindowFocus).toBe(false);
  });
  it.each(['loading', 'unauthenticated'])('disables reads when status is %s', status => {
    fixture.status = status; useTasksByFrequency('one_time'); expect(fixture.query!.enabled).toBe(false); expect(fixture.read).not.toHaveBeenCalled();
  });
  it('disables reads without a profile owner', () => { fixture.ownerId = ''; useTasksByFrequency('daily'); expect(fixture.query!.enabled).toBe(false); });
  it.each([useClaimTask, useVerifyTelegramTask, useSubmitSocialTaskEvidence])('invalidates every supported frequency after a confirmed action', async hook => {
    hook(); await fixture.mutation!.onSuccess();
    for (const frequency of ['daily', 'weekly', 'one_time']) expect(fixture.invalidate).toHaveBeenCalledWith({ queryKey: ['tasks', frequency] });
  });
  it('sends only the selected task/file to the existing server actions', async () => {
    useClaimTask(); await fixture.mutation!.mutationFn('task-a'); expect(fixture.claim).toHaveBeenCalledWith('task-a');
    useVerifyTelegramTask(); await fixture.mutation!.mutationFn('task-a'); expect(fixture.verify).toHaveBeenCalledWith('task-a');
    const file = {} as File; useSubmitSocialTaskEvidence(); await fixture.mutation!.mutationFn({ taskId: 'task-a', file }); expect(fixture.submit).toHaveBeenCalledWith('task-a', file);
  });
});
