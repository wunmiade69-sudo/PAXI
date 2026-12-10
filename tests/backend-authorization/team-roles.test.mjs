import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ADMIN_ID, TARGET_ID, TEST_TOKEN, loadEdgeHandler, mockClient, request, sessionRow } from '../phase-a/helpers.mjs';

const CALLER_ROLE_ID = '55555555-5555-4555-8555-555555555555';
const ASSIGNED_ROLE_ID = '66666666-6666-4666-8666-666666666666';
const TARGET_ROLE_ID = '77777777-7777-4777-8777-777777777777';
const SUPER_ROLE_ID = '88888888-8888-4888-8888-888888888888';
const INVITEE_USER_ID = '99999999-9999-4999-8999-999999999999';

const delegatedPermissions = () => ({
  team_management: { view: true, add_members: true, assign_roles: true },
  users: { view: true },
  tasks: { view: true, edit: false },
});

function teamFixture() {
  const callerPermissions = delegatedPermissions();
  const row = sessionRow(callerPermissions);
  row.admin_users.role_id = CALLER_ROLE_ID;
  const state = {
    session: row,
    roles: {
      [CALLER_ROLE_ID]: { id: CALLER_ROLE_ID, name: 'Admin', permissions: callerPermissions },
      [ASSIGNED_ROLE_ID]: { id: ASSIGNED_ROLE_ID, name: 'Support', permissions: { users: { view: true } } },
      [TARGET_ROLE_ID]: { id: TARGET_ROLE_ID, name: 'Moderator', permissions: { users: { view: true } } },
      [SUPER_ROLE_ID]: { id: SUPER_ROLE_ID, name: 'Super Admin', permissions: delegatedPermissions() },
    },
    roleErrors: new Set(),
    roleThrows: new Set(),
    target: { id: TARGET_ID, role_id: TARGET_ROLE_ID },
    targetError: null,
    updated: undefined,
    updateError: null,
  };
  const rpcCalls = [];
  const client = mockClient((query) => {
    if (query.table === 'admin_sessions') return { data: state.session, error: null };
    if (query.table === 'admin_roles') {
      const roleId = query.filters.id.toLowerCase();
      if (state.roleThrows.has(roleId)) throw new Error('Synthetic role lookup failure');
      return { data: state.roles[roleId] ?? null, error: state.roleErrors.has(roleId) ? { message: 'Synthetic role lookup error' } : null };
    }
    if (query.table === 'admin_users') {
      if (query.update) {
        return { data: state.updated === undefined ? { id: TARGET_ID, role_id: query.update.role_id } : state.updated, error: state.updateError };
      }
      if (query.insert) return { data: { id: TARGET_ID }, error: null };
      return {
        data: state.target === null ? null : {
          ...state.target,
          admin_roles: state.roles[state.target.role_id] ?? null,
        },
        error: state.targetError,
      };
    }
    if (query.table === 'users') return { data: { id: INVITEE_USER_ID }, error: null };
    assert.equal(query.table, 'audit_logs');
    return { error: null };
  });
  client.rpc = async (name, args) => {
    rpcCalls.push({ name, args });
    return { error: null };
  };
  return { client, state, rpcCalls };
}

const roleUpdate = (overrides = {}) => ({ sessionToken: TEST_TOKEN, mode: 'update_role', adminUserId: TARGET_ID, roleId: ASSIGNED_ROLE_ID, ...overrides });
const invite = (overrides = {}) => ({
  sessionToken: TEST_TOKEN,
  mode: 'invite',
  invite: { method: 'telegram', telegramId: '123456789', roleId: ASSIGNED_ROLE_ID, ...overrides },
});

function assertNoWrites(client, rpcCalls) {
  assert.equal(client.calls.some(({ insert, update, deleted }) => insert || update || deleted), false);
  assert.deepEqual(rpcCalls, []);
}

test('team operations still require their specific permission before any role lookup', async () => {
  for (const body of [roleUpdate(), invite()]) {
    const { client, state, rpcCalls } = teamFixture();
    state.session = sessionRow({ team_management: { view: true } });
    const handler = await loadEdgeHandler('admin-team', client);
    const response = await handler(request(body));
    assert.equal(response.status, 403);
    assert.equal((await response.json()).code, 'permission_denied');
    assert.deepEqual(client.calls.map(({ table }) => table), ['admin_sessions']);
    assertNoWrites(client, rpcCalls);
  }
});

