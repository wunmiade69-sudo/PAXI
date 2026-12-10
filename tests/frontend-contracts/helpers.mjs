import { readFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
import vm from 'node:vm';

export const readSource = (file) => readFile(new URL(`../../${file}`, import.meta.url), 'utf8');

// Execute the real TS service/config with explicit in-memory imports. No SDK,
// browser, database, Telegram connection, or network is available in this VM.
export async function loadModule(file, imports = {}, globals = {}) {
  const context = vm.createContext({
    URL, Error, Date, crypto,
    console: { info() {}, warn() {}, error() {} },
    fetch() { throw new Error('Network is prohibited in frontend contract tests'); },
    ...globals,
  });
  const module = new vm.SourceTextModule(stripTypeScriptTypes(await readSource(file)), {
    context,
    initializeImportMeta(meta) { meta.dirname = '/isolated/frontend-contracts'; },
  });
  await module.link((specifier) => {
    const values = imports[specifier];
    if (!values) throw new Error(`Unexpected import in isolated frontend test: ${specifier}`);
    return new vm.SyntheticModule(Object.keys(values), function () {
      for (const [key, value] of Object.entries(values)) this.setExport(key, value);
    }, { context });
  });
  await module.evaluate();
  return module.namespace;
}

export function adminState(permissions, sessionToken = 'synthetic-frontend-session') {
  return {
    permissions,
    sessionToken,
    hasPermission(section, action) { return this.permissions?.[section]?.[action] === true; },
  };
}
