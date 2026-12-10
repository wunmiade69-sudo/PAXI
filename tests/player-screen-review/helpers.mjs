import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import ts from 'typescript';

export const readSource = (file) => readFile(new URL(`../../${file}`, import.meta.url), 'utf8');

// Run the real feature source with explicit in-memory dependencies. No SDK,
// browser, authenticated account, provider, or network is available here.
export async function loadFeature(file, imports = {}, globals = {}) {
  const source = await readSource(file);
  const result = ts.transpileModule(source, {
    fileName: file,
    reportDiagnostics: true,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
    transformers: { before: [(context) => (root) => {
      // Supply Vite's environment in this CommonJS VM; do not rewrite feature logic.
      const visit = (node) => ts.isMetaProperty(node) && node.keywordToken === ts.SyntaxKind.ImportKeyword
        ? ts.factory.createIdentifier('__testImportMeta') : ts.visitEachChild(node, visit, context);
      return ts.visitNode(root, visit);
    }] },
  });
  const errors = (result.diagnostics ?? []).filter((item) => item.category === ts.DiagnosticCategory.Error);
  if (errors.length) throw new Error(ts.formatDiagnosticsWithColorAndContext(errors, {
    getCurrentDirectory: () => '/', getCanonicalFileName: (name) => name, getNewLine: () => '\n',
  }));
  const module = { exports: {} };
  const context = vm.createContext({ module, exports: module.exports, URL, Date, Error, Response, crypto,
    __testImportMeta: { env: { VITE_APP_ENV: 'test' } },
    console: { info() {}, warn() {}, error() {}, log() {} },
    fetch() { throw new Error('Network is prohibited in player-screen tests'); },
    require(specifier) {
      if (!Object.hasOwn(imports, specifier)) throw new Error(`Unexpected import: ${specifier} in ${file}`);
      return imports[specifier];
    },
    ...globals,
  });
  new vm.Script(result.outputText, { filename: file }).runInContext(context);
  return module.exports;
}

export function databaseMock(responses = {}) {
  const calls = [];
  const take = (key) => {
    const value = responses[key];
    if (Array.isArray(value)) {
      if (!value.length) throw new Error(`No queued response for ${key}`);
      return value.shift();
    }
    if (value === undefined) throw new Error(`No mock response for ${key}`);
    return typeof value === 'function' ? value() : value;
  };
  const supabase = {
    from(table) {
      const methods = [];
      calls.push({ table, methods });
      const query = {};
      for (const name of ['select', 'eq', 'gt', 'gte', 'lte', 'in', 'order', 'limit', 'single', 'maybeSingle']) {
        query[name] = (...args) => { methods.push([name, ...args]); return query; };
      }
      query.then = (resolve, reject) => Promise.resolve().then(() => take(`from:${table}`)).then(resolve, reject);
      return query;
    },
    rpc: async (name, args) => { calls.push({ rpc: name, args }); return take(`rpc:${name}`); },
    functions: { invoke: async (name, args) => { calls.push({ invoke: name, args }); return take(`invoke:${name}`); } },
    auth: {
      getUser: async () => { calls.push({ auth: 'getUser' }); return take('auth:getUser'); },
      getSession: async () => { calls.push({ auth: 'getSession' }); return take('auth:getSession'); },
    },
  };
  return { supabase, calls };
}

const depsEqual = (a, b) => a && b && a.length === b.length && a.every((value, index) => Object.is(value, b[index]));

