import { openSettings } from './settings-navigation.js';
// Manual compatibility check against the exact captured pre-feature build.
// Run: OLD_DIST=/path/to/old/dist ENGINE=webkit node tests/venue-plan-legacy-flow.js
// The server deliberately refuses service-worker installation so each restart
// reads the selected release's exact static files, with the same on-disk IndexedDB.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile,mkdtemp,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join,extname,resolve } from 'node:path';
import { chromium,webkit } from 'playwright';
import { pack,unpack } from '../app/archive.js';
import { empty } from '../app/model.js';

assert(process.env.OLD_DIST,'Set OLD_DIST to the built pre-feature release');
const old=resolve(process.env.OLD_DIST), latest=resolve('dist'), engine=process.env.ENGINE==='chromium'?chromium:webkit;
const mime={'.js':'text/javascript','.css':'text/css','.html':'text/html','.png':'image/png','.svg':'image/svg+xml','.webmanifest':'application/manifest+json'};
let root=latest,failures=[];
const server=createServer(async(req,res)=>{
  try {
    const path=new URL(req.url,'http://localhost').pathname;
    if(path==='/sw.js')return res.writeHead(404).end();
    const name=path==='/'?'index.html':path.slice(1),content=await readFile(join(root,name));
    res.writeHead(200,{'Content-Type':mime[extname(name)]||'application/octet-stream','Cache-Control':'no-store'}).end(content);
  }catch{res.writeHead(404).end()}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+server.address().port;
const profiles=[],contexts=[];
async function profile(){const dir=await mkdtemp(join(tmpdir(),'venue-legacy-'));profiles.push(dir);return dir;}
async function open(dir,release){
  root=release;
  const ctx=await engine.launchPersistentContext(dir,{viewport:{width:390,height:844},hasTouch:true,acceptDownloads:true,serviceWorkers:'block',executablePath:process.env.BROWSER_PATH||undefined});
  contexts.push(ctx);
  const p=ctx.pages()[0]||await ctx.newPage();p.setDefaultTimeout(10000);p.on('pageerror',e=>failures.push(String(e)));
  await p.goto(base);await p.locator('#open-plans:enabled').waitFor();
  return {ctx,p};
}
const panel=p=>p.locator('dialog[open]').last();
const tap=(scope,name)=>scope.getByRole('button',{name,exact:true}).last().tap();
async function backup(p){
  // OLD_DIST may still have its original More tab; exercise each installed
  // release's genuine entry point rather than assuming the new UI exists there.
  if (await p.locator('#open-more').count()) {
    if(await p.locator('#open-more').isVisible())await tap(p,'更多');
  } else await openSettings(p);
  await tap(p,'备份与恢复');
}
async function restore(p,data,bytes){
  await backup(p);
  const b=bytes||Buffer.from(await (await pack({data,media:new Map()})).arrayBuffer());
  await panel(p).locator('input[type=file]').setInputFiles({name:'synthetic.zip',mimeType:'application/zip',buffer:b});
  await tap(panel(p),'确认导入');await p.locator('dialog[open]').first().waitFor({state:'detached'});
}
async function exported(p){
  await backup(p);await tap(panel(p),'生成完整备份');const link=panel(p).locator('a[download]');await link.waitFor();
  const download=p.waitForEvent('download');await link.click();
  const bytes=await readFile(await (await download).path());const snapshot=await unpack(new Blob([bytes]),async()=>{});
  await tap(panel(p),'关闭');return {bytes,snapshot};
}
async function idb(p){return p.evaluate(()=>new Promise((resolve,reject)=>{
  const r=indexedDB.open('repfolio');r.onerror=()=>reject(r.error);r.onsuccess=()=>{
    const db=r.result,tx=db.transaction('state'),q=tx.objectStore('state').get('current');tx.oncomplete=()=>{db.close();resolve(q.result.data);};tx.onerror=()=>reject(tx.error);
  };
}));}
try{
  const dir=await profile(),only={...empty(),training_plans:[{id:'empty-plan',name:'独立空方案',gym_id:null,gym_name:'',items:[],unknown:{keep:42}}]};
  let d=await open(dir,latest);await restore(d.p,only);assert.deepEqual(await idb(d.p),only);await d.ctx.close();
  d=await open(dir,old);await backup(d.p);assert(await panel(d.p).locator('input[type=file]').isDisabled());await tap(panel(d.p),'关闭');
  assert.deepEqual(await idb(d.p),only);
  let e=await exported(d.p);assert.deepEqual(e.snapshot.data,only);assert.equal(e.snapshot.manifest.counts.training_plans,undefined);
  await d.ctx.close();d=await open(dir,latest);assert.deepEqual(await idb(d.p),only);
  e=await exported(d.p);assert.equal(e.snapshot.manifest.counts.training_plans,1);await d.ctx.close();
  console.log('PASS actual new→old→new on same persistent IndexedDB only-plan library / blocked old restore / exports');
  const data={...empty(),future:{keep:true},gyms:[{id:'g',name:'合成删除馆'},{id:'h',name:'合成改名馆'}],
    actions:[{id:'a',name:'合成删除动作',equipment_id:null,type:'dumbbell',muscle_tags:['chest']}],
    training_plans:[{id:'plan',name:'合成方案',gym_id:'g',gym_name:'合成删除馆',items:[{id:'item',warmup_sets:2,work_sets:3,candidates:[{id:'candidate',equipment_id:null,action_id:'a',cable_definition_id:null,type:'dumbbell',name:'合成删除动作',use:'',future:'keep'}]}]}]};
  const dir2=await profile();d=await open(dir2,latest);await restore(d.p,data);await d.ctx.close();
  d=await open(dir2,old);const p=d.p;
  await tap(p,'健身房');await p.getByRole('button').filter({hasText:'合成改名馆'}).last().tap();
  await tap(panel(p),'编辑健身房');await panel(p).getByLabel('健身房名称').fill('新馆名称');await tap(panel(p),'保存');
  await p.locator('dialog.gym-editor').waitFor({state:'detached'});if(await panel(p).count())await tap(panel(p),'关闭');
  await p.getByRole('button').filter({hasText:'合成删除馆'}).last().tap();await tap(panel(p),'删除健身房');await tap(panel(p),'删除健身房');
  await p.locator('dialog[open]').first().waitFor({state:'detached'});
  await tap(p,'动作库');await p.locator('#rows .row').filter({hasText:'合成删除动作'}).tap();await tap(panel(p),'删除动作');await tap(panel(p),'删除动作');await p.locator('dialog[open]').first().waitFor({state:'detached'});
  e=await exported(p);assert.deepEqual(e.snapshot.data.training_plans,data.training_plans);assert.deepEqual(e.snapshot.data.future,data.future);
  assert.equal(e.snapshot.data.gyms[0].name,'新馆名称');assert.equal(e.snapshot.data.gyms.length,1);assert.equal(e.snapshot.data.actions.length,0);
  assert.equal(e.snapshot.manifest.counts.training_plans,undefined);await d.ctx.close();
  d=await open(dir2,latest);assert.deepEqual(await idb(d.p),e.snapshot.data);const r=await exported(d.p);assert.deepEqual(r.snapshot.data,e.snapshot.data);assert.equal(r.snapshot.manifest.counts.training_plans,1);
  await d.ctx.close();d=await open(await profile(),latest);await restore(d.p,null,e.bytes);const imported=await exported(d.p);assert.deepEqual(imported.snapshot.data,e.snapshot.data);
  assert.equal(imported.snapshot.manifest.counts.training_plans,1);await d.ctx.close();
  console.log('PASS old actual UI renames unrelated gym / deletes referenced gym and action / same-library new reader & separate new-library restore/re-export preserve all plans');
  assert.deepEqual(failures,[]);
}finally{
  await Promise.allSettled(contexts.map(c=>c.close()));server.close();
  for(const dir of profiles)await rm(dir,{recursive:true,force:true});
}
