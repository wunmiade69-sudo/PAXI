// Real feature components with synthetic read adapters. Never live auth/provider acceptance.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile, writeFile, mkdtemp, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = await mkdtemp('/tmp/opencode/paxi-interactive-upgrades-browser-');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
async function fingerprint() {
  const entries = await readdir(`${root}/client/src`, { recursive: true, withFileTypes: true });
  const files = {};
  for (const entry of entries.filter(e => e.isFile()).sort((a, b) => `${a.parentPath}/${a.name}`.localeCompare(`${b.parentPath}/${b.name}`))) {
    const file = path.join(entry.parentPath, entry.name); files[path.relative(root, file)] = hash(await readFile(file));
  }
  return files;
}
const before = await fingerprint();
const adapters = {
  auth: `import{useSyncExternalStore}from'react';let listeners=new Set();const refreshBootstrap=async()=>{window.__bootstrapRefreshes=(window.__bootstrapRefreshes||0)+1;await new Promise(r=>setTimeout(r,80));};let state={status:'authenticated',bootstrap:{profile:{id:'synthetic-a'},miningSession:{userId:'synthetic-a',status:'active',endsAt:'2000-01-01T00:00:00Z'},checkinToday:null},refreshBootstrap};window.__setOwner=id=>{state={...state,bootstrap:{...state.bootstrap,profile:{id},miningSession:null}};for(const l of listeners)l();};export const useAuthStore=Object.assign(select=>useSyncExternalStore(l=>{listeners.add(l);return()=>listeners.delete(l)},()=>select(state)),{getState:()=>state});`,
  telegram: `export const haptics={selection(){},impact(){},notification(){}};export const openTelegramLink=()=>false;`,
  tasks: `const params=new URLSearchParams(location.search);export async function getTasksByFrequency(frequency,ownerId){window.__taskReads=(window.__taskReads||0)+1;await new Promise(r=>setTimeout(r,30));if(window.__failTasks)throw Error('Synthetic task read unavailable');if(frequency!=='one_time')return[];const status=params.get('state')||'pending';const done=['completed','claimed'].includes(status);return[{id:'task-a',code:'manual',title:'Synthetic community task — '+ownerId,description:'Follow the instructions; no automatic completion.',frequency:'one_time',requirementType:'manual_social_evidence',requirementValue:'1',rewardLabel:'Configured PTS reward',sortOrder:1,manualSocialTarget:{provider:'website',targetLabel:'Synthetic website',targetUrl:'https://example.invalid',instructions:'Evidence is reviewed independently.'},progress:done?{id:'p',userId:ownerId,progress:'1',completedAt:'2026-12-04T02:00:00Z',claimedAt:status==='claimed'?'2026-12-04T03:00:00Z':null}:null,socialEvidence:status==='available'?null:{id:'e',taskId:'task-a',status:done?'approved':status,submittedAt:'2026-12-04T01:00:00Z',reviewNote:status==='rejected'?'<b>Hide private details and retry</b>':null}}];}const forbidden=async()=>{window.__mutations=(window.__mutations||0)+1;throw Error('Reward mutations forbidden in synthetic UI checks')};export const claimTaskReward=forbidden,verifyTelegramTask=forbidden,submitSocialTaskEvidence=forbidden;`,
  badges: `export const getAchievements=async ownerId=>{window.__badgeReads=(window.__badgeReads||0)+1;return[{id:'badge',name:'Synthetic earned badge',progress:{userId:ownerId,unlockedAt:'2026-12-04T00:00:00Z',claimedAt:null}}]};`,
};
const fixture = `import React from'react';import{createRoot}from'react-dom/client';import{MemoryRouter,Route,Routes,useLocation}from'react-router-dom';import{QueryClient,QueryClientProvider}from'@tanstack/react-query';import{useAuthStore}from'@stores/authStore';
import{NextMoves}from'/src/features/dashboard/components/NextMoves.tsx';import{GettingStarted}from'/src/features/onboarding/GettingStarted.tsx';import{TasksPage}from'/src/features/tasks/pages/TasksPage.tsx';import'/src/styles/index.css';
const params=new URLSearchParams(location.search);if(params.has('blocked'))Object.defineProperty(window,'localStorage',{get(){throw Error('Synthetic blocked storage')}});if(params.has('quota'))Object.defineProperty(Storage.prototype,'setItem',{value(){throw Error('Synthetic quota exceeded')}});if(params.has('error'))window.__failTasks=true;
const view=params.get('view')||'dashboard';const e=React.createElement;function Home(){const owner=useAuthStore(s=>s.bootstrap.profile.id);return e(React.Fragment,null,e(GettingStarted,{ownerId:owner,autoStart:view!=='profile'}),e(NextMoves,{key:owner}));}function Where(){const l=useLocation();return e('p',{'data-route':l.pathname+l.search,className:'text-xs text-mist'},l.pathname+l.search);}const entry=view==='tasks'?'/tasks?frequency=one_time&task=task-a':'/dashboard';
createRoot(document.getElementById('root')).render(e(QueryClientProvider,{client:new QueryClient({defaultOptions:{queries:{retry:false,staleTime:30000}}})},e(MemoryRouter,{initialEntries:[entry]},e('div',{style:{maxWidth:672,margin:'auto',padding:16}},e('p',{className:'mb-4 text-xs text-gold'},'Synthetic UI check — not live account, Telegram or provider acceptance'),e(Where),e(Routes,null,e(Route,{path:'/dashboard',element:e(Home)}),e(Route,{path:'/tasks',element:e(TasksPage)}),e(Route,{path:'*',element:e('p',null,'Synthetic destination')}))))));`;
const resolveAdapter = id => /stores\/authStore/.test(id) ? 'auth' : /lib\/telegram\/telegramClient/.test(id) ? 'telegram' : /services\/taskService/.test(id) ? 'tasks' : /services\/achievementService/.test(id) ? 'badges' : null;
let vite, chrome, ws, origin; const pending = new Map(); let seq = 0;
const errors = [], cases = [], blockedNetwork = [];
function send(method, params = {}) {
  const id = ++seq; return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => { pending.delete(id); reject(Error('CDP timeout ' + method)); }, 90_000);
    pending.set(id, { resolve, reject, timeout }); ws.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expression) { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); assert.ok(!r.exceptionDetails, JSON.stringify(r.exceptionDetails)); return r.result?.value; }
