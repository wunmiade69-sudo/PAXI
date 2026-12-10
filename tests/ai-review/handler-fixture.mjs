import { readFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
import vm from 'node:vm';
import { validateAdminSession } from '../../supabase/functions/_shared/adminSession.ts';
import * as publicHelp from '../../supabase/functions/_shared/adminAiPublicHelp.ts';
import { mockClient, sessionRow, TEST_TOKEN } from '../phase-a/helpers.mjs';

if (globalThis[Symbol.for('paxi.offline-network-guard')] !== true) throw new Error('Run handler fixtures with the offline network guard');

export const approvedEnv = {
  PAXI_ADMIN_AI_ENABLED: 'true', PAXI_ADMIN_AI_API_KEY: 'synthetic-provider-key',
  PAXI_ADMIN_AI_ACK_FREE_TIER_DATA_USE: 'true',
  PAXI_ADMIN_AI_ACK_BILLING_DISABLED: 'true',
  PAXI_ADMIN_AI_ACK_CLIENT_AUDIENCE_18_PLUS_BUSINESS: 'true',
  PAXI_ADMIN_AI_ACK_CLIENT_REGIONS_FREE_TIER_ELIGIBLE: 'true',
};
export const aiPermissions = { ai_assistant: { view: true, ask: true } };
export const validOutput = (text = 'Consult the relevant public screen. This is general help only.') => ({ candidates: [{ finishReason: 'STOP', content: { role: 'model', parts: [{ text }] } }] });
export const reservationId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
export const reservation = () => ({ data: { allowed: true, reservation_id: reservationId, expires_at: new Date(Date.now() + 45_000).toISOString() }, error: null });
export const request = (extra = {}, signal) => new Request('https://offline.invalid/admin-ai-public-help', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, signal,
  body: JSON.stringify({ sessionToken: TEST_TOKEN, action: 'explain', topic: 'general_navigation', ...extra }),
});

export async function fixture(options = {}) {
  const calls = [];
  const diagnostics = [];
  const timers = [];
  let handler;
  let row = Object.hasOwn(options, 'row') ? options.row : sessionRow(aiPermissions);
  const client = mockClient((query) => {
    calls.push({ kind: 'query', table: query.table });
    if (query.table !== 'admin_sessions') throw new Error('Private context read attempted');
    return { data: row, error: null };
  });
  client.rpc = async (name, params) => {
    calls.push({ kind: 'rpc', name, params });
    if (options.rpc) return options.rpc(name, params);
    if (name === 'admin_ai_public_help_reserve') return reservation();
    if (name === 'admin_ai_public_help_finish') return { data: true, error: null };
    throw new Error('Unapproved RPC');
  };
  const context = vm.createContext({
    Request, Response, Headers, URL, TextEncoder, TextDecoder, AbortSignal, AbortController, crypto,
    setTimeout(callback, delay) { const timer = { callback, delay, cleared: false }; timers.push(timer); return timer; },
    clearTimeout(timer) { timer.cleared = true; },
    console: Object.fromEntries(['error', 'warn', 'log'].map((key) => [key, (...args) => diagnostics.push(args)])),
    fetch: async (url, init) => {
      calls.push({ kind: 'provider', url, init });
      if (options.provider) return options.provider(url, init);
      return new Response(JSON.stringify(validOutput()), { headers: { 'Content-Type': 'application/json' } });
    },
    Deno: { serve(callback) { handler = callback; }, env: { get(name) { return (options.env ?? approvedEnv)[name]; } } },
  });
  const source = await readFile(new URL('../../supabase/functions/admin-ai-public-help/index.ts', import.meta.url), 'utf8');
  const module = new vm.SourceTextModule(stripTypeScriptTypes(source), { context });
  await module.link((specifier) => {
    const values = specifier.endsWith('/supabaseAdmin.ts') ? { createSupabaseAdminClient: () => client }
      : specifier.endsWith('/adminSession.ts') ? { validateAdminSession }
      : specifier.endsWith('/adminAiPublicHelp.ts') ? publicHelp
      : specifier.endsWith('/cors.ts') ? { corsHeaders: { 'Access-Control-Allow-Origin': '*' } } : null;
    if (!values) throw new Error(`Unexpected handler import: ${specifier}`);
    return new vm.SyntheticModule(Object.keys(values), function () {
      for (const [key, value] of Object.entries(values)) this.setExport(key, value);
    }, { context });
  });
  await module.evaluate();
  return { handler, calls, diagnostics, timers, client, setRow(value) { row = value; } };
}
