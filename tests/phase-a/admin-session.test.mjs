import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateAdminSession } from '../../supabase/functions/_shared/adminSession.ts';
import { mockClient, sessionRow, TEST_TOKEN } from './helpers.mjs';

test('session validation reads current active-account state and excludes bearer/metadata fields', async () => {
  const row = sessionRow();
  const client = mockClient(() => ({ data: row, error: null }));
  const result = await validateAdminSession(client, TEST_TOKEN);
  assert.equal(result.error, null);
  assert.equal(result.data.admin_users.is_active, true);
  assert.equal(result.data.admin_users.admin_roles.permissions.dashboard.view, true);
  assert.equal(result.data.session_token, undefined);
  const steps = client.calls[0].steps;
  assert.ok(steps.some(([method, key, value]) => method === 'eq' && key === 'admin_users.is_active' && value === true));
  assert.ok(steps.some(([method, field]) => method === 'gt' && field === 'expires_at'));
  const selection = steps.find(([method]) => method === 'select')[1];
  assert.doesNotMatch(selection, /session_token|ip_address|user_agent|\*/);
});

test('malformed tokens never reach the database', async () => {
  const client = mockClient(() => { throw new Error('must not query'); });
  for (const token of [undefined, null, {}, [], 12, '', '  ', 'x'.repeat(513)]) {
    assert.equal((await validateAdminSession(client, token)).data, null);
  }
  assert.equal(client.calls.length, 0);
});

const invalidRows = {
  inactive(row) { row.admin_users.is_active = false; },
  'non-boolean active flag'(row) { row.admin_users.is_active = 'true'; },
  'missing account'(row) { row.admin_users = null; },
  'missing role'(row) { row.admin_users.admin_roles = null; },
  'mismatched owner'(row) { row.admin_users.id = 'another-admin'; },
  'missing canonical identity'(row) { row.admin_users.user_id = null; },
  'expired session'(row) { row.expires_at = new Date(0).toISOString(); },
  'invalid expiry'(row) { row.expires_at = 'not-a-date'; },
  'string permission'(row) { row.admin_users.admin_roles.permissions.dashboard.view = 'false'; },
  'array permission'(row) { row.admin_users.admin_roles.permissions = []; },
};
for (const [name, invalidate] of Object.entries(invalidRows)) {
  test(`session validator rejects ${name}`, async () => {
    const row = sessionRow();
    invalidate(row);
    const client = mockClient(() => ({ data: row, error: null }));
    const result = await validateAdminSession(client, TEST_TOKEN);
    assert.equal(result.data, null);
    assert.equal(result.error.code, 'invalid_session');
  });
}

test('expiry boundary is exclusive', async () => {
  const now = Date.now();
  const row = sessionRow();
  row.expires_at = new Date(now).toISOString();
  const client = mockClient(() => ({ data: row, error: null }));
  assert.equal((await validateAdminSession(client, TEST_TOKEN, now)).data, null);
});

test('database failures and missing rows fail closed without leaking raw errors', async () => {
  for (const query of [
    () => ({ data: sessionRow(), error: { message: TEST_TOKEN } }),
    () => ({ data: null, error: null }),
    () => { throw new Error(TEST_TOKEN); },
  ]) {
    const result = await validateAdminSession(mockClient(query), TEST_TOKEN);
    assert.equal(result.data, null);
    assert.ok(!JSON.stringify(result).includes(TEST_TOKEN));
  }
});

test('deactivation and permission changes are observed without cached authorization', async () => {
  const row = sessionRow();
  const client = mockClient(() => ({ data: row, error: null }));
  assert.equal((await validateAdminSession(client, TEST_TOKEN)).data.admin_users.admin_roles.permissions.dashboard.view, true);
  row.admin_users.admin_roles.permissions.dashboard.view = false;
  assert.equal((await validateAdminSession(client, TEST_TOKEN)).data.admin_users.admin_roles.permissions.dashboard.view, false);
  row.admin_users.is_active = false;
  assert.equal((await validateAdminSession(client, TEST_TOKEN)).data, null);
  assert.equal(client.calls.length, 3);
});

test('null permission sets never grant authority', async () => {
  const row = sessionRow(null);
  const client = mockClient(() => ({ data: row, error: null }));
  const result = await validateAdminSession(client, TEST_TOKEN);
  assert.deepEqual(Object.keys(result.data.admin_users.admin_roles.permissions), []);
});