async function waitFor(expression, label) { for (let n = 0; n < 100; n++) { if (await evaluate(expression)) return; await delay(100); } throw Error('Not ready: ' + label); }
const button = label => `[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(label)})`;
async function click(label) { assert.ok(await evaluate(`!!${button(label)}`), 'Missing button: ' + label); await evaluate(`${button(label)}.click()`); }
async function screenshot(label) { const image = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }); await writeFile(`${out}/${label}.png`, Buffer.from(image.data, 'base64')); }
async function navigate(query) { await send('Page.navigate', { url: `${origin}/__interactive?${query}` }); await waitFor(`!!document.querySelector('[data-route]')`, query); }
async function checkLayout(label, width) { const sizes = await evaluate(`({viewport:innerWidth,scroll:document.documentElement.scrollWidth})`); assert.ok(sizes.scroll <= width + 1, label + ' horizontal overflow'); await screenshot(label); cases.push(label); }
try {
  vite = await createServer({ configFile: false, envDir: false, root: `${root}/client`, cacheDir: `${out}/vite-cache`,
    plugins: [{ name: 'isolated-synthetic-interactive-upgrades', enforce: 'pre',
      resolveId(id) { if (id === 'virtual:interactive') return '\0interactive'; const adapter = resolveAdapter(id); if (adapter) return '\0adapter:' + adapter; },
      load(id) { if (id === '\0interactive') return fixture; if (id.startsWith('\0adapter:')) return adapters[id.slice(9)]; },
      configureServer(server) { server.middlewares.use(async (req, res, next) => { if (req.url.startsWith('/__interactive')) { res.setHeader('Content-Type', 'text/html'); res.end(await server.transformIndexHtml(req.url, '<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="overflow:auto"><div id="root" style="height:auto;overflow:auto"></div><script type="module">import "virtual:interactive"</script></body></html>')); } else next(); }); },
    }, react(), tailwind()], optimizeDeps: { entries: [], include: ['react', 'react-dom/client', 'react-router-dom', '@tanstack/react-query', 'lucide-react', 'clsx'], noDiscovery: true },
    resolve: { alias: { '@': `${root}/client/src`, '@stores': `${root}/client/src/stores` } },
    server: { host: '127.0.0.1', port: 0, hmr: false, fs: { strict: true, deny: ['**/.*'] } },
  });
  await vite.listen(); origin = `http://127.0.0.1:${vite.httpServer.address().port}`;
  const profile = `${out}/profile`;
  chrome = spawn('/usr/bin/chromium', ['--headless', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--no-first-run', '--disable-background-networking', '--disable-component-update', '--disable-sync', '--no-pings', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost', '--proxy-server=http://127.0.0.1:9', '--proxy-bypass-list=127.0.0.1;localhost', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
  console.log('Browser evidence:', out);
  let port; for (let n = 0; n < 100; n++) { try { port = Number((await readFile(`${profile}/DevToolsActivePort`, 'utf8')).split('\n')[0]); if (port) break; } catch {} await delay(100); }
  assert.ok(port, 'Chromium unavailable'); const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); ws = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl); await new Promise(resolve => ws.addEventListener('open', resolve, { once: true }));
  ws.addEventListener('message', event => {
    const m = JSON.parse(String(event.data)); if (m.id) { const p = pending.get(m.id); if (!p) return; pending.delete(m.id); clearTimeout(p.timeout); m.error ? p.reject(Error(m.error.message)) : p.resolve(m.result); }
    else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails);
    else if (m.method === 'Fetch.requestPaused') { const url = new URL(m.params.request.url); const allowed = url.origin === origin || ['data:', 'blob:'].includes(url.protocol); if (!allowed) blockedNetwork.push(url.origin); void send(allowed ? 'Fetch.continueRequest' : 'Fetch.failRequest', { requestId: m.params.requestId, ...(allowed ? {} : { errorReason: 'BlockedByClient' }) }).catch(error => errors.push({ transport: error.message })); }
  });
  await send('Page.enable'); await send('Runtime.enable'); await send('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
  for (const width of [320, 390, 1280]) {
    console.log('Checking viewport:', width);
    await send('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: width < 600 });
    await navigate('view=dashboard');
    await waitFor(`document.body.textContent.includes('Synthetic community task')`, 'next move loaded');
    if (width === 320) {
      assert.ok(await evaluate(`document.body.textContent.includes('Step 1 of 4')`));
      await click('Next'); await waitFor(`document.body.textContent.includes('Step 2 of 4')`, 'guide next');
      await click('Previous'); await waitFor(`document.body.textContent.includes('Step 1 of 4')`, 'guide previous');
      await click('Dismiss guide'); await waitFor(`document.body.textContent.includes('Replay tutorial')`, 'dismiss');
      await evaluate(`window.__setOwner('synthetic-b')`);
      await waitFor(`document.body.textContent.includes('Step 1 of 4')&&document.body.textContent.includes('task — synthetic-b')&&!document.body.textContent.includes('task — synthetic-a')`, 'account isolation');
      await click('Dismiss guide'); await evaluate(`window.__setOwner('synthetic-a')`);
      await waitFor(`document.body.textContent.includes('Replay tutorial')&&!document.body.textContent.includes('Step 1 of 4')`, 'account preference restored');
      await click('Replay tutorial'); for (let i = 0; i < 3; i++) await click('Next');
      await waitFor(`document.body.textContent.includes('Step 4 of 4')`, 'guide last step'); await screenshot('guide-currencies-320');
      await click('Finish guide');
      await click('Replay tutorial');
      await evaluate(`{const next=${button('Next')};for(let i=0;i<12;i++)next.click();}`);
      await waitFor(`document.body.textContent.includes('Step 4 of 4')`, 'rapid guide next clicks stay within bounds');
      assert.ok(await evaluate(`!!${button('Finish guide')}`), 'rapid clicks retain a usable final step');
      await click('Finish guide');
      cases.push('guide-rapid-next-clicks-clamped');
      await click('Refresh suggestions'); await waitFor(`document.querySelector('section[aria-labelledby="next-moves-heading"]').textContent.includes('Refresh suggestions')`, 'manual refresh');
      assert.equal(await evaluate('window.__bootstrapRefreshes'), 1);
      await evaluate(`document.querySelector('a[href^="/tasks?frequency=one_time"]').click()`);
      await waitFor(`document.querySelector('[data-route]').textContent.includes('/tasks?frequency=one_time&task=task-a')&&!!document.querySelector('details[open]')`, 'deep-link timeline');
      await click('Weekly Challenges'); await waitFor(`document.body.textContent.includes('No tasks available')`, 'weekly empty'); await click('Community');
      await waitFor(`document.body.textContent.includes('Task activity & status')`, 'community back');
      await send('Page.bringToFront');
      await evaluate(`window.__beforeKeyboardOpen=document.querySelector('details').open;document.querySelector('summary').focus()`);
      assert.ok(await evaluate(`document.activeElement===document.querySelector('summary')`), 'summary keyboard focus');
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13, text: '\r', unmodifiedText: '\r' });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 });
      await waitFor(`document.querySelector('details').open!==window.__beforeKeyboardOpen`, 'keyboard timeline toggle');
      cases.push('guide-navigation-dismiss-replay-finish-account-switch-and-task-deep-link');
    }
    await navigate('view=dashboard'); await waitFor(`document.body.textContent.includes('Synthetic community task')`, 'dashboard reload');
    assert.ok(await evaluate(`!document.body.textContent.includes('Step 1 of 4')`)); await checkLayout(`dashboard-${width}`, width);
    for (const state of ['available', 'uploading', 'pending', 'rejected', 'approved', 'completed', 'claimed']) {
      await navigate(`view=tasks&state=${state}`); await waitFor(`!!document.querySelector('details[open]')`, 'timeline ' + state);
      const text = await evaluate('document.body.textContent');
      assert.ok(text.includes('Review timestamps are not supplied'));
      assert.equal(text.includes('Reward claimed (recorded)'), state === 'claimed');
      assert.equal(text.includes('Completion recorded (recorded)'), ['completed', 'claimed'].includes(state));
      if (state === 'uploading') { assert.ok(text.includes('Upload prepared')); assert.ok(text.includes('Retry screenshot upload')); assert.ok(!text.includes('Awaiting review')); }
      if (state === 'rejected') { assert.ok(text.includes('<b>Hide private details and retry</b>')); assert.equal(await evaluate(`document.querySelector('details b')!==null`), false); }
      if (state === 'approved') assert.ok(text.includes('Evidence approved — refresh status'));
      await click('Refresh status'); await waitFor(`!document.body.textContent.includes('Refreshing recorded status')`, 'explicit task refresh');
      assert.equal(await evaluate('window.__mutations||0'), 0); await checkLayout(`tasks-${state}-${width}`, width);
    }
    await navigate('view=dashboard&error=1'); await waitFor(`document.body.textContent.includes('Some activity could not be refreshed')`, 'unavailable records'); await checkLayout(`unavailable-${width}`, width);
    await navigate('view=profile&blocked=1'); await waitFor(`document.body.textContent.includes('Replay tutorial')`, 'profile replay');
    await click('Replay tutorial'); await waitFor(`document.body.textContent.includes('Step 1 of 4')`, 'blocked storage replay'); await click('Dismiss guide');
    assert.ok(await evaluate(`document.body.textContent.includes('Storage is unavailable')`)); await checkLayout(`blocked-storage-profile-${width}`, width);
    await navigate('view=profile&quota=1'); await waitFor(`document.body.textContent.includes('Replay tutorial')`, 'quota replay');
    await evaluate(`window.__setOwner('synthetic-quota-a')`); await waitFor(`document.body.textContent.includes('task — synthetic-quota-a')`, 'quota account');
    await click('Replay tutorial'); await click('Dismiss guide');
    assert.ok(await evaluate(`document.body.textContent.includes('Storage is unavailable')`));
    await evaluate(`window.__setOwner('synthetic-quota-b')`); await waitFor(`document.body.textContent.includes('task — synthetic-quota-b')`, 'quota other account');
    await evaluate(`window.__setOwner('synthetic-quota-a')`);
    await waitFor(`document.body.textContent.includes('Storage is unavailable')`, 'quota preference remount');
    await checkLayout(`quota-storage-profile-${width}`, width);
  }
  assert.deepEqual(errors, []); assert.deepEqual(await fingerprint(), before, 'source changed during checks');
  await writeFile(`${out}/report.json`, JSON.stringify({ result: 'PASS', cases, errors, blockedNetwork, sourceHashes: before, scriptSha256: hash(await readFile(import.meta.filename)), scope: 'Synthetic UI only; no authenticated/backend/provider/device acceptance' }, null, 2));
  console.log(JSON.stringify({ result: 'PASS', cases: cases.length, artifacts: out }));
} catch (error) {
  let dom; try { dom = await evaluate('document.documentElement.outerHTML'); await screenshot('failure'); } catch {}
  await writeFile(`${out}/failure.json`, JSON.stringify({ error: error.message, cases, errors, blockedNetwork, dom }, null, 2)); console.error(error.stack); console.error('Evidence: ' + out); process.exitCode = 1;
} finally { ws?.close(); for (const p of pending.values()) clearTimeout(p.timeout); chrome?.kill('SIGTERM'); if (vite) await vite.close(); }
process.exit(process.exitCode ?? 0);
