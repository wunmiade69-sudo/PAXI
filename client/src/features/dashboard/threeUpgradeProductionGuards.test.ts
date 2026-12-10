import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const projectRoot = resolve(process.cwd());
const read = (relativePath: string) => readFileSync(resolve(projectRoot, relativePath), 'utf8');

describe('dashboard upgrade production guards', () => {
  it('shows a UTC countdown from server check-in state without client reward authority', () => {
    const countdown = read('client/src/features/dashboard/components/DailyCheckinCountdown.tsx');
    const dashboard = read('client/src/features/dashboard/pages/DashboardPage.tsx');
    expect(countdown).toContain('checkinDate');
    expect(countdown).toContain('getUTCDate() + 1');
    expect(countdown).toContain('Times reset at 00:00 UTC');
    expect(countdown).not.toContain('wallet_adjust_balance');
    expect(dashboard).toContain('<DailyCheckinCountdown checkinDate={bootstrap?.checkinToday?.checkinDate} compact />');
    expect(read('client/src/features/checkins/pages/CheckInPage.tsx')).toContain('<DailyCheckinCountdown checkinDate={today?.checkinDate} showAction={false} />');
    expect(countdown).not.toContain('aria-live');
  });

  it('offers a native-friendly continuation action from the restored-streak notice', () => {
    const notice = read('client/src/features/dashboard/components/StreakRestoreNotice.tsx');
    expect(notice).toContain('Continue your streak');
    expect(notice).toContain('to="/checkin"');
    expect(read('client/src/app/router/AppRouter.tsx')).toContain('<Route path="/checkin" element={<CheckInPage />} />');
    expect(notice).toContain("haptics.selection()");
  });

  it('handles offline and recovered connection states without fabricating data', () => {
    const banner = read('client/src/features/dashboard/components/ConnectionStatusBanner.tsx');
    const dashboard = read('client/src/features/dashboard/pages/DashboardPage.tsx');
    expect(banner).toContain("window.addEventListener('offline'");
    expect(banner).toContain("window.addEventListener('online'");
    expect(banner).toContain('Your balance and rewards are safe');
    expect(banner).not.toContain('mock');
    expect(dashboard).toContain('<ConnectionStatusBanner />');
  });
});
