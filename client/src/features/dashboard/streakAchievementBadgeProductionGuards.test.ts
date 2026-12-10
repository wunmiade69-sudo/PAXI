import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const projectRoot = resolve(process.cwd());
const read = (relativePath: string) => readFileSync(resolve(projectRoot, relativePath), 'utf8');

describe('streak achievement badge production guards', () => {
  it('defines the 7, 30, and 100 day milestones in the canonical achievement catalog', () => {
    const migration = read('supabase/migrations/20261106000000_checkin_streak_badges.sql');
    expect(migration).toContain("'checkin_streak_7_badge'");
    expect(migration).toContain("'checkin_streak_30_badge'");
    expect(migration).toContain("'checkin_streak_100_badge'");
    expect(migration).toContain("'checkin_streak'");
    expect(migration).toContain('on conflict (code) do update');
  });

  it('renders badge progress from the live achievement service instead of awarding in the browser', () => {
    const component = read('client/src/features/dashboard/components/StreakAchievementBadges.tsx');
    const dashboard = read('client/src/features/dashboard/pages/DashboardPage.tsx');
    expect(component).toContain('getAchievements()');
    expect(component).toContain('Unlocked');
    expect(component).toContain('View all achievements');
    expect(component).not.toContain('claimAchievementReward');
    expect(component).not.toContain('wallet_adjust_balance');
    expect(dashboard).toContain('<StreakAchievementBadges compact />');
    expect(read('client/src/features/checkins/pages/StreakBadgesPage.tsx')).toContain('<StreakAchievementBadges />');
    expect(read('client/src/app/router/AppRouter.tsx')).toContain('path="/streak-badges"');
  });
});
