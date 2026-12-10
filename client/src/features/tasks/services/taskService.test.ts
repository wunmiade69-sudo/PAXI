import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getTasksByFrequency } from './taskService';

const fixture = vi.hoisted(() => ({
  from: vi.fn(), invoke: vi.fn(), queries: [] as { table: string; calls: unknown[][] }[],
  tasks: [] as Record<string, unknown>[], progress: [] as Record<string, unknown>[], evidence: [] as Record<string, unknown>[], failure: '',
}));
vi.mock('@lib/supabase/supabaseClient', () => ({ supabase: { from: fixture.from, functions: { invoke: fixture.invoke } } }));
vi.mock('@lib/telegram/telegramClient', () => ({ getPaxiLocale: () => 'en' }));
const task = { id: 'task-a', code: 'manual', title: 'Community action', description: null, frequency: 'one_time', requirement_type: 'manual_social_evidence', requirement_value: '1', reward_config_id: 'reward', sort_order: 0, reward_config: { label: 'Configured reward' } };
const progress = (user_id: string) => ({ id: `p-${user_id}`, task_id: task.id, user_id, progress: '1', completed_at: '2026-12-04T00:00:00Z', claimed_at: null, period_start: '2026-12-04', period_end: '2026-12-05' });
const evidence = (id: string, status: string, user_id = 'account-a') => ({ id, task_id: task.id, user_id, status, submitted_at: id === 'new' ? '2026-12-04T02:00:00Z' : '2026-12-04T01:00:00Z', review_note: status === 'rejected' ? 'Please retry' : null });

beforeEach(() => {
  vi.clearAllMocks(); fixture.queries.length = 0; fixture.failure = '';
  fixture.tasks = [task]; fixture.progress = [progress('account-a'), progress('account-b')];
  fixture.evidence = [evidence('new', 'pending'), evidence('old', 'rejected')];
  fixture.from.mockImplementation((table: string) => {
    const query = { table, calls: [] as unknown[][] }; fixture.queries.push(query);
    const data = table === 'tasks' ? fixture.tasks : table === 'user_task_progress' ? fixture.progress : fixture.evidence;
    const builder: Record<string, unknown> = { then: (resolve: (value: unknown) => void) => Promise.resolve({ data, error: fixture.failure === table ? { message: 'Synthetic read unavailable' } : null }).then(resolve) };
    for (const method of ['select', 'eq', 'in', 'order']) builder[method] = (...args: unknown[]) => { query.calls.push([method, ...args]); return builder; };
    return builder;
  });
});

describe('read-only task snapshots', () => {
  it('keeps the newest submission rather than overwriting it with an older rejection', async () => {
    const result = await getTasksByFrequency('one_time', 'account-a');
    expect(result[0]?.socialEvidence).toMatchObject({ id: 'new', status: 'pending', reviewNote: null });
    expect(result[0]?.progress?.userId).toBe('account-a');
    expect(fixture.invoke).not.toHaveBeenCalled();
    for (const table of ['user_task_progress', 'social_task_evidence']) expect(fixture.queries.find(query => query.table === table)?.calls).toContainEqual(['eq', 'user_id', 'account-a']);
    expect(fixture.queries[0]?.calls).toContainEqual(['eq', 'is_active', true]);
    expect(fixture.queries.find(query => query.table === 'social_task_evidence')?.calls).toContainEqual(['order', 'id', { ascending: false }]);
  });
  it('filters mismatched-owner records even if a synthetic response ignores filters', async () => {
    fixture.evidence.unshift(evidence('wrong-owner', 'approved', 'account-b'));
    const result = await getTasksByFrequency('one_time', 'account-a');
    expect(result[0]?.socialEvidence?.id).toBe('new');
    fixture.evidence = [evidence('wrong-owner', 'approved', 'account-b')]; fixture.progress = [progress('account-b')];
    expect((await getTasksByFrequency('one_time', 'account-a'))[0]).toMatchObject({ progress: null, socialEvidence: null });
  });
  it('retains the RLS-scoped no-owner bootstrap API and first row on timestamp ties', async () => {
    fixture.evidence[1]!.submitted_at = fixture.evidence[0]!.submitted_at;
    expect((await getTasksByFrequency('one_time'))[0]?.socialEvidence?.id).toBe('new');
    expect(fixture.invoke).not.toHaveBeenCalled();
  });
  it.each(['daily', 'weekly'] as const)('scopes %s progress to a display period without authorizing a claim', async frequency => {
    await getTasksByFrequency(frequency, 'account-a');
    expect(fixture.queries.find(query => query.table === 'user_task_progress')?.calls.some(call => call[0] === 'eq' && call[1] === 'period_start')).toBe(true);
    expect(fixture.invoke).not.toHaveBeenCalled();
  });
  it.each(['tasks', 'user_task_progress', 'social_task_evidence'])('surfaces %s failure rather than returning confirmed empty progress', async table => {
    fixture.failure = table;
    await expect(getTasksByFrequency('one_time', 'account-a')).rejects.toThrow('Synthetic read unavailable');
  });
  it('does not fetch private records for an empty catalogue', async () => {
    fixture.tasks = [];
    expect(await getTasksByFrequency('one_time', 'account-a')).toEqual([]);
    expect(fixture.queries.map(query => query.table)).toEqual(['tasks']);
  });
});
