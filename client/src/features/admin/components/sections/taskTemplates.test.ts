import { describe, expect, it } from 'vitest';
import { applyTaskTemplate, TASK_TEMPLATES } from './taskTemplates';
import type { TaskDraft } from '../../services/adminTaskService';
const blank: TaskDraft = { code: 'task_new', title: '', description: '', frequency: 'daily', requirementType: 'daily_checkin', requirementValue: 1, rewardConfigId: 'reward', rewardPoolId: 'pool', seasonId: 'season', sortOrder: 0, isActive: true };
describe('supported task templates', () => {
  it.each(TASK_TEMPLATES)('makes $requirementType an inactive draft without changing rewards', template => {
    const result = applyTaskTemplate(blank, template.id);
    expect(result.requirementType).toBe(template.requirementType); expect(result.isActive).toBe(false);
    expect(result.title).toBe(template.title); expect(result.code).not.toBe('task_new');
    expect(result.rewardConfigId).toBe('reward'); expect(result.rewardPoolId).toBe('pool');
    expect(result.seasonId).toBe('season');
    if (template.provider) expect(result.manualSocialTarget?.provider).toBe(template.provider);
  });
  it('preserves administrator copy', () => {
    const draft = { ...blank, title: 'Owner title', description: 'Specific instructions', code: 'owner_code' };
    expect(applyTaskTemplate(draft, 'mining_claim')).toMatchObject({ title: draft.title, description: draft.description, code: draft.code });
  });
  it('does not change an existing record', () => {
    const draft = { ...blank, id: 'existing' }; expect(applyTaskTemplate(draft, 'mining_claim')).toBe(draft);
  });

  it('provides platform-specific policy-safe manual review instructions', () => {
    const expected = {
      linkedin_review: 'connection requests',
      facebook_review: 'Page likes',
      tiktok_review: 'watch time',
      youtube_review: 'sub-for-sub',
      website_review: 'public website',
    };
    for (const [templateId, phrase] of Object.entries(expected)) {
      const template = TASK_TEMPLATES.find(item => item.id === templateId);
      expect(template?.instructions?.toLowerCase()).toContain(phrase.toLowerCase());
    }
  });
  it('keeps the same review target but clears a different provider destination', () => {
    const target = { provider: 'telegram_bot' as const, targetIdentifier: 'PaxiBot', targetLabel: 'PAXI', targetUrl: 'https://t.me/PaxiBot', instructions: 'Show only the action' };
    expect(applyTaskTemplate({ ...blank, manualSocialTarget: target }, 'telegram_bot_review').manualSocialTarget).toBe(target);
    expect(applyTaskTemplate({ ...blank, manualSocialTarget: target }, 'website_review').manualSocialTarget).toEqual({ provider: 'website', targetIdentifier: '', targetLabel: '', targetUrl: '', instructions: TASK_TEMPLATES.find(item => item.id === 'website_review')?.instructions });
  });
});
