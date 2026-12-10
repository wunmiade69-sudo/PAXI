import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import {
  collectInventory, extractEnvironmentNames, findAiDependencies,
  findAiIndicators, isReviewableSource, repositoryRoot,
} from './inventory.mjs';

const read = (file) => readFile(path.join(repositoryRoot, file), 'utf8');

test('inventory detector finds SDK, raw API, configuration and permission hints', () => {
  for (const source of [
    "import OpenAI from 'openai';",
    "import { streamText } from 'ai';",
    "import { GoogleGenAI } from '@google/genai';",
    "await fetch('https://api.anthropic.com/v1/messages');",
    'await client.responses.create({});',
    'await client.chat.completions.create({});',
    "Deno.env.get('OPENAI_API_KEY');",
    "hasPermission('ai_assistant', 'ask');",
    "get('PAXI_ADMIN_AI_ENABLED')",
  ]) assert.ok(findAiIndicators(source, 'server/example.ts').length > 0, 'Expected an AI implementation hint');
  assert.ok(findAiIndicators('export {};', 'client/src/features/ai/index.ts').some((hit) => hit.category === 'ai-path'));
});

test('inventory emits only locations/categories, never matching source or values', () => {
  const hits = findAiIndicators("// OpenAI DO_NOT_EMIT_SOURCE_CONTENT", 'server/example.ts');
  assert.deepEqual(Object.keys(hits[0]).sort(), ['category', 'line', 'path']);
  assert.ok(!JSON.stringify(hits).includes('DO_NOT_EMIT_SOURCE_CONTENT'));
});

test('environment inventory returns identifier names only', () => {
  assert.deepEqual(extractEnvironmentNames([
    "Deno.env.get('OPENAI_API_KEY')",
    'process.env.AI_MODEL',
    "process.env['AI_PROVIDER']",
    'import.meta.env.VITE_APP_ENV',
    'env.VITE_API_BASE_URL',
  ].join('\n')), ['AI_MODEL', 'AI_PROVIDER', 'OPENAI_API_KEY', 'VITE_API_BASE_URL', 'VITE_APP_ENV']);
});

test('environment/credential files and installed/generated trees are not review inputs', () => {
  for (const file of [
    '.env', 'client/.env.local', 'supabase/.env.ts',
    'node_modules/example/index.ts', 'dist/index.js', '.git/hooks/example.js',
    'server/credentials.ts', 'server/secrets.json',
  ]) assert.equal(isReviewableSource(file), false, 'Excluded input must not be read');
  assert.equal(isReviewableSource('client/src/config/env.ts'), true);
});

test('generic chat, Telegram bots, alerts and Markdown are not proof of model integration', () => {
  const ordinaryCode = [
    "supabase.rpc('get_guild_chat_messages', { p_guild_id: guildId });",
    "supabase.rpc('post_guild_chat_message', { p_body: body });",
    "fetch('https://api.telegram.org/bot' + token + '/sendMessage');",
    "const label = 'PAXI Shield: Manual Review Queue';",
  ].join('\n');
  assert.deepEqual(findAiIndicators(ordinaryCode, 'client/src/features/guilds/services/guildService.ts'), []);
  assert.deepEqual(findAiDependencies({ dependencies: { streamdown: '1', recharts: '2', '@supabase/supabase-js': '2' } }), []);
  assert.deepEqual(findAiDependencies({ dependencies: { openai: '1', '@ai-sdk/provider': '1', '@google/genai': '1' } }), ['@ai-sdk/provider', '@google/genai', 'openai']);
});

test('approved local implementation supersedes the 2026-12-03 preimplementation absence baseline', async () => {
  // Historical baseline: 519 files, zero indicators/SDKs, 8 audit tests. This
  // current-source assertion deliberately requires the new bounded feature.
  const inventory = await collectInventory();
  assert.ok(inventory.scannedSourceFiles > 400, 'Source roots must be present, not an empty scan');
  for (const file of ['client/src/features/admin/pages/AdminDashboard.tsx', 'client/src/features/admin/components/sections/AiAssistantSection.tsx', 'client/src/features/admin/services/adminAiService.ts', 'supabase/functions/admin-ai-public-help/index.ts', 'supabase/functions/_shared/adminAiPublicHelp.ts']) {
    assert.ok(inventory.aiIndicators.some((hit) => hit.path === file), `Expected actual feature in ${file}`);
  }
  assert.deepEqual(inventory.declaredAiDependencies, []);
  assert.ok(inventory.referencedEnvironmentNames.includes('PAXI_ADMIN_AI_API_KEY'));
  assert.ok(inventory.referencedEnvironmentNames.includes('PAXI_ADMIN_AI_ACK_CLIENT_AUDIENCE_18_PLUS_BUSINESS'));
  assert.ok(inventory.referencedEnvironmentNames.includes('PAXI_ADMIN_AI_ACK_CLIENT_REGIONS_FREE_TIER_ELIGIBLE'));
  assert.ok(inventory.edgeFunctionNames.includes('admin-ai-public-help'));
});

test('actual bootstrap/router preserve admin boundary and wire only permission-gated public AI panel', async () => {
  const main = await read('client/src/main.tsx');
  const app = await read('client/src/app/App.tsx');
  const router = await read('client/src/app/router/AppRouter.tsx');
  const admin = await read('client/src/features/admin/pages/AdminDashboard.tsx');
  assert.ok(main.includes("import('@app/App')"));
  assert.ok(app.includes("from './router/AppRouter'"));
  assert.ok(router.includes("import('@features/admin/pages/AdminDashboard')"));
  assert.ok(router.includes('path="/guilds"'));
  for (const [file, source] of [['main', main], ['app', app], ['router', router]]) {
    assert.deepEqual(findAiIndicators(source, file), [], 'AI navigation requires an implementation/security re-review');
  }
  assert.ok(admin.includes("import AiAssistantSection from '../components/sections/AiAssistantSection'"));
  assert.ok(admin.includes("hasPermission('ai_assistant', 'ask')"));
  assert.ok(admin.includes("requiredPermission: ['ai_assistant', 'view']"));
});

test('existing guild chat and security queue are explicitly ordinary data interfaces', async () => {
  const guild = await read('client/src/features/guilds/services/guildService.ts');
  const shield = await read('client/src/features/admin/components/sections/PaxiShieldSection.tsx');
  const summary = await read('supabase/functions/admin-dashboard-summary/index.ts');
  assert.ok(guild.includes("supabase.rpc('get_guild_chat_messages'"));
  assert.ok(guild.includes("supabase.rpc('post_guild_chat_message'"));
  assert.ok(shield.includes('Manual Review Queue'));
  assert.ok(summary.includes('countRows('));
  for (const source of [guild, shield, summary]) assert.deepEqual(findAiIndicators(source, 'existing-interface'), []);
});
