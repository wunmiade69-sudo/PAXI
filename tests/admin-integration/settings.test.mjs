import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadModule, adminState } from '../frontend-contracts/helpers.mjs';
import { mockClient, sessionRow, loadEdgeHandler, request, TEST_TOKEN, USER_ID, ADMIN_ID } from '../phase-a/helpers.mjs';

const row = (key, value) => ({ id: 'synthetic-config-id', key, value, updated_at: '2026-12-02T00:00:00Z', updated_by: USER_ID });
async function serviceFixture(reply, permissions = { settings: { view: true, edit: true } }, token = TEST_TOKEN) {
  const calls = []; const config = {};
  const module = await loadModule('client/src/features/admin/services/globalSettingsService.ts', {
    '@/lib/config/configService': { configService: { getConfig: () => config, set: (key, value) => { config[key] = value; } } },
    '@stores/adminStore': { useAdminStore: { getState: () => adminState(permissions, token) } },
    './adminFunctionClient': { callAdminFunction: async (name, body) => { calls.push({ name, body }); return reply(body); } },
  });
  return { service: module.GlobalSettingsService, calls, config };
}

test('settings list maps persisted rows and synchronizes zero values and legacy feature preferences', async () => {
  const rows = [row('spin_wheel_costs', { points: 0, tokens: 0 }), row('feature_marketplace', { enabled: false })];
  const { service, calls, config } = await serviceFixture(() => ({ settings: rows }));
  const result = await service.getSettings();
  assert.equal(result.length, 2);
  assert.equal(result[0].updatedBy, USER_ID);
  assert.equal(config.spinWheelCostPoints, 0);
  assert.equal(config.spinWheelCostTokens, 0);
  assert.equal(config.featureMarketplace, false);
  assert.equal(calls[0].name, 'admin-legacy-config');
  assert.equal(calls[0].body.mode, 'global_config_list');
  assert.equal(calls[0].body.sessionToken, TEST_TOKEN);
});

test('global configuration limits never accidentally re-enable a disabled game', async () => {
  const { service, config } = await serviceFixture(() => ({ settings: [
    row('spin_wheel_enabled', { enabled: false }), row('max_daily_spins', { max_spins: 10 }),
    row('lucky_draw_enabled', { enabled: false }), row('lucky_draw_max_entries', { max_entries: 20 }),
    row('lucky_draw_duration_hours', { hours: 24 }),
  ] }));
  await service.getSettings();
  assert.equal(config.spinWheelEnabled, false);
  assert.equal(config.luckyDrawEnabled, false);
});

test('settings saves synchronize the confirmed server value, not the submitted draft', async () => {
  const { service, config, calls } = await serviceFixture(() => ({ setting: row('mining_base_rate', { rate: 0 }) }));
  assert.ok(await service.updateSetting('mining_base_rate', { rate: 2 }));
  assert.equal(config.miningBaseRate, 0);
  assert.equal(calls[0].body.mode, 'global_config_upsert');
});

test('failed/malformed setting reads and writes cannot look like confirmed persisted configuration', async () => {
  for (const reply of [() => ({}), () => ({ setting: null }), () => { throw new Error('Permission denied'); }]) {
    const { service, config } = await serviceFixture(reply);
    assert.equal(await service.updateSetting('mining_base_rate', { rate: 8 }), null);
    assert.ok(service.getLastError());
    assert.deepEqual(config, {});
  }
  const { service } = await serviceFixture(() => ({}));
  assert.deepEqual(Array.from(await service.getSettings()), []);
  assert.match(service.getLastError(), /incomplete/);
  assert.equal(await service.getSetting('announcement_ticker'), null);
  assert.match(service.getLastError(), /incomplete/);
  assert.equal(await service.deleteSetting('test_key'), false);
  assert.match(service.getLastError(), /not confirmed/);
});

test('successful setting reads clear previous request errors; missing rows are distinct from errors', async () => {
  let fail = true;
  const { service } = await serviceFixture(() => {
    if (fail) throw new Error('Synthetic database failure');
    return { setting: null };
  });
  assert.equal(await service.getSetting('missing'), null);
  assert.ok(service.getLastError());
  fail = false;
  assert.equal(await service.getSetting('missing'), null);
  assert.equal(service.getLastError(), '');
});

