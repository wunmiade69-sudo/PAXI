import assert from 'node:assert/strict';
import { test } from 'node:test';
import { logoutAdminSession, setAdminAccountActive } from '../../supabase/functions/_shared/adminSessionLifecycle.ts';
import { ADMIN_ID, SESSION_ID, TARGET_ID, TEST_TOKEN, USER_ID, loadEdgeHandler, mockClient, request, sessionRow } from './helpers.mjs';

test('deactivation blocks the account before revoking all target sessions', async () => {
  const client = mockClient((query) => {
    if (query.table === 'admin_users') {
      assert.deepEqual(query.update, { is_active: false });
      assert.equal(query.filters.id, TARGET_ID);
      return { data: { id: TARGET_ID, is_active: false }, error: null };
    }
    assert.equal(query.table, 'admin_sessions');
    assert.equal(query.deleted, true);
    assert.deepEqual(query.filters, { admin_user_id: TARGET_ID });
    return { error: null };
  });
  assert.equal((await setAdminAccountActive(client, TARGET_ID, false)).success, true);
  assert.deepEqual(client.calls.map(({ table }) => table), ['admin_users', 'admin_sessions']);
});

test('failed revocation is reported without undoing deactivation', async () => {
  const client = mockClient((query) => query.table === 'admin_users'
    ? { data: { id: TARGET_ID, is_active: false }, error: null }
    : { error: { message: 'Synthetic failure' } });
  assert.deepEqual(await setAdminAccountActive(client, TARGET_ID, false), { success: false, code: 'session_revocation_failed' });
  assert.equal(client.calls.filter((query) => query.update).length, 1);
  assert.equal(client.calls[0].update.is_active, false);
});

test('reactivation clears old tokens before enabling the account', async () => {
  const client = mockClient((query) => ({ data: query.table === 'admin_users' ? { id: TARGET_ID, is_active: true } : null, error: null }));
  assert.equal((await setAdminAccountActive(client, TARGET_ID, true)).success, true);
  assert.deepEqual(client.calls.map(({ table }) => table), ['admin_sessions', 'admin_users']);
  assert.equal(client.calls[1].update.is_active, true);
});

test('reactivation never proceeds when clearing old tokens fails', async () => {
  const client = mockClient(() => ({ error: { message: 'Synthetic failure' } }));
  assert.equal((await setAdminAccountActive(client, TARGET_ID, true)).code, 'session_revocation_failed');
  assert.equal(client.calls.length, 1);
  assert.equal(client.calls[0].table, 'admin_sessions');
});

test('unknown targets and invalid IDs are not reported as successful changes', async () => {
  const client = mockClient(() => ({ data: null, error: null }));
  assert.equal((await setAdminAccountActive(client, 'not-a-uuid', false)).code, 'invalid_admin_id');
  assert.equal(client.calls.length, 0);
  assert.equal((await setAdminAccountActive(client, TARGET_ID, false)).code, 'admin_not_found');
  assert.equal(client.calls.length, 1);
});

test('failed, thrown, or mismatched account updates never claim a completed transition', async () => {
  const outcomes = [
    () => ({ data: null, error: { message: TEST_TOKEN } }),
    () => { throw new Error(TEST_TOKEN); },
    () => ({ data: { id: TARGET_ID, is_active: true }, error: null }),
    () => ({ data: { id: ADMIN_ID, is_active: false }, error: null }),
  ];
  for (const outcome of outcomes) {
    const client = mockClient(outcome);
    const result = await setAdminAccountActive(client, TARGET_ID, false);
    assert.deepEqual(result, { success: false, code: 'update_failed' });
    assert.equal(client.calls.length, 1);
    assert.ok(!JSON.stringify(result).includes(TEST_TOKEN));
  }
});

test('thrown revocation failures do not enable accounts or undo a successful disable', async () => {
  for (const isActive of [true, false]) {
    const client = mockClient((query) => {
      if (query.table === 'admin_users') return { data: { id: TARGET_ID, is_active: false }, error: null };
      throw new Error(TEST_TOKEN);
    });
    assert.equal((await setAdminAccountActive(client, TARGET_ID, isActive)).code, 'session_revocation_failed');
    assert.equal(client.calls.some(({ update }) => update?.is_active === true), false);
    assert.equal(client.calls.length, isActive ? 1 : 2);
  }
});

