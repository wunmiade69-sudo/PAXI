// Real presentation components and explicit synthetic services, never live auth/provider acceptance.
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
const out = await mkdtemp('/tmp/opencode/paxi-feature-followup-browser-');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
async function fingerprint() {
  const entries = await readdir(`${root}/client/src`, { recursive: true, withFileTypes: true });
  const files = {};
  for (const entry of entries.filter(e => e.isFile()).sort((a,b) => `${a.parentPath}/${a.name}`.localeCompare(`${b.parentPath}/${b.name}`))) {
    const file = path.join(entry.parentPath, entry.name); files[path.relative(root, file)] = hash(await readFile(file));
  }
  return files;
}
const before = await fingerprint();
const adapters = {
  auth: `const state={bootstrap:{profile:{id:'SYNTHETIC-NOT-AN-ACCOUNT'},wallet:{balancePoints:'250'}},refreshWallet:async()=>{window.__refreshes=(window.__refreshes||0)+1}}; export const useAuthStore=Object.assign(select=>select(state),{getState:()=>state});`,
  admin: `const state={sessionToken:'SYNTHETIC-NOT-A-SESSION',hasPermission:()=>true}; export const useAdminStore=select=>select(state);`,
  telegram: `export const haptics={selection(){},impact(){},notification(){}}; export const backBtn={show(){},hide(){}}; export const openTelegramLink=()=>false;`,
  badges: `export const getAchievements=async()=>[7,30,100].map(n=>({code:'checkin_streak_'+n+'_badge',name:n+' day streak',requirementValue:n,progress:{progress:n,unlockedAt:'2026-12-04T00:00:00Z'}}));`,
  share: `export const buildAchievementShareText=name=>name; export const buildTelegramAchievementShareLink=()=>{throw Error('No external sharing in visual fixture')};`,
  tasks: `export const adminTaskService={getCatalogue:async()=>({tasks:[],rewards:[{id:'r',label:'Synthetic reward',type:'currency',currency_type:'points',amount:25}],pools:[{id:'p',name:'Synthetic task pool',currency:'points',category:'task',is_active:true,season_id:null}],seasons:[],manualEvidenceProviders:new URLSearchParams(location.search).has('enabled')?['x','reddit','telegram_bot','website']:['x','reddit']}),getSocialEvidence:async()=>[]};`,
  ad: `export const startAdRewardSession=async()=>{window.__starts=(window.__starts||0)+1;return {trackingId:'synthetic-view',requestVar:'synthetic-request',rewardAmount:12,rewardCurrency:'points',expiresAt:'2026-12-04T23:59:59Z'}};export const getAdRewardSession=async()=>({status:'granted',rewardAmount:12,rewardCurrency:'points'});export const getAutomaticAdStatus=async()=>{throw Error('No automatic provider actions in fixture')};export const claimAutomaticAdSlot=getAutomaticAdStatus;`,
  sdk: `let attempts=0;export const prepareRewardedAd=async()=>{if(++attempts===1)throw Error('Ads could not load. Synthetic blocked SDK. No reward session was started.')};export const showRewardedAd=async()=>{window.__shows=(window.__shows||0)+1;return {reward_event_type:'non_valued'}};export const showAutomaticInAppAd=async()=>{throw Error('No automatic SDK calls in fixture')};`,
};
const fixture = `import React from 'react';import{createRoot}from'react-dom/client';import{MemoryRouter}from'react-router-dom';import{QueryClient,QueryClientProvider}from'@tanstack/react-query';
import{PaxiLaunchScreen}from'/src/features/auth/components/PaxiLaunchScreen.tsx';
import{StreakBadgesPage}from'/src/features/checkins/pages/StreakBadgesPage.tsx';
import{WalletOverviewCard}from'/src/features/dashboard/components/WalletOverviewCard.tsx';
import{AdRewardCard}from'/src/features/ads/components/AdRewardCard.tsx';
import Tasks from'/src/features/admin/components/sections/TaskManagementSection.tsx';
import'/src/styles/index.css';
const e=React.createElement,view=new URLSearchParams(location.search).get('view');
const content=view==='splash'?e(PaxiLaunchScreen,{message:'Verifying Telegram session…'}):view==='badges'?e(StreakBadgesPage):view==='wallet'?e(WalletOverviewCard,{points:250,usdt:1234.5678,paxi:50}):view==='tasks'?e(Tasks):e(AdRewardCard);
createRoot(document.getElementById('root')).render(e(QueryClientProvider,{client:new QueryClient()},e(MemoryRouter,null,e('div',{style:{maxWidth:768,margin:'auto',padding:16}},e('p',{role:'note',className:'mb-4 text-xs text-gold'},'SYNTHETIC VISUAL FIXTURE — not authenticated, real market or provider acceptance'),content))));`;
const resolveAdapter = id => {
  if (/stores\/authStore/.test(id)) return 'auth';
  if (/stores\/adminStore/.test(id)) return 'admin';
  if (/lib\/telegram\/telegramClient/.test(id)) return 'telegram';
  if (/services\/achievementService/.test(id)) return 'badges';
  if (/lib\/achievementShare/.test(id)) return 'share';
  if (/services\/adminTaskService/.test(id)) return 'tasks';
  if (/services\/adRewardService/.test(id)) return 'ad';
  if (/lib\/ads\/monetagClient/.test(id)) return 'sdk';
};
let vite, chrome, ws, origin; const pending = new Map(); let seq=0; let quoteStale=false;
const errors=[], cases=[], network=[];
function send(method,params={}) { const id=++seq; return new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error('CDP timeout '+method)),30_000);pending.set(id,{resolve,reject,timeout});ws.send(JSON.stringify({id,method,params}));}); }
async function evaluate(expression) {const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});assert.ok(!r.exceptionDetails,JSON.stringify(r.exceptionDetails));return r.result?.value;}
async function waitFor(expression,label) {for(let n=0;n<100;n++){if(await evaluate(expression))return;await delay(100);}throw Error('Not ready: '+label);}
async function screenshot(label) {const image=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});await writeFile(`${out}/${label}.png`,Buffer.from(image.data,'base64'));}
const button = label => `[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(label)})`;
try {
  vite=await createServer({configFile:false,envDir:false,root:`${root}/client`,cacheDir:`${out}/vite-cache`,
    plugins:[{name:'explicit-synthetic-feature-followup',enforce:'pre',
      resolveId(id){if(id==='virtual:followup')return '\0followup';const adapter=resolveAdapter(id);if(adapter)return '\0adapter:'+adapter;},
      load(id){if(id==='\0followup')return fixture;if(id.startsWith('\0adapter:'))return adapters[id.slice(9)];},
      configureServer(server){server.middlewares.use(async(req,res,next)=>{if(req.url.startsWith('/__followup')){res.setHeader('Content-Type','text/html');res.end(await server.transformIndexHtml(req.url,'<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="overflow:auto"><div id="root" style="height:auto;overflow:auto"></div><script type="module">import "virtual:followup"</script></body></html>'));}else next();});}},react(),tailwind()],
    optimizeDeps:{entries:[],include:['react','react-dom/client','react-router-dom','@tanstack/react-query','lucide-react','clsx','sonner'],noDiscovery:true},
    resolve:{alias:{'@':`${root}/client/src`,'@stores':`${root}/client/src/stores`,'@lib':`${root}/client/src/lib`}},
    server:{host:'127.0.0.1',port:0,hmr:false,fs:{strict:true,deny:['**/.*']}}});
  await vite.listen();origin=`http://127.0.0.1:${vite.httpServer.address().port}`;
  const profile=`${out}/profile`;
  chrome=spawn('/usr/bin/chromium',['--headless','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--no-first-run','--disable-background-networking','--disable-component-update','--disable-sync','--no-pings','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost','--proxy-server=http://127.0.0.1:9','--proxy-bypass-list=127.0.0.1;localhost','--remote-debugging-port=0',`--user-data-dir=${profile}`,'about:blank'],{stdio:'ignore'});
  let port;for(let n=0;n<100;n++){try{port=Number((await readFile(`${profile}/DevToolsActivePort`,'utf8')).split('\n')[0]);if(port)break;}catch{}await delay(100);}
  assert.ok(port,'Chromium unavailable');const targets=await(await fetch(`http://127.0.0.1:${port}/json/list`)).json();ws=new WebSocket(targets.find(t=>t.type==='page').webSocketDebuggerUrl);await new Promise(resolve=>ws.addEventListener('open',resolve,{once:true}));
  ws.addEventListener('message',event=>{const m=JSON.parse(String(event.data));if(m.id){const p=pending.get(m.id);if(!p)return;pending.delete(m.id);clearTimeout(p.timeout);m.error?p.reject(Error(m.error.message)):p.resolve(m.result);}else if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails);else if(m.method==='Fetch.requestPaused'){
    const req=m.params.request,url=new URL(req.url),requestId=m.params.requestId;
    if(url.hostname==='api.kraken.com'){
      network.push({url:req.url,synthetic:true});
      // Referrer is intentionally absent. Page identity is tracked separately below.
      const payload={error:[],result:{USDTZUSD:[['0.9981','1',(Date.now()-(quoteStale?300_000:0))/1000,'s','l','',1]],last:'synthetic'}};
      void send('Fetch.fulfillRequest',{requestId,responseCode:200,responseHeaders:[{name:'Content-Type',value:'application/json'},{name:'Access-Control-Allow-Origin',value:'*'}],body:Buffer.from(JSON.stringify(payload)).toString('base64')});
    }else void send(url.origin===origin||['data:','blob:'].includes(url.protocol)?'Fetch.continueRequest':'Fetch.failRequest',{requestId,...(url.origin===origin||['data:','blob:'].includes(url.protocol)?{}:{errorReason:'BlockedByClient'})});
  }});
  await send('Page.enable');await send('Runtime.enable');await send('Network.enable');await send('Fetch.enable',{patterns:[{urlPattern:'*'}]});
  for(const width of [320,390,1280]) for(const view of ['splash','badges','wallet','wallet-stale','tasks','tasks-enabled','ads']) {
    const label=`${view}-${width}`;quoteStale=view==='wallet-stale';
    await send('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:width<600});
    await send('Page.navigate',{url:`${origin}/__followup?view=${view.replace('-stale','').replace('-enabled','')}${view==='tasks-enabled'?'&enabled=1':''}`});
    const ready=view.startsWith('tasks')?`!!document.querySelector('[aria-label="Player task preview"]') && document.body.textContent.includes('Synthetic reward')`:view==='badges'?`document.querySelectorAll('button[aria-label^="Share "]').length===3`:view.startsWith('wallet')?`document.body.textContent.includes(${JSON.stringify(quoteStale?'unavailable or stale':'Kraken last trade')})`:view==='splash'?`document.body.textContent.includes('Adegoke Technologies Limited')`:`!!document.querySelector('ol[aria-label="Ad reward steps"]')`;
    await waitFor(ready,label);
    const layout=await evaluate(`({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,text:document.body.textContent})`);assert.ok(layout.scrollWidth<=width+1,label+' horizontal overflow');
    if(view==='badges'){
      const overflowing=await evaluate(`[...document.querySelectorAll('button[aria-label^="Share "]')].filter(b=>b.scrollWidth>b.clientWidth+1).map(b=>({text:b.textContent,width:b.clientWidth,scroll:b.scrollWidth}))`);
      assert.deepEqual(overflowing,[],label+' clipped share labels');
      assert.ok(layout.text.includes('not a tradeable token'));assert.ok(await evaluate(`document.querySelector('a[href="/checkin"]')!==null`));
    }
    if(view==='splash'){assert.ok(layout.text.includes('Verifying Telegram session'));assert.ok(!/\d+%/.test(layout.text));}
    if(view.startsWith('wallet')){assert.ok(layout.text.includes('USDT units'));assert.equal(layout.text.includes('USD estimated value'),!quoteStale);}
    if(view.startsWith('tasks')){
      for(const name of ['Telegram bot task','Website task']){
        assert.equal(await evaluate(`${button(name)}.disabled`),view!=='tasks-enabled',label+' provider capability gate');
        if(view==='tasks-enabled'){
          await evaluate(`${button(name)}.click()`);await delay(80);
          assert.ok(await evaluate(`document.querySelector('[aria-label="Player task preview"]').textContent.includes('admin review')`));
          await evaluate(`document.querySelector('[aria-label="Player task preview"]').scrollIntoView({block:'center'})`);await screenshot(label+'-'+name.split(' ')[0]);
        }
      }
    }
    if(view==='ads'){
      await evaluate(`${button('Watch ad')}.click()`);await waitFor(`document.body.textContent.includes('Synthetic blocked SDK')`,label+' failed preflight');
      assert.equal(await evaluate('window.__starts||0'),0);assert.equal(await evaluate('window.__shows||0'),0);await screenshot(label+'-preflight-error');
      await evaluate(`${button('Watch ad')}.click();${button('Watch ad')}?.click()`);
      await waitFor(`document.body.textContent.includes('Reward confirmed')`,label+' server confirmation');
      assert.equal(await evaluate('window.__starts'),1);assert.equal(await evaluate('window.__shows'),1);assert.equal(await evaluate('window.__refreshes'),1);
      await delay(200);assert.equal(await evaluate('window.__shows'),1);
    }
    await screenshot(label);cases.push({label,scope:'real presentation source and explicit synthetic services; NOT authenticated/real-provider/Telegram-device acceptance'});
  }
  assert.deepEqual(errors,[]);assert.deepEqual(await fingerprint(),before,'source changed during checks');
  await writeFile(`${out}/report.json`,JSON.stringify({result:'PASS',cases,errors,network,sourceHashes:before,scriptSha256:hash(await readFile(import.meta.filename))},null,2));console.log(JSON.stringify({result:'PASS',cases:cases.length,artifacts:out}));
}catch(error){let dom;try{dom=await evaluate('document.documentElement.outerHTML');await screenshot('failure');}catch{}await writeFile(`${out}/failure.json`,JSON.stringify({error:error.message,cases,errors,network,dom},null,2));console.error(error.stack);console.error('Evidence: '+out);process.exitCode=1;}
finally {ws?.close();for(const p of pending.values())clearTimeout(p.timeout);chrome?.kill('SIGTERM');if(vite)await vite.close();}
process.exit(process.exitCode??0);
