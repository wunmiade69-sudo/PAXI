#!/usr/bin/env node
// Chromium/CDP UI checks, using only existing dependencies. --source serves
// current source with an explicitly synthetic target and a labelled shell
// fixture. The default serves dist/public and records its exact asset hashes;
// it does NOT assert that someone else's build is fresh. No sign-in or bypass.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = path.join(root, 'dist/public');
const sourceMode = process.argv.includes('--source');
const teardownOnly = process.argv.includes('--teardown-only');
const routeMode = process.argv.includes('--routes');
const resilienceMode = process.argv.includes('--resilience');
const bootstrapUnavailable = process.argv.includes('--bootstrap-unavailable');
assert.ok(process.argv.slice(2).every(arg => ['--source', '--teardown-only', '--routes', '--resilience', '--bootstrap-unavailable'].includes(arg)) && (!teardownOnly || sourceMode) && (!bootstrapUnavailable || (sourceMode && !teardownOnly)) && [sourceMode, routeMode, resilienceMode].filter(Boolean).length <= 1, 'Usage: node scripts/browser-smoke.mjs [--routes | --resilience | --source [--teardown-only | --bootstrap-unavailable]]');
const temp = await mkdtemp(bootstrapUnavailable ? '/tmp/opencode/paxi-screenreview-bootstrap-unavailable-' : routeMode || resilienceMode ? '/tmp/opencode/paxi-screenreview-browser-' : '/tmp/opencode/paxi-browser-smoke-');
const profile = path.join(temp, 'profile');
const toolSha256 = createHash('sha256').update(await readFile(fileURLToPath(import.meta.url))).digest('hex');
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
let server = createServer(async (request, response) => {
  try {
    const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    const requested = path.resolve(publicDir, `.${pathname}`);
    if (requested !== publicDir && !requested.startsWith(`${publicDir}${path.sep}`)) {
      response.writeHead(403).end();
      return;
    }
    let filename = requested;
    let bytes;
    try {
      bytes = await readFile(filename);
    } catch {
      if (path.extname(pathname)) {
        response.writeHead(404).end();
        return;
      }
      filename = path.join(publicDir, 'index.html');
      bytes = await readFile(filename);
    }
    response.writeHead(200, { 'Content-Type': mime[path.extname(filename)] ?? 'application/octet-stream' });
    response.end(bytes);
  } catch {
    response.writeHead(500).end('Local smoke server error');
  }
});

let chrome;
let vite;
let ws;
const pending = new Map();
let sequence = 0;
const runtimeErrors = [];
const loadedDocuments = new Set();
let mainDocumentLoader;
const blockedOrigins = new Set();
let origin;
let browserVersion;
const results = [];
let inputBefore;
let routeInventory;
let routeSourceBefore;
const screenshots = [];
const diagnostics = [];
const fixtureSourceFiles = [
  'client/src/shared/layouts/AppShell.tsx',
  'client/src/shared/layouts/BottomNavigation.tsx',
  'client/src/shared/layouts/BrandFooter.tsx',
  'client/src/features/auth/components/BootstrapDataGate.tsx',
  'client/src/features/auth/utils/bootstrapAvailability.ts',
  'client/src/features/auth/types/bootstrap.types.ts',
  'client/src/styles/index.css',
];
const fixtureModulesLoaded = new Set();
const fixtureAdapterResolutions = new Set();
const forbiddenFixtureModules = new Set();
let fixtureInputBefore;

async function fingerprintFixture() {
  const files = [];
  for (const file of [...fixtureSourceFiles, 'scripts/browser-smoke.mjs', 'package.json', 'pnpm-lock.yaml'].sort()) {
    files.push({ file, sha256: createHash('sha256').update(await readFile(path.join(root, file))).digest('hex') });
  }
  return { sha256: createHash('sha256').update(JSON.stringify(files)).digest('hex'), files };
}

function fileChanges(before, after) {
  const a = new Map(before.files.map(item => [item.file, item.sha256]));
  const b = new Map(after.files.map(item => [item.file, item.sha256]));
  return [...new Set([...a.keys(), ...b.keys()])].sort().filter(file => a.get(file) !== b.get(file));
}

async function fingerprint(directory) {
  const entries = await readdir(directory, { recursive: true, withFileTypes: true });
  const files = entries.filter(entry => entry.isFile())
    .map(entry => path.join(entry.parentPath ?? entry.path, entry.name))
    .filter(filename => !filename.split(path.sep).some(part => part.startsWith('.') || part === 'node_modules'))
    .sort();
  const hashes = [];
  for (const filename of files) {
    hashes.push({ file: path.relative(root, filename), sha256: createHash('sha256').update(await readFile(filename)).digest('hex') });
  }
  return { sha256: createHash('sha256').update(JSON.stringify(hashes)).digest('hex'), files: hashes };
}

