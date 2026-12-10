import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadEdgeHandler, mockClient, request, sessionRow, ADMIN_ID, USER_ID, TARGET_ID, TEST_TOKEN } from '../phase-a/helpers.mjs';

const POOL_ID = '55555555-5555-4555-8555-555555555555';
const REQUEST_ID = '66666666-6666-4666-8666-666666666666';
const GRANT_ID = '77777777-7777-4777-8777-777777777777';
const CLAIM_ID = '88888888-8888-4888-8888-888888888888';

function fixture({ permissions = { users: { view: true, ban: true }, reward_pools: { edit: true } }, validSession = true, rpcError = null } = {}) {
  const queries = [];
  const rpcCalls = [];
  const user = {
    id: USER_ID, telegram_id: 123456789, telegram_username: 'paxiuser',
    first_name: 'Paxi', last_name: 'User', is_banned: false, banned_reason: null,
    banned_at: null, last_login_at: null, created_at: '2026-12-01T00:00:00.000Z',
  };
  const client = mockClient((query) => {
    queries.push(query);
    if (query.table === 'admin_sessions') return { data: validSession ? sessionRow(permissions) : null, error: null };
    if (query.table === 'users') return { data: [user], error: null };
    if (query.table === 'wallets') return { data: [{ user_id: USER_ID, balance_points: '250', balance_tokens: '10.5', balance_usdt: '4.25' }], error: null };
    if (query.table === 'reward_pools') return { data: [{ id: POOL_ID, name: 'Season event pool', category: 'event', currency: 'points', total_allocated: '10000', total_distributed: '500' }], error: null };
    if (query.table === 'audit_logs') return { data: null, error: null };
    throw new Error('Unexpected query: ' + query.table);
  });
  client.rpc = async (name, args) => {
    rpcCalls.push({ name, args });
    return rpcError
      ? { data: null, error: rpcError }
      : { data: { grantId: GRANT_ID, rewardClaimId: CLAIM_ID, recipientUserId: USER_ID, currency: 'points', amount: 500, reason: 'Season event airdrop', createdAt: '2026-12-10T00:00:00.000Z', replayed: false }, error: null };
  };
  return { client, queries, rpcCalls, handler: () => loadEdgeHandler('admin-users', client) };
}

test('PAXI account lookup returns wallet ledger balances for Telegram ID or PAXI account ID', async () => {
  const f = fixture();
  const handler = await f.handler();
  const response = await handler(request({ sessionToken: TEST_TOKEN, mode: 'list', search: USER_ID }));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.users[0].id, USER_ID);
  assert.deepEqual(body.users[0].wallet, { user_id: USER_ID, balance_points: '250', balance_tokens: '10.5', balance_usdt: '4.25' });
  assert.equal(f.queries.some((q) => q.table === 'wallets'), true);
  assert.equal(f.rpcCalls.length, 0);
});

test('grant catalogue is limited to admins with users.view and reward_pools.edit', async () => {
  const denied = fixture({ permissions: { users: { view: true }, reward_pools: { edit: false } } });
  const deniedHandler = await denied.handler();
  assert.equal((await deniedHandler(request({ sessionToken: TEST_TOKEN, mode: 'grant_catalog' }))).status, 403);
  assert.equal(denied.queries.some((q) => q.table === 'reward_pools'), false);

  const allowed = fixture();
  const allowedHandler = await allowed.handler();
  const response = await allowedHandler(request({ sessionToken: TEST_TOKEN, mode: 'grant_catalog' }));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.pools[0].available_amount, 9500);
});

test('wallet reward allocation delegates only to the funded idempotent reward ledger', async () => {
  const f = fixture();
  const handler = await f.handler();
  const response = await handler(request({
    sessionToken: TEST_TOKEN, mode: 'grant_wallet_reward', userId: USER_ID,
    poolId: POOL_ID, currency: 'points', amount: 500,
    reason: 'Season event airdrop', idempotencyKey: REQUEST_ID,
  }));
  assert.equal(response.status, 200);
  assert.equal(f.rpcCalls.length, 1);
  assert.equal(f.rpcCalls[0].name, 'admin_grant_user_wallet_reward');
  assert.deepEqual(JSON.parse(JSON.stringify(f.rpcCalls[0].args)), {
    p_admin_user_id: ADMIN_ID,
    p_user_id: USER_ID,
    p_currency: 'points',
    p_amount: 500,
    p_reward_pool_id: POOL_ID,
    p_reason: 'Season event airdrop',
    p_idempotency_key: REQUEST_ID,
  });
  assert.equal(f.queries.some((q) => q.table === 'audit_logs' && q.insert?.action === 'users.wallet_reward_grant'), true);
  assert.equal(f.queries.some((q) => q.table === 'wallets' && q.update), false);
});

test('decimal precision accepts valid USDT decimals without floating-point false rejects', async () => {
  const f = fixture();
  const handler = await f.handler();
  const response = await handler(request({
    sessionToken: TEST_TOKEN, mode: 'grant_wallet_reward', userId: USER_ID,
    poolId: POOL_ID, currency: 'usdt', amount: 0.29,
    reason: 'Community airdrop', idempotencyKey: REQUEST_ID,
  }));
  assert.equal(response.status, 200);
  assert.equal(f.rpcCalls.length, 1);
  assert.equal(f.rpcCalls[0].args.p_amount, 0.29);
});

test('invalid amount precision, unsupported currency, or missing identity is rejected before RPC', async () => {
  for (const patch of [
    { amount: 1.5 },
    { amount: '1e-3' },
    { currency: 'bnb' },
    { userId: 'not-a-uuid' },
    { reason: 'x' },
  ]) {
    const f = fixture();
    const handler = await f.handler();
    const response = await handler(request({
      sessionToken: TEST_TOKEN, mode: 'grant_wallet_reward', userId: USER_ID,
      poolId: POOL_ID, currency: 'points', amount: 500,
      reason: 'Season event airdrop', idempotencyKey: REQUEST_ID, ...patch,
    }));
    assert.equal(response.status, 400);
    assert.equal(f.rpcCalls.length, 0);
  }
});

test('expired session or missing reward-pool permission blocks allocation', async () => {
  const invalid = fixture({ validSession: false });
  const invalidHandler = await invalid.handler();
  const invalidResponse = await invalidHandler(request({ sessionToken: TEST_TOKEN, mode: 'grant_wallet_reward', userId: USER_ID, poolId: POOL_ID, currency: 'points', amount: 500, reason: 'Event allocation', idempotencyKey: REQUEST_ID }));
  assert.equal(invalidResponse.status, 401);
  assert.equal(invalid.rpcCalls.length, 0);

  const denied = fixture({ permissions: { users: { view: true }, reward_pools: { edit: false } } });
  const deniedHandler = await denied.handler();
  const deniedResponse = await deniedHandler(request({ sessionToken: TEST_TOKEN, mode: 'grant_wallet_reward', userId: USER_ID, poolId: POOL_ID, currency: 'points', amount: 500, reason: 'Event allocation', idempotencyKey: REQUEST_ID }));
  assert.equal(deniedResponse.status, 403);
  assert.equal(denied.rpcCalls.length, 0);
});
