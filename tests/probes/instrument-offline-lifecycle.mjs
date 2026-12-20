import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';

const path = 'tests/browser.js';
let code = readFileSync(path, 'utf8');
const before = (anchor,next) => {
  assert.equal(code.split(anchor).length,2,'Expected exact single lifecycle anchor');
  code = code.replace(anchor,() => next + anchor);
};
const replace = (anchor,next) => {
  assert.equal(code.split(anchor).length,2,'Expected exact single lifecycle anchor');
  code = code.replace(anchor,() => next);
};

before("import { createServer } from 'node:http';", `import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
`);
before('let networkDown = false;', `const testProfile = process.env.REPFOLIO_DIAG_PROFILE;
assert(['memory','durable'].includes(testProfile));
const disposableProfiles = [];
let inLifecycle = false;
const details = [];
const traceStart = performance.now();
function record(label,payload) {
  if (details.length === 145) details.shift();
  details.push([Math.round(performance.now()-traceStart),label,payload]);
}
function processCheckpoint(label) {
  const lines=spawnSync('ps',['-eo','pid=,ppid=,comm='],{encoding:'utf8'}).stdout?.trim().split(String.fromCharCode(10)) || [];
  const processInfo=lines.map(s=>s.trim().split(/\\s+/)).filter(t=>t.length>=3)
    .map(([pid,ppid,comm])=>({pid:Number(pid),parent:Number(ppid),comm}));
  const byPID=new Map(processInfo.map(item=>[item.pid,item]));
  const owned=(pid)=>{
    const seen=new Set();
    while(pid>1 && !seen.has(pid)) {
      if(pid===process.pid)return true;
      seen.add(pid);
      pid=byPID.get(pid)?.parent;
    }
    return false;
  };
  record('process-checkpoint',{label,processes:processInfo.filter(p=>owned(p.pid)&&/networkproc|webkit|miniBrowser|WebProces/i.test(p.comm))});
}
async function lifecycleProfile() {
  if (engine !== webkit || testProfile!=='durable') return browser.newContext(options);
  const profile=await mkdtemp(join(tmpdir(),'repfolio-offline-probe-profile-'));
  const entry={profile};
  disposableProfiles.push(entry);
  entry.context=await webkit.launchPersistentContext(profile,{
    ...options,executablePath:process.env.BROWSER_PATH||undefined,
  });
  return entry.context;
}
function failureReason(value) {
  const text=String(value||'');
  if (/WebKit encountered an internal error/i.test(text)) return 'webkit-internal';
  if (/FetchEvent|service worker/i.test(text)) return 'worker-fetch';
  if (/ERR_ABORTED|cancel/i.test(text)) return 'cancelled';
  if (/network|offline/i.test(text)) return 'network';
  return 'other';
}
async function instrument(page,role) {
  page.on('crash',()=>record(role+' crash'));
  page.on('close',()=>record(role+' close'));
  page.on('requestfailed',(req)=>{
    const path=new URL(req.url()).pathname;
    record(role+' fetch failed',{path:path==='/'?'shell':path.split('.').at(-1),reason:failureReason(req.failure()?.errorText)});
  });
  page.on('response',(response)=>{
    if(response.request().isNavigationRequest()){
      record(role+' navigation response',{status:response.status(),worker:response.fromServiceWorker()});
    }
  });
  page.on('console',(m)=>{
    if(m.text().startsWith('repfolio-native-diag ')){
      record(role,JSON.parse(m.text().slice('repfolio-native-diag '.length)));
    }
  });
  await page.addInitScript(()=>{
    if(window!==window.top)return;
    const log=(code,realm,fields)=>console.debug('repfolio-native-diag '+JSON.stringify({code,realm,...fields}));
    const classify=(err)=>{
      const allowed=['UnknownError','InvalidStateError','AbortError','SecurityError','VersionError','QuotaExceededError','NotFoundError'];
      return {error:allowed.includes(err?.name)?err.name:'other',
        category: err?.message==='Connection to Indexed Database server lost. Refresh the page to try again'?'exact-connection-lost':
          /connection.+server.+lost/i.test(err?.message||'')?'other-connection-lost':'other'};
    };
    function observe(win,realm) {
      const factory=win.IDBFactory.prototype;
      const open=factory.open;
      factory.open=function (...args){
        if(args[0]!=='repfolio')return Reflect.apply(open,this,args);
        let req;
        log('db-open-request',realm,{version:args[1]??null});
        try {req=Reflect.apply(open,this,args);}
        catch(e){log('db-open-throw',realm,classify(e));throw e;}
        req.addEventListener('upgradeneeded',event=>log('db-upgrade',realm,{oldVersion:event.oldVersion,newVersion:event.newVersion}));
        req.addEventListener('error',()=>log('db-open-error',realm,classify(req.error)));
        req.addEventListener('blocked',()=>log('db-open-blocked',realm));
        req.addEventListener('success',()=>log('db-open-ok',realm,{stores:[...req.result.objectStoreNames],version:req.result.version}));
        return req;
      };
      const db=win.IDBDatabase.prototype;
      const tx=db.transaction;
      db.transaction=function (...args){
        if(this.name!=='repfolio')return Reflect.apply(tx,this,args);
        let native;
        const mode=args[1]??'readonly';
        try {native=Reflect.apply(tx,this,args);}
        catch(e){log('tx-throw',realm,{mode,...classify(e)});throw e;}
        native.addEventListener('abort',()=>log('tx-abort',realm,{mode,...classify(native.error)}));
        if(mode==='readwrite')native.addEventListener('complete',()=>log('tx-complete',realm,{mode}));
        return native;
      };
      const store=win.IDBObjectStore.prototype;
      const get=store.get;
      store.get=function (...args){
        const req=Reflect.apply(get,this,args);
        if(this.transaction.db.name==='repfolio'&&this.name==='state'&&args[0]==='current'){
          req.addEventListener('success',()=>{
            const current=req.result;
            log('state-current',realm,{exists:current!==undefined,revision:current?.revision??null,
              count:current===undefined?null:{equipment:current?.data?.equipment?.length??null,
                actions:current?.data?.actions?.length??null,gyms:current?.data?.gyms?.length??null}});
          });
        }
        return req;
      };
    }
    observe(window,'top');
    const bodyAppend=Element.prototype.append;
    Element.prototype.append=function (...args){
      Reflect.apply(bodyAppend,this,args);
      for(const frame of args.filter(arg=>arg instanceof HTMLIFrameElement)){
        try {
          const child=frame.contentWindow;
          log('fallback-frame', 'new-document',{same:child?.origin===window.origin,hidden:frame.hidden&&frame.inert});
          observe(child,'fallback');
        } catch(e){log('diagnostic-observer-error','fallback', classify(e));}
      }
    };
  });
}
`);
before('  await p.goto(base);\n  await p.waitForSelector(\'body[data-offline=ready]\');', `  if(inLifecycle)await instrument(p,'lifecycle page');
`);
replace('async function lifecycle() {\n  const context = await browser.newContext(options);', `async function lifecycle() {
  inLifecycle=true;
  const context = await lifecycleProfile();
  processCheckpoint('profile launched');
`);
before('  networkDown = false;\n  const peer = await open(context);', `  processCheckpoint('earlier offline reads and writes completed; open peer next');
`);
before('  const fresh = await restoreBrowser.newContext(options);', `  processCheckpoint('same-profile peer and independent restore engine opened');
`);
before('  await disconnect(context);\n  await peer.close();', `  processCheckpoint('independent restore checked; disconnect original and close peer');
`);
before("  await observedBrowserStep(p, 'save additional machine after closing same-profile tab', async () => {", `  processCheckpoint('same-profile peer closed');
`);
replace('  if (restoreBrowser !== browser) await restoreBrowser.close();\n  networkDown = false;',`  if (restoreBrowser !== browser) await restoreBrowser.close();
  networkDown = false;
  inLifecycle=false;`);
before("} finally {\n  await browser.close();\n  server.close();", `} catch (error) {
  if(inLifecycle){
    processCheckpoint('original lifecycle assertion failed');
    console.error('Lifecycle native events',JSON.stringify({testProfile,details}));
  }
  throw error;
`);
replace("  await browser.close();\n  server.close();",`  await browser.close();
  for(const entry of disposableProfiles){
    await entry.context?.close().catch(()=>{});
    await rm(entry.profile,{recursive:true,force:true});
  }
  server.close();`);
writeFileSync(path,code);