async function createSourceServer() {
  // Never load repository dotenv files or inherit public environment values.
  for (const key of Object.keys(process.env)) if (key.startsWith('VITE_')) delete process.env[key];
  Object.assign(process.env, {
    VITE_APP_ENV: 'development',
    VITE_SUPABASE_URL: 'https://paxi-browser-smoke.invalid',
    VITE_SUPABASE_ANON_KEY: 'sb_publishable_synthetic_browser_smoke_not_a_credential',
    VITE_API_BASE_URL: 'https://paxi-browser-smoke.invalid/functions/v1',
    VITE_TELEGRAM_BOT_USERNAME: 'PaxiSmokeFixtureBot',
  });
  const [{ createServer: createViteServer }, { default: react }, { default: tailwindcss }] = await Promise.all([
    import('vite'), import('@vitejs/plugin-react'), import('@tailwindcss/vite'),
  ]);
  const fixtureHtml = `<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>PAXI synthetic UI fixture</title></head><body>${bootstrapUnavailable ? '<aside id="synthetic-bootstrap-marker" role="note" style="position:fixed;z-index:100;top:3px;left:8px;max-width:calc(100% - 16px);padding:2px 4px;background:#17142a;color:#f2b84b;font:10px/14px sans-serif;pointer-events:none">SYNTHETIC STATE · NOT authenticated acceptance</aside>' : ''}<div id="root"></div><script type="module">
    import 'virtual:paxi-ui-fixture';
  </script></body></html>`;
  const fixtureModule = bootstrapUnavailable ? `
    import React from 'react';
    import { createRoot } from 'react-dom/client';
    import { MemoryRouter, Routes, Route } from 'react-router-dom';
    import { AppShell } from '/src/shared/layouts/AppShell.tsx';
    import '/src/styles/index.css';
    const e = React.createElement;
    // A static unavailable marker, idle status and a manually completed local
    // promise only. No App, AuthGate, session, real store or transport is loaded.
    createRoot(document.getElementById('root')).render(e(MemoryRouter, { initialEntries: ['/dashboard'] },
      e(Routes, null, e(Route, { element: e(AppShell) }, e(Route, { path: '*', element:
        e('main', { 'data-synthetic-fixture-outlet': true }, e('h1', null, 'Synthetic withheld outlet'))
      })))));
  ` : `
    import React from 'react';
    import { createRoot } from 'react-dom/client';
    import { MemoryRouter, Routes, Route } from 'react-router-dom';
    import { AppShell } from '/src/shared/layouts/AppShell.tsx';
    import { TopHeader } from '/src/shared/layouts/TopHeader.tsx';
    import { Button } from '/src/shared/components/ui/Button.tsx';
    import { Card, CardTitle } from '/src/shared/components/ui/Card.tsx';
    import '/src/styles/index.css';
    const e = React.createElement;
    function Fixture() {
      return e(React.Fragment, null,
        e(TopHeader, { title: 'Synthetic local layout fixture', subtitle: 'Not an authenticated account or feature acceptance test.', showBack: true,
          rightAction: { label: 'Fixture notifications', icon: e('span', { 'aria-hidden': true }, '+'), onClick: () => {} } }),
        e('main', { style: { padding: '20px', minHeight: '1100px' } },
          e('p', { role: 'note' }, 'Synthetic content only. No login, account, balance or ad action is performed.'),
          e(Card, { className: 'mt-6' },
            e(CardTitle, null, 'Shared component layout'),
            e('p', { className: 'mt-3 text-sm leading-6 text-mist' }, 'Responsive header, controls, attribution and navigation use the existing source components.'),
            e('label', { htmlFor: 'fixture-note', className: 'mt-3 block text-sm' }, 'Local fixture note'),
            e('input', { id: 'fixture-note', defaultValue: 'Synthetic only', style: { width: '100%', minHeight: '44px', marginTop: '8px' } }),
            e(Button, { className: 'mt-3', size: 'sm', onClick: () => {} }, 'Fixture action'),
            e(Button, { className: 'mt-3', size: 'sm', isLoading: true }, 'Fixture loading')
          ),
          e('p', { className: 'mt-6 text-sm text-mist' }, 'Scroll to the product attribution; navigation must remain in its own row.')
        )
      );
    }
    // Mount source presentation directly. Do not fabricate authentication,
    // session storage, server responses, claims or signed Telegram data.
    createRoot(document.getElementById('root')).render(e(MemoryRouter, { initialEntries: ['/dashboard'] },
      e(Routes, null, e(Route, { element: e(AppShell) }, e(Route, { path: '*', element: e(Fixture) })))));
  `;
  const fixtureAdapters = {
    '@/stores/authStore': 'export const useAuthStore = select => select({ status: "idle" });',
    '@/lib/telegram/telegramClient': 'export const haptics = { selection() {}, impact() {} }; export const backBtn = { show() {}, hide() {} };',
    '@/lib/ads/monetagClient': 'export const showAutomaticInAppAd = () => { throw new Error("No ads in a presentation fixture"); };',
    '@/features/ads/services/adRewardService': 'export const getAutomaticAdStatus = () => { throw new Error("No account API in a presentation fixture"); }; export const claimAutomaticAdSlot = getAutomaticAdStatus;',
  };
  if (bootstrapUnavailable) {
    fixtureAdapters['@/stores/authStore'] = `
      const marker = window.__PAXI_SYNTHETIC_BOOTSTRAP__ = {
        kind: 'SYNTHETIC unavailable bootstrap; NOT authenticated acceptance',
        status: 'idle', retryCalls: 0, pendingRetries: 0, forbiddenActionCalls: 0,
        completeRetry: null,
      };
      const state = {
        status: 'idle',
        bootstrap: Object.freeze({
          profile: Object.freeze({ id: 'SYNTHETIC-VISUAL-MARKER-NOT-AN-ACCOUNT' }),
          unavailableResources: Object.freeze(['wallet', 'xp', 'vip', 'inventory', 'season', 'miningSession', 'checkinToday', 'dailyTasks', 'adEvents']),
        }),
        refreshBootstrap() {
          marker.retryCalls++;
          marker.pendingRetries++;
          return new Promise(resolve => {
            marker.completeRetry = () => {
              marker.pendingRetries--;
              marker.completeRetry = null;
              resolve(null); // No server payload and no fabricated recovery.
            };
          });
        },
      };
      export const useAuthStore = select => select(state);
    `;
    const forbiddenAction = '() => { window.__PAXI_SYNTHETIC_BOOTSTRAP__.forbiddenActionCalls++; throw new Error("Forbidden account/ad action in SYNTHETIC unavailable fixture"); }';
    fixtureAdapters['@/lib/ads/monetagClient'] = `export const showAutomaticInAppAd = ${forbiddenAction};`;
    fixtureAdapters['@/features/ads/services/adRewardService'] = `export const getAutomaticAdStatus = ${forbiddenAction}; export const claimAutomaticAdSlot = getAutomaticAdStatus;`;
  }
  vite = await createViteServer({
    configFile: false, envDir: false, root: path.join(root, 'client'), mode: 'development',
    cacheDir: path.join(temp, 'vite-cache'),
    plugins: [{
      name: 'synthetic-ui-fixture-only',
      enforce: 'pre',
      resolveId(id) {
        if (id === 'virtual:paxi-ui-fixture') return '\0paxi-ui-fixture';
        // BootstrapDataGate uses @stores while AppShell uses @/stores. Both
        // MUST resolve to the same inert adapter, never the real auth store.
        const canonical = id === '@stores/authStore' ? '@/stores/authStore' : id;
        const adapter = Object.keys(fixtureAdapters).find(key => key === canonical
          || path.resolve(root, 'client/src', key.slice(2)) === id.replace(/\.tsx?$/, ''));
        if (adapter) {
          fixtureAdapterResolutions.add(`${id} => ${adapter}`);
          return `\0fixture-adapter:${adapter}`;
        }
      },
      load(id) {
        if (id === '\0paxi-ui-fixture') return fixtureModule;
        if (id.startsWith('\0fixture-adapter:')) return fixtureAdapters[id.slice('\0fixture-adapter:'.length)];
        if (bootstrapUnavailable) {
          const file = id.split('?')[0];
          if (file.startsWith(path.join(root, 'client/src') + path.sep)) {
            const relative = path.relative(root, file).split(path.sep).join('/');
            if (!fixtureSourceFiles.includes(relative)) {
              forbiddenFixtureModules.add(relative);
              throw new Error('Unexpected source module in isolated SYNTHETIC bootstrap fixture');
            }
            fixtureModulesLoaded.add(relative);
          }
          if (/supabase-js|@supabase/.test(file)) {
            forbiddenFixtureModules.add('Supabase package (blocked)');
            throw new Error('Supabase is forbidden in the SYNTHETIC bootstrap fixture');
          }
        }
      },
      configureServer(local) {
        local.middlewares.use(async (request, response, next) => {
          if (request.url?.split('?')[0] !== '/__paxi_ui_fixture__') return next();
          try {
            response.setHeader('Content-Type', 'text/html');
            response.end(await local.transformIndexHtml(request.url, fixtureHtml));
          } catch { response.writeHead(500).end('Synthetic fixture unavailable'); }
        });
      },
    }, react(), tailwindcss()],
    optimizeDeps: { entries: [], include: ['react', 'react-dom/client', 'react-router-dom', 'lucide-react', 'clsx'], noDiscovery: true },
    resolve: { alias: {
      '@/': path.join(root, 'client/src/'), '@app': path.join(root, 'client/src/app'),
      '@config': path.join(root, 'client/src/config'), '@features': path.join(root, 'client/src/features'),
      '@lib': path.join(root, 'client/src/lib'), '@services': path.join(root, 'client/src/services'),
      '@shared': path.join(root, 'client/src/shared'), '@stores': path.join(root, 'client/src/stores'),
    } },
    server: { host: '127.0.0.1', port: 0, hmr: false, strictPort: true, fs: { strict: true, deny: ['**/.*'] } },
  });
  await vite.listen();
  server = vite.httpServer;
}