test('team endpoint preserves self-deactivation and operation-permission guards', async () => {
  let row = sessionRow({ team_management: { remove_members: false } });
  const client = mockClient((query) => {
    assert.equal(query.table, 'admin_sessions');
    assert.equal(query.deleted, undefined);
    return { data: row, error: null };
  });
  const handler = await loadEdgeHandler('admin-team', client);
  const action = { sessionToken: TEST_TOKEN, mode: 'set_active', adminUserId: TARGET_ID, isActive: false };
  assert.equal((await handler(request(action))).status, 403);
  row = sessionRow({ team_management: { remove_members: true } });
  const response = await handler(request({ ...action, adminUserId: ADMIN_ID }));
  assert.equal(response.status, 400);
  assert.equal((await response.json()).code, 'cannot_self_deactivate');
});

test('team endpoint deactivates, revokes, and audits only the selected admin', async () => {
  const callerRoleId = '55555555-5555-4555-8555-555555555555';
  const targetRoleId = '66666666-6666-4666-8666-666666666666';
  const row = sessionRow({ team_management: { remove_members: true } });
  row.admin_users.role_id = callerRoleId;
  const client = mockClient((query) => {
    if (query.table === 'admin_sessions' && !query.deleted) return { data: row, error: null };
    if (query.table === 'admin_roles') {
      assert.equal(query.filters.id, callerRoleId);
      return { data: { id: callerRoleId, name: 'Super Admin', permissions: row.admin_users.admin_roles.permissions }, error: null };
    }
    if (query.table === 'admin_users' && !query.update) {
      // Hardened team flow resolves the target's current role before acting.
      return { data: { id: TARGET_ID, role_id: targetRoleId, admin_roles: { id: targetRoleId, name: 'Admin', permissions: { dashboard: { view: true } } } }, error: null };
    }
    if (query.table === 'admin_users' && query.update) return { data: { id: TARGET_ID, is_active: false }, error: null };
    if (query.table === 'admin_sessions') {
      assert.equal(query.filters.admin_user_id, TARGET_ID);
      return { error: null };
    }
    assert.equal(query.table, 'audit_logs');
    assert.equal(query.insert.actor_id, ADMIN_ID);
    assert.equal(query.insert.after_data.adminUserId, TARGET_ID);
    return { error: null };
  });
  const handler = await loadEdgeHandler('admin-team', client);
  const response = await handler(request({ sessionToken: TEST_TOKEN, mode: 'set_active', adminUserId: TARGET_ID, isActive: false }));
  assert.equal(response.status, 200);
  assert.deepEqual(client.calls.map(({ table }) => table), ['admin_sessions', 'admin_roles', 'admin_users', 'admin_users', 'admin_sessions', 'audit_logs']);
});

test('self-deactivation guard is not bypassed by UUID letter casing', async () => {
  const ownId = 'abcdefab-1111-4111-8111-111111111111';
  const row = sessionRow({ team_management: { remove_members: true } });
  row.admin_user_id = ownId;
  row.admin_users.id = ownId;
  const client = mockClient(() => ({ data: row, error: null }));
  const handler = await loadEdgeHandler('admin-team', client);
  const response = await handler(request({ sessionToken: TEST_TOKEN, mode: 'set_active', adminUserId: ownId.toUpperCase(), isActive: false }));
  assert.equal(response.status, 400);
  assert.equal((await response.json()).code, 'cannot_self_deactivate');
  assert.equal(client.calls.length, 1);
});

