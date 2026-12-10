import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const projectRoot = resolve(process.cwd());
const read = (relativePath: string) => readFileSync(resolve(projectRoot, relativePath), 'utf8');

describe('achievement sharing production guards', () => {
  it('shares only unlocked achievement cards through native or Telegram share flows', () => {
    const component = read('client/src/features/dashboard/components/StreakAchievementBadges.tsx');
    expect(component).toContain('{unlocked &&');
    expect(component).toContain('navigator.share');
    expect(component).toContain('openTelegramLink');
    expect(component).toContain('Share Achievement');
    expect(component).not.toContain('balance');
    expect(component).not.toContain('wallet');
  });

  it('keeps share copy limited to the milestone and achievement name', () => {
    const helper = read('client/src/lib/achievementShare.ts');
    expect(helper).toContain('buildAchievementShareText');
    expect(helper).toContain('buildTelegramAchievementShareLink');
    expect(helper).toContain('ACHIEVEMENT_NAME_LIMIT');
    expect(helper).not.toContain('telegramId');
    expect(helper).not.toContain('usdt');
  });
});
