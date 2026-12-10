import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setImmediate } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import test from 'node:test';
import React from 'react';
import * as jsx from 'react/jsx-runtime';
import { renderToString } from 'react-dom/server';
import * as router from 'react-router-dom';
import ts from 'typescript';
import { readRouteInventory } from './inventory.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const inventory = readRouteInventory(root);
const read = filename => readFileSync(new URL(`../../${filename}`, import.meta.url), 'utf8');
async function loadTsx(filename, imports, globals = {}, dynamic) {
  const context = vm.createContext({ console: { error() {}, warn() {}, info() {} }, ...globals });
  const synthetic = async values => {
    const module = new vm.SyntheticModule(Object.keys(values), function () {
      for (const [key, value] of Object.entries(values)) this.setExport(key, value);
    }, { context });
    await module.link(() => { throw new Error('Fixture module must have no imports'); });
    await module.evaluate();
    return module;
  };
  const source = ts.transpileModule(read(filename), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const module = new vm.SourceTextModule(source, { context, initializeImportMeta(meta) { meta.env = { DEV: false }; },
    importModuleDynamically: async specifier => synthetic(await dynamic(specifier)),
  });
  await module.link(specifier => {
    assert.ok(Object.hasOwn(imports, specifier), `Unexpected executable import: ${specifier}`);
    return synthetic(imports[specifier]);
  });
  await module.evaluate();
  return module.namespace;
}

test('actual router lazy loading requests only the selected module, then uses its named export', async () => {
  const calls = [];
  let resolveChunk;
  const pending = new Promise(resolve => { resolveChunk = resolve; });
  const { AppRouter } = await loadTsx('client/src/app/router/AppRouter.tsx', {
    react: React, 'react/jsx-runtime': jsx, 'react-router-dom': router,
    '@/shared/layouts': { AppShell: () => React.createElement('div', { 'data-fixture-shell': true }, React.createElement(router.Outlet)) },
  }, {}, async specifier => {
    calls.push(specifier);
    await pending;
    const target = inventory.routes.find(item => item.path === '/guilds');
    assert.equal(specifier, target.import);
    return { [target.export]: () => React.createElement('h1', null, 'SYNTHETIC named guild chunk; not guild acceptance') };
  });
  const render = () => renderToString(React.createElement(router.MemoryRouter, { initialEntries: ['/guilds'] }, React.createElement(AppRouter)));
  const loading = render();
  assert.match(loading, /animate-pulse|role="status"|Loading/i, 'Expected actual Suspense loading fallback');
  assert.doesNotMatch(loading, /SYNTHETIC named guild chunk/);
  await setImmediate();
  assert.equal(calls.length, 1, 'Unselected feature chunks must not be requested');
  resolveChunk();
  for (let attempt = 0; attempt < 10; attempt++) await setImmediate();
  const loaded = render();
  assert.match(loaded, /SYNTHETIC named guild chunk/);
  assert.match(loaded, /data-fixture-shell/);
  assert.equal(calls.length, 1);
});

test('actual error boundary exposes a manual recovery and preserves Telegram URL data on reload', async () => {
  const replacements = [];
  const { AppErrorBoundary } = await loadTsx('client/src/app/components/AppErrorBoundary.tsx', { react: React, 'react/jsx-runtime': jsx }, {
    URL, Date, window: { location: { href: 'https://local-fixture.invalid/guilds?tgWebAppStartParam=synthetic-only#tgWebAppData=synthetic-only', replace: value => replacements.push(value), reload: () => { throw new Error('URL parsing should succeed'); } } },
  });
  const instance = new AppErrorBoundary({ children: React.createElement('div', null, 'Preserved child') });
  assert.equal(renderToString(instance.render()), '<div>Preserved child</div>');
  instance.state = AppErrorBoundary.getDerivedStateFromError(new Error('synthetic render failure'));
  const recovery = instance.render();
  assert.match(renderToString(recovery), /PAXI could not finish loading/);
  assert.match(renderToString(recovery), /Reload PAXI/);
  const children = React.Children.toArray(recovery.props.children);
  const button = children.find(child => child.type === 'button');
  assert.ok(button?.props.onClick);
  assert.equal(replacements.length, 0, 'No automatic reload loop is allowed');
  button.props.onClick();
  assert.equal(replacements.length, 1);
  const target = new URL(replacements[0]);
  assert.equal(target.pathname, '/guilds');
  assert.equal(target.searchParams.get('tgWebAppStartParam'), 'synthetic-only');
  assert.ok(target.searchParams.has('paxi_retry'));
  assert.equal(target.hash, '#tgWebAppData=synthetic-only');
});