test('self role changes, including case variants and attempted self-demotion, are forbidden', async () => {
  for (const ownId of [ADMIN_ID, 'abcdefab-1111-4111-8111-111111111111']) {
    for (const roleId of [ASSIGNED_ROLE_ID, SUPER_ROLE_ID]) {
      const { client, state, rpcCalls } = teamFixture();
      state.session.admin_user_id = ownId;
      state.session.admin_users.id = ownId;
      const handler = await loadEdgeHandler('admin-team', client);
      const response = await handler(request(roleUpdate({ adminUserId: ownId.toUpperCase(), roleId })));
      assert.equal(response.status, 403);
      assert.equal((await response.json()).code, 'cannot_change_own_role');
      assert.deepEqual(client.calls.map(({ table }) => table), ['admin_sessions']);
      assertNoWrites(client, rpcCalls);
    }
  }
});

for (const [label, body] of [
  ['role update', roleUpdate()],
  ['Telegram invite', invite()],
]) {
  test(`${label} cannot grant any capability absent from the caller's current role`, async () => {
    for (const extraPermissions of [
      { treasury: { approve_withdrawals: true } },
      { tasks: { view: true, edit: true } },
      { users: { ban: true } },
      { emergency_controls: { edit: true } },
      { team_management: { remove_members: true } },
    ]) {
      const { client, state, rpcCalls } = teamFixture();
      state.roles[ASSIGNED_ROLE_ID].permissions = extraPermissions;
      const handler = await loadEdgeHandler('admin-team', client);
      const response = await handler(request({ ...body, permissions: delegatedPermissions(), roleName: 'Super Admin' }));
      assert.equal(response.status, 403);
      assert.equal((await response.json()).code, 'role_assignment_denied');
      assertNoWrites(client, rpcCalls);
      assert.equal(client.calls.some(({ table }) => table === 'users'), false, 'authorization must happen before account provisioning');
      assert.equal(client.calls.some(({ table }) => table === 'admin_users'), false);
    }
  });

  test(`${label}: only the existing Super Admin role can grant Super Admin, even for equal permission maps`, async () => {
    const { client, state, rpcCalls } = teamFixture();
    state.roles[ASSIGNED_ROLE_ID].name = 'Super Admin';
    state.roles[ASSIGNED_ROLE_ID].permissions = delegatedPermissions();
    const handler = await loadEdgeHandler('admin-team', client);
    const response = await handler(request(body));
    assert.equal(response.status, 403);
    assert.equal((await response.json()).code, 'role_assignment_denied');
    assertNoWrites(client, rpcCalls);
  });
}

test('retired email invitations return 410 before role lookups or account provisioning', async () => {
  for (const override of [
    { method: 'email', email: 'synthetic@example.invalid', password: 'synthetic-not-a-secret' },
    { method: 'email' },
  ]) {
    const { client, rpcCalls } = teamFixture();
    const handler = await loadEdgeHandler('admin-team', client);
    const response = await handler(request(invite(override)));
    assert.equal(response.status, 410, 'the retired path must not fall through to role assignment checks');
    assert.equal((await response.json()).code, 'email_invite_retired');
    assert.deepEqual(client.calls.map(({ table }) => table), ['admin_sessions']);
    assertNoWrites(client, rpcCalls);
  }
});

test('invalid Telegram IDs are rejected before any role lookup or account write', async () => {
  for (const telegramId of [0, -1, 1.5, '', '  ', 'abc', '0', '-12', '12.5', '12345678901234567890', null, {}, '１２3']) {
    const { client, rpcCalls } = teamFixture();
    const handler = await loadEdgeHandler('admin-team', client);
    const response = await handler(request(invite({ telegramId })));
    assert.equal(response.status, 400, `telegramId=${JSON.stringify(telegramId)}`);
    assert.equal((await response.json()).code, 'invalid_telegram_id');
    assert.deepEqual(client.calls.map(({ table }) => table), ['admin_sessions']);
    assertNoWrites(client, rpcCalls);
  }
});