function send(method, params = {}) {
  const id = ++sequence;
  diagnostics.push(`send:${method}`);
  if (diagnostics.length > 100) diagnostics.shift();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`CDP timeout: ${method}`));
    }, 45_000);
    pending.set(id, { resolve, reject, timer });
    ws.send(JSON.stringify({ id, method, params }));
  });
}

async function evaluate(expression) {
  const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  assert.ok(!result.exceptionDetails, 'Browser evaluation failed');
  return result.result?.value;
}

async function settle() {
  await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
}

async function navigateAndWait(url) {
  const navigation = await send('Page.navigate', { url });
  assert.ok(!navigation.errorText, 'Local browser navigation failed');
  if (navigation.loaderId) {
    for (let attempt = 0; attempt < 300 && !loadedDocuments.has(navigation.loaderId); attempt++) await delay(100);
    assert.ok(loadedDocuments.has(navigation.loaderId), 'Local document did not finish parsing');
  }
}

async function capture(name) {
  const screenshot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  const filename = path.join(temp, `${name}.png`);
  await writeFile(filename, Buffer.from(screenshot.data, 'base64'));
  screenshots.push(filename);
}

async function keyboard(key, code, virtualKey) {
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: virtualKey,
    ...(key === 'Enter' ? { text: '\r', unmodifiedText: '\r' } : {}),
  });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: virtualKey });
  await settle();
}

async function focusNext() {
  await keyboard('Tab', 'Tab', 9);
  return evaluate(`(() => { const el = document.activeElement; const css = getComputedStyle(el); return {
    tag: el.tagName, name: el.getAttribute('aria-label') || el.labels?.[0]?.textContent || el.textContent.trim(),
    outlineStyle: css.outlineStyle, outlineWidth: parseFloat(css.outlineWidth), outlineColor: css.outlineColor,
    visible: el.matches(':focus-visible')
  }; })()`);
}

async function snapshot() {
  return evaluate(`(() => {
    const rect = el => { if (!el) return null; const r = el.getBoundingClientRect(); return { x:r.x, y:r.y, width:r.width, height:r.height, bottom:r.bottom, right:r.right }; };
    const visible = el => !!el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden';
    const controls = [...document.querySelectorAll('a,button,input,summary')].filter(visible).map(el => ({
      tag: el.tagName, name: el.getAttribute('aria-label') || el.labels?.[0]?.textContent || el.textContent.trim(),
      disabled: el.disabled || false, ...rect(el),
    }));
    const scroll = document.querySelector('.paxi-shell-scroll');
    const nav = document.querySelector('nav[aria-label="Main navigation"]');
    return {
      populated: !!document.querySelector('#root > *'),
      title: document.querySelector('h1')?.textContent,
      errorBoundary: /Something went wrong|Application error|PAXI setup required|PAXI could not finish loading/i.test(document.querySelector('#root')?.textContent || ''),
      viewport: { width: innerWidth, height: innerHeight, visualWidth: visualViewport.width, visualHeight: visualViewport.height },
      documentWidth: document.documentElement?.scrollWidth, rootWidth: document.querySelector('#root')?.scrollWidth,
      shell: rect(document.querySelector('.paxi-app-shell')), scroll: rect(scroll),
      scrollWidth: scroll?.scrollWidth, scrollClientWidth: scroll?.clientWidth,
      footer: rect(document.querySelector('footer')), nav: rect(nav),
      navPaddingBottom: nav ? parseFloat(getComputedStyle(nav).paddingBottom) : null,
      headerPaddingTop: document.querySelector('header') ? parseFloat(getComputedStyle(document.querySelector('header')).paddingTop) : null,
      navLabels: [...document.querySelectorAll('nav a > span:not([aria-hidden])')].map(el => ({ text: el.textContent, height: el.getBoundingClientRect().height, lineHeight: parseFloat(getComputedStyle(el).lineHeight) })),
      creditCount: [...document.querySelectorAll('footer')].filter(el => el.textContent.includes('PAXI is a product of Adegoke Technologies Limited')).length,
      headings: [...document.querySelectorAll('h1,h2,h3')].map(el => ({ text: el.textContent, size: getComputedStyle(el).fontSize })),
      controls,
      horizontalOverflow: [...document.querySelectorAll('#root *')].filter(el => visible(el) && el.getBoundingClientRect().width > 0 && (el.getBoundingClientRect().right > innerWidth + 1 || el.getBoundingClientRect().left < -1)).slice(0,10).map(el => el.tagName),
    };
  })()`);
}

