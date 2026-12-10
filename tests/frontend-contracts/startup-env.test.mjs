import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { loadPublicEnv } from '../../client/src/config/publicEnv.ts';
import { loadModule, readSource } from './helpers.mjs';

async function setup(raw = {}) {
  const processEnv = {};
  const { default: configure } = await loadModule('vite.config.ts', {
    'node:path': { default: path },
    vite: { defineConfig: (config) => config, loadEnv: () => raw },
    './client/src/config/publicEnv': { loadPublicEnv },
    '@builder.io/vite-plugin-jsx-loc': { jsxLocPlugin: () => ({ name: 'jsx-location' }) },
    '@tailwindcss/vite': { default: () => ({ name: 'tailwind' }) },
    '@vitejs/plugin-react': { default: () => ({ name: 'react' }) },
  }, { process: { env: processEnv } });
  return { configure, processEnv };
}

const publicTarget = {
  VITE_APP_ENV: 'production', VITE_SUPABASE_URL: 'https://synthetic-backend.invalid',
  VITE_API_BASE_URL: 'https://synthetic-backend.invalid/functions/v1',
  VITE_SUPABASE_ANON_KEY: 'sb_publishable_synthetic', VITE_TELEGRAM_BOT_USERNAME: 'SyntheticBot',
};

test('Vite allows explicit production build preview but still rejects production dev-server use', async () => {
  const { configure } = await setup(publicTarget);
  assert.doesNotThrow(() => configure({ command: 'build', mode: 'production', isPreview: false }));
  assert.doesNotThrow(() => configure({ command: 'serve', mode: 'production', isPreview: true }));
  assert.throws(() => configure({ command: 'serve', mode: 'production', isPreview: false }), /production is not allowed/);
  assert.throws(() => configure({ command: 'serve', mode: 'production' }), /production is not allowed/);
});

test('missing public target fails closed in dev, build, and preview; test mode alone is not a bypass', async () => {
  const { configure, processEnv } = await setup();
  for (const config of [
    { command: 'serve', mode: 'development', isPreview: false },
    { command: 'build', mode: 'production' },
    { command: 'serve', mode: 'production', isPreview: true },
    { command: 'serve', mode: 'test' },
  ]) assert.throws(() => configure(config), /configuration blocked/);
  processEnv.VITEST = 'true';
  assert.doesNotThrow(() => configure({ command: 'serve', mode: 'test' }));
  assert.throws(() => configure({ command: 'serve', mode: 'production', isPreview: true }), /configuration blocked/);
});

test('actual startup and routes retain Phase A fail-closed boot and the intended feature entry points (source contract)', async () => {
  const main = await readSource('client/src/main.tsx');
  const router = await readSource('client/src/app/router/AppRouter.tsx');
  const authGate = await readSource('client/src/features/auth/components/AuthGate.tsx');
  assert.ok(main.indexOf('loadPublicEnv(import.meta.env') < main.indexOf("await import('@app/App')"));
  assert.match(main, /textContent = message/);
  assert.match(main, /replaceChildren\(heading, details\);\s*return;/);
  assert.match(router, /path="\/mining" element=\{<MiningDashboardPage \/>\}/);
  assert.match(router, /path="\/tasks" element=\{<TasksPage \/>\}/);
  assert.match(router, /path="\/admin\/dashboard" element=\{<AdminDashboard \/>\}/);
  assert.match(router, /import\('@features\/admin\/pages\/AdminDashboard'\)/);
  assert.doesNotMatch(router, /TasksPageComplete|MiningPage'/);
  assert.match(authGate, /if \(isAdminRoute\)\s*\{\s*return <>\{children\}<\/>;/);
});
