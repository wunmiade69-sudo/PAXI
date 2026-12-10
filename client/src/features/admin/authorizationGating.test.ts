/**
 * Static frontend contract checks for the Phase A authorization repair.
 * These assert that browser controls mirror the server permission contract in
 * tests/backend-authorization/README.md. They do not render React or call a
 * live backend; the server remains the authoritative authorization boundary.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (relativePath: string): string =>
  readFileSync(resolve(process.cwd(), relativePath), 'utf8');

const adminDashboard = read('client/src/features/admin/pages/AdminDashboard.tsx');
const withdrawals = read('client/src/features/admin/components/sections/WithdrawalsSection.tsx');
const bscDeposits = read('client/src/features/admin/components/sections/BscDepositsSection.tsx');
const taskManagement = read('client/src/features/admin/components/sections/TaskManagementSection.tsx');
const teamManagement = read('client/src/features/admin/components/sections/TeamManagementSection.tsx');
const teamService = read('client/src/features/admin/services/teamAdminService.ts');
const adminFunctionClient = read('client/src/features/admin/services/adminFunctionClient.ts');
const miningCurrency = read('client/src/features/mining/utils/miningCurrency.ts');
const miningService = read('client/src/features/mining/services/miningService.ts');

describe('treasury review gating', () => {
  it('gates withdrawal review controls on treasury.approve_withdrawals only', () => {
    expect(withdrawals).toContain(
      "s.hasPermission('treasury', 'approve_withdrawals')",
    );
    // Pool management must never grant review rights in the browser.
    expect(withdrawals).not.toContain('manage_pools');
    // The review action block is gated by the capability flag.
    expect(withdrawals).toContain('isPendingLike && canReview');
  });

  it('gates BSC deposit review controls on treasury.approve_withdrawals only', () => {
    expect(bscDeposits).toMatch(
      /hasPermission\('treasury',\s*'approve_withdrawals'\)/,
    );
    expect(bscDeposits).not.toContain('manage_pools');
    expect(bscDeposits).toContain("canApprove && deposit.reviewStatus === 'pending'");
  });

  it('shows both review queues with treasury.view OR approve_withdrawals', () => {
    expect(adminDashboard).toContain(
      "id: 'withdrawals'",
    );
    expect(adminDashboard).toContain(
      "id: 'bsc_deposits'",
    );
    // Each queue declares the OR alternative for reviewer visibility.
    const queueLines = adminDashboard
      .split('\n')
      .filter((line) => line.includes("alternatePermission: ['treasury', 'approve_withdrawals']"));
    expect(queueLines).toHaveLength(2);
    // Visibility filter honors the alternate permission.
    expect(adminDashboard).toContain('hasPermission(alternateSection, alternateAction)');
  });
});

describe('task permission gating', () => {
  it('uses tasks.view for catalogue/evidence and tasks.edit for writes/review', () => {
    expect(taskManagement).toContain('hasPermission("tasks", "view")');
    expect(taskManagement).toContain('hasPermission("tasks", "edit")');
    // Read-only notice for view-only administrators.
    expect(taskManagement).toContain('Read-only task access');
  });

  it('maps evidence list to view and review to edit in the service', () => {
    expect(adminTaskServiceSource()).toContain(
      "getSocialEvidence()",
    );
    const evidenceListCall = adminTaskServiceSource().slice(
      adminTaskServiceSource().indexOf('getSocialEvidence()'),
      adminTaskServiceSource().indexOf('reviewSocialEvidence('),
    );
    expect(evidenceListCall).toContain("sessionToken('view')");
    const evidenceReviewCall = adminTaskServiceSource().slice(
      adminTaskServiceSource().indexOf('reviewSocialEvidence('),
    );
    expect(evidenceReviewCall).toContain("sessionToken('edit')");
  });
});

describe('team management contracts', () => {
  it('disables self-role and self-status controls', () => {
    expect(teamManagement).toContain('isSelf(member, currentAdminUserId)');
    expect(teamManagement).not.toContain('member.adminUserId === currentAdminUserId');
  });

  it('maps the three role error codes to clear feedback', () => {
    for (const code of [
      'role_assignment_denied',
      'cannot_change_own_role',
      'role_update_conflict',
    ]) {
      expect(teamManagement).toContain(`case '${code}':`);
    }
  });

  it('propagates backend error codes to the UI', () => {
    expect(adminFunctionClient).toContain('error.code = payload.code');
    expect(adminFunctionClient).toContain('getAdminFunctionErrorCode');
  });

  it('offers no retired email/password invite path', () => {
    expect(teamService).not.toContain("method: 'email'");
    expect(teamService).not.toContain('inviteByEmail');
    expect(teamService).toContain("method: 'telegram'");
  });
});

describe('mining currency separation', () => {
  it('labels each currency explicitly', () => {
    expect(miningCurrency).toContain("points: 'PTS'");
    expect(miningCurrency).toContain("tokens: 'PAXI'");
    expect(miningCurrency).toContain("usdt: 'USDT'");
  });

  it('keeps USDT totals separate from points and tokens', () => {
    expect(miningService).toContain('totalUsdt');
    expect(miningService).toContain("currencySnapshot === 'usdt'");
    expect(miningService).toContain('totalPoints');
    expect(miningService).toContain('totalTokens');
  });
});

function adminTaskServiceSource(): string {
  return read('client/src/features/admin/services/adminTaskService.ts');
}
