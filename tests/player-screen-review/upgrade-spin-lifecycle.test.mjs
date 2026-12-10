import test from 'node:test';
import assert from 'node:assert/strict';
import { commonImports, hookHarness, loadFeature, nodes, text, userState } from './helpers.mjs';
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { resolve, promise }; };
const outcome = { rewardConfigId: 'r', label: '3 PTS', rewardType: 'currency', currencyType: 'points', amount: 3 };
async function fixture({ reduced = true } = {}) {
  const harness = hookHarness(); const state = userState(); const result = deferred(); const frames = []; let calls = 0; let refreshes = 0; let cancellations = 0;
  state.refreshWallet = async () => { refreshes++; };
  const rotation = await loadFeature('client/src/features/spins/utils/wheelRotation.ts');
  const { SpinWheelPage } = await loadFeature('client/src/features/spins/pages/SpinWheelPage.tsx', {
    ...commonImports(harness, state), '../utils/wheelRotation': rotation, '../components/SpinPrizeReveal': { SpinPrizeReveal: 'SpinPrizeReveal' },
    '../services/spinService': { SpinService: {
      getSegments: async () => [{ id: 'r', label: '3 PTS', value: 3, icon: 'P', color: '#fff' }],
      getWheelConfig: async () => ({ is_active: true, cooldown_minutes: 0 }), getLastSpinAt: async () => null,
      executeSpin: () => { calls++; return result.promise; },
    } },
  }, { window: { setInterval: () => 1, clearInterval() {}, matchMedia: () => ({ matches: reduced }) }, performance: { now: () => 0 },
    requestAnimationFrame: callback => { frames.push(callback); return frames.length; }, cancelAnimationFrame: () => { cancellations++; } });
  harness.mount(SpinWheelPage); await harness.flush();
  return { harness, state, result, frames, button: () => nodes(harness.tree, n => n.type === 'Button' && text(n) === 'SPIN NOW')[0], calls: () => calls, refreshes: () => refreshes, cancellations: () => cancellations };
}

test('spin synchronously locks double clicks and opens only the confirmed prize', async () => {
  const f = await fixture(); const click = f.button().props.onClick;
  const first = click(); const second = click(); assert.equal(f.calls(), 1);
  assert.equal(nodes(f.harness.tree, n => n.type === 'SpinPrizeReveal')[0].props.open, false);
  f.result.resolve(outcome); await Promise.all([first, second]); await f.harness.flush();
  const popup = nodes(f.harness.tree, n => n.type === 'SpinPrizeReveal')[0];
  assert.equal(popup.props.open, true); assert.deepEqual(popup.props.outcome, outcome); assert.equal(f.refreshes(), 1);
  f.harness.unmount();
});

for (const reason of ['unmount', 'account']) test(`spin ignores a server result after ${reason}`, async () => {
  const f = await fixture(); const run = f.button().props.onClick();
  if (reason === 'unmount') f.harness.unmount(); else f.state.bootstrap.profile.id = 'other-account';
  f.result.resolve(outcome); await run;
  assert.equal(f.refreshes(), 0); assert.doesNotMatch(text(f.harness.tree), /Congratulations/);
});

test('an already queued animation callback cannot restart after account-generation cleanup', async () => {
  const f = await fixture({ reduced: false }); const run = f.button().props.onClick();
  f.result.resolve(outcome); await f.harness.flush(); assert.equal(f.frames.length, 1);
  f.state.bootstrap.profile.id = 'other-account'; f.harness.render(); await f.harness.flush();
  assert.ok(f.cancellations() > 0); f.frames[0](100); await run; await f.harness.flush();
  assert.equal(f.frames.length, 1); assert.equal(f.refreshes(), 0);
  assert.equal(nodes(f.harness.tree, n => n.type === 'SpinPrizeReveal')[0].props.open, false);
  f.harness.unmount();
});
