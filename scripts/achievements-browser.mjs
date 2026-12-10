// Real achievement player/admin components and hooks; all services/accounts are
// explicit local synthetic adapters. NOT Telegram, authenticated or PG acceptance.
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
const out = await mkdtemp('/tmp/opencode/paxi-achievements-browser-');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
async function fingerprint() {
  const result = {};
  for (const folder of ['client/src', 'client/public/images/achievements']) {
    for (const entry of await readdir(`${root}/${folder}`, { recursive: true, withFileTypes: true })) {
      if (entry.isFile()) { const file = path.join(entry.parentPath, entry.name); result[path.relative(root, file)] = hash(await readFile(file)); }
    }
  }
  return Object.fromEntries(Object.entries(result).sort(([a], [b]) => a.localeCompare(b)));
}
const before = await fingerprint();
const adapters = {
  auth: `import{useSyncExternalStore}from'react';let state={status:'authenticated',bootstrap:{profile:{id:'SYNTHETIC-A'}},refreshBootstrap:async()=>{window.__walletRefresh=(window.__walletRefresh||0)+1}};const listeners=new Set();window.__switchAccount=()=>{state={...state,bootstrap:{profile:{id:'SYNTHETIC-B'}}};listeners.forEach(fn=>fn())};export const useAuthStore=Object.assign(select=>useSyncExternalStore(fn=>{listeners.add(fn);return()=>listeners.delete(fn)},()=>select(state)),{getState:()=>state});`,
  admin: `const state={sessionToken:'SYNTHETIC-NOT-A-SESSION',hasPermission:()=>!location.search.includes('admin-denied')};export const useAdminStore=select=>select(state);`,
  telegram: `export const haptics={selection(){},impact(){},notification(){}};`,
  service: `import{STAGE_CATALOGUE as catalogue}from'/src/features/achievements/stageCatalogue.ts';const collected=new Set();let calls=0;
const legacy={id:'legacy',code:'checkin_streak_7_badge',name:'Existing seven-day badge',description:'Preserved synthetic legacy record',category:'checkin',requirementType:'checkin_streak',requirementValue:'7',rewardLabel:'Recognition badge',hasReward:false,sortOrder:1,progress:{userId:'SYNTHETIC-A',progress:'7',unlockedAt:'2026-12-04T00:00:00Z',claimedAt:'2026-12-04T00:01:00Z'}};
export const getAchievementBoard=async owner=>{window.__boardCalls=++calls;if(location.search.includes('error')&&calls===1)throw Error('Synthetic unavailable');const preview=location.search.includes('preview');const b=owner==='SYNTHETIC-B';const items=preview?[]:catalogue.map((s,i)=>{const totals={tasks:10,points:100000,sessions:12};const total=b?0:totals[s.trackId];let unlocked=total>=s.threshold;const verifying=location.search.includes('verifying')&&i===6;if(verifying)unlocked=false;return{id:'stage-'+i,code:s.code,name:s.name,description:s.description,category:'stage_v1',requirementType:s.requirementType,requirementValue:String(s.threshold),rewardLabel:'Recognition badge',hasReward:false,sortOrder:i,progress:{id:'p-'+i,userId:owner,achievementId:'stage-'+i,progress:String(Math.min(total,s.threshold)),unlockedAt:unlocked?'2026-12-04T00:00:00Z':null,claimedAt:unlocked&&(i===8||collected.has(owner+':stage-'+i))?'2026-12-04T00:01:00Z':null}}});return{achievements:[...items,...(b?[]:[legacy])],syncStatus:preview?'unavailable':'ready',syncedAt:preview?null:'2026-12-04T00:00:00Z'}};
export const getAchievements=async()=>[];export const claimAchievementReward=async()=>{throw Error('No monetary claim permitted in fixture')};export const collectStageBadge=async(id,owner)=>{window.__collections=(window.__collections||0)+1;collected.add(owner+':'+id);return{userId:owner,achievementId:id}};`,
  adminService: `import{STAGE_CATALOGUE as catalogue}from'/src/features/achievements/stageCatalogue.ts';export const getAdminAchievementOverview=async()=>{window.__adminCalls=(window.__adminCalls||0)+1;if(location.search.includes('disabled'))throw Error('Synthetic disabled server');return{generatedAt:'2026-12-04T00:00:00Z',stages:catalogue.map((s,i)=>({code:s.code,requirementType:s.requirementType,requirementValue:String(s.threshold),active:i!==11,hasReward:false,earnedCount:'7',collectedCount:'3'}))}};`,
};
const fixture = `import React from'react';import{createRoot}from'react-dom/client';import{MemoryRouter}from'react-router-dom';import{QueryClient,QueryClientProvider}from'@tanstack/react-query';import{AchievementsPage}from'/src/features/achievements/pages/AchievementsPage.tsx';import Admin from'/src/features/admin/components/sections/AchievementsSection.tsx';import'/src/styles/index.css';const e=React.createElement;createRoot(document.getElementById('root')).render(e(QueryClientProvider,{client:new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:0}}})},e(MemoryRouter,null,e('div',{style:{maxWidth:1120,margin:'auto'}},e('p',{role:'note',className:'p-4 text-xs text-gold'},'SYNTHETIC PRESENTATION — not authenticated, live data, PG or native Telegram acceptance'),e(location.search.includes('admin')?Admin:AchievementsPage)))));`;
const resolveAdapter = id => /stores\/authStore/.test(id) ? 'auth' : /stores\/adminStore/.test(id) ? 'admin'
  : /lib\/telegram\/telegramClient/.test(id) ? 'telegram' : /services\/achievementService/.test(id) ? 'service'
    : /services\/adminAchievementService/.test(id) ? 'adminService' : null;
