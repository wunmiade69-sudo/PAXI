import { readFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
import vm from 'node:vm';
import { validateAdminSession } from '../../supabase/functions/_shared/adminSession.ts';
import { logoutAdminSession, setAdminAccountActive } from '../../supabase/functions/_shared/adminSessionLifecycle.ts';
import * as adminAiPublicHelp from '../../supabase/functions/_shared/adminAiPublicHelp.ts';
import * as rewardPoolInput from '../../supabase/functions/_shared/rewardPoolInput.ts';
import * as manualTaskTarget from '../../supabase/functions/_shared/manualTaskTarget.ts';

export const ADMIN_ID = '11111111-1111-4111-8111-111111111111';
export const USER_ID = '22222222-2222-4222-8222-222222222222';
export const TARGET_ID = '33333333-3333-4333-8333-333333333333';
export const SESSION_ID = '44444444-4444-4444-8444-444444444444';
export const TEST_TOKEN = 'synthetic-test-session';

export function sessionRow(permissions = { dashboard: { view: true } }) {
  return {
    id: SESSION_ID,
    admin_user_id: ADMIN_ID,
    expires_at: new Date(Date.now() + 3_600_000).toISOString(),
    admin_users: {
      id: ADMIN_ID,
      user_id: USER_ID,
      role_id: TARGET_ID,
      is_active: true,
      admin_roles: { name: 'Test role', permissions },
    },
  };
}

// PostgREST-shaped in-memory query double. There is no network implementation.
export function mockClient(resolveQuery) {
  const calls = [];
  return {
    calls,
    from(table) {
      const query = { table, steps: [], filters: {} };
      calls.push(query);
      let result;
      const execute = () => (result ??= Promise.resolve().then(() => resolveQuery(query)));
      const builder = new Proxy({}, {
        get(_target, method) {
          if (method === 'then') return (resolve, reject) => execute().then(resolve, reject);
          return (...args) => {
            query.steps.push([method, ...args]);
            if (method === 'eq') query.filters[args[0]] = args[1];
            if (method === 'update') query.update = args[0];
            if (method === 'insert') query.insert = args[0];
            if (method === 'delete') query.deleted = true;
            if (method === 'single' || method === 'maybeSingle') return execute();
            return builder;
          };
        },
      });
      return builder;
    },
    rpc() { throw new Error('Unexpected privileged RPC in isolated test'); },
  };
}

export async function loadEdgeHandler(name, client, { env = {}, telegramValidation, diagnostics = [] } = {}) {
  let handler;
  const context = vm.createContext({
    Request, Response, Headers, URL, TextEncoder, AbortSignal, crypto,
    console: {
      error(...args) { diagnostics.push(args); },
      warn(...args) { diagnostics.push(args); },
      log(...args) { diagnostics.push(args); },
    },
    fetch() { throw new Error('Network is prohibited in Phase A tests'); },
    Deno: {
      serve(callback) { handler = callback; },
      env: { get(key) { return env[key]; } },
    },
  });
  const source = await readFile(new URL(`../../supabase/functions/${name}/index.ts`, import.meta.url), 'utf8');
  const module = new vm.SourceTextModule(stripTypeScriptTypes(source), { context });
  await module.link((specifier) => {
    let values;
    if (specifier.endsWith('/supabaseAdmin.ts')) values = { createSupabaseAdminClient: () => client };
    else if (specifier.endsWith('/adminSession.ts')) values = { validateAdminSession };
    else if (specifier.endsWith('/adminSessionLifecycle.ts')) values = { logoutAdminSession, setAdminAccountActive };
    else if (specifier.endsWith('/adminAiPublicHelp.ts')) values = adminAiPublicHelp;
    else if (specifier.endsWith('/rewardPoolInput.ts')) values = rewardPoolInput;
    else if (specifier.endsWith('/manualTaskTarget.ts')) values = manualTaskTarget;
    else if (specifier.endsWith('/cors.ts')) values = { corsHeaders: { 'Access-Control-Allow-Origin': '*' } };
    else if (specifier.startsWith('npm:@supabase/supabase-js@')) values = { createClient: () => client };
    else if (specifier.endsWith('/telegramValidation.ts') && telegramValidation) values = { validateTelegramInitData: telegramValidation };
    else throw new Error(`Unexpected import in isolated Edge test: ${specifier}`);
    return new vm.SyntheticModule(Object.keys(values), function () {
      for (const [key, value] of Object.entries(values)) this.setExport(key, value);
    }, { context });
  });
  await module.evaluate();
  if (!handler) throw new Error('Edge handler was not registered');
  return handler;
}

export function request(body) {
  return new Request('https://phase-a.invalid/functions/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}
