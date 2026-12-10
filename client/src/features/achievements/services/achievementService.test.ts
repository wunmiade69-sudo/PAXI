import { FunctionsHttpError } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { collectStageBadge, getAchievementBoard, getAchievements } from './achievementService';

const mocks = vi.hoisted(() => ({ from: vi.fn(), invoke: vi.fn(), queries: [] as { table: string; filters: unknown[][] }[] }));
vi.mock('@lib/supabase/supabaseClient', () => ({ supabase: { from: mocks.from, functions: { invoke: mocks.invoke } } }));
const row = { id: 'a', code: 'checkin_streak_7_badge', name: '7 days', description: null, category: 'streak', requirement_type: 'checkin_streak', requirement_value: '7', sort_order: 1, reward_config_id: null, reward_pool_id: null, reward_config: null };
const progress = (user_id: string) => ({ id: `p-${user_id}`, user_id, achievement_id: 'a', progress: '7', unlocked_at: '2026-12-04T00:00:00Z', claimed_at: null });

beforeEach(() => {
  mocks.queries.length = 0; mocks.from.mockReset(); mocks.invoke.mockReset();
  mocks.from.mockImplementation((table: string) => {
    const query = { table, filters: [] as unknown[][] }; mocks.queries.push(query);
    const result = table === 'achievements' ? [row] : [progress('account-a'), progress('account-b')];
    const builder: Record<string, unknown> = { then: (resolve: (value: unknown) => void) => Promise.resolve({ data: result, error: null }).then(resolve) };
    for (const method of ['select', 'eq', 'order', 'in']) builder[method] = (...args: unknown[]) => { query.filters.push([method, ...args]); return builder; };
    return builder;
  });
});

describe('achievement board service compatibility and account boundaries', () => {
  it('sends no browser identity/counter to reconciliation, scopes progress reads, and preserves existing achievements', async () => {
    mocks.invoke.mockResolvedValue({ data: { ownerId: 'account-a', syncedAt: '2026-12-04T00:00:00Z', activeStages: 12 }, error: null });
    const result = await getAchievementBoard('account-a');
    expect(mocks.invoke).toHaveBeenCalledTimes(1);
    expect(mocks.invoke).toHaveBeenCalledWith('achievement-board', { body: {} });
    expect(mocks.queries.find(query => query.table === 'user_achievements')?.filters).toContainEqual(['eq', 'user_id', 'account-a']);
    expect(result).toMatchObject({ syncStatus: 'ready', achievements: [{ code: row.code, hasReward: false, rewardLabel: 'Recognition badge', progress: { userId: 'account-a' } }] });
  });
  it.each([401, 403, 404, 503])('keeps the stored achievement list visible when optional sync returns %s', async status => {
    mocks.invoke.mockResolvedValue({ data: null, error: new FunctionsHttpError(new Response('{}', { status })) });
    await expect(getAchievementBoard('account-a')).resolves.toMatchObject({ syncStatus: 'unavailable', achievements: [{ code: row.code }] });
    expect(mocks.from).toHaveBeenCalled();
  });
  it.each([
    { ownerId: 'account-b', syncedAt: '2026-12-04T00:00:00Z', activeStages: 12 },
    { ownerId: 'account-a', syncedAt: 'bad', activeStages: 13 },
  ])('ignores a mismatched or malformed optional stage snapshot', async data => {
    mocks.invoke.mockResolvedValue({ data, error: null });
    await expect(getAchievementBoard('account-a')).resolves.toMatchObject({ syncStatus: 'unavailable', achievements: [{ code: row.code }] });
  });
  it('does not show unpublished stages as ready', async () => {
    mocks.invoke.mockResolvedValue({ data: { ownerId: 'account-a', syncedAt: '2026-12-04T00:00:00Z', activeStages: 0 }, error: null });
    expect((await getAchievementBoard('account-a')).syncStatus).toBe('not_published');
  });
  it('does not require the optional sync timestamp to keep valid achievement records visible', async () => {
    mocks.invoke.mockResolvedValue({ data: { ownerId: 'account-a', activeStages: 12 }, error: null });
    await expect(getAchievementBoard('account-a')).resolves.toMatchObject({ syncStatus: 'ready', syncedAt: null, achievements: [{ code: row.code }] });
  });
  it('does not request any data without an owner', async () => {
    await expect(getAchievementBoard('')).rejects.toThrow(/Sign in/);
    expect(mocks.invoke).not.toHaveBeenCalled();
  });
  it('retains the existing no-argument catalogue API for the streak board', async () => {
    expect((await getAchievements())[0]?.code).toBe(row.code);
    expect(mocks.invoke).not.toHaveBeenCalled();
  });
  it('uses the recognition-only collection route, with no reward amount, key, or caller identity', async () => {
    mocks.invoke.mockResolvedValue({ data: { progress: { ...progress('account-a'), claimed_at: '2026-12-04T00:01:00Z' } }, error: null });
    expect((await collectStageBadge('a', 'account-a')).userId).toBe('account-a');
    expect(mocks.invoke).toHaveBeenCalledWith('achievement-board', { body: { mode: 'collect_badge', achievementId: 'a' } });
  });
  it('rejects an unconfirmed or wrong-account stage collection response', async () => {
    mocks.invoke.mockResolvedValue({ data: { progress: { ...progress('account-b'), claimed_at: '2026-12-04T00:01:00Z' } }, error: null });
    await expect(collectStageBadge('a', 'account-a')).rejects.toThrow(/not confirmed/);
  });
});