function verify(snapshot, label) {
  assert.ok(snapshot.populated && !snapshot.errorBoundary, `${label}: missing UI or error boundary`);
  assert.equal(snapshot.creditCount, 1, `${label}: exact attribution must appear once`);
  assert.ok(snapshot.documentWidth <= snapshot.viewport.width + 1 && snapshot.rootWidth <= snapshot.viewport.width + 1, `${label}: document/root horizontal overflow`);
  assert.deepEqual(snapshot.horizontalOverflow, [], `${label}: offscreen horizontal content`);
  for (const control of snapshot.controls) {
    assert.ok(control.name, `${label}: unnamed ${control.tag}`);
    assert.ok(control.height >= 44 && control.width >= 44, `${label}: small touch target ${control.name}: ${control.width} x ${control.height}`);
  }
  if (snapshot.nav) {
    assert.ok(snapshot.scroll.bottom <= snapshot.nav.y + 1, `${label}: navigation overlaps scroll region`);
    assert.ok(snapshot.nav.bottom <= snapshot.viewport.height + 1, `${label}: navigation below viewport`);
    assert.ok(snapshot.scrollWidth <= snapshot.scrollClientWidth + 1, `${label}: scroll region horizontal overflow`);
    assert.ok(snapshot.footer.bottom <= snapshot.nav.y + 1, `${label}: footer not reachable above navigation`);
  }
}

async function verifyUnauthenticatedRoutes() {
  const { readRouteInventory } = await import('../tests/route-readiness/inventory.mjs');
  routeInventory = readRouteInventory(root);
  routeSourceBefore = await fingerprint(path.join(root, 'client/src'));
  const paths = [...new Set([
    ...routeInventory.routes.map(item => item.path).filter(pathname => !pathname.includes('*')),
    '/missing-screen', '/auth', '/splash', '/loading',
    '/debug/status',
    '/administrator', '/administer', '/admin-tools', '/adminx',
    '/admin/missing-screen', '/ADMIN/missing-screen', '/AdMiN/dashboard', '/admin%2Fdashboard',
  ])];
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  for (const [index, pathname] of paths.entries()) {
    // Every case is a real built-app deep link, without sessions, signed launch
    // data, backend mocks, store edits or login actions. Also exercise one actual
    // SPA return/navigation from the locked administrator page below.
    const isAdmin = /^\/admin(?:\/|$)/i.test(pathname);
    const expectedTitle = isAdmin ? 'Control access' : 'Open your account';
    await navigateAndWait(`${origin}${pathname}`);
    let current;
    for (let attempt = 0; attempt < 300; attempt++) {
      current = await snapshot();
      if (current?.title === expectedTitle || current?.errorBoundary) break;
      await delay(100);
    }
    assert.equal(current?.title, expectedTitle, `${pathname}: expected nonauthenticated gate, not feature acceptance`);
    assert.ok(!current.errorBoundary && !current.nav && !current.shell, `${pathname}: protected player shell/error boundary rendered without a session`);
    assert.ok(current.documentWidth <= 391 && current.rootWidth <= 391, `${pathname}: nonauthenticated gate horizontal overflow`);
    const location = await evaluate('({ pathname: window.location.pathname, search: window.location.search })');
    if (isAdmin && !/^\/admin\/auth$/i.test(pathname)) assert.equal(location.pathname, '/admin/auth', `${pathname}: admin redirect did not reach its own gate`);
    results.push({ label: `nonauth-deeplink-${index}`, requestedPath: pathname, expectedTitle, location, snapshot: current,
      scope: 'REAL built app, no account/session; proves only nonauthenticated route gating and lazy entry loading, NOT authenticated page acceptance' });
    if (pathname === '/' || pathname === '/admin/dashboard' || pathname === '/administrator') await capture(`nonauth-deeplink-${index}`);
  }
  await navigateAndWait(`${origin}/admin/auth`);
  for (let attempt = 0; attempt < 100; attempt++) {
    if ((await snapshot()).title === 'Control access') break;
    await delay(100);
  }
  assert.equal(await evaluate(`(() => { const button = [...document.querySelectorAll('button')].find(el => el.textContent.trim() === 'Return to PAXI'); if (!button) return false; button.click(); return true; })()`), true, 'Locked admin return control absent');
  for (let attempt = 0; attempt < 100; attempt++) {
    if ((await snapshot()).title === 'Open your account') break;
    await delay(100);
  }
  assert.equal((await snapshot()).title, 'Open your account', 'Actual admin-to-player SPA navigation did not return to player authentication');
  assert.equal(await evaluate('window.location.pathname'), '/');
  results.push({ label: 'nonauth-admin-return-SPA', scope: 'Actual Return to PAXI control; no authentication or financial action' });
  const after = await fingerprint(path.join(root, 'client/src'));
  assert.equal(after.sha256, routeSourceBefore.sha256, 'Route/source changed during route checks; evidence provisional');
}

