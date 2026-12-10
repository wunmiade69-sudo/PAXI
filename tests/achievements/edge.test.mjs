import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
import vm from 'node:vm';
import { mockClient, sessionRow, TEST_TOKEN, USER_ID } from '../phase-a/helpers.mjs';
import { validateAdminSession } from '../../supabase/functions/_shared/adminSession.ts';
import { STAGE_CATALOGUE } from '../../client/src/features/achievements/stageCatalogue.ts';

async function handler(name, { identity = USER_ID, flag = 'true', session = sessionRow({ settings: { view: true } }), rpcError = null } = {}) {
  let serve; const rpcCalls = [];
  const client = mockClient(query => ({ data: query.table === 'admin_sessions' ? session : null, error: null }));
  client.rpc = async (...args) => { rpcCalls.push(args); return { data: args[0] === 'collect_stage_badge_v1'
    ? { user_id: identity, achievement_id: args[1].p_achievement_id, unlocked_at: '2026-12-04T00:00:00Z', claimed_at: '2026-12-04T00:01:00Z' }
    : name === 'achievement-board'
    ? { ownerId: identity, syncedAt: '2026-12-04T00:00:00Z', activeStages: 12 }
    : { generatedAt: '2026-12-04T00:00:00Z', stages: [] }, error: rpcError }; };
  const context = vm.createContext({ Request, Response, Object, Array,
    Deno: { serve: value => { serve = value; }, env: { get: () => flag } } });
  const values = { createSupabaseAdminClient: () => client, getAuthenticatedUserId: async () => identity,
    validateAdminSession, corsHeaders: { 'Access-Control-Allow-Origin': '*' } };
  const module = new vm.SourceTextModule(stripTypeScriptTypes(await readFile(new URL(`../../supabase/functions/${name}/index.ts`, import.meta.url), 'utf8')), { context });
  await module.link(() => new vm.SyntheticModule(Object.keys(values), function () {
    for (const [key, value] of Object.entries(values)) this.setExport(key, value);
  }, { context }));
  await module.evaluate();
  return { call: async (body, method = 'POST') => serve(new Request('https://synthetic.invalid/', {
    method, ...(method === 'POST' ? { headers: { 'Content-Type': 'application/json' }, body: typeof body === 'string' ? body : JSON.stringify(body) } : {}),
  })), rpcCalls };
}

