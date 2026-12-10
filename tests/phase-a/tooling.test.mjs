import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { test } from 'node:test';
import vm from 'node:vm';
import path from 'node:path';
import { loadPublicEnv } from '../../client/src/config/publicEnv.ts';

const read = (file) => readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8');

test('check explicitly covers real client sources plus Node configuration/server sources', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.scripts.check, 'tsc --noEmit -p tsconfig.app.json && tsc --noEmit -p tsconfig.node.json');
  const app = JSON.parse(read('tsconfig.app.json').replace(/\/\*[\s\S]*?\*\//g, ''));
  const node = JSON.parse(read('tsconfig.node.json'));
  assert.deepEqual(app.include, ['client/src']);
  assert.deepEqual(app.compilerOptions.paths['@/*'], ['client/src/*']);
  assert.ok(node.include.includes('server'));
  assert.ok(node.include.includes('shared'));
  assert.ok(node.include.includes('vite.config.ts'));
  for (const option of [
    'strict', 'noEmit', 'noUnusedLocals', 'noUnusedParameters',
    'noFallthroughCasesInSwitch', 'noUncheckedIndexedAccess',
    'noImplicitOverride', 'forceConsistentCasingInFileNames',
  ]) assert.equal(app.compilerOptions[option], true, `App typechecking must retain ${option}`);
  assert.equal(node.compilerOptions.strict, true);
  assert.equal(node.compilerOptions.noEmit, true);
});

test('raw debug collector, request-log endpoint and runtime injection are absent', () => {
  const config = read('vite.config.ts');
  assert.ok(!existsSync(new URL('../../client/public/__manus__/debug-collector.js', import.meta.url)));
  assert.doesNotMatch(config, /debug-collector|__manus__\/logs|appendFileSync|vitePluginManusRuntime/);
  assert.ok(!read('client/index.html').includes('debug-collector'));
  assert.match(read('.gitignore'), /\.manus-logs\//);
});

test('browser validates configuration before dynamically loading providers', () => {
  const main = read('client/src/main.tsx');
  const validation = main.indexOf('loadPublicEnv(import.meta.env');
  const applicationImport = main.indexOf("await import('@app/App')");
  assert.notEqual(validation, -1, 'The environment validation call must exist');
  assert.notEqual(applicationImport, -1, 'The application must be dynamically imported');
  assert.ok(validation < applicationImport);
  assert.match(main, /textContent = message/);
  assert.ok(!read('client/src/config/env.ts').includes('PUBLIC_DEFAULTS'));
});

test('QA report is redacted before entering the reviewable baseline', () => {
  const report = read('qa/PAXI_Launch_Readiness_Review.md');
  assert.equal(report.split('[REDACTED_TELEGRAM_BOT_TOKEN]').length - 1, 2);
  assert.doesNotMatch(report, /\b\d{8,12}:[A-Za-z0-9_-]{35}\b/);
});

test('Vite rejects missing targets before starting and preserves non-collector plugins', async () => {
  const source = read('vite.config.ts');
  const processEnv = {};
  const context = vm.createContext({ process: { env: processEnv }, console: { info() {} }, URL });
  const module = new vm.SourceTextModule(stripTypeScriptTypes(source), {
    context,
    initializeImportMeta(meta) { meta.dirname = '/isolated/phase-a'; },
  });
  let raw = {};
  await module.link((specifier) => {
    let values;
    if (specifier === 'node:path') values = { default: path };
    else if (specifier === 'vite') values = { defineConfig: (config) => config, loadEnv: () => raw };
    else if (specifier.endsWith('/publicEnv')) values = { loadPublicEnv };
    else if (specifier === '@builder.io/vite-plugin-jsx-loc') values = { jsxLocPlugin: () => ({ name: 'jsx-location' }) };
    else if (['@tailwindcss/vite', '@vitejs/plugin-react'].includes(specifier)) values = { default: () => ({ name: specifier }) };
    else throw new Error(`Unexpected import in isolated Vite test: ${specifier}`);
    return new vm.SyntheticModule(Object.keys(values), function () {
      for (const [key, value] of Object.entries(values)) this.setExport(key, value);
    }, { context });
  });
  await module.evaluate();
  const configure = module.namespace.default;
  assert.throws(() => configure({ command: 'serve', mode: 'development' }), /configuration blocked/);
  assert.throws(() => configure({ command: 'serve', mode: 'test' }), /configuration blocked/);
  assert.throws(() => configure({ command: 'build', mode: 'test' }), /configuration blocked/);
  processEnv.VITEST = 'true';
  assert.equal(configure({ command: 'serve', mode: 'test' }).root, '/isolated/phase-a/client');
  delete processEnv.VITEST;
  raw = {
    VITE_APP_ENV: 'development', VITE_SUPABASE_URL: 'http://127.0.0.1:54321',
    VITE_API_BASE_URL: 'http://127.0.0.1:54321/functions/v1',
    VITE_SUPABASE_ANON_KEY: 'sb_publishable_synthetic', VITE_TELEGRAM_BOT_USERNAME: 'SyntheticBot',
  };
  const config = configure({ command: 'serve', mode: 'development' });
  assert.ok(config.plugins.some(({ name }) => name === 'manus-storage-proxy'));
  assert.ok(!config.plugins.some(({ name }) => /collector|runtime/i.test(name)));
  assert.equal(config.root, '/isolated/phase-a/client');
  assert.equal(config.resolve.alias['@assets'], '/isolated/phase-a/attached_assets');
  raw.VITE_APP_ENV = 'production';
  assert.throws(() => configure({ command: 'serve', mode: 'development' }), /production is not allowed/);
  assert.doesNotThrow(() => configure({ command: 'build', mode: 'production' }));
});
