import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getAdminAchievementOverview } from './adminAchievementService';

const call = vi.hoisted(() => vi.fn());
vi.mock('./adminFunctionClient', () => ({ callAdminFunction: call }));
const row = { code: 'paxi_stage_v1_tasks_1', requirementType: 'stage_v1_tasks_completed', requirementValue: '1', active: false, hasReward: false, earnedCount: '0', collectedCount: '0' };
beforeEach(() => { call.mockReset(); });
describe('aggregate-only admin achievement service', () => {
  it('uses only the read-only overview mode and preserves unpublished/zero counts', async () => {
    call.mockResolvedValue({ generatedAt: '2026-12-04T00:00:00Z', stages: [row] });
    expect((await getAdminAchievementOverview('synthetic-session')).stages[0]).toEqual(row);
    expect(call).toHaveBeenCalledWith('admin-achievements', { sessionToken: 'synthetic-session', mode: 'overview' });
  });
  it.each([
    { generatedAt: 'bad', stages: [row] }, { generatedAt: '2026-12-04T00:00:00Z', stages: {} },
    { generatedAt: '2026-12-04T00:00:00Z', stages: [row, row] },
    ...['-1', 'NaN', '<script>', 5].map(earnedCount => ({ generatedAt: '2026-12-04T00:00:00Z', stages: [{ ...row, earnedCount }] })),
  ])('rejects invalid timestamps, arrays, duplicate codes or fabricated aggregate formats', async data => {
    call.mockResolvedValue(data); await expect(getAdminAchievementOverview('synthetic-session')).rejects.toThrow(/not be verified/);
  });
});
