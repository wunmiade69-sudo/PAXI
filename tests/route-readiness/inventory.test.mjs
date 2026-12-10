import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { exportedNames, readRouteInventory, resolveRouteImport } from './inventory.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const read = filename => readFileSync(path.join(root, filename), 'utf8');
const inventory = readRouteInventory(root);
const playerPaths = ['/', '/dashboard', '/mining', '/checkin', '/tasks', '/achievements', '/level', '/notifications', '/wallet', '/rewards', '/spin-wheel', '/marketplace', '/referral', '/mystery-boxes', '/jackpot', '/lucky-draw', '/inventory', '/profile', '/vip', '/boosters', '/leaderboard', '/guilds'];

test('inventory is anchored in the actual bootstrap, not the unused root App', () => {
  assert.match(read('client/src/main.tsx'), /import\('@app\/App'\)/);
  assert.match(read('client/src/app/App.tsx'), /AppRouter/);
  assert.doesNotMatch(read('client/src/main.tsx'), /from ['"]\.\/App['"]/);
  assert.equal(new Set(inventory.routes.map(route => route.path)).size, inventory.routes.length, 'Duplicate actual route path');
});

for (const pathname of playerPaths) {
  test(`canonical player route ${pathname} resolves to an existing named-export module`, () => {
    const route = inventory.routes.find(item => item.path === pathname);
    assert.ok(route, `Missing canonical route ${pathname}`);
    assert.ok(route.inPlayerShell, `${pathname} unexpectedly lost the shared shell`);
    assert.ok(route.import && route.export, `No lazy load mapping for ${pathname}`);
    const filename = resolveRouteImport(root, route.import);
    assert.ok(existsSync(filename), `Missing route file: ${route.import}`);
    assert.ok(exportedNames(filename).has(route.export), `Missing named export ${route.export}`);
  });
}

test('all routed lazy modules have real export targets, including administrator pages', () => {
  for (const route of inventory.routes.filter(item => item.import)) {
    assert.ok(exportedNames(resolveRouteImport(root, route.import)).has(route.export), `${route.path}: invalid ${route.export}`);
  }
  for (const pathname of ['/admin/auth', '/admin/dashboard']) {
    const route = inventory.routes.find(item => item.path === pathname);
    assert.ok(route?.import);
    assert.equal(route.inPlayerShell, false);
  }
});

test('bottom navigation static destinations all resolve in the live route table', () => {
  const paths = [...read('client/src/shared/layouts/AppShell.tsx').matchAll(/path:\s*['"]([^'"]+)['"]/g)].map(match => match[1]);
  assert.ok(paths.length >= 5);
  for (const pathname of paths) assert.ok(inventory.routes.some(route => route.path === pathname), `Dead primary navigation destination: ${pathname}`);
});

test('live dashboard daily-checkin countdown links to a real canonical route', () => {
  const dashboard = read('client/src/features/dashboard/pages/DashboardPage.tsx');
  assert.match(dashboard, /DailyCheckinCountdown/, 'Reassess this dependency if the live dashboard removes its countdown');
  const destinations = [...read('client/src/features/dashboard/components/DailyCheckinCountdown.tsx').matchAll(/\bto=['"]([^'"]+)['"]/g)].map(match => match[1]);
  assert.ok(destinations.length > 0);
  for (const pathname of destinations) assert.ok(inventory.routes.some(route => route.path === pathname && route.import), `Live dashboard countdown links to unregistered route ${pathname}`);
});

test('legacy auth/splash/loading route names are not misreported as live screens', () => {
  for (const pathname of ['/auth', '/splash', '/loading']) assert.ok(!inventory.routes.some(route => route.path === pathname));
});