test('valid Telegram IDs are normalized to a safe positive integer before account lookup', async () => {
  for (const [telegramId, expected] of [[' 123456789 ', 123456789], [123456789, 123456789]]) {
    const { client, rpcCalls } = teamFixture();
    const handler = await loadEdgeHandler('admin-team', client);
    const response = await handler(request(invite({ telegramId })));
    assert.equal(response.status, 200);
    const lookup = client.calls.find(({ table }) => table === 'users');
    assert.equal(lookup.filters.telegram_id, expected);
    assert.deepEqual(rpcCalls, []);
  }
});

test('role updates cannot take over or demote an administrator above the caller authority', async () => {
  for (const currentTargetRole of [
    { name: 'Super Admin', permissions: {} },
    { name: 'Treasury Manager', permissions: { treasury: { approve_withdrawals: true } } },
    { name: 'Admin', permissions: { tasks: { edit: true } } },
  ]) {
    const { client, state, rpcCalls } = teamFixture();
    Object.assign(state.roles[TARGET_ROLE_ID], currentTargetRole);
    const handler = await loadEdgeHandler('admin-team', client);
    const response = await handler(request(roleUpdate()));
    assert.equal(response.status, 403);
    assert.equal((await response.json()).code, 'role_assignment_denied');
    assertNoWrites(client, rpcCalls);
    assert.equal(client.calls.filter(({ table }) => table === 'admin_users').length, 1, 'target should be read but never updated');
  }
});

test('unknown, missing, mismatched, or malformed role records always fail closed before writes', async () => {
  for (const roleId of [CALLER_ROLE_ID, ASSIGNED_ROLE_ID]) {
    for (const replacement of [
      undefined,
      null,
      { id: SUPER_ROLE_ID, name: 'Support', permissions: {} },
      { id: roleId, name: '', permissions: {} },
      { id: roleId, name: 'Support', permissions: [] },
      { id: roleId, name: 'Support', permissions: { tasks: [] } },
      { id: roleId, name: 'Support', permissions: { tasks: { edit: 'true' } } },
      { id: roleId, name: 'Support' },
    ]) {
      const { client, state, rpcCalls } = teamFixture();
      state.roles[roleId] = replacement;
      const handler = await loadEdgeHandler('admin-team', client);
      const response = await handler(request(roleUpdate()));
      assert.equal(response.status, 403);
      assert.equal((await response.json()).code, 'role_assignment_denied');
      assertNoWrites(client, rpcCalls);
    }
  }
});

test('role lookup errors and exceptions cannot bypass assignment checks', async () => {
  for (const roleId of [CALLER_ROLE_ID, ASSIGNED_ROLE_ID]) {
    for (const failure of ['roleErrors', 'roleThrows']) {
      const { client, state, rpcCalls } = teamFixture();
      state[failure].add(roleId);
      const handler = await loadEdgeHandler('admin-team', client);
      const response = await handler(request(invite()));
      assert.equal(response.status, 403);
      assertNoWrites(client, rpcCalls);
    }
  }
});

test('a revoked team grant in the fresh caller role lookup blocks a stale session snapshot', async () => {
  for (const [body, permission] of [[roleUpdate(), 'assign_roles'], [invite(), 'add_members']]) {
    const { client, state, rpcCalls } = teamFixture();
    state.roles[CALLER_ROLE_ID].permissions = delegatedPermissions();
    state.roles[CALLER_ROLE_ID].permissions.team_management[permission] = false;
    const handler = await loadEdgeHandler('admin-team', client);
    const response = await handler(request(body));
    assert.equal(response.status, 403);
    assertNoWrites(client, rpcCalls);
  }
});

test('delegated managers may assign a real subset role to a different manageable administrator', async () => {
  const { client, rpcCalls } = teamFixture();
  const handler = await loadEdgeHandler('admin-team', client);
  const response = await handler(request(roleUpdate()));
  assert.equal(response.status, 200);
  const update = client.calls.find(({ update }) => update);
  assert.deepEqual({ ...update.update }, { role_id: ASSIGNED_ROLE_ID });
  assert.deepEqual(update.filters, { id: TARGET_ID, role_id: TARGET_ROLE_ID }, 'write must be conditional on the authorized current target role');
  assert.equal(update.steps.some(([method]) => method === 'maybeSingle'), true);
  const audit = client.calls.find(({ table }) => table === 'audit_logs');
  assert.equal(audit.insert.actor_id, ADMIN_ID);
  assert.deepEqual({ ...audit.insert.after_data }, { adminUserId: TARGET_ID, roleId: ASSIGNED_ROLE_ID });
  assert.deepEqual(rpcCalls, []);
});

