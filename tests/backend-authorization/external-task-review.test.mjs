import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalizeManualTaskTarget } from '../../supabase/functions/_shared/manualTaskTarget.ts';
import { loadEdgeHandler, mockClient, request, sessionRow, TARGET_ID, TEST_TOKEN } from '../phase-a/helpers.mjs';

// Offline handler/query doubles only. No schema, RLS or actual RPC execution.
function fixture({ permissions = { tasks: { view: true, edit: true } }, validSession = true, provider = 'website', rpcError = null, env = {} } = {}) {
  const rpcCalls = [];
  const client = mockClient(query => {
    if (query.table === 'admin_sessions') return { data: validSession ? sessionRow(permissions) : null, error: null };
    if (query.table === 'reward_config') return { data: { id: 'reward', type: 'currency', currency_type: 'points', is_active: true }, error: null };
    if (query.table === 'reward_pools') return { data: { id: 'pool', currency: 'points', season_id: null, is_active: true }, error: null };
    if (query.table === 'tasks') return { data: { id: TARGET_ID, requirement_type: 'manual_social_evidence', manual_social_target: [{ provider }], is_active: false }, error: null };
    if (query.table === 'seasons') return { data: [], error: null };
    if (query.table === 'audit_logs') return { error: null };
    throw new Error('Unexpected table: ' + query.table);
  });
  client.rpc = async (name, args) => { rpcCalls.push({ name, args }); return { data: rpcError ? null : TARGET_ID, error: rpcError }; };
  return { client, rpcCalls, handler: () => loadEdgeHandler('admin-tasks', client, { env }) };
}
const targetFor = {
  website: { targetIdentifier: 'WWW.PAXI.COM', targetLabel: 'PAXI website', targetUrl: 'https://www.paxi.com/mission' },
  telegram_bot: { targetIdentifier: '@PaxiBot', targetLabel: 'PAXI bot', targetUrl: 'https://t.me/PaxiBot?start=paxi_safe' },
  linkedin: { targetIdentifier: 'paxi', targetLabel: 'PAXI LinkedIn', targetUrl: 'https://www.linkedin.com/company/paxi/' },
  facebook: { targetIdentifier: 'PAXI', targetLabel: 'PAXI Facebook', targetUrl: 'https://www.facebook.com/PAXI' },
  tiktok: { targetIdentifier: '@PaxiWeb3', targetLabel: 'PAXI TikTok', targetUrl: 'https://www.tiktok.com/@PaxiWeb3' },
  youtube: { targetIdentifier: '@PaxiWeb3', targetLabel: 'PAXI YouTube', targetUrl: 'https://www.youtube.com/@PaxiWeb3' },
};
const task = (provider = 'website') => ({
  id: TARGET_ID, code: 'review_mission', title: 'Review mission', description: 'Non-sensitive screenshot only',
  frequency: 'one_time', requirementType: 'manual_social_evidence', requirementValue: 1,
  rewardConfigId: 'reward', rewardPoolId: 'pool', seasonId: null, isActive: false, sortOrder: 1,
  manualSocialTarget: { provider, ...targetFor[provider], instructions: ' Show only the action ' },
});

for (const [provider, identifier, url, expected] of [
  ['x', '@paxi', 'https://x.com/paxi', 'paxi'], ['reddit', 'r/paxi', 'https://reddit.com/r/paxi/', 'paxi'],
  ['telegram_bot', '@PaxiBot', 'https://t.me/PaxiBot?start=safe_123-', 'PaxiBot'],
  ['website', 'WWW.PAXI.COM', 'https://www.paxi.com/mission?campaign=safe', 'www.paxi.com'],
  ['linkedin', 'paxi', 'https://www.linkedin.com/company/paxi/', 'paxi'],
  ['facebook', 'PAXI', 'https://www.facebook.com/PAXI', 'PAXI'],
  ['tiktok', '@PaxiWeb3', 'https://www.tiktok.com/@PaxiWeb3', 'PaxiWeb3'],
  ['youtube', '@PaxiWeb3', 'https://www.youtube.com/@PaxiWeb3', 'PaxiWeb3'],
]) test(`destination validator keeps canonical ${provider} manual targets`, () => {
  assert.deepEqual(normalizeManualTaskTarget(provider, identifier, url), { identifier: expected, url });
});

