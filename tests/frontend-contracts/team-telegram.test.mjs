import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadModule, readSource } from './helpers.mjs';

test('team invite service only exposes supported Telegram invitations', async () => {
  const calls = [];
  const service = await loadModule('client/src/features/admin/services/teamAdminService.ts', {
    './adminFunctionClient': {
      async callAdminFunction(name, body) { calls.push({ name, body }); return {}; },
    },
  });
  assert.equal('inviteByEmail' in service, false);
  await service.inviteByTelegram('synthetic-frontend-session', { telegramId: '123456789', roleId: 'role', name: 'Test teammate' });
  assert.deepEqual(structuredClone(calls), [{
    name: 'admin-team', body: {
      sessionToken: 'synthetic-frontend-session', mode: 'invite',
      invite: { method: 'telegram', telegramId: '123456789', roleId: 'role', name: 'Test teammate' },
    },
  }]);
  assert.doesNotMatch(JSON.stringify(calls), /password|email/i);
});

test('team page removes retired login mode and respects existing operation permissions (source contract)', async () => {
  const source = await readSource('client/src/features/admin/components/sections/TeamManagementSection.tsx');
  assert.doesNotMatch(source, /inviteByEmail|inviteEmail|invitePassword|inviteMethod|type="password"|type="email"/);
  assert.match(source, /email\/password login is retired/);
  assert.match(source, /label="Telegram numeric ID" inputMode="numeric"/);
  assert.match(source, /hasPermission\('team_management', 'view'\)/);
  assert.match(source, /hasPermission\('team_management', 'add_members'\)/);
  assert.match(source, /hasPermission\('team_management', 'assign_roles'\)/);
  assert.match(source, /hasPermission\('team_management', 'remove_members'\)/);
  assert.match(source, /\{canInvite && <Card/);
  assert.match(source, /\{canAssignRoles && !isSelf\(member, currentAdminUserId\)/);
  assert.match(source, /\{canSetActive && <Button/);
});
