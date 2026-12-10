import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
import vm from 'node:vm';

const userId = '00000000-0000-4000-8000-000000000001';
const attemptId = '00000000-0000-4000-8000-000000000002';
const trackingId = '00000000-0000-4000-8000-000000000003';
const requestId = '00000000-0000-4000-8000-000000000004';
const secret = 'synthetic-test-secret-at-least-32-characters';
const enabled = { STREAK_RECOVERY_VERIFICATION_ENABLED: 'true', MONETAG_POSTBACK_TOKEN: secret };
const root = new URL('../../supabase/functions/', import.meta.url);

// Execute the actual Edge handler source with only the authenticated identity /
// Supabase transport mocked. No network, real DB, secrets or Deno install.
async function handler(name, options = {}) {
  let serve;
  const calls = [];
  const context = vm.createContext({
    Request, Response, URL, TextEncoder, TextDecoder, Uint8Array, crypto,
    Deno: { env: { get: key => options.env?.[key] }, serve: fn => { serve = fn; } },
    console: { error: () => { throw new Error('Unexpected error/secret logging'); } },
  });
  const client = { rpc: async (fn, args) => {
    calls.push({ fn, args });
    if (options.throwRpc) throw new Error(`RPC diagnostics must not escape: ${secret}`);
    return options.result ?? { data: { attemptId, verifiedAds: 0, requiredAds: 3, monthlyLimit: 4 }, error: null };
  } };
  function stub(exports) {
    return new vm.SyntheticModule(Object.keys(exports), function () {
      for (const [key, value] of Object.entries(exports)) this.setExport(key, value);
    }, { context });
  }
  const module = new vm.SourceTextModule(stripTypeScriptTypes(await readFile(new URL(`${name}/index.ts`, root), 'utf8')), { context });
  await module.link(async specifier => {
    if (specifier.endsWith('/supabaseAdmin.ts')) return stub({ createSupabaseAdminClient: () => client });
    if (specifier.endsWith('/getAuthenticatedUser.ts')) return stub({ getAuthenticatedUserId: async () => options.authenticated === false ? null : userId });
    if (specifier.endsWith('/cors.ts')) return stub({ corsHeaders: { 'Access-Control-Allow-Origin': '*' } });
    if (specifier.endsWith('/adminSession.ts')) return stub({ validateAdminSession: async () => options.adminDenied ? { data: null, error: true } : { data: { admin_user_id: userId }, error: null } });
    if (specifier.endsWith('/streakRecoveryGate.ts') || specifier.endsWith('/monetagPostback.ts')) {
      const source = await readFile(new URL(`_shared/${specifier.split('/').pop()}`, root), 'utf8');
      return new vm.SourceTextModule(stripTypeScriptTypes(source), { context });
    }
    throw new Error(`Unexpected dependency ${specifier}`);
  });
  await module.evaluate();
  assert.equal(typeof serve, 'function');
  return { serve, calls };
}

const request = body => new Request('https://synthetic.invalid/streak-recovery', { method: 'POST', body: JSON.stringify(body) });
function callback(override = {}) {
  const url = new URL('https://synthetic.invalid/monetag-postback');
  for (const [key, value] of Object.entries({ token: secret, ymid: trackingId, zone_id: '11102556', sub_zone_id: '11102556', request_var: 'paxi_streak_recovery', event_type: 'impression', reward_event_type: 'valued', ...override })) {
    if (value !== undefined) url.searchParams.set(key, value);
  }
  return new Request(url);
}

test('authenticated API is fail-closed for launches/consume when provider is not configured', async () => {
  const { serve, calls } = await handler('streak-recovery');
  for (const action of ['start', 'start_ad', 'complete']) {
    const response = await serve(request({ action, requestId, attemptId }));
    assert.equal(response.status, 503);
    assert.equal((await response.json()).code, 'provider_verification_unavailable');
  }
  assert.equal(calls.length, 0);
  const response = await serve(request({ action: 'status' }));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).available, false);
  assert.equal(calls.length, 1);
});

test('API ignores browser identity/evidence and calls only the authenticated user RPC', async () => {
  const { serve, calls } = await handler('streak-recovery', { env: enabled });
  const response = await serve(request({ action: 'start_ad', attemptId, requestId, userId: trackingId, completed: true, verifiedAds: 3, streakCount: 100000 }));
  assert.equal(response.status, 200);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].fn, 'streak_recovery_action');
  assert.deepEqual(JSON.parse(JSON.stringify(calls[0].args)), { p_user_id: userId, p_action: 'start_ad', p_attempt_id: attemptId, p_request_id: requestId });
});

test('API rejects unauthenticated/malformed/unsupported input without a mutation', async () => {
  const denied = await handler('streak-recovery', { authenticated: false, env: enabled });
  assert.equal((await denied.serve(request({ action: 'start', requestId }))).status, 401);
  assert.equal(denied.calls.length, 0);
  const { serve, calls } = await handler('streak-recovery', { env: enabled });
  for (const body of [null, [], { action: 'verify' }, { action: 'start', requestId: 'not-uuid' }]) {
    assert.equal((await serve(request(body))).status, 400);
  }
  assert.equal((await serve(new Request('https://synthetic.invalid', { method: 'GET' }))).status, 405);
  assert.equal(calls.length, 0);
});