test('logout captures the deleted session actor without a post-delete lookup', async () => {
  const client = mockClient((query) => {
    if (query.table === 'admin_sessions') {
      assert.equal(query.deleted, true);
      assert.equal(query.filters.session_token, TEST_TOKEN);
      assert.deepEqual(query.steps.find(([method]) => method === 'select'), ['select', 'id, admin_user_id']);
      return { data: { id: SESSION_ID, admin_user_id: ADMIN_ID }, error: null };
    }
    assert.equal(query.table, 'audit_logs');
    assert.equal(query.insert.actor_id, ADMIN_ID);
    assert.equal(query.insert.entity_id, SESSION_ID);
    assert.ok(!JSON.stringify(query.insert).includes(TEST_TOKEN));
    return { error: null };
  });
  const result = await logoutAdminSession(client, TEST_TOKEN, { ipAddress: null, userAgent: 'synthetic-test' });
  assert.deepEqual(result, { success: true, auditLogged: true });
  assert.equal(client.calls.length, 2);
});

test('duplicate logout is harmless and creates no invented audit event', async () => {
  const client = mockClient(() => ({ data: null, error: null }));
  assert.deepEqual(await logoutAdminSession(client, TEST_TOKEN, { ipAddress: null, userAgent: null }), { success: true, auditLogged: false });
  assert.equal(client.calls.length, 1);
});

test('failed session deletion is not reported as successful logout', async () => {
  const client = mockClient(() => ({ data: null, error: { message: 'Synthetic error' } }));
  const handler = await loadEdgeHandler('admin-logout', client);
  assert.equal((await handler(request({ sessionToken: TEST_TOKEN }))).status, 500);
  assert.equal(client.calls.length, 1);
});

test('thrown session-deletion failures return a generic logout failure without an audit write', async () => {
  const client = mockClient(() => { throw new Error(TEST_TOKEN); });
  const handler = await loadEdgeHandler('admin-logout', client);
  const response = await handler(request({ sessionToken: TEST_TOKEN }));
  assert.equal(response.status, 500);
  assert.ok(!JSON.stringify(await response.json()).includes(TEST_TOKEN));
  assert.equal(client.calls.length, 1);
});

test('audit errors and exceptions cannot undo successful logout or expose raw errors', async (t) => {
  const diagnostics = [];
  t.mock.method(console, 'error', (...args) => diagnostics.push(args));
  for (const throws of [false, true]) {
    const client = mockClient((query) => {
      if (query.table === 'admin_sessions') return { data: { id: SESSION_ID, admin_user_id: ADMIN_ID }, error: null };
      assert.equal(query.table, 'audit_logs');
      if (throws) throw new Error(TEST_TOKEN);
      return { error: { message: TEST_TOKEN } };
    });
    const result = await logoutAdminSession(client, TEST_TOKEN, { ipAddress: null, userAgent: null });
    assert.deepEqual(result, { success: true, auditLogged: false });
    assert.equal(client.calls.length, 2);
    assert.equal(client.calls[0].deleted, true);
    assert.ok(!client.calls.some(({ table, insert }) => table === 'admin_sessions' && insert));
  }
  assert.equal(diagnostics.length, 2);
  assert.ok(!JSON.stringify(diagnostics).includes(TEST_TOKEN));
});

test('logout validation handles null, missing, and non-string tokens without I/O', async () => {
  const client = mockClient(() => { throw new Error('must not query'); });
  const handler = await loadEdgeHandler('admin-logout', client);
  for (const body of [null, {}, { sessionToken: {} }, { sessionToken: '' }]) {
    assert.equal((await handler(request(body))).status, 400);
  }
  assert.equal(client.calls.length, 0);
});

