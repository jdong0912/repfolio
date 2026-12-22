import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdtemp, readdir, readFile, readlink, rm } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { tmpdir } from 'node:os';
import { webkit } from 'playwright';

assert.equal(process.env.REPFOLIO_THROWAWAY_FAULT_BROWSER, 'yes');
assert.equal(process.platform, 'linux');
assert(['old','fixed','ephemeral'].includes(process.argv[2]));
const fixed=process.argv[2] === 'fixed';
const ephemeral=process.argv[2] === 'ephemeral';
const exactLost='Connection to Indexed Database server lost. Refresh the page to try again';
const csp=(await readFile('dist/_headers','utf8')).match(/^  Content-Security-Policy: (.+)$/m)?.[1];
assert(csp);
let offline=false;
const server=createServer(async (req,res)=>{
  if(offline){req.socket.destroy();return;}
  const file=req.url==='/'?'index.html':req.url.slice(1);
  if (!/^[a-z0-9.-]+$/.test(file)){res.writeHead(404).end();return;}
  try {
    const data=await readFile('dist/'+file);
    res.writeHead(200,{
      'Content-Type': ({js:'text/javascript',html:'text/html',css:'text/css',png:'image/png',webmanifest:'application/manifest+json'})[file.split('.').pop()]||'text/plain',
      'Content-Security-Policy': csp,'Cache-Control':'no-cache',
    }).end(data);
  } catch {res.writeHead(404).end();}
});
async function ownedNetworkProcess() {
  const processes=new Map();
  for (const pid of (await readdir('/proc')).filter(n=>/^\d+$/.test(n)).map(Number)){
    const stat=await readFile('/proc/'+pid+'/stat','utf8').catch(()=>null);
    if(!stat)continue;
    const fields=stat.slice(stat.lastIndexOf(')')+2).split(' ');
    processes.set(pid, {parent:Number(fields[1]),start:fields[19]});
  }
  function owned(pid) {
    const seen=new Set();
    while(pid>1 && !seen.has(pid)) {
      if(pid===process.pid)return true;
      seen.add(pid);
      pid=processes.get(pid)?.parent;
    }
    return false;
  }
  const matches=[];
  for(const pid of processes.keys()) {
    if(!owned(pid)) continue;
    const [exe,status]=await Promise.all([
      readlink('/proc/'+pid+'/exe').catch(()=>''),readFile('/proc/'+pid+'/status','utf8').catch(()=>null),
    ]);
    if(!['WPENetworkProcess','WebKitNetworkProcess'].includes(basename(exe)))continue;
    assert.equal(Number(status?.match(/^Uid:\s+(\d+)/m)?.[1]),process.getuid());
    matches.push([pid,exe]);
  }
  assert.equal(matches.length,1,'refuse to signal without exactly one verified owned WebKit NetworkProcess');
  const [pid,exe]=matches[0];
  assert.equal(await readlink('/proc/'+pid+'/exe'),exe);
  const stat=await readFile('/proc/'+pid+'/stat','utf8');
  assert.equal(stat.slice(stat.lastIndexOf(')')+2).split(' ')[19],processes.get(pid).start);
  return pid;
}
server.listen(0,'127.0.0.1');
await once(server,'listening');
const profile=await mkdtemp(join(tmpdir(),'repfolio-owned-native-profile-'));
const launch={executablePath:process.env.BROWSER_PATH||undefined};
const mobile={viewport:{width:320,height:568},isMobile:true,hasTouch:true};
const ephemeralBrowser=ephemeral ? await webkit.launch(launch) : null;
const context=ephemeral ? await ephemeralBrowser.newContext(mobile) : await webkit.launchPersistentContext(profile,{...launch,...mobile});
try {
  const p=context.pages()[0]||await context.newPage();
  p.setDefaultTimeout(10000);
  await p.goto('http://127.0.0.1:'+server.address().port+'/');
  await p.waitForSelector('body[data-offline=ready]');
  await p.waitForSelector('#search:enabled');
  await p.reload();
  await p.waitForSelector('#search:enabled');
  async function create(name) {
    await p.locator('#add').click();
    const editor=p.getByRole('dialog',{name:'新建器械',exact:true});
    await editor.getByLabel('器械名称',{exact:true}).fill(name);
    await editor.getByLabel('主力部位',{exact:true}).selectOption('chest');
    return editor;
  }
  let editor=await create('原有器械');
  await editor.getByRole('button',{name:'保存',exact:true}).click();
  await editor.waitFor({state:'detached'});
  editor=await create('真实连接失效测试');
  await p.evaluate(()=>new Promise((resolve,reject)=>{
    window.__fault={closed:false,errors:[]};
    const original=IDBFactory.prototype.open;
    const req=Reflect.apply(original,indexedDB,['repfolio',2]);
    req.onerror=()=>reject(req.error);
    req.onsuccess=()=>{
      window.__fault.observer=req.result;
      req.result.onclose=()=>{window.__fault.closed=true;};
      IDBFactory.prototype.open=function (...args){
        const next=Reflect.apply(original,this,args);
        next.addEventListener('error',()=>{window.__fault.errors.push([next.error.name,next.error.message]);});
        return next;
      };
      resolve();
    };
  }));
  offline=true;
  process.kill(await ownedNetworkProcess(),'SIGKILL');
  await p.waitForFunction(()=>window.__fault.closed);
  await editor.getByRole('button',{name:'保存',exact:true}).click();
  if(fixed){
    await editor.waitFor({state:'detached'});
    assert.equal(await p.locator('#rows').getByText('真实连接失效测试',{exact:true}).count(),1);
    assert.equal(await p.locator('#rows').getByText('原有器械',{exact:true}).count(),1);
    await p.waitForFunction(()=>document.querySelectorAll('iframe').length===0);
  } else {
    await editor.getByText(/无法打开本机资料/).waitFor();
    assert.equal(await editor.getByLabel('器械名称',{exact:true}).inputValue(),'真实连接失效测试');
    assert.equal(await p.locator('#rows').getByText('真实连接失效测试',{exact:true}).count(),0);
  }
  const result=await p.evaluate((expectEmpty)=>new Promise((resolve,reject)=>{
    const frame=document.createElement('iframe');
    frame.hidden=true;
    document.body.append(frame);
    function dispose(db) { db?.close(); frame.remove(); }
    const open=frame.contentWindow.indexedDB.open('repfolio',2);
    let missing;
    open.onupgradeneeded=(e)=>{missing=e.oldVersion;open.transaction.abort();};
    open.onerror=()=>{dispose();if(expectEmpty&&missing===0)resolve({oldVersion:missing,errors:window.__fault.errors});else reject(open.error);};
    open.onsuccess=()=>{
      const db=open.result;
      const tx=db.transaction('state');
      const get=tx.objectStore('state').get('current');
      tx.onabort=()=>{dispose(db);reject(tx.error);};
      tx.oncomplete=()=>{
        dispose(db);
        resolve({equipment:get.result.data.equipment.map(x=>x.name).sort(),
          revision:get.result.revision,errors:window.__fault.errors});
      };
    };
  }),ephemeral);
  assert.deepEqual(result.errors,[['UnknownError',exactLost]]);
  if(ephemeral){
    assert.deepEqual(result,{oldVersion:0,errors:[['UnknownError',exactLost]]});
    let outcome='offline-shell-unavailable';
    try{
      await p.reload({timeout:5000});
      await p.waitForSelector('#search:enabled',{timeout:5000});
      const rowCount=await p.locator('#rows .row').count();
      await p.getByRole('button',{name:'更多',exact:true}).click();
      await p.getByRole('button',{name:'备份与恢复',exact:true}).click();
      outcome={rowCount,importEnabled:await p.getByLabel('导入 ZIP',{exact:true}).isEnabled()};
    }catch{}
    let reconnect='not-needed';
    if(outcome==='offline-shell-unavailable'){
      offline=false;
      try {
        await p.reload({timeout:5000});
        await p.waitForSelector('#search:enabled',{timeout:5000});
        const rowCount=await p.locator('#rows .row').count();
        await p.getByRole('button',{name:'更多',exact:true}).click();
        await p.getByRole('button',{name:'备份与恢复',exact:true}).click();
        reconnect={rowCount,importEnabled:await p.getByLabel('导入 ZIP',{exact:true}).isEnabled()};
      }catch{reconnect='unavailable';}
    }
    console.log('PASS: ephemeral process loss discarded one prior row/revision 1; fresh read expected existing DB but found oldVersion 0, aborted; post-loss UI: '+JSON.stringify({offline:outcome,reconnect}));
  } else {
  assert.deepEqual(result.equipment,fixed?['原有器械','真实连接失效测试'].sort():['原有器械']);
  assert.equal(result.revision,fixed?2:1);
  console.log('PASS: native offline NetworkProcess loss, exact old-Document IDB error, '+(fixed?'fixed form saved exactly once':'old form retained draft and wrote nothing'));
  }
} finally {
  await context.close();
  await ephemeralBrowser?.close();
  await rm(profile,{recursive:true,force:true});
  server.close();
}
