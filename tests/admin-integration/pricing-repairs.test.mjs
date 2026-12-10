import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadModule } from '../frontend-contracts/helpers.mjs';
import { mockClient, sessionRow, loadEdgeHandler, request, TEST_TOKEN, ADMIN_ID } from '../phase-a/helpers.mjs';
import { loadSection, find, nodes, text, ui, store } from './ui-harness.mjs';

for (const duplicate of [false, true]) {
  test(`conversion update fails closed on ${duplicate ? 'duplicate active configurations' : 'lookup outage'} before any write`, async () => {
    const client = mockClient((query) => {
      if (query.table === 'admin_sessions') return { data: sessionRow({ settings: { edit: true } }), error: null };
      if (query.steps.some(([method]) => method === 'maybeSingle')) {
        // Faithfully expose the old limit(1) bug: it hides duplicate rows.
        if (duplicate && query.steps.some(([method]) => method === 'limit')) return { data: { id: 'first-row' }, error: null };
        return { data: null, error: { code: duplicate ? 'PGRST116' : '08006', message: duplicate ? 'Multiple active rows' : 'Lookup unavailable' } };
      }
      return { data: { id: 'unexpected-write' }, error: null };
    });
    const handler = await loadEdgeHandler('admin-points-conversion', client);
    const response = await handler(request({ sessionToken: TEST_TOKEN, mode: 'update', ratePointsPerPaxi: 10000, minPointsPerConversion: 5000 }));
    assert.equal(response.status, 400);
    assert.equal((await response.json()).code, 'lookup_failed');
    assert.equal(client.calls.some((query) => query.steps.some(([method]) => ['insert', 'update', 'upsert'].includes(method))), false);
    assert.equal(client.calls.some((query) => query.table === 'audit_logs'), false);
  });
}

for (const exists of [true, false]) {
  test(`conversion successful lookup retains the normal ${exists ? 'update' : 'initial insert'} payload and audit actor`, async () => {
    const config = { id: 'config-test', rate_points_per_paxi: 10000, min_points_per_conversion: 5000, is_unlocked: false };
    const client = mockClient((query) => {
      if (query.table === 'admin_sessions') return { data: sessionRow({ settings: { edit: true } }), error: null };
      if (query.table === 'audit_logs') return { data: null, error: null };
      if (query.steps.some(([method]) => method === 'maybeSingle')) return { data: exists ? { id: config.id } : null, error: null };
      return { data: config, error: null };
    });
    const handler = await loadEdgeHandler('admin-points-conversion', client);
    const response = await handler(request({ sessionToken: TEST_TOKEN, mode: 'update', ratePointsPerPaxi: 10000, minPointsPerConversion: 5000 }));
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).config, config);
    const mutation = client.calls.find((query) => exists ? query.update : query.table === 'points_conversion_config' && query.insert);
    assert.deepEqual(JSON.parse(JSON.stringify(mutation.update ?? mutation.insert)), { rate_points_per_paxi: 10000, min_points_per_conversion: 5000, ...(exists ? {} : { is_active: true }) });
    if (exists) assert.equal(mutation.filters.id, config.id);
    assert.equal(client.calls.find((query) => query.table === 'audit_logs').insert.actor_id, ADMIN_ID);
  });
}

test('conversion update still rejects a view-only session before config lookup', async () => {
  const client = mockClient(() => ({ data: sessionRow({ settings: { view: true } }), error: null }));
  const handler = await loadEdgeHandler('admin-points-conversion', client);
  assert.equal((await handler(request({ sessionToken: TEST_TOKEN, mode: 'update', ratePointsPerPaxi: 10000 }))).status, 403);
  assert.deepEqual(client.calls.map((query) => query.table), ['admin_sessions']);
});

const tierRow = { id: 'tier-test', code: 'bronze', name: 'Persisted VIP', sort_order: 1, price_usdt: '7.25', duration_days: 30, mining_multiplier: '1.2', xp_multiplier: null, is_active: false };
test('VIP service distinguishes persisted empty list, numeric rows, malformed envelopes, and unconfirmed saves', async () => {
  let payload = { tiers: [tierRow] };
  const module = await loadModule('client/src/features/admin/services/vipPricingAdminService.ts', {
    './adminFunctionClient': { callAdminFunction: async () => payload },
  });
  const [tier] = await module.listVipTiers(TEST_TOKEN);
  assert.equal(tier.priceUsdt, 7.25); assert.equal(tier.isActive, false); assert.equal(tier.xpMultiplier, null);
  payload = { tiers: [] };
  assert.equal((await module.listVipTiers(TEST_TOKEN)).length, 0);
  await assert.rejects(() => module.saveVipTiers(TEST_TOKEN, [tier]), /not confirmed/);
  for (const invalid of [{}, { tiers: null }, { tiers: {} }, { tiers: [null] }, { tiers: [{ ...tierRow, price_usdt: 'not-a-number' }] }]) {
    payload = invalid;
    await assert.rejects(() => module.listVipTiers(TEST_TOKEN), /Invalid VIP/);
  }
});

