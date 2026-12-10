import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const projectRoot = existsSync(resolve(process.cwd(), 'supabase')) ? process.cwd() : resolve(process.cwd(), 'paxi-launch-v2');
const read = (relativePath: string) => readFileSync(resolve(projectRoot, relativePath), 'utf8');

describe('admin streak restore production guards', () => {
  it('uses an audited continuity seed instead of inserting a rewarded check-in', () => {
    const migration = read('supabase/migrations/20261104000000_admin_streak_restore.sql');
    expect(migration).toContain('create table if not exists public.admin_streak_restores');
    expect(migration).toContain("'checkins.streak_restore'");
    expect(migration).toContain("effective_date = v_yesterday");
    expect(migration).toContain('when v_restore.id is not null then v_restore.restored_streak_count + 1');
    expect(migration).not.toContain("insert into public.user_checkins (user_id, checkin_date, streak_count, reward_config_id) values (p_user_id, v_yesterday");
  });

  it('preserves historical permission checks but retires the arbitrary manual mutation', () => {
    const migration = read('supabase/migrations/20261104000000_admin_streak_restore.sql');
    const edgeFunction = read('supabase/functions/admin-streak-restore/index.ts');
    expect(migration).toContain("v_permissions -> 'streaks' ->> 'restore'");
    expect(edgeFunction).not.toMatch(/\.rpc\(['"]admin_restore_user_streak/);
    expect(edgeFunction).toContain("code: 'verified_ads_required'");
    expect(edgeFunction).toContain('}, 410)');
    expect(edgeFunction).toContain('validateAdminSession(supabaseAdmin, sessionToken)');
    expect(edgeFunction).toContain('Invalid or expired admin session');
  });

  it('registers a view-only policy section without an unusable bypass action', () => {
    const dashboard = read('client/src/features/admin/pages/AdminDashboard.tsx');
    const section = read('client/src/features/admin/components/sections/StreakRestoreSection.tsx');
    expect(dashboard).toContain("requiredPermission: ['streaks', 'view']");
    expect(section).toContain('Streak recovery');
    expect(section).toContain('three verified ads');
    expect(section).toContain('four recoveries');
    expect(section).not.toContain('restoreUserStreak');
    expect(section).not.toContain('handleRestore');
  });
});
