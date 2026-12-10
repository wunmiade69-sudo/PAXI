import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { mockClient, sessionRow, loadEdgeHandler, request, TEST_TOKEN, TARGET_ID, USER_ID } from './helpers.mjs';

// Complete inventory of endpoints that consumed an existing admin session.
const endpoints = [
  'admin-achievements', 'admin-ai-public-help', 'admin-airdrop', 'admin-audit-logs', 'admin-boosters', 'admin-dashboard-summary',
  'admin-events', 'admin-guild-vip-campaigns', 'admin-items', 'admin-jackpot',
  'admin-legacy-config', 'admin-list-bsc-deposits', 'admin-list-withdrawals',
  'admin-lucky-draw', 'admin-marketplace-pricing', 'admin-mining-config',
  'admin-points-conversion', 'admin-referrals', 'admin-review-bsc-deposit',
  'admin-review-withdrawal', 'admin-reward-pools', 'admin-secret-codes',
  'admin-social-task-evidence', 'admin-spin-rewards', 'admin-streak-restore',
  'admin-tasks', 'admin-team', 'admin-treasury', 'admin-users',
  'admin-verify-session', 'admin-vip-tiers', 'flag-suspicious-activity', 'send-admin-broadcast',
];

function bodyFor(name) {
  if (name === 'admin-achievements') return { sessionToken: TEST_TOKEN, mode: 'overview' };
  if (name === 'admin-ai-public-help') return { sessionToken: TEST_TOKEN, action: 'status' };
  const base = { sessionToken: TEST_TOKEN, mode: 'list' };
  if (name === 'admin-review-bsc-deposit') return { ...base, depositId: TARGET_ID, action: 'reject' };
  if (name === 'admin-review-withdrawal') return { ...base, withdrawalId: TARGET_ID, action: 'reject' };
  if (name === 'admin-streak-restore') return { ...base, userId: USER_ID, streakCount: 2, reason: 'Synthetic test' };
  if (name === 'flag-suspicious-activity') return { ...base, userId: USER_ID, flagType: 'synthetic_test' };
  return base;
}

for (const name of endpoints) {
  test(`${name} rejects invalid sessions before any privileged data access or mutation`, async () => {
    let currentRow;
    let currentError;
    const client = mockClient((query) => {
      assert.equal(query.table, 'admin_sessions', `${name} accessed a privileged table before denial`);
      assert.ok(!query.deleted && !query.update && !query.insert);
      return { data: currentRow, error: currentError };
    });
    const handler = await loadEdgeHandler(name, client);
    for (const state of ['inactive', 'expired', 'missing-account', 'missing-role', 'missing-session', 'database-error']) {
      currentRow = sessionRow();
      currentError = null;
      if (state === 'inactive') currentRow.admin_users.is_active = false;
      if (state === 'expired') currentRow.expires_at = new Date(0).toISOString();
      if (state === 'missing-account') currentRow.admin_users = null;
      if (state === 'missing-role') currentRow.admin_users.admin_roles = null;
      if (state === 'missing-session') currentRow = null;
      if (state === 'database-error') currentError = { message: 'Synthetic failure' };
      const response = await handler(request(bodyFor(name)));
      assert.equal(response.status, 401, `${name}: ${state}`);
      const body = await response.json();
      assert.equal(body.code, 'invalid_session', `${name}: ${state}`);
      assert.ok(!JSON.stringify(body).includes(TEST_TOKEN));
    }
    assert.equal(client.calls.length, 6, 'Each attempt must resolve current session state');
    // Keep side-effect assertions outside the validator's fail-closed catch.
    for (const query of client.calls) {
      assert.equal(query.table, 'admin_sessions');
      assert.ok(!query.deleted && !query.update && !query.insert);
    }
  });
}

test('active session verification returns current permissions and no bearer token', async () => {
  const client = mockClient(() => ({ data: sessionRow(), error: null }));
  const handler = await loadEdgeHandler('admin-verify-session', client);
  const response = await handler(request({ sessionToken: TEST_TOKEN }));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.valid, true);
  assert.equal(body.permissions.dashboard.view, true);
  assert.ok(!JSON.stringify(body).includes(TEST_TOKEN));
});

test('valid session alone does not authorize dashboard access', async () => {
  const client = mockClient((query) => {
    assert.equal(query.table, 'admin_sessions');
    return { data: sessionRow({ dashboard: { view: false } }), error: null };
  });
  const handler = await loadEdgeHandler('admin-dashboard-summary', client);
  assert.equal((await handler(request({ sessionToken: TEST_TOKEN }))).status, 403);
  assert.equal(client.calls.length, 1);
});

test('AI status resolves the active session and remains disabled without configuration', async () => {
  const client = mockClient((query) => {
    assert.equal(query.table, 'admin_sessions');
    return { data: sessionRow({ ai_assistant: { view: true, ask: true } }), error: null };
  });
  const handler = await loadEdgeHandler('admin-ai-public-help', client);
  const response = await handler(request(bodyFor('admin-ai-public-help')));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.status, 'disabled');
  assert.equal(body.publicOnly, true);
  assert.ok(!JSON.stringify(body).includes(TEST_TOKEN));
  assert.equal(client.calls.length, 1);
});

test('AI status requires both dedicated permissions even for an active session', async () => {
  for (const ai of [undefined, { view: true }, { ask: true }, { view: true, ask: false }, { view: false, ask: true }]) {
    const client = mockClient((query) => {
      assert.equal(query.table, 'admin_sessions');
      return { data: sessionRow(ai ? { ai_assistant: ai } : {}), error: null };
    });
    const handler = await loadEdgeHandler('admin-ai-public-help', client);
    const response = await handler(request(bodyFor('admin-ai-public-help')));
    assert.equal(response.status, 403);
    assert.equal((await response.json()).code, 'permission_denied');
    assert.equal(client.calls.length, 1);
  }
});

test('session-consuming endpoint inventory stays centralized', async () => {
  const root = new URL('../../supabase/functions/', import.meta.url);
  const directories = await readdir(root, { withFileTypes: true });
  const found = [];
  for (const directory of directories.filter((entry) => entry.isDirectory() && entry.name !== '_shared')) {
    const source = await readFile(new URL(`${directory.name}/index.ts`, root), 'utf8');
    if (directory.name === 'admin-auth') continue; // issuance plus post-insert revalidation
    assert.doesNotMatch(source, /\.from\(['"]admin_sessions['"]\)/, `${directory.name} bypasses the shared session lifecycle`);
    if (source.includes('await validateAdminSession(')) found.push(directory.name);
  }
  assert.deepEqual(found.sort(), [...endpoints].sort());
});
