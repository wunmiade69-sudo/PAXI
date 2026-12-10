import { callAdminFunction } from './adminFunctionClient';

export interface AdminAchievementOverview {
  generatedAt: string;
  stages: {
    code: string;
    requirementType: string;
    requirementValue: string;
    active: boolean;
    hasReward: boolean;
    earnedCount: string;
    collectedCount: string;
  }[];
}

/** Aggregate catalogue health only: no player identities, grants or editing. */
export async function getAdminAchievementOverview(sessionToken: string): Promise<AdminAchievementOverview> {
  const data = await callAdminFunction<AdminAchievementOverview>('admin-achievements', { sessionToken, mode: 'overview' });
  if (!Number.isFinite(Date.parse(data.generatedAt)) || !Array.isArray(data.stages) || data.stages.length > 12
    || data.stages.some(item => !item || typeof item.code !== 'string' || typeof item.requirementType !== 'string'
      || typeof item.requirementValue !== 'string' || !Number.isFinite(Number(item.requirementValue))
      || typeof item.active !== 'boolean' || typeof item.hasReward !== 'boolean'
      || typeof item.earnedCount !== 'string' || !/^\d{1,20}$/.test(item.earnedCount)
      || typeof item.collectedCount !== 'string' || !/^\d{1,20}$/.test(item.collectedCount))
    || new Set(data.stages.map(item => item.code)).size !== data.stages.length) {
    throw new Error('The achievement overview could not be verified. Please refresh.');
  }
  return data;
}