test('explicit false or absent grants do not count as higher privileges and null permissions grant nothing', async () => {
  for (const assignedPermissions of [null, {}, { treasury: { approve_withdrawals: false }, tasks: { edit: false } }]) {
    const { client, state } = teamFixture();
    state.roles[ASSIGNED_ROLE_ID].permissions = assignedPermissions;
    const handler = await loadEdgeHandler('admin-team', client);
    assert.equal((await handler(request(roleUpdate()))).status, 200);
  }
});

test('invite-only delegation keeps its existing add_members semantics, bounded by the caller permission set', async () => {
  const { client, state, rpcCalls } = teamFixture();
  delete state.session.admin_users.admin_roles.permissions.team_management.assign_roles;
  const handler = await loadEdgeHandler('admin-team', client);
  const response = await handler(request(invite()));
  assert.equal(response.status, 200);
  const added = client.calls.find(({ table, insert }) => table === 'admin_users' && insert);
  assert.equal(added.insert.role_id, ASSIGNED_ROLE_ID);
  assert.equal(added.insert.user_id, INVITEE_USER_ID);
  assert.equal(added.insert.is_active, true);
  assert.equal(client.calls.find(({ table }) => table === 'audit_logs').insert.actor_id, ADMIN_ID);
  assert.deepEqual(rpcCalls, []);
});

test('Super Admin can assign the existing Super Admin role to a different administrator or invite', async () => {
  for (const body of [roleUpdate({ roleId: SUPER_ROLE_ID }), invite({ roleId: SUPER_ROLE_ID })]) {
    const { client, state } = teamFixture();
    state.roles[CALLER_ROLE_ID].name = 'Super Admin';
    state.roles[TARGET_ROLE_ID].permissions = { treasury: { approve_withdrawals: true } };
    const handler = await loadEdgeHandler('admin-team', client);
    assert.equal((await handler(request(body))).status, 200);
    const write = client.calls.find(({ table, update, insert }) => table === 'admin_users' && (update || insert));
    assert.equal((write.update ?? write.insert).role_id, SUPER_ROLE_ID);
  }
});

test('unknown or mismatched target administrators and target roles cannot be silently updated', async () => {
  for (const [target, expectedStatus, expectedCode] of [
    [null, 404, 'admin_not_found'],
    [{ id: ADMIN_ID, role_id: TARGET_ROLE_ID }, 403, 'role_assignment_denied'],
    [{ id: TARGET_ID, role_id: SUPER_ROLE_ID }, 403, 'role_assignment_denied'],
    [{ id: TARGET_ID, role_id: 'missing' }, 403, 'role_assignment_denied'],
  ]) {
    const { client, state, rpcCalls } = teamFixture();
    state.target = target;
    const handler = await loadEdgeHandler('admin-team', client);
    const response = await handler(request(roleUpdate()));
    assert.equal(response.status, expectedStatus);
    assert.equal((await response.json()).code, expectedCode);
    assertNoWrites(client, rpcCalls);
  }
});

test('a concurrent target-role change, mismatched update, or update failure never reports success or writes an audit', async () => {
  for (const [updated, updateError, expectedStatus] of [
    [null, null, 409],
    [{ id: ADMIN_ID, role_id: ASSIGNED_ROLE_ID }, null, 409],
    [{ id: TARGET_ID, role_id: TARGET_ROLE_ID }, null, 409],
    [null, { message: 'Synthetic update error' }, 400],
  ]) {
    const { client, state } = teamFixture();
    state.updated = updated;
    state.updateError = updateError;
    const handler = await loadEdgeHandler('admin-team', client);
    const response = await handler(request(roleUpdate()));
    assert.equal(response.status, expectedStatus);
    assert.equal(client.calls.some(({ table }) => table === 'audit_logs'), false);
    const update = client.calls.find(({ update }) => update);
    assert.equal(update.filters.role_id, TARGET_ROLE_ID);
  }
});

