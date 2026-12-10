import assert from 'node:assert/strict';
import test from 'node:test';
import { loadModule } from './helpers.mjs';

const bindings = {
  wallet: ['@features/wallet/services/walletService', 'getMyWallet', { userId: 'account-a', balancePoints: '0' }],
  xp: ['@features/dashboard/services/xpService', 'getMyXpStatus', { currentXp: '0', currentLevel: 1 }],
  vip: ['@features/vip/services/vipService', 'getMyVipStatus', { isActive: false }],
  inventory: ['@features/inventory/services/inventoryService', 'getMyInventorySummary', []],
  season: ['@services/season/seasonService', 'getActiveSeason', null],
  miningSession: ['@features/mining/services/miningService', 'getActiveMiningSession', null],
  checkinToday: ['@features/checkins/services/checkinService', 'getTodayCheckin', null],
  dailyTasks: ['@features/tasks/services/taskService', 'getTasksByFrequency', []],
};

async function setup({ fail = [], profileError = false, adError = false, adData = [] } = {}) {
  const calls = [];
  const logs = [];
  const imports = {
    '@features/profile/services/profileService': { getMyProfile: async () => {
      calls.push('profile');
      if (profileError) throw new Error('synthetic private profile error');
      return { id: 'account-a' };
    } },
    '@lib/supabase/supabaseClient': { supabase: { from: () => ({ select: () => ({ gt: async () => {
      calls.push('adEvents');
      if (fail.includes('adEvents')) throw new Error('synthetic private transport error');
      return { data: adError ? null : adData, error: adError ? { message: 'synthetic private database error' } : null };
    } }) }) } },
  };
  for (const [resource, [path, name, value]] of Object.entries(bindings)) {
    imports[path] = { [name]: async () => {
      calls.push(resource);
      if (fail.includes(resource)) throw new Error('synthetic private resource error');
      return value;
    } };
  }
  const service = await loadModule('client/src/features/auth/services/bootstrapService.ts', imports, {
    Set,
    console: { warn: (...args) => logs.push(args) },
  });
  return { load: service.loadUserBootstrapData, calls, logs };
}

test('confirmed zero/empty/inactive/null data does not become unavailable', async () => {
  const { load } = await setup();
  const data = await load();
  assert.deepEqual(Array.from(data.unavailableResources), []);
  assert.equal(data.wallet.balancePoints, '0');
  assert.equal(data.vip.isActive, false);
  assert.equal(data.activeSeason, null);
  assert.equal(data.totalTasksCount, 0);
});

for (const resource of [...Object.keys(bindings), 'adEvents']) {
  test(`${resource} rejection keeps the verified profile but explicitly marks the resource unavailable`, async () => {
    const { load, logs } = await setup({ fail: [resource] });
    const data = await load();
    assert.equal(data.profile.id, 'account-a');
    assert.deepEqual(Array.from(data.unavailableResources), [resource]);
    assert.equal(logs.length, 1);
    assert.equal(logs[0].length, 1);
    assert.doesNotMatch(JSON.stringify(logs), /synthetic private/);
  });
}

test('resolved database error is not treated as a confirmed empty ad-event list', async () => {
  const { load } = await setup({ adError: true });
  assert.deepEqual(Array.from((await load()).unavailableResources), ['adEvents']);
});

test('missing successful ad-event payload is unavailable, not confirmed zero activity', async () => {
  const { load } = await setup({ adData: null });
  assert.deepEqual(Array.from((await load()).unavailableResources), ['adEvents']);
});

test('multiple independent failures are all marked without failing authentication', async () => {
  const { load } = await setup({ fail: ['wallet', 'xp', 'checkinToday'] });
  assert.deepEqual(Array.from((await load()).unavailableResources), ['checkinToday', 'wallet', 'xp']);
});

test('an unverified profile still fails closed before optional reads', async () => {
  const { load, calls } = await setup({ profileError: true });
  await assert.rejects(load, /profile error/);
  assert.deepEqual(calls, ['profile']);
});
