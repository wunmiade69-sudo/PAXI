import test from 'node:test';
import assert from 'node:assert/strict';
import { action, commonImports, hookHarness, loadFeature, nodes, text } from './helpers.mjs';
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { resolve, promise }; };
const currency = await loadFeature('client/src/shared/utils/rewardCurrency.ts');
const base = 'client/src/features/admin/components/sections/';
const draftUtils = await loadFeature(`${base}taskDraft.ts`);
const templates = await loadFeature(`${base}taskTemplates.ts`, { './taskDraft': draftUtils });

async function poolsFixture({ canEdit = true } = {}) {
  const harness = hookHarness(); const pending = deferred(); let creates = 0; let topUps = 0;
  const pools = ['points', 'tokens', 'usdt'].map((currency, i) => ({ id: `pool-${i}`, name: `Pool ${i}`, category: 'task', currency, totalAllocated: 100, totalDistributed: 5, isActive: true }));
  const { default: Section } = await loadFeature(`${base}RewardPoolsSection.tsx`, {
    ...commonImports(harness), '@/shared/utils/rewardCurrency': currency,
    '@stores/adminStore': { useAdminStore: select => select({ sessionToken: 'synthetic', hasPermission: () => canEdit }) },
    '../../services/rewardPoolsAdminService': { listRewardPools: async () => pools, createRewardPool: () => { creates++; return pending.promise; }, topUpRewardPool: () => { topUps++; return pending.promise; } },
  });
  harness.mount(Section); await harness.flush();
  return { harness, pending, creates: () => creates, topUps: () => topUps };
}

test('pool summary keeps currencies separate and blocks malformed/rapid creation', async () => {
  const f = await poolsFixture();
  for (const label of ['PTS budgets only', 'PAXI budgets only', 'USDT budgets only']) assert.match(text(f.harness.tree), new RegExp(label));
  nodes(f.harness.tree, n => n.type === 'Input' && n.props.label === 'Name')[0].props.onChange({ target: { value: 'New pool' } });
  nodes(f.harness.tree, n => n.type === 'Input' && /Initial allocation/.test(n.props.label))[0].props.onChange({ target: { value: '12junk' } });
  await f.harness.flush(); await action(f.harness.tree, 'Create Pool').props.onClick(); assert.equal(f.creates(), 0);
  nodes(f.harness.tree, n => n.type === 'Input' && /Initial allocation/.test(n.props.label))[0].props.onChange({ target: { value: '12' } });
  await f.harness.flush(); const click = action(f.harness.tree, 'Create Pool').props.onClick;
  const first = click(); const second = click(); assert.equal(f.creates(), 1);
  f.pending.resolve({}); await Promise.all([first, second]); await f.harness.flush(); f.harness.unmount();
});

test('pool top-up has a synchronous cross-pool mutation lock and read-only denial', async () => {
  const f = await poolsFixture();
  const inputs = nodes(f.harness.tree, n => n.type === 'Input' && /Increase Pool/.test(n.props['aria-label']));
  inputs[0].props.onChange({ target: { value: '3' } }); inputs[1].props.onChange({ target: { value: '4' } }); await f.harness.flush();
  const controls = nodes(f.harness.tree, n => n.type === 'Button' && text(n) === 'Increase allocation');
  const a = controls[0].props.onClick(); const b = controls[1].props.onClick(); assert.equal(f.topUps(), 1);
  f.pending.resolve({}); await Promise.all([a, b]); f.harness.unmount();
  const readonly = await poolsFixture({ canEdit: false }); await action(readonly.harness.tree, 'Create Pool').props.onClick(); assert.equal(readonly.creates(), 0); readonly.harness.unmount();
});

test('task builder templates preview, default to inactive and synchronously lock saving', async () => {
  const harness = hookHarness(); const pending = deferred(); const drafts = [];
  const { default: Section } = await loadFeature(`${base}TaskManagementSection.tsx`, {
    ...commonImports(harness), './taskDraft': draftUtils, './taskTemplates': templates, '@/shared/utils/rewardCurrency': currency,
    '@stores/adminStore': { useAdminStore: select => select({ hasPermission: () => true }) },
    '../../services/adminTaskService': { adminTaskService: {
      getCatalogue: async () => ({ tasks: [], rewards: [{ id: 'reward', type: 'currency', currency_type: 'points', amount: 3, label: 'Reward' }], pools: [{ id: 'pool', currency: 'points', is_active: true, season_id: null }], seasons: [] }),
      getSocialEvidence: async () => [], upsertTask: draft => { drafts.push(draft); return pending.promise; },
    } },
  });
  harness.mount(Section); await harness.flush(); action(harness.tree, 'Mining claim').props.onClick(); await harness.flush();
  assert.match(text(nodes(harness.tree, n => n.props['aria-label'] === 'Player task preview')[0]), /Claim a completed mining session/);
  const rewardSelect = nodes(harness.tree, n => n.type === 'select' && nodes(n, o => o.type === 'option' && o.props.value === 'reward').length)[0];
  rewardSelect.props.onChange({ target: { value: 'reward' } }); await harness.flush();
  const click = action(harness.tree, 'Save draft').props.onClick; const first = click(); const second = click();
  assert.equal(drafts.length, 1); assert.equal(drafts[0].isActive, false); assert.equal(drafts[0].rewardPoolId, 'pool');
  pending.resolve({}); await Promise.all([first, second]); harness.unmount();
});