test('login rechecks authorization after session insertion and discards an inactive result', async () => {
  let issuedSession;
  const client = mockClient((query) => {
    if (query.table === 'users') return { data: { id: USER_ID }, error: null };
    if (query.table === 'admin_users') return { data: sessionRow().admin_users, error: null };
    if (query.table === 'admin_sessions' && query.insert) {
      issuedSession = query.insert;
      return { data: { id: SESSION_ID }, error: null };
    }
    if (query.table === 'admin_sessions' && query.deleted) {
      assert.equal(query.filters.id, SESSION_ID);
      return { error: null };
    }
    assert.equal(query.table, 'admin_sessions');
    const row = sessionRow();
    row.admin_users.is_active = false;
    return { data: row, error: null };
  });
  const handler = await loadEdgeHandler('admin-auth', client, {
    env: { TELEGRAM_BOT_TOKEN: 'synthetic-only' },
    telegramValidation: async () => ({ valid: true, user: { id: 123 } }),
  });
  const response = await handler(request({ initData: 'synthetic-only' }));
  assert.equal(response.status, 401);
  const body = await response.json();
  assert.equal(body.sessionToken, undefined);
  assert.ok(issuedSession);
  assert.equal(client.calls.at(-1).deleted, true);
  assert.ok(!client.calls.some(({ table }) => table === 'audit_logs'));
});

test('active login returns freshly checked permissions rather than the pre-insert snapshot', async () => {
  let issuedSession;
  const client = mockClient((query) => {
    if (query.table === 'users') return { data: { id: USER_ID }, error: null };
    if (query.table === 'admin_users') return { data: sessionRow({ dashboard: { view: true } }).admin_users, error: null };
    if (query.table === 'admin_sessions' && query.insert) {
      issuedSession = query.insert;
      return { data: { id: SESSION_ID }, error: null };
    }
    if (query.table === 'admin_sessions') {
      assert.equal(query.filters.session_token, issuedSession.session_token);
      return { data: sessionRow({ dashboard: { view: false } }), error: null };
    }
    assert.equal(query.table, 'audit_logs');
    assert.equal(query.insert.actor_id, ADMIN_ID);
    return { error: null };
  });
  const handler = await loadEdgeHandler('admin-auth', client, {
    env: { TELEGRAM_BOT_TOKEN: 'synthetic-only' },
    telegramValidation: async () => ({ valid: true, user: { id: 123 } }),
  });
  const response = await handler(request({ initData: 'synthetic-only' }));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.permissions.dashboard.view, false);
  assert.equal(body.sessionToken, issuedSession.session_token);
});

test('rejected login stays denied when cleanup fails and diagnostics contain no raw error', async () => {
  for (const throws of [false, true]) {
    const diagnostics = [];
    const client = mockClient((query) => {
      if (query.table === 'users') return { data: { id: USER_ID }, error: null };
      if (query.table === 'admin_users') return { data: sessionRow().admin_users, error: null };
      if (query.table === 'admin_sessions' && query.insert) return { data: { id: SESSION_ID }, error: null };
      if (query.deleted) {
        if (throws) throw new Error(TEST_TOKEN);
        return { error: { message: TEST_TOKEN } };
      }
      return { data: null, error: null };
    });
    const handler = await loadEdgeHandler('admin-auth', client, {
      diagnostics,
      env: { TELEGRAM_BOT_TOKEN: 'synthetic-only' },
      telegramValidation: async () => ({ valid: true, user: { id: 123 } }),
    });
    const response = await handler(request({ initData: 'synthetic-only' }));
    assert.equal(response.status, 401);
    assert.equal((await response.json()).sessionToken, undefined);
    assert.equal(diagnostics.length, 1);
    assert.ok(!JSON.stringify(diagnostics).includes(TEST_TOKEN));
  }
});

test('session insertion errors are not echoed into login diagnostics', async () => {
  const diagnostics = [];
  const client = mockClient((query) => {
    if (query.table === 'users') return { data: { id: USER_ID }, error: null };
    if (query.table === 'admin_users') return { data: sessionRow().admin_users, error: null };
    return { data: null, error: { message: TEST_TOKEN, details: TEST_TOKEN } };
  });
  const handler = await loadEdgeHandler('admin-auth', client, {
    diagnostics,
    env: { TELEGRAM_BOT_TOKEN: 'synthetic-only' },
    telegramValidation: async () => ({ valid: true, user: { id: 123 } }),
  });
  const response = await handler(request({ initData: 'synthetic-only' }));
  assert.equal(response.status, 500);
  assert.ok(!JSON.stringify(diagnostics).includes(TEST_TOKEN));
  assert.equal((await response.json()).code, 'session_creation_failed');
});
