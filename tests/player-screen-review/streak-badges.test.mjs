import test from 'node:test';
import assert from 'node:assert/strict';
import { action, commonImports, hookHarness, loadFeature, nodes, text, userState } from './helpers.mjs';

const deferred = () => { let resolve; let reject; const promise = new Promise((done, fail) => { resolve = done; reject = fail; }); return { promise, resolve, reject }; };
const badge = (name, unlocked = true) => ({ code: 'checkin_streak_7_badge', name, requirementValue: 7, progress: { progress: 7, unlockedAt: unlocked ? '2026-12-04T00:00:00Z' : null } });
async function fixture({ compact = false } = {}) {
  const harness = hookHarness(); const state = userState(); const requests = []; const shares = [];
  const { StreakAchievementBadges } = await loadFeature('client/src/features/dashboard/components/StreakAchievementBadges.tsx', {
    ...commonImports(harness, state),
    '@/features/achievements/services/achievementService': { getAchievements() { const request = deferred(); requests.push(request); return request.promise; } },
    '@/lib/achievementShare': { buildAchievementShareText: name => name, buildTelegramAchievementShareLink: () => 'https://t.me/share/url?url=synthetic' },
    sonner: { toast: { success() {}, error() {} } },
  }, { navigator: { share: async payload => { shares.push(payload); } }, window: { location: { origin: 'https://paxi-fixture.invalid' } } });
  harness.mount(StreakAchievementBadges, { compact }); await harness.flush();
  return { harness, state, requests, shares };
}

test('compact Home entry links to badges without fetching private achievement data', async () => {
  const f = await fixture({ compact: true }); assert.equal(f.requests.length, 0);
  assert.equal(nodes(f.harness.tree, n => n.type === 'Link')[0].props.to, '/streak-badges');
});

test('badge cards use server progress/unlock records and locked cards have no share action', async () => {
  const f = await fixture(); f.requests[0].resolve([badge('Locked badge', false)]); await f.harness.flush();
  assert.match(text(f.harness.tree), /7\/7/); assert.doesNotMatch(text(f.harness.tree), /Unlocked/);
  assert.equal(nodes(f.harness.tree, n => n.type === 'button' && n.props['aria-label']?.startsWith('Share')).length, 0);
});

test('account changes immediately hide the prior badge and late old-account results never replace the new account', async () => {
  const f = await fixture(); const old = f.requests[0];
  f.state.bootstrap.profile.id = 'account-B'; f.harness.render();
  assert.equal(nodes(f.harness.tree, n => n.type === 'button').length, 0); await f.harness.flush();
  f.requests[1].resolve([badge('Account B badge')]); await f.harness.flush();
  old.resolve([badge('Account A badge')]); await f.harness.flush();
  const labels = nodes(f.harness.tree, n => n.type === 'button').map(n => n.props['aria-label']);
  assert.deepEqual(labels, ['Share Account B badge']);
});

test('a saved old share callback cannot share after account loss', async () => {
  const f = await fixture(); f.requests[0].resolve([badge('Private badge')]); await f.harness.flush();
  const saved = action(f.harness.tree, 'Share Achievement').props.onClick;
  f.state.bootstrap = null; await saved(); assert.deepEqual(f.shares, []);
});

test('badges show actionable failure and retry without manufacturing progress', async () => {
  const f = await fixture(); f.requests[0].reject(new Error('offline')); await f.harness.flush();
  assert.match(text(f.harness.tree), /could not be loaded/); action(f.harness.tree, 'Retry badges').props.onClick(); await f.harness.flush();
  assert.equal(f.requests.length, 2); f.requests[1].resolve([]); await f.harness.flush();
  assert.match(text(f.harness.tree), /being prepared/); assert.doesNotMatch(text(f.harness.tree), /Unlocked/);
});

test('unmount invalidates in-flight badge results and produces no share action', async () => {
  const f = await fixture(); f.harness.unmount(); f.requests[0].resolve([badge('Late badge')]); await f.harness.flush();
  assert.equal(nodes(f.harness.tree, n => n.type === 'button').length, 0);
});
