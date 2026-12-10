import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

// Execute the real component event closures with a small deterministic hook
// runner. This is NOT DOM/browser acceptance; UI kit and network are absent.
async function loadComponent(file, imports) {
  const values = []; const effects = []; let cursor = 0;
  const element = (type, props) => ({ type, props: props ?? {} });
  const react = {
    useState(initial) {
      const index = cursor++;
      if (!(index in values)) values[index] = typeof initial === 'function' ? initial() : initial;
      return [values[index], (next) => { values[index] = typeof next === 'function' ? next(values[index]) : next; }];
    },
    useEffect(callback) { const index = cursor++; if (!(index in values)) { values[index] = true; effects.push(callback); } },
  };
  const context = vm.createContext({ console: { error() {}, warn() {} }, setTimeout() {}, Date, Error });
  const source = await readFile(new URL(`../../client/src/features/admin/components/sections/${file}.tsx`, import.meta.url), 'utf8');
  const transformed = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const module = new vm.SourceTextModule(transformed, { context });
  await module.link((specifier) => {
    const exported = specifier === 'react' ? react : specifier === 'react/jsx-runtime' ? { jsx: element, jsxs: element, Fragment: 'Fragment' } : imports[specifier];
    if (!exported) throw new Error(`Unexpected UI test import: ${specifier}`);
    return new vm.SyntheticModule(Object.keys(exported), function () { for (const [key, value] of Object.entries(exported)) this.setExport(key, value); }, { context });
  });
  await module.evaluate();
  return {
    component: module.namespace.default,
    render(component = module.namespace.default, props = {}) { cursor = 0; return component(props); },
    async flush() { for (const effect of effects.splice(0)) effect(); await new Promise(setImmediate); },
  };
}

function nodes(tree) {
  if (tree === null || tree === undefined || typeof tree === 'boolean') return [];
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  return typeof tree === 'object' ? [tree, ...nodes(tree.props?.children)] : [tree];
}
const text = (tree) => nodes(tree).filter((node) => typeof node === 'string' || typeof node === 'number').join(' ').replace(/\s+/g, ' ');
const find = (tree, predicate) => nodes(tree).find((node) => typeof node === 'object' && predicate(node));
const ui = Object.fromEntries(['Card', 'CardContent', 'Button', 'Input', 'Badge', 'Select', 'Tabs'].map((name) => [name, name]));
const row = (key, value) => ({ id: 'test-config', key, value, description: '', updatedAt: '', updatedBy: null });

test('Settings edits persisted values, preserves zero display, and disables view-only controls', async () => {
  let writable = true; const saved = [];
  const service = { getSettings: async () => [row('spin_wheel_costs', { points: 0, tokens: 0 })], getLastError: () => '', updateSetting: async (key, value) => { saved.push({ key, value }); return row(key, value); } };
  const runner = await loadComponent('SettingsSection', {
    '@/shared/components/ui': ui,
    '../../services/globalSettingsService': { GlobalSettingsService: service },
    '@/lib/config/configService': { configService: { get: () => 999 } },
    '@stores/adminStore': { useAdminStore: (selector) => selector({ hasPermission: () => writable }) },
  });
  runner.render(); await runner.flush(); let tree = runner.render();
  assert.match(text(tree), /Points: 0/);
  const card = nodes(tree).find((node) => node?.type === 'Card' && text(node).includes('Spin Wheel Costs'));
  find(card, (node) => node.type === 'Button' && text(node) === 'Edit').props.onClick();
  tree = runner.render();
  assert.equal(find(tree, (node) => node.type === 'Input' && node.props.label === 'Cost in Points').props.value, 0);
  await find(tree, (node) => node.type === 'Button' && text(node) === 'Save').props.onClick();
  assert.equal(saved[0].value.points, 0);
  assert.equal(saved[0].value.tokens, 0);
  writable = false; tree = runner.render();
  assert.equal(find(tree, (node) => node.type === 'fieldset').props.disabled, true);
});

test('Settings failed reads show unknown feature state, not fake enabled configuration', async () => {
  const runner = await loadComponent('SettingsSection', {
    '@/shared/components/ui': ui,
    '../../services/globalSettingsService': { GlobalSettingsService: { getSettings: async () => [], getLastError: () => 'Permission denied' } },
    '@/lib/config/configService': { configService: { get: () => true } },
    '@stores/adminStore': { useAdminStore: (selector) => selector({ hasPermission: () => true }) },
  });
  runner.render(); await runner.flush(); const tree = runner.render();
  assert.match(text(tree), /Permission denied/);
  assert.equal(nodes(tree).filter((node) => node?.type === 'Badge' && text(node) === 'Not configured').length, 5);
  assert.equal(find(tree, (node) => node.type === 'fieldset').props.disabled, true);
});

test('Pricing planning editor no longer shows Saved when global setting update returns null', async () => {
  const empty = async () => [];
  const runner = await loadComponent('PricingSection', {
    '@/shared/components/ui': ui,
    '../../services/globalSettingsService': { GlobalSettingsService: { getSetting: async () => null, getLastError: () => '', updateSetting: async () => null } },
    '../../services/adminFunctionClient': { callAdminFunction: async () => ({}) },
    '@stores/adminStore': { useAdminStore: (selector) => selector({ hasPermission: () => true, sessionToken: 'synthetic' }) },
    '../../services/vipPricingAdminService': { listVipTiers: empty, saveVipTiers: empty },
    '../../services/marketplacePricingAdminService': { listMarketplacePricing: empty, saveMarketplacePricing: empty },
  });
  const section = runner.render();
  const editor = find(section, (node) => node.type === 'Tabs').props.tabs.find((tab) => tab.id === 'pricing_lucky_draw').content;
  runner.render(editor.type, editor.props); await runner.flush(); let tree = runner.render(editor.type, editor.props);
  await find(tree, (node) => node.type === 'Button' && text(node).includes('Save Lucky Draw Prices')).props.onClick();
  tree = runner.render(editor.type, editor.props);
  assert.match(text(tree), /Pricing draft was not saved/);
  assert.equal(nodes(tree).some((node) => node?.type === 'Badge' && text(node).includes('Saved')), false);
});