test('VIP handler retains server-owned 30-day duration and existing edit gate', async () => {
  let canEdit = true;
  const client = mockClient((query) => {
    if (query.table === 'admin_sessions') return { data: sessionRow({ settings: { view: true, edit: canEdit } }), error: null };
    return { data: query.steps.find(([method]) => method === 'upsert')?.[1] ?? null, error: null };
  });
  const handler = await loadEdgeHandler('admin-vip-tiers', client);
  const body = { sessionToken: TEST_TOKEN, mode: 'upsert', tiers: [{ code: 'test', name: 'Test tier', durationDays: 365, priceUsdt: 7.25, isActive: false }] };
  assert.equal((await handler(request(body))).status, 200);
  const rows = client.calls.find((query) => query.table === 'vip_tiers').steps.find(([method]) => method === 'upsert')[1];
  assert.equal(rows[0].duration_days, 30); assert.equal(rows[0].price_usdt, 7.25); assert.equal(rows[0].is_active, false);
  canEdit = false;
  const before = client.calls.length;
  assert.equal((await handler(request(body))).status, 403);
  assert.deepEqual(client.calls.slice(before).map((query) => query.table), ['admin_sessions']);
});

const persistedTier = { id: 'tier-test', code: 'bronze', name: 'Persisted VIP', sortOrder: 1, priceUsdt: 7.25, durationDays: 30, miningMultiplier: 1.2, xpMultiplier: 1.2, isActive: false };
async function pricingEditor(tabId, { list = async () => [], writable = true, conversion = async () => ({ config: null }) } = {}) {
  const writes = [];
  const state = { sessionToken: TEST_TOKEN, hasPermission: (_scope, action) => action === 'view' || writable };
  const runner = await loadSection('PricingSection', {
    '@/shared/components/ui': ui,
    '@stores/adminStore': store(state),
    '../../services/globalSettingsService': { GlobalSettingsService: { getSetting: async () => null, getLastError: () => '', updateSetting: async (...args) => { writes.push(args); return {}; } } },
    '../../services/adminFunctionClient': { callAdminFunction: async (_name, body) => body.mode === 'get' ? conversion() : writes.push(body) },
    '../../services/vipPricingAdminService': { listVipTiers: list, saveVipTiers: async (_token, tiers) => { writes.push(tiers); return tiers; } },
    '../../services/marketplacePricingAdminService': { listMarketplacePricing: list, saveMarketplacePricing: async (_token, items) => { writes.push(items); return items; } },
  });
  const editor = find(runner.render(), (node) => node.type === 'Tabs').props.tabs.find((tab) => tab.id === tabId).content;
  const render = () => runner.render(editor.type, editor.props);
  render(); await runner.flush();
  return { runner, render, writes };
}

for (const fails of [false, true]) {
  test(`VIP editor shows ${fails ? 'load failure' : 'persisted empty state'} without fallback prices or a writable save`, async () => {
    const { render, writes } = await pricingEditor('vip', { list: async () => { if (fails) throw new Error('Read unavailable'); return []; } });
    const tree = render();
    assert.match(text(tree), fails ? /Read unavailable/ : /No persisted VIP tiers/);
    assert.equal(nodes(tree).some((node) => node.type === 'Input' && node.props.label === 'Price (USDT)'), false);
    const save = find(tree, (node) => node.type === 'Button');
    assert.equal(save.effectiveDisabled, true);
    await save.props.onClick(); assert.equal(writes.length, 0);
  });
}

test('VIP editor saves only loaded rows, keeps fixed term, and blocks a view-only callback', async () => {
  for (const writable of [false, true]) {
    const { render, writes } = await pricingEditor('vip', { writable, list: async () => [persistedTier] });
    const tree = render();
    assert.equal(find(tree, (node) => node.type === 'Input' && node.props.label === 'Price (USDT)').props.value, '7.25');
    assert.equal(find(tree, (node) => node.type === 'Input' && node.props.label === 'Membership term').props.readOnly, true);
    await find(tree, (node) => node.type === 'Button').props.onClick();
    assert.equal(writes.length, writable ? 1 : 0);
    if (writable) { assert.equal(writes[0].length, 1); assert.equal(writes[0][0].durationDays, 30); assert.equal(writes[0][0].isActive, false); }
  }
});

test('conversion load failure blocks stale/default writes and never displays configured success', async () => {
  const { render, writes } = await pricingEditor('conversion', { conversion: async () => { throw new Error('Lookup unavailable'); } });
  const tree = render();
  assert.match(text(tree), /Lookup unavailable/);
  const save = find(tree, (node) => node.type === 'Button');
  assert.equal(save.effectiveDisabled, true);
  await save.props.onClick(); assert.equal(writes.length, 0);
  assert.equal(nodes(render()).some((node) => node.type === 'Badge' && /Saved/.test(text(node))), false);
});

for (const tab of ['conversion', 'marketplace', 'pricing_lucky_draw']) {
  test(`${tab} pricing editor disables view-only editing and blocks its mutation closure`, async () => {
    const { render, writes } = await pricingEditor(tab, { writable: false, list: async () => [{ marketplaceItemId: 'item-test', category: 'ticket', name: 'Test item', code: 'test', priceAmount: 1, priceCurrency: 'usdt', stockQuantity: null, isActive: false }] });
    const save = find(render(), (node) => node.type === 'Button' && /Save/.test(text(node)));
    assert.equal(save.effectiveDisabled, true);
    await save.props.onClick(); assert.equal(writes.length, 0);
  });
}