// A small deterministic hook harness, not a DOM/React integration test. It runs
// real component render/effect/event code and exposes returned JSX props.
export function hookHarness() {
  const slots = [];
  let cursor = 0;
  let dirty = false;
  let component;
  let props;
  let tree;
  let effects = [];
  const react = {
    useState(initial) {
      const index = cursor++;
      if (!slots[index]) slots[index] = { value: typeof initial === 'function' ? initial() : initial };
      return [slots[index].value, (next) => {
        const value = typeof next === 'function' ? next(slots[index].value) : next;
        if (!Object.is(value, slots[index].value)) { slots[index].value = value; dirty = true; }
      }];
    },
    useRef(value) {
      const index = cursor++;
      if (!slots[index]) slots[index] = { current: value };
      return slots[index];
    },
    useMemo(factory, deps) {
      const index = cursor++;
      if (!slots[index] || !depsEqual(slots[index].deps, deps)) slots[index] = { deps, value: factory() };
      return slots[index].value;
    },
    useCallback(callback, deps) { return react.useMemo(() => callback, deps); },
    useEffect(effect, deps) {
      const index = cursor++;
      if (!slots[index] || !depsEqual(slots[index].deps, deps)) {
        const previous = slots[index];
        slots[index] = { deps, cleanup: previous?.cleanup };
        effects.push(() => { slots[index].cleanup?.(); slots[index].cleanup = effect(); });
      }
    },
  };
  const jsx = (type, props, key) => ({ type, props: props ?? {}, key });
  return {
    imports: { react, 'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' } },
    mount(fn, input = {}) { component = fn; props = input; return this.render(); },
    render() { cursor = 0; dirty = false; tree = component(props); return tree; },
    get tree() { return tree; },
    async flush() {
      for (let turn = 0; turn < 12; turn++) {
        const pending = effects; effects = [];
        for (const effect of pending) effect();
        await new Promise((resolve) => setImmediate(resolve));
        if (dirty) this.render();
        if (!dirty && !effects.length && turn >= 3) return tree;
      }
      throw new Error('Hook harness did not settle');
    },
    unmount() { for (const slot of slots) slot?.cleanup?.(); },
  };
}

export function nodes(tree, predicate = () => true) {
  const result = [];
  const visit = (node) => {
    if (Array.isArray(node)) { for (const child of node) visit(child); return; }
    if (!node || typeof node !== 'object') return;
    if (predicate(node)) result.push(node);
    visit(node.props?.children);
  };
  visit(tree);
  return result;
}

export function text(tree) {
  if (tree == null || typeof tree === 'boolean') return '';
  if (Array.isArray(tree)) return tree.map(text).join(' ');
  if (typeof tree !== 'object') return String(tree);
  const extra = tree.type === 'EmptyState' ? `${tree.props.title} ${tree.props.description}` : '';
  return `${extra} ${text(tree.props?.children)}`.replace(/\s+/g, ' ').trim();
}

export function action(tree, label) {
  const matches = nodes(tree, (node) => typeof node.props?.onClick === 'function'
    && (typeof label === 'string' ? text(node) === label : label.test(text(node))));
  if (matches.length !== 1) throw new Error(`Expected one action ${label}; found ${matches.length}`);
  return matches[0];
}

export const ui = Object.fromEntries(['Card', 'CardContent', 'Button', 'Input', 'Badge', 'SkeletonLoader', 'EmptyState', 'ProgressBar'].map((name) => [name, name]));
export const haptics = { impact() {}, selection() {}, notification() {} };
export const userState = (extra = {}) => ({
  bootstrap: {
    profile: { id: 'public-profile', firstName: 'Player', username: 'player' },
    wallet: { balanceUsdt: '100', balanceTokens: '50', balancePoints: '2000' },
    xp: { currentXp: '120', currentLevel: 2 }, vip: { isActive: false },
    ...extra,
  },
  refreshBootstrap: async () => {}, refreshWallet: async () => {},
});

export const commonImports = (harness, state = userState()) => ({
  ...harness.imports,
  'react-router-dom': { Link: 'Link', useNavigate: () => () => {} },
  '@/shared/layouts': { TopHeader: 'TopHeader' },
  '@/shared/components/ui': ui,
  '@stores/authStore': { useAuthStore: Object.assign((selector) => selector ? selector(state) : state, { getState: () => state }) },
  '@/lib/telegram/telegramClient': { haptics },
  '@/shared/utils/getUserFacingError': { getUserFacingError: (error, fallback) => error instanceof Error ? error.message : fallback },
});