test('player reconciliation uses verified identity only and returns no-store', async () => {
  const h = await handler('achievement-board'); const result = await h.call({});
  assert.equal(result.status, 200); assert.equal(result.headers.get('cache-control'), 'no-store');
  assert.deepEqual(JSON.parse(JSON.stringify(h.rpcCalls)), [['sync_stage_achievements_v1', { p_user_id: USER_ID }]]);
});
for (const input of [{ userId: USER_ID }, { progress: 100000 }, { unlocked: true }, { amount: 10 }, [], null, 'not JSON']) {
  test(`player rejects untrusted progress/identity or invalid body: ${JSON.stringify(input)}`, async () => {
    const h = await handler('achievement-board'); assert.equal((await h.call(input)).status, 400); assert.equal(h.rpcCalls.length, 0);
  });
}
test('anonymous players cannot trigger reconciliation', async () => {
  const h = await handler('achievement-board', { identity: null }); assert.equal((await h.call({})).status, 401); assert.equal(h.rpcCalls.length, 0);
});
test('stage collection takes only an achievement ID and verified owner, never a reward/idempotency engine call', async () => {
  const h = await handler('achievement-board');
  const id = '66666666-6666-4666-8666-666666666666';
  const result = await h.call({ mode: 'collect_badge', achievementId: id });
  assert.equal(result.status, 200);
  assert.deepEqual(JSON.parse(JSON.stringify(h.rpcCalls)), [['collect_stage_badge_v1', { p_user_id: USER_ID, p_achievement_id: id }]]);
});
for (const body of [
  { mode: 'collect_badge', achievementId: 'bad' },
  { mode: 'collect_badge', achievementId: '66666666-6666-4666-8666-666666666666', userId: USER_ID },
  { mode: 'collect_badge', achievementId: '66666666-6666-4666-8666-666666666666', amount: 10 },
]) test('collection rejects forged input or invalid IDs', async () => {
  const h = await handler('achievement-board'); assert.equal((await h.call(body)).status, 400); assert.equal(h.rpcCalls.length, 0);
});
for (const flag of [undefined, 'TRUE', '1', 'false']) test(`player rollout flag fails closed: ${flag}`, async () => {
  const h = await handler('achievement-board', { flag: flag ?? '' }); assert.equal((await h.call({})).status, 503); assert.equal(h.rpcCalls.length, 0);
});
test('admin overview is bounded/aggregate-only and has no mutation mode', async () => {
  const h = await handler('admin-achievements');
  const result = await h.call({ sessionToken: TEST_TOKEN, mode: 'overview' }); assert.equal(result.status, 200);
  assert.deepEqual(h.rpcCalls, [['stage_achievement_admin_overview_v1']]);
  assert.equal(result.headers.get('cache-control'), 'no-store');
});
for (const session of [null, { ...sessionRow(), expires_at: '2000-01-01T00:00:00Z' },
  { ...sessionRow(), admin_users: { ...sessionRow().admin_users, is_active: false } }]) test('invalid/inactive/expired admin is rejected', async () => {
  const h = await handler('admin-achievements', { session }); assert.equal((await h.call({ sessionToken: TEST_TOKEN, mode: 'overview' })).status, 401); assert.equal(h.rpcCalls.length, 0);
});
test('tasks permission alone does not authorize the settings-scoped overview', async () => {
  const h = await handler('admin-achievements', { session: sessionRow({ tasks: { view: true, edit: true } }) });
  assert.equal((await h.call({ sessionToken: TEST_TOKEN, mode: 'overview' })).status, 403); assert.equal(h.rpcCalls.length, 0);
});
for (const extra of [{ mode: 'grant' }, { mode: 'publish' }, { mode: 'overview', userId: USER_ID }, { mode: 'overview', progress: 10 }]) test(`admin rejects mutations/individual lookups: ${JSON.stringify(extra)}`, async () => {
  const h = await handler('admin-achievements'); assert.equal((await h.call({ sessionToken: TEST_TOKEN, ...extra })).status, 400); assert.equal(h.rpcCalls.length, 0);
});
for (const name of ['achievement-board', 'admin-achievements']) {
  test(`${name} preserves CORS and rejects unsupported methods`, async () => {
    const h = await handler(name); assert.equal((await h.call(null, 'OPTIONS')).status, 200); assert.equal((await h.call(null, 'GET')).status, 405); assert.equal(h.rpcCalls.length, 0);
  });
  test(`${name} defaults off and does not expose raw DB failures`, async () => {
    const disabled = await handler(name, { flag: '' });
    const body = name === 'achievement-board' ? {} : { sessionToken: TEST_TOKEN, mode: 'overview' };
    assert.equal((await disabled.call(body)).status, 503); assert.equal(disabled.rpcCalls.length, 0);
    const failed = await handler(name, { rpcError: { message: 'private synthetic row content' } });
    const response = await failed.call(body); assert.equal(response.status, 503); assert.ok(!(await response.text()).includes('private synthetic'));
  });
}