for (const [label, provider, identifier, url] of [
  ['HTTP', 'website', 'paxi.com', 'http://paxi.com'], ['script scheme', 'website', 'paxi.com', 'javascript:alert(1)'],
  ['credentials', 'website', 'paxi.com', 'https://name:secret@paxi.com'], ['port', 'website', 'paxi.com', 'https://paxi.com:8443'],
  ['fragment', 'website', 'paxi.com', 'https://paxi.com/#private'], ['IPv4', 'website', '127.0.0.1', 'https://127.0.0.1'],
  ['IPv6', 'website', '[::1]', 'https://[::1]'], ['local domain', 'website', 'service.local', 'https://service.local'],
  ['local suffix', 'website', 'service.internal', 'https://service.internal'], ['domain mismatch', 'website', 'paxi.com', 'https://other.com'],
  ['Telegram lookalike', 'telegram_bot', 'PaxiBot', 'https://t.me.attacker.com/PaxiBot'],
  ['non-bot account', 'telegram_bot', 'PaxiUser', 'https://t.me/PaxiUser'], ['bot mismatch', 'telegram_bot', 'PaxiBot', 'https://t.me/OtherBot'],
  ['bot subpath', 'telegram_bot', 'PaxiBot', 'https://t.me/PaxiBot/action'], ['duplicate start', 'telegram_bot', 'PaxiBot', 'https://t.me/PaxiBot?start=a&start=b'],
  ['unknown bot parameter', 'telegram_bot', 'PaxiBot', 'https://t.me/PaxiBot?admin=1'],
  ['unsafe start payload', 'telegram_bot', 'PaxiBot', 'https://t.me/PaxiBot?start=two%20words'],
  ['unknown provider', 'browser_click', 'paxi.com', 'https://paxi.com'], ['oversized URL', 'website', 'paxi.com', 'https://paxi.com/' + 'a'.repeat(2_050)],
]) test(`destination validator rejects ${label}`, () => assert.equal(normalizeManualTaskTarget(provider, identifier, url), null));

test('capabilities stay backward-compatible/default-off and require the exact server enablement value', async () => {
  for (const value of [undefined, 'false', 'TRUE', '1', 'true']) {
    const f = fixture({ env: { PAXI_EXTERNAL_TASK_REVIEW_ENABLED: value } }); const handler = await f.handler();
    const response = await handler(request({ sessionToken: TEST_TOKEN, mode: 'list', manualEvidenceProviders: ['website'] }));
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).manualEvidenceProviders, value === 'true' ? ['x', 'reddit', 'telegram_bot', 'website', 'linkedin', 'facebook', 'tiktok', 'youtube'] : ['x', 'reddit']);
    assert.deepEqual(f.rpcCalls, []);
  }
});

test('browser capability claims cannot enable either new provider or invoke the save RPC', async () => {
  for (const provider of ['telegram_bot', 'website', 'linkedin', 'facebook', 'tiktok', 'youtube']) {
    const f = fixture(); const handler = await f.handler();
    const response = await handler(request({ sessionToken: TEST_TOKEN, mode: 'upsert', task: task(provider), externalTaskReviewEnabled: true }));
    assert.equal(response.status, 409); assert.equal((await response.json()).code, 'external_tasks_not_ready');
    assert.deepEqual(f.rpcCalls, []); assert.equal(f.client.calls.some(q => q.insert || q.update), false);
  }
});

test('invalid sessions and missing task permissions deny list/save/activation before privileged reads or RPC', async () => {
  for (const mode of ['list', 'upsert', 'set_active']) for (const validSession of [false, true]) {
    const f = fixture({ validSession, permissions: { settings: { view: true, edit: true } }, env: { PAXI_EXTERNAL_TASK_REVIEW_ENABLED: 'true' } });
    const handler = await f.handler(); const response = await handler(request({ sessionToken: TEST_TOKEN, mode, task: task(), taskId: TARGET_ID, isActive: true }));
    assert.equal(response.status, validSession ? 403 : 401); assert.deepEqual(f.rpcCalls, []);
    assert.deepEqual(f.client.calls.map(q => q.table), ['admin_sessions']);
  }
});

