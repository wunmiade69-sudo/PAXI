import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const projectRoot = resolve(process.cwd(), 'supabase').includes('/client/supabase')
  ? resolve(process.cwd(), '..')
  : resolve(process.cwd());
const read = (relativePath: string) => readFileSync(resolve(projectRoot, relativePath), 'utf8');

describe('dashboard streak restore notice production guards', () => {
  it('reads only the signed-in user restore notice through a scoped RPC', () => {
    const migration = read('supabase/migrations/20261104001000_streak_restore_notice.sql');
    const service = read('client/src/features/dashboard/services/streakRestoreNoticeService.ts');
    expect(migration).toContain('public.current_user_id()');
    expect(migration).toContain('get_my_streak_restore_notice');
    expect(migration).toContain('grant execute on function public.get_my_streak_restore_notice() to authenticated');
    expect(service).toContain("supabase.rpc('get_my_streak_restore_notice')");
  });

  it('shows friendly restore copy and does not credit anything in the UI', () => {
    const component = read('client/src/features/dashboard/components/StreakRestoreNotice.tsx');
    const styles = read('client/src/styles/index.css');
    const dashboard = read('client/src/features/dashboard/pages/DashboardPage.tsx');
    expect(component).toContain('Your streak is back');
    expect(component).toContain('successfully restored your');
    expect(component).not.toContain('admin team successfully restored');
    expect(component).toContain('next daily check-in will continue from there');
    expect(component).not.toContain('wallet');
    expect(component).not.toContain('credit');
    expect(component).toContain('setIsCelebrating(true)');
    expect(component).toContain('paxi-confetti-piece');
    expect(styles).toContain('@media (prefers-reduced-motion: reduce)');
    expect(dashboard).toContain('<StreakRestoreNotice />');
  });
});
