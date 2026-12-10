import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import ts from 'typescript';

// Execute real component hooks/closures with inert UI and service doubles.
// This is not a browser, React DOM, Telegram, or authenticated acceptance test.
export async function loadSection(file, imports) {
  const states = new Map();
  const pending = [];
  let current; let cursor = 0;
  const changed = (before, after) => !before || !after || before.length !== after.length || after.some((item, i) => !Object.is(item, before[i]));
  const react = {
    useRef(initial) {
      const index = cursor++;
      if (!(index in current)) current[index] = { current: initial };
      return current[index];
    },
    useState(initial) {
      const state = current; const index = cursor++;
      if (!(index in state)) state[index] = typeof initial === 'function' ? initial() : initial;
      return [state[index], (next) => { state[index] = typeof next === 'function' ? next(state[index]) : next; }];
    },
    useEffect(callback, deps) {
      const state = current; const index = cursor++;
      if (changed(state[index]?.deps, deps)) {
        state[index]?.cleanup?.();
        state[index] = { deps };
        pending.push(() => { state[index].cleanup = callback(); });
      }
    },
    useMemo(callback, deps) {
      const index = cursor++;
      if (changed(current[index]?.deps, deps)) current[index] = { deps, value: callback() };
      return current[index].value;
    },
  };
  const element = (type, props, key) => ({ type, props: props ?? {}, key });
  const context = vm.createContext({
    console: { error() {}, warn() {} }, Date, Error,
    confirm: () => true,
    fetch() { throw new Error('Network prohibited in UI regression tests'); },
  });
  const source = await readFile(new URL(`../../client/src/features/admin/components/sections/${file}.tsx`, import.meta.url), 'utf8');
  const transformed = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const module = new vm.SourceTextModule(transformed, { context });
  await module.link((specifier) => {
    const exported = specifier === 'react' ? { ...react, default: react } : specifier === 'react/jsx-runtime' ? { jsx: element, jsxs: element, Fragment: 'Fragment' } : imports[specifier];
    if (!exported) throw new Error(`Unexpected UI regression import: ${specifier}`);
    return new vm.SyntheticModule(Object.keys(exported), function () {
      for (const [key, value] of Object.entries(exported)) this.setExport(key, value);
    }, { context });
  });
  await module.evaluate();
  function render(component = module.namespace.default, props = {}) {
    current = states.get(component) ?? [];
    states.set(component, current); cursor = 0;
    return expand(component(props));
  }
  function expand(tree) {
    if (Array.isArray(tree)) return tree.map(expand);
    if (!tree || typeof tree !== 'object') return tree;
    if (typeof tree.type === 'function') return render(tree.type, tree.props);
    return { ...tree, props: { ...tree.props, children: expand(tree.props.children) } };
  }
  return {
    render,
    async flush() { for (const effect of pending.splice(0)) effect(); await new Promise(setImmediate); },
  };
}

export function nodes(tree, disabled = false) {
  if (tree === null || tree === undefined || typeof tree === 'boolean') return [];
  if (Array.isArray(tree)) return tree.flatMap((node) => nodes(node, disabled));
  if (typeof tree !== 'object') return [{ value: tree }];
  const effectiveDisabled = disabled || Boolean(tree.props.disabled);
  return [{ ...tree, effectiveDisabled }, ...nodes(tree.props.children, effectiveDisabled)];
}
export const text = (tree) => nodes(tree).filter((node) => 'value' in node).map((node) => node.value).join(' ').replace(/\s+/g, ' ');
export const find = (tree, predicate) => nodes(tree).find(predicate);
export const ui = Object.fromEntries(['Card', 'CardContent', 'Button', 'Input', 'Badge', 'Select', 'Tabs', 'SkeletonLoader', 'ProgressBar'].map((name) => [name, name]));
export const store = (state) => ({ useAdminStore: (selector) => selector ? selector(state) : state });