test('missing admin session fails closed before settings transport', async () => {
  const { service, calls } = await serviceFixture(() => ({}), {}, null);
  assert.equal(await service.updateSetting('feature_marketplace', { enabled: true }), null);
  assert.equal(await service.deleteSetting('test_key'), false);
  assert.equal(calls.length, 0);
});

test('settings handler persists canonical PAXI actor and audit actor separately', async () => {
  const client = mockClient((query) => {
    if (query.table === 'admin_sessions') return { data: sessionRow({ settings: { edit: true } }), error: null };
    if (query.table === 'global_config') {
      const upsert = query.steps.find(([method]) => method === 'upsert')[1];
      assert.equal(upsert.updated_by, USER_ID);
      assert.equal(upsert.value.points, 0);
      return { data: row(upsert.key, upsert.value), error: null };
    }
    assert.equal(query.table, 'audit_logs');
    assert.equal(query.insert.actor_id, ADMIN_ID);
    return { data: null, error: null };
  });
  const handler = await loadEdgeHandler('admin-legacy-config', client);
  const response = await handler(request({ sessionToken: TEST_TOKEN, mode: 'global_config_upsert', key: 'spin_wheel_costs', value: { points: 0, tokens: 0 } }));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).setting.value.points, 0);
});

for (const mode of ['global_config_list', 'global_config_get', 'global_config_upsert', 'global_config_delete', 'feature_flags_list', 'feature_flags_toggle']) {
  test(`settings handler refuses ${mode} without its permission before configuration access`, async () => {
    const client = mockClient(() => ({ data: sessionRow({ settings: {} }), error: null }));
    const handler = await loadEdgeHandler('admin-legacy-config', client);
    assert.equal((await handler(request({ sessionToken: TEST_TOKEN, mode, key: 'test', value: {}, flagId: 'test', isEnabled: true }))).status, 403);
    assert.deepEqual(client.calls.map((query) => query.table), ['admin_sessions']);
  });
}

test('view-only settings role can list but cannot edit a feature toggle', async () => {
  const client = mockClient((query) => ({ data: query.table === 'admin_sessions' ? sessionRow({ settings: { view: true } }) : [], error: null }));
  const handler = await loadEdgeHandler('admin-legacy-config', client);
  assert.equal((await handler(request({ sessionToken: TEST_TOKEN, mode: 'global_config_list' }))).status, 200);
  assert.equal((await handler(request({ sessionToken: TEST_TOKEN, mode: 'feature_flags_toggle', flagId: 'test', isEnabled: true }))).status, 403);
});

test('settings validation rejects malformed/negative config and preserves server-managed BSC boundary', async () => {
  const client = mockClient(() => ({ data: sessionRow({ settings: { edit: true } }), error: null }));
  const handler = await loadEdgeHandler('admin-legacy-config', client);
  for (const [key, value] of [['spin_wheel_costs', { points: null, tokens: 1 }], ['mining_base_rate', { rate: -1 }], ['feature_marketplace', { enabled: 'true' }], ['any_key', []], ['wallet_usdt_address', { address: 'untrusted' }]]) {
    assert.equal((await handler(request({ sessionToken: TEST_TOKEN, mode: 'global_config_upsert', key, value }))).status, 400);
  }
  assert.equal((await handler(request({ sessionToken: TEST_TOKEN, mode: 'global_config_delete', key: 'wallet_usdt_address' }))).status, 400);
  assert.ok(client.calls.every((query) => query.table === 'admin_sessions'));
  assert.equal((await handler(request(null))).status, 400);
});

test('feature flag writes use canonical server actor and return persisted state', async () => {
  const client = mockClient((query) => {
    if (query.table === 'admin_sessions') return { data: sessionRow({ settings: { edit: true } }), error: null };
    if (query.table === 'feature_flags') {
      assert.equal(query.update.last_updated_by, ADMIN_ID);
      assert.equal(query.update.is_enabled, false);
      return { data: { id: 'test', is_enabled: false }, error: null };
    }
    assert.equal(query.table, 'audit_logs');
    return { data: null, error: null };
  });
  const handler = await loadEdgeHandler('admin-legacy-config', client);
  const response = await handler(request({ sessionToken: TEST_TOKEN, mode: 'feature_flags_toggle', flagId: 'test', isEnabled: false, adminUserId: 'forged' }));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).flag.is_enabled, false);
});