async function verifyOfflineRecovery() {
  const files = await readdir(path.join(publicDir, 'assets'));
  const chunk = prefix => {
    const matches = files.filter(filename => filename.startsWith(`${prefix}-`) && filename.endsWith('.js'));
    assert.equal(matches.length, 1, `Expected exactly one ${prefix} chunk in current build`);
    return matches[0];
  };
  const cases = [
    { label: 'actual-react-route-chunk-failure', asset: chunk('AdminAuthPage'), pathname: '/admin/auth', restoredTitle: 'Control access' },
    { label: 'actual-initial-app-chunk-failure', asset: chunk('App'), pathname: '/', restoredTitle: 'Open your account' },
  ];
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await send('Network.setCacheDisabled', { cacheDisabled: true });
  for (const item of cases) {
    await send('Network.setBlockedURLs', { urls: [`${origin}/assets/${item.asset}`] });
    await navigateAndWait(`${origin}${item.pathname}?smoke_marker=synthetic-only#local-only`);
    let current;
    for (let attempt = 0; attempt < 100; attempt++) {
      current = await snapshot();
      if (/PAXI.*(?:load|unavailable)|could not.*load/i.test(current?.title || '')) break;
      await delay(100);
    }
    await capture(item.label);
    results.push({ label: item.label, blockedLocalAsset: `assets/${item.asset}`, snapshot: current,
      scope: 'Actual current built app; ONLY its named local JS chunk intentionally blocked; no session, account mocks or external access' });
    assert.match(current?.title || '', /PAXI.*(?:load|unavailable)|could not.*load/i, `${item.label}: failed chunk left no visible loading-recovery heading`);
    const manualControl = await evaluate(`(() => { const button = [...document.querySelectorAll('button')].find(el => /reload|retry|try again/i.test(el.textContent)); return button ? { text: button.textContent.trim(), disabled: button.disabled } : null; })()`);
    assert.ok(manualControl && !manualControl.disabled, `${item.label}: missing usable manual recovery control`);
    const before = await evaluate('window.location.href');
    await delay(250);
    assert.equal(await evaluate('window.location.href'), before, `${item.label}: unexpected automatic reload`);
    await send('Network.setBlockedURLs', { urls: [] });
    const previousLoader = mainDocumentLoader;
    assert.equal(await evaluate(`(() => { const button = [...document.querySelectorAll('button')].find(el => /reload|retry|try again/i.test(el.textContent)); if (!button) return false; button.click(); return true; })()`), true);
    for (let attempt = 0; attempt < 300 && (mainDocumentLoader === previousLoader || !loadedDocuments.has(mainDocumentLoader)); attempt++) await delay(100);
    assert.ok(mainDocumentLoader !== previousLoader && loadedDocuments.has(mainDocumentLoader), `${item.label}: manual recovery did not load a new document`);
    for (let attempt = 0; attempt < 300; attempt++) {
      const title = (await snapshot())?.title;
      const retry = await evaluate('new URL(location.href).searchParams.has("paxi_retry")');
      if (title === item.restoredTitle && retry) break;
      await delay(100);
    }
    const recovered = await snapshot();
    const location = await evaluate('({ pathname: location.pathname, search: location.search, hash: location.hash })');
    assert.equal(recovered.title, item.restoredTitle, `${item.label}: manual reload did not recover the real nonauthenticated app`);
    assert.equal(location.pathname, item.pathname);
    assert.equal(new URLSearchParams(location.search).get('smoke_marker'), 'synthetic-only');
    assert.ok(new URLSearchParams(location.search).has('paxi_retry'));
    assert.equal(location.hash, '#local-only');
    results.at(-1).manualControl = manualControl;
    results.at(-1).recoveredLocation = location;
    results.at(-1).recoveredSnapshot = recovered;
    await capture(`${item.label}-recovered`);
  }
}

