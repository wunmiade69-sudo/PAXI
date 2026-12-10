import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadPublicEnv, PublicEnvError } from '../../client/src/config/publicEnv.ts';

const environment = () => ({
  VITE_APP_ENV: 'development',
  VITE_SUPABASE_URL: 'http://127.0.0.1:54321',
  VITE_API_BASE_URL: 'http://127.0.0.1:54321/functions/v1',
  VITE_SUPABASE_ANON_KEY: 'sb_publishable_synthetic_test_only',
  VITE_TELEGRAM_BOT_USERNAME: 'SyntheticPaxiBot',
});
const options = { isDevServer: true };

test('explicit local configuration is validated and immutable', () => {
  const result = loadPublicEnv(environment(), options);
  assert.equal(result.VITE_APP_ENV, 'development');
  assert.equal(result.VITE_SUPABASE_URL, 'http://127.0.0.1:54321');
  assert.ok(Object.isFrozen(result));
});

test('missing or malformed values fail closed, including every required field', () => {
  assert.throws(() => loadPublicEnv({}, options), PublicEnvError);
  for (const key of Object.keys(environment())) {
    for (const invalid of [undefined, '', '   ', 15, {}]) {
      assert.throws(() => loadPublicEnv({ ...environment(), [key]: invalid }, options), PublicEnvError, key);
    }
  }
});

test('development and staging cannot use the known production backend', () => {
  for (const VITE_APP_ENV of ['development', 'staging']) {
    for (const host of ['adgfjjrcsutmezzlovad.supabase.co', 'adgfjjrcsutmezzlovad.supabase.co.', 'ADGFJJRCsutmezzlovad.supabase.co']) {
      const raw = {
        ...environment(), VITE_APP_ENV,
        VITE_SUPABASE_URL: `https://${host}`,
        VITE_API_BASE_URL: `https://${host}/functions/v1`,
      };
      assert.throws(() => loadPublicEnv(raw, { isDevServer: false }), /production target/);
    }
  }
});

test('production requires explicit configuration and cannot run on the dev server', () => {
  const raw = { ...environment(), VITE_APP_ENV: 'production', VITE_SUPABASE_URL: 'https://production.invalid', VITE_API_BASE_URL: 'https://production.invalid/functions/v1' };
  assert.throws(() => loadPublicEnv(raw, options), /production is not allowed on the dev server/);
  assert.equal(loadPublicEnv(raw, { isDevServer: false }).VITE_APP_ENV, 'production');
});

test('unsafe URL credentials, cleartext remote hosts, redirects, queries and mismatched APIs are rejected', () => {
  for (const VITE_SUPABASE_URL of [
    'http://remote.invalid', 'https://user:password@staging.invalid',
    'https://staging.invalid?token=synthetic', 'https://staging.invalid#fragment', 'https://staging.invalid/rest/v1',
  ]) assert.throws(() => loadPublicEnv({ ...environment(), VITE_SUPABASE_URL }, options), PublicEnvError);
  for (const VITE_API_BASE_URL of ['https://another.invalid/functions/v1', 'http://127.0.0.1:54321/rest/v1']) {
    assert.throws(() => loadPublicEnv({ ...environment(), VITE_API_BASE_URL }, options), PublicEnvError);
  }
});

test('privileged/malformed keys are blocked; legacy anon JWTs remain supported', () => {
  const jwt = (role) => `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ role })).toString('base64url')}.synthetic_signature`;
  assert.equal(loadPublicEnv({ ...environment(), VITE_SUPABASE_ANON_KEY: jwt('anon') }, options).VITE_SUPABASE_ANON_KEY, jwt('anon'));
  for (const key of [jwt('service_role'), jwt('authenticated'), 'sb_secret_synthetic', 'not-a-public-key']) {
    assert.throws(() => loadPublicEnv({ ...environment(), VITE_SUPABASE_ANON_KEY: key }, options), PublicEnvError);
  }
});

test('validation diagnostics never include supplied credential values', () => {
  const supplied = 'SENSITIVE_SYNTHETIC_VALUE';
  try {
    loadPublicEnv({ ...environment(), VITE_SUPABASE_ANON_KEY: supplied }, options);
    assert.fail('Expected invalid key rejection');
  } catch (error) {
    assert.equal(error.name, 'PublicEnvError');
    assert.ok(!error.message.includes(supplied));
    assert.match(error.message, /VITE_SUPABASE_ANON_KEY/);
  }
});
