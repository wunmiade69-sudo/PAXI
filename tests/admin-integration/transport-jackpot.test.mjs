import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadModule, adminState } from '../frontend-contracts/helpers.mjs';

test('shared admin transport rejects non-JSON/null/array 200 responses instead of silently succeeding', async () => {
  for (const payload of [null, [], 'not-an-object']) {
    const { callAdminFunction } = await loadModule('client/src/features/admin/services/adminFunctionClient.ts', {
      '@config/env': { env: { VITE_API_BASE_URL: 'https://isolated.invalid/', VITE_SUPABASE_ANON_KEY: 'public-test-key' } },
    }, { fetch: async () => ({ ok: true, status: 200, json: async () => payload }) });
    await assert.rejects(() => callAdminFunction('admin-events', { sessionToken: 'synthetic' }), /not confirmed/);
  }
});

test('admin transport preserves HTTP status, code, and public headers without leaking session in URL', async () => {
  let captured;
  const { callAdminFunction } = await loadModule('client/src/features/admin/services/adminFunctionClient.ts', {
    '@config/env': { env: { VITE_API_BASE_URL: 'https://isolated.invalid/', VITE_SUPABASE_ANON_KEY: 'public-test-key' } },
  }, { fetch: async (url, options) => { captured = { url, options }; return { ok: false, status: 403, json: async () => ({ error: 'Denied', code: 'permission_denied' }) }; } });
  await assert.rejects(() => callAdminFunction('admin-events', { sessionToken: 'synthetic' }), (error) => error.message === 'Denied' && error.status === 403 && error.code === 'permission_denied');
  assert.equal(captured.url, 'https://isolated.invalid/admin-events');
  assert.equal(captured.options.headers.apikey, 'public-test-key');
  assert.equal(JSON.parse(captured.options.body).sessionToken, 'synthetic');
});

test('Jackpot pools and winners now send current admin session without changing write authorization contract', async () => {
  const calls = []; const state = adminState({}, 'read-session');
  const module = await loadModule('client/src/features/admin/services/jackpotAdminService.ts', {
    '@stores/adminStore': { useAdminStore: { getState: () => state } },
    './adminFunctionClient': { callAdminFunction: async (name, body) => { calls.push({ name, body }); return { pools: [], winners: [] }; } },
  });
  await module.listJackpotPools();
  await module.listJackpotWinners('synthetic-pool');
  assert.equal(calls.length, 2);
  assert.ok(calls.every((call) => call.name === 'admin-jackpot' && call.body.sessionToken === 'read-session'));
  assert.equal(calls[1].body.poolId, 'synthetic-pool');
  await module.lockJackpotPool('explicit-write-session', 'synthetic-pool');
  assert.equal(calls[2].body.sessionToken, 'explicit-write-session');
  state.sessionToken = null;
  await assert.rejects(() => module.listJackpotPools(), /session/);
  assert.equal(calls.length, 3);
});