async function verifySyntheticBootstrapUnavailable() {
  const markerState = () => evaluate(`(() => { const m = window.__PAXI_SYNTHETIC_BOOTSTRAP__; return m && {
    kind: m.kind, status: m.status, retryCalls: m.retryCalls, pendingRetries: m.pendingRetries, forbiddenActionCalls: m.forbiddenActionCalls,
  }; })()`);
  for (const width of [320, 390, 1280]) {
    const label = `SYNTHETIC-bootstrap-unavailable-${width}`;
    await send('Emulation.setDeviceMetricsOverride', { width, height: 844, deviceScaleFactor: 1, mobile: width < 600 });
    await navigateAndWait(`${origin}/__paxi_ui_fixture__`);
    let current;
    for (let attempt = 0; attempt < 300; attempt++) {
      current = await snapshot();
      if (current?.title === 'Page data is unavailable' || current?.errorBoundary) break;
      await delay(100);
    }
    assert.equal(current?.title, 'Page data is unavailable', `${label}: actual gate fallback did not render`);
    await settle();
    current = await snapshot();
    results.push({ label, scope: 'SYNTHETIC STATE ONLY: actual AppShell + BootstrapDataGate + styles; idle adapter, static missing-resource marker, local promise; NOT authenticated/QueryProvider/account acceptance', snapshot: current });
    await capture(label);
    verify(current, label);
    assert.ok(current.nav && current.footer, `${label}: navigation/footer not retained`);
    assert.deepEqual(current.controls.filter(item => item.tag === 'A').map(item => item.name), ['Home', 'Mining', 'Rewards', 'Wallet', 'Me']);
    const fallback = await evaluate(`(() => {
      const el = document.querySelector('section[role="status"]');
      const box = el?.getBoundingClientRect();
      const marker = document.querySelector('#synthetic-bootstrap-marker');
      return {
        marker: marker?.textContent, live: el?.getAttribute('aria-live'),
        withheldOutletPresent: !!document.querySelector('[data-synthetic-fixture-outlet]'),
        text: el?.textContent, bottom: box?.bottom,
        clippedText: [...el.querySelectorAll('h1,p,button')].some(item => item.scrollWidth > item.clientWidth + 1),
        markerBottom: marker?.getBoundingClientRect().bottom,
        headingTop: el?.querySelector('h1')?.getBoundingClientRect().top,
      };
    })()`);
    assert.match(fallback.marker, /SYNTHETIC STATE.*NOT authenticated acceptance/);
    assert.equal(fallback.live, 'polite');
    assert.equal(fallback.withheldOutletPresent, false, `${label}: gated synthetic page was not withheld`);
    assert.equal(fallback.clippedText, false, `${label}: fallback text clipped horizontally`);
    assert.ok(fallback.bottom <= current.scroll.bottom + 1, `${label}: fallback does not fit above navigation`);
    assert.ok(fallback.markerBottom <= fallback.headingTop, `${label}: fixture label obscures actual fallback`);
    for (const name of ['Wallet balances', 'Level and XP', 'VIP status', 'Season', 'Mining session', 'Check-in status', 'Daily tasks', 'Ad activity']) assert.ok(fallback.text.includes(name), `${label}: missing ${name}`);
    await delay(150);
    assert.deepEqual(await markerState(), { kind: 'SYNTHETIC unavailable bootstrap; NOT authenticated acceptance', status: 'idle', retryCalls: 0, pendingRetries: 0, forbiddenActionCalls: 0 }, `${label}: unexpected automatic/account action`);

    const focus = await focusNext();
    assert.equal(focus.name, 'Retry page data', `${label}: retry is not first keyboard control`);
    assert.ok(focus.visible && focus.outlineWidth >= 2 && focus.outlineStyle !== 'none', `${label}: retry keyboard focus not visible`);
    await capture(`${label}-keyboard-focus`);
    await keyboard('Enter', 'Enter', 13);
    const busy = await evaluate(`(() => { const b = document.querySelector('section[role="status"] button'); return { disabled: b.disabled, text: b.textContent.trim() }; })()`);
    assert.deepEqual(busy, { disabled: true, text: 'Retrying…' }, `${label}: pending retry not visibly disabled`);
    await capture(`${label}-retry-pending`);
    // Exercise repeated user/event attempts against the ACTUAL mounted control
    // while its synthetic promise is pending; do not claim a real backend race.
    await evaluate(`(() => { const b = document.querySelector('section[role="status"] button'); b.click(); b.click(); b.dispatchEvent(new MouseEvent('click', { bubbles: true })); })()`);
    await keyboard('Enter', 'Enter', 13);
    const pendingState = await markerState();
    assert.equal(pendingState.retryCalls, 1, `${label}: duplicate pending refresh`);
    assert.equal(pendingState.pendingRetries, 1);
    assert.equal(pendingState.forbiddenActionCalls, 0);
    await evaluate('window.__PAXI_SYNTHETIC_BOOTSTRAP__.completeRetry()');
    for (let attempt = 0; attempt < 100; attempt++) {
      if (await evaluate(`(() => { const b = document.querySelector('section[role="status"] button'); return b && !b.disabled && b.textContent.trim() === 'Retry page data'; })()`)) break;
      await delay(50);
    }
    assert.equal(await evaluate(`(() => { const b = document.querySelector('section[role="status"] button'); return !!b && !b.disabled && document.querySelector('section[role="status"]').textContent.includes('Some data is still unavailable. Please try again later.'); })()`), true, `${label}: honest retry outcome or enabled control absent`);
    const completedState = await markerState();
    assert.equal(completedState.retryCalls, 1);
    assert.equal(completedState.pendingRetries, 0);
    assert.equal(completedState.forbiddenActionCalls, 0);
    await capture(`${label}-retry-completed-still-unavailable`);

    const keyboardNavigation = [];
    const seen = new Set();
    for (let attempt = 0; attempt < 12 && seen.size < 5; attempt++) {
      const next = await focusNext();
      if (!['Home', 'Mining', 'Rewards', 'Wallet', 'Me'].includes(next.name)) continue;
      assert.ok(next.visible && next.outlineWidth >= 2 && next.outlineStyle !== 'none', `${label}: navigation focus not visible on ${next.name}`);
      seen.add(next.name);
      keyboardNavigation.push(next);
      if (next.name === 'Wallet') {
        await keyboard('Enter', 'Enter', 13);
        assert.equal(await evaluate(`document.querySelector('nav [aria-current="page"]').textContent.trim()`), 'Wallet');
        assert.equal((await snapshot()).title, 'Page data is unavailable');
        assert.equal(await evaluate(`document.querySelectorAll('section[role="status"] p')[1].textContent`), 'Wallet balances', `${label}: real gate did not follow the synthetic route's resource dependency`);
      }
    }
    assert.equal(seen.size, 5, `${label}: retained navigation not fully keyboard reachable`);
    const finalSnapshot = await snapshot();
    verify(finalSnapshot, `${label}-after-retry-navigation`);
    const accessibility = await send('Accessibility.getFullAXTree');
    const axNames = accessibility.nodes.filter(node => !node.ignored).map(node => ({ role: node.role?.value, name: node.name?.value ?? '' }));
    assert.ok(axNames.some(node => node.role === 'status'), `${label}: live status absent from accessibility tree`);
    assert.ok(axNames.some(node => node.role === 'heading' && node.name === 'Page data is unavailable'));
    assert.ok(axNames.some(node => node.role === 'navigation' && node.name === 'Main navigation'));
    assert.ok(axNames.some(node => node.role === 'contentinfo'));
    results.at(-1).fallback = fallback;
    results.at(-1).keyboardFocus = focus;
    results.at(-1).pendingRetry = { busy, state: pendingState, duplicateAttempts: '2 click() calls + a dispatched click + repeated Enter during the one unresolved local promise; not a backend concurrency test' };
    results.at(-1).completedRetry = completedState;
    results.at(-1).keyboardNavigation = keyboardNavigation;
    results.at(-1).finalSnapshot = finalSnapshot;
    results.at(-1).accessibility = axNames.filter(node => ['status', 'heading', 'navigation', 'contentinfo'].includes(node.role));
  }
  assert.equal(forbiddenFixtureModules.size, 0, 'Unexpected real source/Supabase module reached the fixture');
  for (const file of fixtureSourceFiles.filter(file => !file.endsWith('.types.ts'))) assert.ok(fixtureModulesLoaded.has(file), `Expected actual fixture module not loaded: ${file}`);
  assert.ok([...fixtureAdapterResolutions].some(item => item.endsWith('=> @/stores/authStore')), 'Inert auth-store adapter was not used');
}

