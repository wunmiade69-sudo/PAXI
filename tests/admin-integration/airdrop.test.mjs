import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadModule } from '../frontend-contracts/helpers.mjs';
import { mockClient, sessionRow, loadEdgeHandler, request, TEST_TOKEN, ADMIN_ID } from '../phase-a/helpers.mjs';

const season = { id: 'test-season', name: 'Synthetic season', status: 'active', starts_at: '2026-12-01', ends_at: null, airdrop_finalized_at: null };
const summary = { season, totalPoints: '15', userCount: '2', topEarners: [{ user_id: 'test-user', points: '15' }], conversionConfig: { is_unlocked: false } };
async function serviceFixture(reply) {
  const calls = [];
  const module = await loadModule('client/src/features/admin/services/airdropAdminService.ts', {
    './adminFunctionClient': { callAdminFunction: async (name, body) => { calls.push({ name, body }); return reply(body); } },
  });
  return { ...module, calls };
}

test('airdrop real service maps summary and confirmed numeric finalization result', async () => {
  const service = await serviceFixture((body) => body.mode === 'summary' ? summary : { result: { users_credited: '2', total_points_credited: '15' } });
  const result = await service.getAirdropSummary(TEST_TOKEN);
  assert.equal(result.season.startsAt, season.starts_at);
  assert.equal(result.totalPoints, 15);
  assert.equal(result.userCount, 2);
  assert.equal(result.isSwapUnlocked, false);
  const finalized = await service.finalizeSeasonAirdrop(TEST_TOKEN, season.id);
  assert.equal(finalized.usersCredited, 2);
  assert.equal(finalized.totalPointsCredited, 15);
  assert.equal(service.calls[1].name, 'admin-airdrop');
  assert.equal(service.calls[1].body.sessionToken, TEST_TOKEN);
  assert.equal(service.calls[1].body.seasonId, season.id);
});

test('airdrop service rejects unconfirmed/malformed finalize results rather than fake zero-credit success', async () => {
  for (const payload of [{}, { result: null }, { result: {} }, { result: { users_credited: null, total_points_credited: null } }, { result: { users_credited: true, total_points_credited: 1 } }, { result: { users_credited: 0.5, total_points_credited: 1 } }, { result: { users_credited: 2, total_points_credited: ' ' } }, { result: { users_credited: 2, total_points_credited: 'invalid' } }, { result: { users_credited: -1, total_points_credited: 2 } }]) {
    const service = await serviceFixture(() => payload);
    await assert.rejects(() => service.finalizeSeasonAirdrop(TEST_TOKEN, season.id), /Airdrop|airdrop/);
  }
  const service = await serviceFixture(() => ({ result: { users_credited: 0, total_points_credited: 0 } }));
  assert.equal((await service.finalizeSeasonAirdrop(TEST_TOKEN, season.id)).usersCredited, 0, 'Real confirmed zero results are allowed');
});

test('airdrop service rejects incomplete summary totals and preserves backend denial', async () => {
  for (const payload of [{}, { ...summary, totalPoints: null }, { ...summary, userCount: 'NaN' }, { ...summary, topEarners: null }, { ...summary, conversionConfig: {} }]) {
    const service = await serviceFixture(() => payload);
    await assert.rejects(() => service.getAirdropSummary(TEST_TOKEN));
  }
  const service = await serviceFixture(() => { throw new Error('Permission denied'); });
  await assert.rejects(() => service.getAirdropSummary(TEST_TOKEN), /Permission denied/);
  await assert.rejects(() => service.finalizeSeasonAirdrop(TEST_TOKEN, season.id), /Permission denied/);
});

test('airdrop handler aggregates all ledger pages, not just the capped first page', async () => {
  const ledger = Array.from({ length: 1001 }, (_, index) => ({ user_id: index % 2 ? 'user-a' : 'user-b', points: 2 }));
  const client = mockClient((query) => {
    if (query.table === 'admin_sessions') return { data: sessionRow({ settings: { view: true } }), error: null };
    if (query.table === 'seasons') return { data: season, error: null };
    if (query.table === 'points_conversion_config') return { data: { is_unlocked: false }, error: null };
    assert.equal(query.table, 'airdrop_points_ledger');
    assert.equal(query.filters.season_id, season.id);
    const [, start, end] = query.steps.find(([method]) => method === 'range');
    return { data: ledger.slice(start, end + 1), error: null, count: ledger.length };
  });
  const handler = await loadEdgeHandler('admin-airdrop', client);
  const response = await handler(request({ sessionToken: TEST_TOKEN, mode: 'summary' }));
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.totalPoints, 2002);
  assert.equal(payload.userCount, 2);
  assert.equal(client.calls.filter((query) => query.table === 'airdrop_points_ledger').length, 2);
});

for (const failedTable of ['seasons', 'airdrop_points_ledger', 'points_conversion_config']) {
  test(`airdrop ${failedTable} query failure is not returned as an empty successful summary`, async () => {
    const client = mockClient((query) => {
      if (query.table === 'admin_sessions') return { data: sessionRow({ settings: { view: true } }), error: null };
      if (query.table === failedTable) return { data: null, error: { message: 'Synthetic outage' } };
      return { data: query.table === 'seasons' ? season : [], error: null, count: 0 };
    });
    const handler = await loadEdgeHandler('admin-airdrop', client);
    const response = await handler(request({ sessionToken: TEST_TOKEN, mode: 'summary' }));
    assert.equal(response.status, 500);
    const payload = await response.json();
    assert.equal(payload.code, 'summary_failed');
    assert.equal('totalPoints' in payload, false);
  });
}

test('airdrop handler refuses unstable or incomplete ledger pagination', async () => {
  for (const ledgerResponse of [{ data: [], error: null, count: 1 }, { data: [], error: null, count: null }]) {
    const client = mockClient((query) => {
      if (query.table === 'admin_sessions') return { data: sessionRow({ settings: { view: true } }), error: null };
      return query.table === 'seasons' ? { data: season, error: null } : ledgerResponse;
    });
    const handler = await loadEdgeHandler('admin-airdrop', client);
    assert.equal((await handler(request({ sessionToken: TEST_TOKEN, mode: 'summary' }))).status, 500);
  }
});

test('airdrop finalization still requires settings.edit and uses canonical server actor in mocked RPC only', async () => {
  let canEdit = false; let result = { users_credited: 2, total_points_credited: 15 }; const rpcCalls = [];
  const client = mockClient(() => ({ data: sessionRow({ settings: { view: true, edit: canEdit } }), error: null }));
  client.rpc = (name, params) => { rpcCalls.push({ name, params }); return { single: async () => ({ data: result, error: null }) }; };
  const handler = await loadEdgeHandler('admin-airdrop', client);
  const body = { sessionToken: TEST_TOKEN, mode: 'finalize', seasonId: season.id, adminUserId: 'forged' };
  assert.equal((await handler(request(body))).status, 403);
  assert.equal(rpcCalls.length, 0);
  canEdit = true;
  assert.equal((await handler(request(body))).status, 200);
  assert.equal(rpcCalls[0].name, 'finalize_season_airdrop');
  assert.equal(rpcCalls[0].params.p_admin_user_id, ADMIN_ID);
  assert.equal(rpcCalls[0].params.p_season_id, season.id);
  for (const malformed of [null, {}, { users_credited: false, total_points_credited: 1 }, { users_credited: 2, total_points_credited: null }]) {
    result = malformed;
    const response = await handler(request(body));
    assert.equal(response.status, 500);
    assert.equal((await response.json()).code, 'invalid_finalize_result');
  }
});