test('view-only cannot save or activate even when external providers are enabled', async () => {
  const f = fixture({ permissions: { tasks: { view: true, edit: false } }, env: { PAXI_EXTERNAL_TASK_REVIEW_ENABLED: 'true' } }); const handler = await f.handler();
  for (const mode of ['upsert', 'set_active']) assert.equal((await handler(request({ sessionToken: TEST_TOKEN, mode, task: task(), taskId: TARGET_ID, isActive: true }))).status, 403);
  assert.deepEqual(f.rpcCalls, []); assert.equal(f.client.calls.some(q => q.update || q.insert), false);
});

test('approved handlers pass only canonical manual-review data through the existing atomic save contract', async () => {
  for (const provider of ['website', 'telegram_bot', 'linkedin', 'facebook', 'tiktok', 'youtube']) {
    const f = fixture({ provider, env: { PAXI_EXTERNAL_TASK_REVIEW_ENABLED: 'true' } }); const handler = await f.handler();
    const response = await handler(request({ sessionToken: TEST_TOKEN, mode: 'upsert', task: { ...task(provider), completed: true, amount: 1000000, reviewerUserId: 'untrusted' } }));
    assert.equal(response.status, 200); assert.equal((await response.json()).task.id, TARGET_ID); assert.equal(f.rpcCalls.length, 1);
    const { name, args } = f.rpcCalls[0]; assert.equal(name, 'admin_upsert_task_atomic'); assert.equal(args.p_telegram_target, null);
    assert.equal(args.p_task.requirement_type, 'manual_social_evidence'); assert.equal(args.p_task.is_active, false);
    assert.equal(args.p_social_target.provider, provider); assert.equal(args.p_social_target.instructions, 'Show only the action');
    assert.equal(args.p_social_target.target_identifier, ({ website: 'www.paxi.com', telegram_bot: 'PaxiBot', linkedin: 'paxi', facebook: 'PAXI', tiktok: 'PaxiWeb3', youtube: 'PaxiWeb3' })[provider]);
    assert.equal('completed' in args.p_task, false); assert.equal('amount' in args.p_task, false); assert.equal('reviewerUserId' in args.p_task, false);
    assert.equal(f.client.calls.filter(q => q.insert || q.update).length, 1); assert.equal(f.client.calls.find(q => q.insert)?.table, 'audit_logs');
  }
});

test('malformed destinations and failed atomic save do not produce a successful save or audit', async () => {
  for (const malformed of [true, false]) {
    const f = fixture({ env: { PAXI_EXTERNAL_TASK_REVIEW_ENABLED: 'true' }, rpcError: malformed ? null : { message: 'review provider constraint not accepted' } });
    const handler = await f.handler(); const draft = task(); if (malformed) draft.manualSocialTarget.targetUrl = 'https://127.0.0.1';
    const response = await handler(request({ sessionToken: TEST_TOKEN, mode: 'upsert', task: draft }));
    assert.equal(response.status, 400); assert.equal(f.rpcCalls.length, malformed ? 0 : 1);
    assert.equal(f.client.calls.some(q => q.insert || q.update), false);
  }
});

test('default-off blocks activating existing external tasks but still permits safe deactivation', async () => {
  for (const provider of ['website', 'telegram_bot', 'linkedin', 'facebook', 'tiktok', 'youtube']) for (const isActive of [true, false]) {
    const f = fixture({ provider }); const handler = await f.handler();
    const response = await handler(request({ sessionToken: TEST_TOKEN, mode: 'set_active', taskId: TARGET_ID, isActive }));
    assert.equal(response.status, isActive ? 409 : 200); assert.deepEqual(f.rpcCalls, []);
    const writes = f.client.calls.filter(q => q.update); assert.equal(writes.length, isActive ? 0 : 1);
    if (writes.length) assert.deepEqual({ ...writes[0].update }, { is_active: false });
  }
});