try {
  if (teardownOnly) {
    // Exercise only the source server lifecycle after an interrupted run,
    // without repeating already-completed Chromium acceptance assertions.
    await createSourceServer();
    console.log('Source server startup probe complete; no browser assertions run.');
  } else {
  inputBefore = await fingerprint(sourceMode ? path.join(root, 'client') : publicDir);
  if (bootstrapUnavailable) fixtureInputBefore = await fingerprintFixture();
  await writeFile(path.join(temp, 'input-start.json'), `${JSON.stringify({ atUtc: new Date().toISOString(), toolSha256, input: inputBefore, fixtureInputs: fixtureInputBefore }, null, 2)}\n`);
  if (sourceMode) await createSourceServer();
  else {
    await readFile(path.join(publicDir, 'index.html'));
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  }
  origin = `http://127.0.0.1:${server.address().port}`;
  chrome = spawn('/usr/bin/chromium', [
    '--headless', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
    '--no-first-run', '--disable-background-networking',
    '--disable-component-update', '--disable-sync', '--no-pings',
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost',
    // A dead loopback proxy also denies literal-IP external requests. Fetch
    // interception below is the primary deny-by-default application guard.
    '--proxy-server=http://127.0.0.1:9', '--proxy-bypass-list=127.0.0.1;localhost',
    '--remote-debugging-port=0', '--remote-debugging-address=127.0.0.1',
    `--user-data-dir=${profile}`, 'about:blank',
  ], { stdio: 'ignore' });
  let devtoolsPort;
  for (let attempt = 0; attempt < 180; attempt++) {
    if (chrome.exitCode !== null) throw new Error('Chromium exited before DevTools was ready');
    try {
      devtoolsPort = Number((await readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]);
      if (devtoolsPort) break;
    } catch { /* Chromium has not yet written its private port file. */ }
    await delay(250);
  }
  assert.ok(devtoolsPort, 'Chromium did not expose a local DevTools port');
  const targets = await (await fetch(`http://127.0.0.1:${devtoolsPort}/json/list`)).json();
  const target = targets.find(item => item.type === 'page');
  assert.ok(target?.webSocketDebuggerUrl, 'No Chromium page target');
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });
  ws.addEventListener('message', event => {
    const message = JSON.parse(String(event.data));
    diagnostics.push(message.id ? `response:${message.id}` : `event:${message.method}`);
    if (diagnostics.length > 100) diagnostics.shift();
    if (message.id) {
      const item = pending.get(message.id);
      if (!item) return;
      pending.delete(message.id);
      clearTimeout(item.timer);
      if (message.error) item.reject(new Error(message.error.message));
      else item.resolve(message.result);
    } else if (message.method === 'Page.frameNavigated' && !message.params.frame.parentId) {
      mainDocumentLoader = message.params.frame.loaderId;
    } else if (message.method === 'Page.lifecycleEvent' && message.params.name === 'DOMContentLoaded') {
      loadedDocuments.add(message.params.loaderId);
    } else if (message.method === 'Runtime.exceptionThrown') {
      // Record names only, never exception objects that might contain credentials.
      runtimeErrors.push(message.params.exceptionDetails.text);
    } else if (message.method === 'Fetch.requestPaused') {
      const { requestId, request } = message.params;
      const url = new URL(request.url);
      if (url.origin === origin || ['data:', 'blob:'].includes(url.protocol)) {
        void send('Fetch.continueRequest', { requestId }).catch(() => {});
      } else {
        blockedOrigins.add(url.origin);
        void send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' }).catch(() => {});
      }
    }
  });
  await send('Page.enable');
  await send('Page.setLifecycleEventsEnabled', { enabled: true });
  await send('Runtime.enable');
  await send('Network.enable');
  await send('Network.setBypassServiceWorker', { bypass: true });
  await send('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
  browserVersion = await send('Browser.getVersion');
  assert.equal(await evaluate('1 + 1'), 2, 'Initial Chromium execution context unavailable');
  if (routeMode) await verifyUnauthenticatedRoutes();
  else if (resilienceMode) await verifyOfflineRecovery();
  else if (bootstrapUnavailable) await verifySyntheticBootstrapUnavailable();
  else {
  for (const width of [320, 390, 1280]) {
    for (const page of sourceMode ? ['shell-fixture'] : ['auth']) {
      const label = `${page}-${width}`;
      await send('Emulation.setDeviceMetricsOverride', { width, height: 844, deviceScaleFactor: 1, mobile: width < 600 });
      await send('Page.navigate', { url: `${origin}/${page === 'shell-fixture' ? '__paxi_ui_fixture__' : ''}` });
      let current;
      for (let attempt = 0; attempt < 300; attempt++) {
        current = await snapshot();
        if (current?.title === (page === 'auth' ? 'Open your account' : 'Synthetic local layout fixture')) break;
        await delay(100);
      }
      assert.equal(current?.title, page === 'auth' ? 'Open your account' : 'Synthetic local layout fixture', `${label}: expected screen did not render`);
      await settle();
      await capture(label);
      const focus = await focusNext();
      const keyboardOrder = [];
      assert.ok(focus.visible && focus.outlineWidth >= 2 && focus.outlineStyle !== 'none', `${label}: first keyboard focus is not visible`);
      if (page === 'auth') {
        assert.equal(focus.name, 'Open PAXI in Telegram');
        const disclosureFocus = await focusNext();
        assert.equal(disclosureFocus.tag, 'SUMMARY');
        assert.ok(disclosureFocus.visible && disclosureFocus.outlineWidth >= 2, `${label}: disclosure focus not visible`);
        await keyboard('Enter', 'Enter', 13);
        assert.equal(await evaluate('document.querySelector("details").open'), true, `${label}: disclosure not keyboard operable`);
        await capture(`${label}-expanded`);
      } else {
        for (const name of ['Fixture notifications', 'Local fixture note', 'Fixture action', 'Home', 'Mining', 'Rewards', 'Wallet', 'Me']) {
          const next = await focusNext();
          assert.equal(next.name, name, `${label}: unexpected keyboard order (disabled loading control must be skipped)`);
          assert.ok(next.visible && next.outlineWidth >= 2 && next.outlineStyle !== 'none', `${label}: focus not visible on ${name}`);
          keyboardOrder.push(next);
          if (name === 'Wallet') {
            await keyboard('Enter', 'Enter', 13);
            assert.equal(await evaluate(`document.querySelector('nav [aria-current="page"]').textContent.trim()`), 'Wallet', `${label}: keyboard navigation did not update the fixture route`);
          }
        }
        await evaluate(`document.querySelector('.paxi-shell-scroll').scrollTop = 1e6`);
        await settle();
        await capture(`${label}-footer`);
      }
      current = await snapshot();
      verify(current, label);
      for (const navLabel of current.navLabels) assert.ok(navLabel.height <= navLabel.lineHeight + 1, `${label}: navigation label wraps at default text size: ${navLabel.text}`);
      const accessibility = await send('Accessibility.getFullAXTree');
      const axNames = accessibility.nodes.filter(node => !node.ignored).map(node => ({ role: node.role?.value, name: node.name?.value ?? '' }));
      assert.ok(axNames.some(node => node.role === 'main'), `${label}: main landmark missing`);
      assert.ok(axNames.some(node => node.role === 'heading' && node.name === current.title), `${label}: heading absent from accessibility tree`);
      if (current.nav) assert.ok(axNames.some(node => node.role === 'navigation' && node.name === 'Main navigation'), `${label}: named navigation landmark missing`);
      results.push({ label, scope: page === 'auth' ? 'Real unauthenticated app; external widget blocked' : 'Synthetic shell presentation fixture; no authenticated acceptance', focus, keyboardOrder, snapshot: current, landmarks: axNames.filter(node => ['main', 'navigation', 'contentinfo'].includes(node.role)) });

      // Actual CSS media emulation, not a string-only stylesheet assertion.
      await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
      const motion = await evaluate(`(() => { const el = document.querySelector('button[aria-busy="true"] svg') || document.querySelector('a'); const css = getComputedStyle(el); return { matches: matchMedia('(prefers-reduced-motion: reduce)').matches, duration: css.animationDuration, transition: css.transitionDuration, iterations: css.animationIterationCount }; })()`);
      assert.ok(motion.matches && parseFloat(motion.duration) <= 0.00001 && parseFloat(motion.transition) <= 0.00001, `${label}: reduced motion not respected`);
      results.at(-1).reducedMotion = motion;
      await send('Emulation.setEmulatedMedia', { features: [] });

      // Simulate content-safe areas + keyboard-height viewport shrink, without
      // pretending this is an actual Telegram/iOS host test.
      await evaluate(`document.documentElement.style.setProperty('--paxi-telegram-content-safe-area-top', '28px'); document.documentElement.style.setProperty('--paxi-telegram-content-safe-area-bottom', '34px')`);
      await send('Emulation.setDeviceMetricsOverride', { width, height: 480, deviceScaleFactor: 1, mobile: width < 600 });
      await evaluate(`{ const el = document.querySelector('.paxi-shell-scroll') || document.querySelector('#root'); el.scrollTop = 1e6; }`);
      await settle();
      const resized = await snapshot();
      verify(resized, `${label}-safe-area-480h`);
      if (resized.nav) {
        assert.equal(resized.navPaddingBottom, 34);
        assert.equal(resized.headerPaddingTop, 28);
      }
      else assert.ok(resized.footer.bottom <= 480 - 34 + 1, `${label}: auth footer safe area clipped`);
      results.at(-1).safeAreaResized = resized;
      await capture(`${label}-safe-area-480h`);
    }
  }
  }
  assert.equal(runtimeErrors.length, 0, `Uncaught browser errors: ${runtimeErrors.join(', ')}`);
  const inputAfter = await fingerprint(sourceMode ? path.join(root, 'client') : publicDir);
  const fixtureInputAfter = bootstrapUnavailable ? await fingerprintFixture() : undefined;
  const concurrentSourceChanges = fileChanges(inputBefore, inputAfter);
  if (bootstrapUnavailable) assert.equal(fixtureInputAfter.sha256, fixtureInputBefore.sha256, 'Unavailable-bootstrap fixture inputs changed during checks; evidence provisional');
  else assert.equal(inputAfter.sha256, inputBefore.sha256, 'Source/build changed during browser checks; rerun on stable inputs');
  const report = { result: 'PASS', exitCode: 0, command: ['node', 'scripts/browser-smoke.mjs', ...process.argv.slice(2)], atUtc: new Date().toISOString(), toolSha256, mode: bootstrapUnavailable ? 'SYNTHETIC unavailable-bootstrap state ONLY; actual AppShell/BootstrapDataGate/styles + idle adapter/static marker/local retry promise; NOT authenticated acceptance or QueryProvider account isolation; no App/login/backend/ad/provider' : resilienceMode ? 'REAL built-app initial/route chunk failures and manual recovery; only named loopback assets blocked; no authentication/provider acceptance' : routeMode ? 'REAL built-app nonauthenticated deep links; no sessions/SDK/API responses fabricated; NOT authenticated acceptance' : sourceMode ? 'source; explicit synthetic .invalid target; repository dotenv/config not loaded' : 'built assets; freshness not asserted', browser: browserVersion.product, input: inputAfter, fixtureInputBefore, fixtureInputAfter, concurrentSourceChanges, fixtureModulesLoaded: [...fixtureModulesLoaded], fixtureAdapterResolutions: [...fixtureAdapterResolutions], forbiddenFixtureModules: [...forbiddenFixtureModules], routeInventory, routeSource: routeSourceBefore, results, runtimeErrors, blockedOrigins: [...blockedOrigins], screenshots };
  await writeFile(path.join(temp, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify({ result: 'PASS', exitCode: 0, mode: report.mode, browser: report.browser, inputSha256: inputAfter.sha256, fixtureInputSha256: fixtureInputAfter?.sha256, concurrentSourceChanges, cases: results.map(item => item.label), blockedOrigins: report.blockedOrigins, artifacts: temp }, null, 2));
  }
} catch (error) {
  let inputAfter;
  try { inputAfter = await fingerprint(sourceMode ? path.join(root, 'client') : publicDir); } catch { /* Preserve the original failure if its input directory disappeared. */ }
  await writeFile(path.join(temp, 'failure.json'), `${JSON.stringify({ exitCode: 1, command: ['node', 'scripts/browser-smoke.mjs', ...process.argv.slice(2)], atUtc: new Date().toISOString(), error: error.message, toolSha256, mode: bootstrapUnavailable ? 'SYNTHETIC unavailable-bootstrap state; NOT authenticated acceptance' : resilienceMode ? 'real built-app offline chunk recovery' : routeMode ? 'real built-app NONAUTHENTICATED routes' : sourceMode ? 'source' : 'build', browser: browserVersion?.product, input: inputBefore, inputAfter, fixtureInputBefore, fixtureModulesLoaded: [...fixtureModulesLoaded], fixtureAdapterResolutions: [...fixtureAdapterResolutions], forbiddenFixtureModules: [...forbiddenFixtureModules], results, runtimeErrors, blockedOrigins: [...blockedOrigins], screenshots, diagnostics }, null, 2)}\n`);
  console.error(`Browser smoke failed: ${error.message}. Evidence: ${temp}`);
  process.exitCode = 1;
} finally {
  ws?.close();
  for (const item of pending.values()) {
    clearTimeout(item.timer);
    item.reject(new Error('Browser smoke shutting down'));
  }
  pending.clear();
  if (chrome && chrome.exitCode === null) {
    const exited = new Promise(resolve => chrome.once('exit', resolve));
    chrome.kill('SIGTERM');
    const timer = setTimeout(() => chrome.kill('SIGKILL'), 5000);
    await exited;
    clearTimeout(timer);
  }
  if (vite) await vite.close();
  else if (server.listening) {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
  // Delete only this run's private browser profile. Evidence stays OUTSIDE the
  // repo for independent inspection, including when an assertion fails.
  await rm(profile, { recursive: true, force: true });
}
// Vite/Tailwind native watcher handles can remain referenced under the proot
// host after close() resolves. This is a disposable CLI: all evidence writes,
// CDP/profile cleanup and server.close() have completed before exiting it.
if (teardownOnly && !process.exitCode) console.log('Source server teardown probe PASS.');
process.exit(process.exitCode ?? 0);
