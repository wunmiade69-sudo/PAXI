import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mockClient, sessionRow, loadEdgeHandler, request, TEST_TOKEN } from '../phase-a/helpers.mjs';

// These are execution smoke tests against the real handler code, not a claim
// that deployed schema, real rows, or authenticated workflows have passed.
const reads = [
  ['admin-dashboard-summary', undefined, 'summary'], ['admin-users', 'list', 'users'],
  ['admin-treasury', 'list_accounts', 'accounts'], ['admin-treasury', 'list_transactions', 'transactions'],
  ['admin-list-withdrawals', undefined, 'requests'], ['admin-list-bsc-deposits', undefined, 'deposits'],
  ['admin-reward-pools', 'list', 'pools'], ['admin-mining-config', 'list', 'configs'],
  ['admin-spin-rewards', 'list', 'rewards'], ['admin-items', 'list', 'items'],
  ['admin-marketplace-pricing', 'list', 'items'], ['admin-marketplace-pricing', 'list_purchases', 'purchases'],
  ['admin-referrals', 'list', 'milestones'], ['admin-lucky-draw', 'list_events', 'events'],
  ['admin-lucky-draw', 'list_bundles', 'bundles'], ['admin-vip-tiers', 'list', 'tiers'],
  ['admin-points-conversion', 'get', 'config'], ['admin-boosters', 'list', 'boosters'],
  ['admin-secret-codes', 'list', 'codes'], ['send-admin-broadcast', 'list', 'broadcasts'],
  ['admin-events', 'list', 'events'], ['admin-tasks', 'list', 'tasks'],
  ['admin-social-task-evidence', 'list', 'evidence'], ['admin-guild-vip-campaigns', 'list', 'campaigns'],
  ['admin-jackpot', 'list_pools', 'pools'], ['admin-jackpot', 'list_winners', 'winners'],
  ['admin-legacy-config', 'global_config_list', 'settings'], ['admin-legacy-config', 'security_flags_list', 'flags'],
  ['admin-legacy-config', 'review_queue_list', 'items'], ['admin-legacy-config', 'feature_flags_list', 'flags'],
  ['admin-team', 'list', 'team'], ['admin-team', 'list_roles', 'roles'],
  ['admin-audit-logs', undefined, 'logs'],
];
const permissions = Object.fromEntries(['dashboard', 'users', 'treasury', 'reward_pools', 'mining', 'spins', 'inventory', 'marketplace', 'referrals', 'lucky_draw', 'settings', 'tasks', 'jackpot', 'paxi_shield', 'team_management', 'audit_logs'].map((section) => [section, { view: true }]));

for (const [name, mode, responseKey] of reads) {
  test(`${name} ${mode ?? 'default'} read wiring returns its expected envelope and denies unentitled sessions`, async () => {
    let entitled = true;
    const client = mockClient((query) => {
      if (query.table === 'admin_sessions') return { data: sessionRow(entitled ? permissions : {}), error: null };
      return { data: query.steps.some(([method]) => method === 'maybeSingle' || method === 'single') ? null : [], error: null, count: 0 };
    });
    const handler = await loadEdgeHandler(name, client);
    const body = { sessionToken: TEST_TOKEN, mode };
    const response = await handler(request(body));
    assert.equal(response.status, 200, JSON.stringify(await response.clone().json()));
    assert.ok(responseKey in await response.json(), `Expected ${responseKey} response envelope`);
    const beforeDenial = client.calls.length;
    entitled = false;
    assert.equal((await handler(request(body))).status, 403);
    assert.deepEqual(client.calls.slice(beforeDenial).map((query) => query.table), ['admin_sessions']);
  });
}

test('withdrawal queue permits explicit reviewers or viewers, not pool-only managers', async () => {
  for (const [treasury, expected] of [[{ approve_withdrawals: true }, 200], [{ view: true }, 200], [{ manage_pools: true }, 403], [{ view: false, approve_withdrawals: false, manage_pools: true }, 403]]) {
    const client = mockClient((query) => ({ data: query.table === 'admin_sessions' ? sessionRow({ treasury }) : [], error: null }));
    const handler = await loadEdgeHandler('admin-list-withdrawals', client);
    assert.equal((await handler(request({ sessionToken: TEST_TOKEN }))).status, expected);
    if (expected === 403) assert.deepEqual(client.calls.map((query) => query.table), ['admin_sessions']);
  }
});