test('prepared SQL preserves monetary engines, uses absolute server totals and owner-serialized UPSERTs', async () => {
  const sql = await readFile(new URL('../../supabase/repairs/stage_achievements_v1.sql', import.meta.url), 'utf8');
  assert.match(sql, /stage_achievements_approved/); assert.match(sql, /pg_advisory_xact_lock/);
  assert.match(sql, /on conflict \(user_id, achievement_id\) do update/);
  assert.match(sql, /greatest\(existing.progress, excluded.progress\)/);
  assert.match(sql, /coalesce\(existing.unlocked_at, excluded.unlocked_at\)/);
  assert.match(sql, /currency_snapshot = 'points'/); assert.match(sql, /status = 'claimed' and claimed_at is not null/);
  assert.match(sql, /completed_at is not null/);
  assert.match(sql, /reward_config_id is not null or new.reward_pool_id is not null/);
  assert.equal((sql.match(/revoke all on function/g) ?? []).length, 6);
  assert.doesNotMatch(sql, /security definer|create or replace function|grant_reward\(|credit_xp\(|update public\.(wallets|reward_pools|mining_sessions|user_task_progress)/i);
  const sync = sql.split('create function public.sync_stage_achievements_v1')[1].split('create function public.collect_stage_badge_v1')[0];
  assert.doesNotMatch(sync, /set claimed_at|claimed_at =/i);
  assert.match(sql, /for update of u/);
  assert.match(sql, /if v_progress.claimed_at is not null then return v_progress/);
  assert.match(sql, /u.user_id = p_user_id and u.achievement_id = p_achievement_id/);
});

test('stage collection cannot silently fall back to the legacy claim engine', async () => {
  const sql = await readFile(new URL('../../supabase/repairs/stage_achievements_v1.sql', import.meta.url), 'utf8');
  const legacy = await readFile(new URL('../../supabase/migrations/20260709000060_xp_level_achievement_foundations.sql', import.meta.url), 'utf8');
  const guard = sql.split('create function public.guard_stage_badge_collection_v1()')[1]
    .split('create function public.collect_stage_badge_v1')[0];
  assert.match(guard, /a.id = old.achievement_id/);
  assert.match(guard, /a.category = 'stage_v1' or left\(a.code, 14\) = 'paxi_stage_v1_'/);
  assert.match(guard, /current_setting\('paxi.allow_stage_badge_collection_v1', true\) is distinct from 'on'/);
  assert.match(guard, /raise exception/);
  assert.match(guard, /before update of claimed_at on public.user_achievements/);
  assert.match(guard, /when \(old.claimed_at is distinct from new.claimed_at\)/);
  const collect = sql.split('create function public.collect_stage_badge_v1')[1]
    .split('create function public.stage_achievement_admin_overview_v1')[0];
  assert.match(collect, /set_config\('paxi.allow_stage_badge_collection_v1', 'on', true\)/);
  assert.match(collect, /set_config\('paxi.allow_stage_badge_collection_v1', coalesce\(v_collection_guard, 'off'\), true\)/);
  assert.match(legacy, /set claimed_at = now\(\)/);
  assert.doesNotMatch(legacy, /allow_stage_badge_collection_v1/);
  // Source contracts only. Actual trigger/legacy transaction rollback remains
  // an explicit native staging gate, not established by these string checks.
});

test('all twelve SQL definitions match the player/admin catalogue and original SVGs have no external dependencies', async () => {
  const sql = await readFile(new URL('../../supabase/repairs/stage_achievements_v1.sql', import.meta.url), 'utf8');
  const rows = [...sql.matchAll(/\('(paxi_stage_v1_\w+)', '([^']+)', '(stage_v1_\w+)', (\d+)::numeric, \d+\)/g)];
  assert.equal(rows.length, 12);
  assert.deepEqual(rows.map(row => ({ code: row[1], name: row[2], type: row[3], value: Number(row[4]) })),
    STAGE_CATALOGUE.map(stage => ({ code: stage.code, name: stage.name, type: stage.requirementType, value: stage.threshold })));
  for (let i = 1; i <= 4; i++) {
    const svg = await readFile(new URL(`../../client/public/images/achievements/stage-${i}.svg`, import.meta.url), 'utf8');
    assert.match(svg, /viewBox="0 0 96 112"/);
    assert.doesNotMatch(svg, /<script|<foreignObject|href=|<animate|onload=|data:/i);
  }
});