test('invalid role and target identifiers and non-object bodies cannot reach role queries or writes', async () => {
  for (const body of [
    null,
    [],
    'synthetic-only',
    roleUpdate({ roleId: 'not-a-uuid' }),
    roleUpdate({ adminUserId: {} }),
    invite({ roleId: {} }),
    invite({ roleId: 'not-a-uuid' }),
  ]) {
    const { client, rpcCalls } = teamFixture();
    const handler = await loadEdgeHandler('admin-team', client);
    assert.equal((await handler(request(body))).status, 400);
    assert.equal(client.calls.some(({ table }) => table !== 'admin_sessions'), false);
    assertNoWrites(client, rpcCalls);
  }
});

function setActiveFixture() {
  const fixture = teamFixture();
  // teamFixture grants add/assign but not remove; set_active needs remove_members.
  fixture.state.roles[CALLER_ROLE_ID].permissions.team_management.remove_members = true;
  fixture.state.updated = { id: TARGET_ID, is_active: false };
  return fixture;
}

const setActive = (overrides = {}) => ({
  sessionToken: TEST_TOKEN, mode: 'set_active', adminUserId: TARGET_ID, isActive: false, ...overrides,
});

test('set_active cannot manage an administrator whose role exceeds the caller authority', async () => {
  for (const targetRole of [
    { name: 'Treasury Manager', permissions: { treasury: { approve_withdrawals: true } } },
    { name: 'Admin', permissions: { tasks: { edit: true } } },
    { name: 'Super Admin', permissions: delegatedPermissions() },
  ]) {
    for (const isActive of [false, true]) {
      const { client, state, rpcCalls } = setActiveFixture();
      Object.assign(state.roles[TARGET_ROLE_ID], targetRole);
      state.updated = { id: TARGET_ID, is_active: isActive };
      const handler = await loadEdgeHandler('admin-team', client);
      const response = await handler(request(setActive({ isActive })));
      assert.equal(response.status, 403, `target role ${targetRole.name}, isActive=${isActive}`);
      assert.equal((await response.json()).code, 'role_assignment_denied');
      assertNoWrites(client, rpcCalls);
      assert.equal(client.calls.some(({ table }) => table === 'audit_logs'), false);
    }
  }
});

test('set_active fails closed when the target administrator role cannot be resolved', async () => {
  for (const [target, targetRole, expectedStatus, expectedCode] of [
    [null, undefined, 404, 'admin_not_found'],
    [{ id: TARGET_ID, role_id: TARGET_ROLE_ID }, null, 403, 'role_assignment_denied'],
  ]) {
    const { client, state, rpcCalls } = setActiveFixture();
    state.target = target;
    state.roles[TARGET_ROLE_ID] = targetRole;
    const handler = await loadEdgeHandler('admin-team', client);
    const response = await handler(request(setActive()));
    assert.equal(response.status, expectedStatus);
    assert.equal((await response.json()).code, expectedCode);
    assertNoWrites(client, rpcCalls);
  }
});

test('set_active still deactivates a manageable administrator and preserves the self-deactivation guard', async () => {
  {
    const { client, rpcCalls } = setActiveFixture();
    const handler = await loadEdgeHandler('admin-team', client);
    const response = await handler(request(setActive()));
    assert.equal(response.status, 200);
    assert.equal(client.calls.some(({ update }) => update?.is_active === false), true);
    assert.equal(client.calls.find(({ table }) => table === 'audit_logs').insert.after_data.isActive, false);
    assert.deepEqual(rpcCalls, []);
  }
  {
    const ownId = 'abcdefab-1111-4111-8111-111111111111';
    const { client, state, rpcCalls } = setActiveFixture();
    state.session.admin_user_id = ownId;
    state.session.admin_users.id = ownId;
    const handler = await loadEdgeHandler('admin-team', client);
    const response = await handler(request(setActive({ adminUserId: ownId.toUpperCase() })));
    assert.equal(response.status, 400);
    assert.equal((await response.json()).code, 'cannot_self_deactivate');
    assertNoWrites(client, rpcCalls);
  }
});

test('Super Admin can still set active state on an administrator above a delegated manager authority', async () => {
  const { client, state } = setActiveFixture();
  state.roles[CALLER_ROLE_ID].name = 'Super Admin';
  Object.assign(state.roles[TARGET_ROLE_ID], { name: 'Super Admin', permissions: delegatedPermissions() });
  const handler = await loadEdgeHandler('admin-team', client);
  const response = await handler(request(setActive()));
  assert.equal(response.status, 200);
  assert.equal(client.calls.some(({ update }) => update?.is_active === false), true);
});