test('API exposes stable errors, not arbitrary database diagnostics', async () => {
  const { serve } = await handler('streak-recovery', { env: enabled, result: { data: null, error: { message: 'sensitive SQL diagnostics and internals' } } });
  const response = await serve(request({ action: 'complete', attemptId }));
  assert.equal(response.status, 400);
  assert.equal((await response.json()).code, 'recovery_failed');
});

test('status preserves explicit server pending-ad and UTC quota metadata after refresh', async () => {
  const snapshot = { attemptId, status: 'pending', verifiedAds: 1, requiredAds: 3, monthlyUsed: 2, monthlyLimit: 4, monthlyRemaining: 2,
    month: '2026-12', monthlyResetsAt: '2027-01-01T00:00:00+00:00', eligible: true, pendingAd: true, adStatus: 'pending',
    reason: 'pending_verification', expiresAt: '2026-12-02T12:30:00Z', restoredStreakCount: 8, ad: null };
  const { serve, calls } = await handler('streak-recovery', { env: enabled, result: { data: snapshot, error: null } });
  const response = await serve(request({ action: 'status' }));
  assert.deepEqual(await response.json(), { ...snapshot, available: true });
  assert.equal(calls.length, 1);
});

test('Monetag postback authenticates token, UUID and zone before any routing', async () => {
  const missing = await handler('monetag-postback');
  assert.equal((await missing.serve(callback())).status, 500);
  assert.equal(missing.calls.length, 0);
  const { serve, calls } = await handler('monetag-postback', { env: enabled });
  assert.equal((await serve(callback({ token: 'forged' }))).status, 401);
  assert.equal((await serve(callback({ token: undefined }))).status, 401);
  assert.equal((await serve(callback({ zone_id: 'wrong' }))).status, 400);
  assert.equal((await serve(callback({ ymid: 'not-a-tracking-id' }))).status, 400);
  assert.equal((await serve(request({ completed: true }))).status, 405);
  assert.equal(calls.length, 0);
});

test('authenticated valued provider show routes once, sanitizes secrets, and ignores browser identity claims', async () => {
  const { serve, calls } = await handler('monetag-postback', { env: enabled });
  const response = await serve(callback({ userId, attemptId, completed: 'true', secret, unknown: 'untrusted', telegram_id: '', estimated_price: '0.0001234' }));
  assert.equal(response.status, 200);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].fn, 'process_monetag_postback');
  assert.deepEqual(JSON.parse(JSON.stringify(calls[0].args)), {
    p_tracking_id: trackingId, p_zone_id: '11102556', p_event_type: 'impression', p_reward_event_type: 'valued', p_recovery_enabled: true,
    p_provider_event: { ymid: trackingId, zone_id: '11102556', sub_zone_id: '11102556', request_var: 'paxi_streak_recovery', event_type: 'impression', reward_event_type: 'valued', estimated_price: '0.0001234' },
  });
  assert.equal(JSON.stringify(calls).includes(secret), false);
  assert.equal((await response.text()).includes(secret), false);
});

test('ordinary callbacks keep alias semantics and route while recovery remains default-off', async () => {
  const { serve, calls } = await handler('monetag-postback', { env: { MONETAG_POSTBACK_TOKEN: secret } });
  assert.equal((await serve(callback({ zone_id: undefined, zone: '11102556', event_type: undefined, event: 'impression', reward_event_type: undefined, value: 'valued', request_var: 'paxi_watch_ad', sub_zone_id: undefined }))).status, 200);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].fn, 'process_monetag_postback');
  assert.equal(calls[0].args.p_recovery_enabled, false);
  assert.equal(calls[0].args.p_provider_event.request_var, 'paxi_watch_ad');
  assert.equal(calls[0].args.p_reward_event_type, 'valued');
});

test('RPC failure or exception returns retry response without logging secrets or trying paid fallback', async () => {
  for (const options of [{ result: { data: null, error: { message: `raw SQL ${secret}` } } }, { throwRpc: true }]) {
    const { serve, calls } = await handler('monetag-postback', { env: enabled, ...options });
    const response = await serve(callback());
    assert.equal(response.status, 500);
    assert.equal(await response.text(), 'Retry later');
    assert.equal(calls.length, 1);
    assert.equal(calls[0].fn, 'process_monetag_postback');
  }
});

test('retired internal HMAC endpoint cannot qualify anything even with old configuration', async () => {
  const { serve, calls } = await handler('streak-recovery-postback', { env: { ...enabled, STREAK_RECOVERY_COMPLETION_SECRET: secret } });
  for (const req of [callback(), request({ userId, attemptId, trackingId, completed: true, providerEventId: 'invented' })]) {
    assert.equal((await serve(req)).status, 410);
  }
  assert.equal(calls.length, 0);
});

test('manual administrator bypass is retired even with a valid admin session', async () => {
  const { serve, calls } = await handler('admin-streak-restore');
  const response = await serve(request({ sessionToken: 'synthetic-test-token', userId, streakCount: 100, reason: 'test restore' }));
  assert.equal(response.status, 410);
  assert.equal((await response.json()).code, 'verified_ads_required');
  assert.equal(calls.length, 0);
});