let vite, chrome, ws, origin; let seq = 0;
const pending = new Map(), errors = [], cases = [], blocked = [];
function send(method, params = {}) { const id = ++seq; return new Promise((resolve, reject) => {
  const timeout = setTimeout(() => reject(Error('CDP timeout ' + method)), 30_000);
  pending.set(id, { resolve, reject, timeout }); ws.send(JSON.stringify({ id, method, params }));
}); }
async function evaluate(expression) { const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); assert.ok(!result.exceptionDetails, JSON.stringify(result.exceptionDetails)); return result.result?.value; }
async function waitFor(expression, label) { for (let n = 0; n < 100; n++) { if (await evaluate(expression)) return; await delay(100); } throw Error('Not ready: ' + label); }
async function screenshot(label) { const image = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }); await writeFile(`${out}/${label}.png`, Buffer.from(image.data, 'base64')); }
const button = label => `[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(label)})`;
try {
  vite = await createServer({ configFile: false, envDir: false, root: `${root}/client`, cacheDir: `${out}/vite-cache`,
    plugins: [{ name: 'synthetic-achievements', enforce: 'pre',
      resolveId(id) { if (id === 'virtual:achievements') return '\0achievements'; const adapter = resolveAdapter(id); if (adapter) return '\0adapter:' + adapter; },
      load(id) { if (id === '\0achievements') return fixture; if (id.startsWith('\0adapter:')) return adapters[id.slice(9)]; },
      configureServer(server) { server.middlewares.use(async (req, res, next) => {
        if (req.url.startsWith('/__achievements')) { res.setHeader('Content-Type', 'text/html'); res.end(await server.transformIndexHtml(req.url,
          '<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="overflow:auto"><div id="root" style="height:auto;overflow:auto"></div><script type="module">import "virtual:achievements"</script></body></html>')); } else next();
      }); } }, react(), tailwind()],
    optimizeDeps: { entries: [], include: ['react', 'react-dom/client', 'react-router-dom', '@tanstack/react-query', 'lucide-react', 'clsx', 'sonner'], noDiscovery: true },
    resolve: { alias: { '@': `${root}/client/src`, '@stores': `${root}/client/src/stores`, '@lib': `${root}/client/src/lib` } },
    server: { host: '127.0.0.1', port: 0, hmr: false, fs: { strict: true, deny: ['**/.*'] } } });
  await vite.listen(); origin = `http://127.0.0.1:${vite.httpServer.address().port}`;
  const profile = `${out}/profile`;
  chrome = spawn('/usr/bin/chromium', ['--headless', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--no-first-run', '--disable-background-networking', '--disable-component-update', '--disable-sync', '--no-pings', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost', '--proxy-server=http://127.0.0.1:9', '--proxy-bypass-list=127.0.0.1;localhost', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
  let port; for (let n = 0; n < 100; n++) { try { port = Number((await readFile(`${profile}/DevToolsActivePort`, 'utf8')).split('\n')[0]); if (port) break; } catch {} await delay(100); }
  assert.ok(port, 'Chromium unavailable');
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  ws = new WebSocket(targets.find(target => target.type === 'page').webSocketDebuggerUrl);
  await new Promise(resolve => ws.addEventListener('open', resolve, { once: true }));
  ws.addEventListener('message', event => { const m = JSON.parse(String(event.data));
    if (m.id) { const p = pending.get(m.id); if (!p) return; pending.delete(m.id); clearTimeout(p.timeout); m.error ? p.reject(Error(m.error.message)) : p.resolve(m.result); }
    else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails);
    else if (m.method === 'Fetch.requestPaused') { const url = new URL(m.params.request.url), local = url.origin === origin || ['data:', 'blob:'].includes(url.protocol);
      if (!local) blocked.push(url.origin); void send(local ? 'Fetch.continueRequest' : 'Fetch.failRequest', { requestId: m.params.requestId, ...(local ? {} : { errorReason: 'BlockedByClient' }) }); }
  });
  await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable'); await send('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  for (const width of [320, 390, 1280]) for (const view of ['board', 'preview', 'verifying', 'error', 'admin', 'admin-disabled', 'admin-denied']) {
    const label = `${view}-${width}`;
    await send('Emulation.setDeviceMetricsOverride', { width, height: 844, deviceScaleFactor: 1, mobile: width < 600 });
    await send('Page.navigate', { url: `${origin}/__achievements?view=${view}` });
    const ready = view === 'error' ? `document.body.textContent.includes('Achievements unavailable')`
      : view === 'admin-denied' ? `document.body.textContent.includes('Settings view permission')`
        : view.startsWith('admin') ? `document.querySelectorAll('li img').length===12 && document.body.textContent.includes(${JSON.stringify(view === 'admin' ? 'Published' : 'Design preview')})`
          : `document.querySelectorAll('ol li img').length===12 && document.body.textContent.includes(${JSON.stringify(view === 'preview' ? 'Stage refresh is unavailable' : view === 'verifying' ? 'Awaiting server confirmation' : '7 of 12')})`;
    await waitFor(ready, label);
    const layout = await evaluate(`({scroll:document.documentElement.scrollWidth,images:[...document.querySelectorAll('li img')].every(i=>i.complete&&i.naturalWidth>0),clipped:[...document.querySelectorAll('button')].filter(b=>b.scrollWidth>b.clientWidth+1).map(b=>b.textContent)})`);
    assert.ok(layout.scroll <= width + 1, label + ' horizontal overflow'); assert.deepEqual(layout.clipped, [], label + ' clipped controls');
    if (view !== 'error' && view !== 'admin-denied') {
      // The product keeps offscreen images lazy. Eager-load them in this asset
      // smoke check only; otherwise legitimately offscreen badges never load.
      await evaluate(`[...document.querySelectorAll('li img')].forEach(i=>i.loading='eager')`);
      await waitFor(`[...document.querySelectorAll('li img')].every(i=>i.complete&&i.naturalWidth>0)`, label + ' badge assets');
    }
    if (view === 'board') {
      await screenshot(label + '-initial');
      assert.ok(await evaluate(`document.body.textContent.includes('100,000 PTS')&&document.body.textContent.includes('10 tasks')&&document.body.textContent.includes('Existing seven-day badge')`));
      const collect = `document.querySelector('button[aria-label="Collect Task trail stage 1 badge"]')`;
      await evaluate(`${collect}.click();${collect}.click()`);
      await waitFor(`document.body.textContent.includes('Badge collected. No balance change.')`, label + ' collection');
      assert.equal(await evaluate('window.__collections'), 1); assert.equal(await evaluate('window.__walletRefresh||0'), 0);
      await evaluate(`${button('Earned')}.click()`);
      await waitFor(`document.querySelectorAll('ol li').length===7`, label + ' earned filter');
      await screenshot(label + '-earned');
      await evaluate(`${button('Next stages')}.click()`); await waitFor(`document.querySelectorAll('ol li').length===3`, label + ' next filter');
      await screenshot(label + '-next');
      await evaluate(`${button('All stages')}.click();window.__switchAccount()`);
      await waitFor(`document.body.textContent.includes('0 of 12')&&document.querySelectorAll('ol li').length===12`, label + ' account B');
      assert.equal(await evaluate(`document.querySelectorAll('button[aria-label^="Collect "]').length`), 0);
      assert.equal(await evaluate(`document.body.textContent.includes('Existing seven-day badge')`), false);
    }
    if (view === 'preview') {
      assert.equal(await evaluate(`document.querySelectorAll('progress').length`), 0);
      assert.equal(await evaluate(`document.querySelectorAll('button[aria-label^="Collect "]').length`), 0);
    }
    if (view === 'error') {
      assert.equal(await evaluate('window.__boardCalls'), 1);
      await evaluate(`${button('Try again')}.click()`); await waitFor(`document.body.textContent.includes('7 of 12')`, label + ' explicit retry');
    }
    if (view === 'admin-denied') assert.equal(await evaluate('window.__adminCalls||0'), 0);
    await screenshot(label);
    if (view === 'verifying' && width < 600) { await evaluate(`document.getElementById('track-points').scrollIntoView({block:'start'})`); await screenshot(label + '-points'); }
    cases.push({ label, scope: 'real source, synthetic services/accounts; not native Telegram/authenticated/PG acceptance' });
  }
  assert.deepEqual(errors, []); assert.deepEqual(await fingerprint(), before, 'presentation source drifted during browser checks');
  await writeFile(`${out}/report.json`, JSON.stringify({ result: 'PASS', cases, errors, blocked, sourceHashes: before, scriptSha256: hash(await readFile(import.meta.filename)) }, null, 2));
  console.log(JSON.stringify({ result: 'PASS', cases: cases.length, artifacts: out }));
} catch (error) {
  let dom; try { dom = await evaluate('document.documentElement.outerHTML'); await screenshot('failure'); } catch {}
  await writeFile(`${out}/failure.json`, JSON.stringify({ error: error.message, cases, errors, blocked, dom }, null, 2));
  console.error(error.stack); console.error('Evidence: ' + out); process.exitCode = 1;
} finally { ws?.close(); for (const p of pending.values()) clearTimeout(p.timeout); chrome?.kill('SIGTERM'); if (vite) await vite.close(); }
process.exit(process.exitCode ?? 0);
