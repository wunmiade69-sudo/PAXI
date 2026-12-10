import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import { readSource } from './helpers.mjs';

// Exact source files changed by this review, not all pre-existing branch edits.
export const changedSources = [
  'achievements/pages/AchievementsPage.tsx',
  'ads/services/adRewardService.ts',
  'boosters/pages/BoostersPage.tsx', 'boosters/services/boosterService.ts',
  'dashboard/components/DailyProgressCard.tsx', 'dashboard/components/UserProfileCard.tsx',
  'dashboard/pages/DashboardPage.tsx', 'dashboard/pages/LevelProgressPage.tsx',
  'inventory/pages/InventoryPage.tsx', 'jackpot/pages/JackpotPage.tsx',
  'leaderboard/pages/LeaderboardPage.tsx',
  'lucky-draw/pages/LuckyDrawPage.tsx', 'lucky-draw/services/luckyDrawService.ts',
  'marketplace/services/marketplaceService.ts', 'mining/pages/MiningDashboardPage.tsx',
  'mystery-boxes/pages/MysteryBoxPage.tsx', 'mystery-boxes/services/mysteryBoxService.ts',
  'notifications/components/NotificationList.tsx', 'profile/pages/ProfilePage.tsx',
  'referrals/pages/ReferralPage.tsx',
  'rewards/pages/RewardsPage.tsx', 'rewards/services/rewardsService.ts',
  'spins/pages/SpinWheelPage.tsx', 'spins/services/spinService.ts', 'spins/utils/wheelRotation.ts',
  'tasks/pages/TasksPage.tsx', 'vip/pages/VipPage.tsx', 'vip/services/vipService.ts',
  'wallet/pages/WalletPage.tsx', 'wallet/services/pointsConversionService.ts', 'wallet/services/withdrawService.ts',
].map((path) => `client/src/features/${path}`);

for (const file of changedSources) {
  test(`changed source transpiles without syntax diagnostics: ${file}`, async () => {
    const result = ts.transpileModule(await readSource(file), {
      fileName: file, reportDiagnostics: true,
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, isolatedModules: true },
    });
    assert.deepEqual((result.diagnostics ?? []).filter((item) => item.category === ts.DiagnosticCategory.Error)
      .map((item) => ts.flattenDiagnosticMessageText(item.messageText, '\n')), []);
  });
}

test('source route inventory covers every explicit player route, including aliases and delegated/debug screens', async () => {
  const router = await readSource('client/src/app/router/AppRouter.tsx');
  const file = ts.createSourceFile('AppRouter.tsx', router, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const paths = [];
  const visit = (node) => {
    if (ts.isJsxAttribute(node) && node.name.getText(file) === 'path' && node.initializer && ts.isStringLiteral(node.initializer)) {
      const path = node.initializer.text;
      if (!path.startsWith('/admin') && !path.includes('*')) paths.push(path);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  assert.deepEqual(paths.sort(), ['/', '/dashboard', '/mining', '/checkin', '/streak-badges', '/tasks', '/achievements', '/level', '/notifications',
    '/wallet', '/rewards', '/spin-wheel', '/marketplace', '/referral', '/mystery-boxes', '/jackpot', '/lucky-draw', '/inventory',
    '/profile', '/vip', '/boosters', '/leaderboard', '/guilds', '/debug/status'].sort());
  const imports = [...router.matchAll(/route\(\(\) => import\('(@features\/[^']+|@app\/[^']+)'\), '([^']+)'\)/g)];
  assert.ok(imports.length >= 22);
  for (const [, specifier, name] of imports) {
    const path = specifier.replace('@features/', 'client/src/features/').replace('@app/', 'client/src/app/') + '.tsx';
    assert.match(await readSource(path), new RegExp(`export (?:const|function) ${name}\\b`));
  }
});

test('task card narrow-screen fixes preserve the server-progress and verification handlers', async () => {
  const source = await readSource('client/src/features/tasks/pages/TasksPage.tsx');
  assert.match(source, /flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between/);
  assert.match(source, /min-w-0 flex-col gap-0\.5 break-words/);
  assert.match(source, /overflow-x-auto rounded-full/);
  assert.match(source, /useClaimTask/);
  assert.match(source, /useVerifyTelegramTask/);
  assert.match(source, /useSubmitSocialTaskEvidence/);
});
