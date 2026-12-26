import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {deflateSync, crc32} from 'node:zlib';
import {randomUUID,createHash} from 'node:crypto';
import worker,{handle,TTL_MS,MAX_PENDING,MAX_TOTAL} from '../relay/worker-core.js';
import {validatePng} from '../relay/png.js';

// Run actual migration/queries in SQLite. Cloudflare-specific deployment routing
// and rate-limiter availability need a separate provisioning smoke test.
const schema = readFileSync(new URL('../relay/0001.sql',import.meta.url),'utf8');
function dbAdapter() {
  const sqlite=new DatabaseSync(':memory:'); sqlite.exec(schema);
  function statement(sql,params=[]) {
    const st=sqlite.prepare(sql);
    return {bind:(...p)=>statement(sql,p), all:()=>({results:st.all(...params)}),
      first:()=>st.get(...params), run:()=>({meta:st.run(...params)}),
      execute:()=>sql.startsWith('SELECT')?{results:st.all(...params)}:{meta:st.run(...params)}};
  }
  return {sqlite,prepare:statement,batch:async (statements)=>{
    sqlite.exec('BEGIN'); try {const result=statements.map(s=>s.execute()); sqlite.exec('COMMIT'); return result;}
    catch(error){sqlite.exec('ROLLBACK');throw error;}
  }};
}
const writer = 'a'.repeat(64);
const verifier = (token) => createHash('sha256').update(token).digest('hex');
const setup = () => ({APP_ORIGIN:'https://example.invalid', RELAY_ORIGIN:'https://relay.invalid', WRITE_VERIFIER:verifier(writer), READ_TOKEN:'b'.repeat(64), DB:dbAdapter(),RATE_LIMITER:{limit:async()=>({success:true})}});
function chunk(type,body) {
  const data=Buffer.concat([Buffer.from(type),body]); const h=Buffer.alloc(4), c=Buffer.alloc(4);
  h.writeUInt32BE(body.length); c.writeUInt32BE(crc32(data)); return Buffer.concat([h,data,c]);
}
function png({width=1,height=1,raw=Buffer.from([0,10,20,30]),extra=[]}={}) {
  const ihdr=Buffer.alloc(13); ihdr.writeUInt32BE(width); ihdr.writeUInt32BE(height,4); ihdr[8]=8; ihdr[9]=2;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),...extra,chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
}
const candidate = (id=randomUUID())=>({version:1,id,brand:'Synthetic',name:'Sample Equipment',model:'M-01',actions:[{name:'Sample',muscle:'back'}],image:{mime:'image/png',base64:png().toString('base64')}});
const now=1_000_000;
const req=(env,method,path='/v1/items',data=undefined,options={})=>{
  const url=(options.originUrl??(method==='POST'?env.RELAY_ORIGIN:env.APP_ORIGIN))+path;
  const auth=options.token??(method==='POST'?writer:env.READ_TOKEN);
  return new Request(url,{method,headers:{authorization:`Bearer ${auth}`,'content-type':'application/json',...options.headers},body:data===undefined?undefined:JSON.stringify(data)});
};
const call=(env,method,path,data,options,time=now)=>handle(req(env,method,path,data,options),env,time);

test('relay writer/read capabilities, host restrictions, no anonymous storage access',async()=>{
  const env=setup(), item=candidate();
  for (const [method,path,data,options,status] of [
    ['POST','/v1/items',item,{token:env.READ_TOKEN},401],['POST','/v1/items',item,{token:env.WRITE_VERIFIER},401],['POST','/v1/items',item,{token:'wrong'},401],
    ['POST','/v1/items',item,{headers:{origin:env.APP_ORIGIN}},403],['POST','/v1/items',item,{originUrl:env.APP_ORIGIN},403],
    ['GET','/v1/items',undefined,{token:writer},401],['DELETE',`/v1/items/${item.id}`,undefined,{token:writer},401],
    ['GET','/v1/items',undefined,{originUrl:env.RELAY_ORIGIN},403],['GET','/v1/items',undefined,{headers:{origin:'https://elsewhere.invalid'}},403],
    ['GET','/v1/items?token=bad',undefined,{},404],['OPTIONS','/v1/items',undefined,{},405],
  ]) assert.equal((await call(env,method,path,data,options)).status,status);
  assert.equal(env.DB.sqlite.prepare('SELECT COUNT(*) AS n FROM inbox').get().n,0);
  const response=await call(env,'POST',undefined,item); assert.equal(response.status,201); assert.equal(response.headers.get('cache-control'),'no-store');
  assert.equal(response.headers.has('access-control-allow-origin'),false);
  const list=await (await call(env,'GET')).json(); assert.deepEqual(list,{items:[{id:item.id,name:item.name,brand:item.brand,model:item.model,expiresAt:now+TTL_MS}]});
  assert.deepEqual(await (await call(env,'GET',`/v1/items/${item.id}`)).json(),item);
  assert.equal((await call(env,'GET',`/v1/items/${randomUUID()}`)).status,404);
  env.READ_TOKEN='c'.repeat(64); assert.equal((await call(env,'GET',undefined,undefined,{token:'b'.repeat(64)})).status,401);
  env.WRITE_VERIFIER=verifier(env.READ_TOKEN); assert.equal((await call(env,'GET')).status,503); // fail closed on misconfiguration
});
async function acknowledge(env,id,time=now) {
  const path='/v1/items/'+id;
  const preview=await call(env,'GET',path,undefined,{},time);
  assert.equal(preview.status,200);
  return call(env,'DELETE',path,undefined,{headers:{'if-match':preview.headers.get('etag')}},time);
}
test('expiry, idempotent exact retry, conflicting ID, acknowledgement and hard quota',async()=>{
  const env=setup(), item=candidate(), path=`/v1/items/${item.id}`;
  assert.equal((await call(env,'POST',undefined,item)).status,201);
  assert.equal((await call(env,'POST',undefined,item,{},now+1)).status,200);
  assert.equal((await call(env,'POST',undefined,{...item,name:'Conflicting'})).status,409);
  const etag=(await call(env,'GET',path)).headers.get('etag');
  assert.match(etag,/^"[0-9a-f]{64}"$/);
  assert.equal((await call(env,'DELETE',path)).status,428);
  assert.equal((await call(env,'DELETE',path,undefined,{headers:{'if-match':'"'+'0'.repeat(64)+'"'}})).status,412);
  const ack={headers:{'if-match':etag}};
  assert.equal((await call(env,'DELETE',path,undefined,ack)).status,204); assert.equal((await call(env,'DELETE',path,undefined,ack)).status,204);
  const receipt=await (await call(env,'POST',undefined,item)).json(); assert.equal(receipt.acknowledged,true);
  assert.deepEqual((await (await call(env,'GET')).json()).items,[]); assert.equal((await call(env,'GET',path)).status,404);
  const tombstone=env.DB.sqlite.prepare('SELECT * FROM inbox WHERE id=?').get(item.id);
  assert.equal(tombstone.payload,null); assert.equal(tombstone.name,''); assert.equal(tombstone.brand,''); assert.equal(tombstone.model,'');
  // Bounded hard active quota; concurrent attempts exercise the atomic SQL batch.
  const posts=await Promise.all(Array.from({length:MAX_PENDING+2},()=>call(env,'POST',undefined,candidate())));
  assert.equal(posts.filter(r=>r.status===201).length,MAX_PENDING); assert.equal(posts.filter(r=>r.status===429).length,2);
  const {items}=await (await call(env,'GET')).json(); assert.equal(items.length,MAX_PENDING);
  // Acknowledged tombstones also capped across the TTL window.
  assert.equal(MAX_PENDING,8); assert.equal(MAX_TOTAL,256); assert.equal(TTL_MS,72*60*60*1000);
  for(const row of items) assert.equal((await acknowledge(env,row.id)).status,204);
  for(let i=MAX_PENDING+1;i<MAX_TOTAL;i++) {const next=candidate(); assert.equal((await call(env,'POST',undefined,next)).status,201); assert.equal((await acknowledge(env,next.id)).status,204);}
  assert.equal(env.DB.sqlite.prepare('SELECT COUNT(*) AS n FROM inbox WHERE payload IS NULL').get().n,256);
  assert.equal((await call(env,'POST',undefined,candidate())).status,429);
  const fullRetry=await call(env,'POST',undefined,item);
  assert.equal(fullRetry.status,200); assert.equal((await fullRetry.json()).acknowledged,true);
  assert.equal((await call(env,'POST',undefined,{...item,name:'Conflicting at quota'})).status,409);
  const reuse={...item,name:'Reused after TTL'};
  assert.equal((await call(env,'POST',undefined,reuse,{},now+TTL_MS)).status,201);
  assert.equal((await call(env,'DELETE',path,undefined,ack,now+TTL_MS)).status,412);
  assert.equal((await call(env,'GET',path,undefined,{},now+TTL_MS)).status,200);
  assert.equal(env.DB.sqlite.prepare('SELECT COUNT(*) AS n FROM inbox').get().n,1);
  await worker.scheduled(null,env); assert.equal(env.DB.sqlite.prepare('SELECT COUNT(*) AS n FROM inbox').get().n,0);
});
test('strict schema, bounded body/media, no DB writes on rejection or rate limit',async()=>{
  const env=setup(), base=candidate();
  assert.equal((await call(env,'POST',undefined,base,{headers:{'content-length':String(600*1024)}})).status,413);
  const tooLarge=new Request(`${env.RELAY_ORIGIN}/v1/items`,{method:'POST',headers:{authorization:`Bearer ${writer}`,'content-type':'application/json'},body:'x'.repeat(550*1024)});
  assert.equal((await handle(tooLarge,env,now)).status,413);
  assert.equal((await call(env,'POST',undefined,base,{headers:{'content-type':'text/plain'}})).status,415);
  for(const bad of [{...base,url:'https://example.invalid/img'},{...base,actions:[]},{...base,workouts:[]},
    {...base,image:{mime:'image/png',base64:png({width:769}).toString('base64')}},
    {...base,image:{mime:'image/png',base64:png({raw:Buffer.from([5,1,1,1])}).toString('base64')}},
    {...base,image:{mime:'image/png',base64:png({raw:Buffer.alloc(100)}).toString('base64')}},
    {...base,image:{mime:'image/png',base64:png({extra:[chunk('tEXt',Buffer.from('metadata'))]}).toString('base64')}}]) {
      assert.equal((await call(env,'POST',undefined,bad)).status,400);
  }
  const crcInvalid=png(); crcInvalid[29]^=1;
  await assert.rejects(validatePng(crcInvalid));
  assert.deepEqual(await validatePng(png()),{width:1,height:1});
  env.RATE_LIMITER.limit=async()=>({success:false}); assert.equal((await call(env,'POST',undefined,base)).status,429);
  assert.equal(env.DB.sqlite.prepare('SELECT COUNT(*) AS n FROM inbox').get().n,0);
});

test('synthetic enrollment prints verifier only, never overwrites or follows unsafe paths',async()=>{
  const {mkdtemp,mkdir,chmod,readFile,lstat,symlink,rm}=await import('node:fs/promises');
  const {tmpdir}=await import('node:os');const {join}=await import('node:path');
  const {spawnSync}=await import('node:child_process');const {fileURLToPath}=await import('node:url');
  const dir=await mkdtemp(join(tmpdir(),'repfolio-synthetic-writer-'));
  const enroll=fileURLToPath(new URL('../relay/enroll-writer.mjs',import.meta.url));
  const run=(home,origin='https://relay.invalid')=>spawnSync(process.execPath,[enroll,origin],{encoding:'utf8',env:{PATH:process.env.PATH,HOME:home}});
  try {
    const first=run(dir);assert.equal(first.status,0);assert.match(first.stdout.trim(),/^[0-9a-f]{64}$/);
    const parent=join(dir,'.config','repfolio-inbox'), file=join(parent,'writer.json');
    const profile=JSON.parse(await readFile(file,'utf8'));assert.equal(profile.origin,'https://relay.invalid');assert.match(profile.token,/^[0-9a-f]{64}$/);
    assert.equal(first.stdout.trim(),verifier(profile.token));assert.notEqual(first.stdout.trim(),profile.token);assert.equal(first.stderr,'');
    assert.equal((await lstat(parent)).mode&0o777,0o700);assert.equal((await lstat(file)).mode&0o777,0o600);
    const second=run(dir);assert.notEqual(second.status,0);assert.equal(second.stdout,'');assert.deepEqual(JSON.parse(await readFile(file,'utf8')),profile);
    const bad=run(dir,'https://relay.invalid/path');assert.notEqual(bad.status,0);
    const fakeHome=join(dir,'unsafe');await mkdir(fakeHome,{mode:0o700});await symlink(join(dir,'.config'),join(fakeHome,'.config'),'dir');
    assert.notEqual(run(fakeHome).status,0);
    const world=join(dir,'world');await mkdir(world,{mode:0o700});await mkdir(join(world,'.config'),{mode:0o700});await chmod(join(world,'.config'),0o777);assert.notEqual(run(world).status,0);
    // Profile reader shares directory-policy checks, even if the profile itself remained 0600.
    await chmod(parent,0o755);
    const script=fileURLToPath(new URL('../relay/writer-profile.mjs',import.meta.url));
    const read=spawnSync(process.execPath,['--input-type=module','-e',`import {readProfile} from ${JSON.stringify('file://'+script)}; await readProfile()`],{env:{PATH:process.env.PATH,HOME:dir},encoding:'utf8'});
    assert.notEqual(read.status,0);
  } finally {await rm(dir,{recursive:true,force:true});}
});

test('mixed pending items: v1 can neither preview nor consume a cable item, but ordinary items remain available',async()=>{
  const env=setup(), v1=candidate(), cable={...candidate(),version:2,kind:'cable'};
  delete cable.actions;
  const cap={'X-Repfolio-Candidate-Version':'2'}, opted={headers:cap}, path='/v1/items/'+cable.id;
  assert.equal((await call(env,'POST',undefined,cable)).status,400);
  assert.equal((await call(env,'POST',undefined,cable,opted)).status,201);
  assert.equal((await call(env,'POST',undefined,cable,opted)).status,200);
  assert.equal((await call(env,'POST',undefined,v1)).status,201);
  const ids=async(options)=>(await (await call(env,'GET',undefined,undefined,options)).json()).items.map(i=>i.id);
  assert.deepEqual(await ids(),[v1.id]); assert.deepEqual(new Set(await ids(opted)),new Set([v1.id,cable.id]));
  assert.equal((await call(env,'GET',path)).status,404);
  const detail=await call(env,'GET',path,undefined,opted),tag=detail.headers.get('ETag');
  assert.deepEqual(await detail.json(),cable);
  assert.equal((await call(env,'DELETE',path,undefined,{headers:{'If-Match':tag}})).status,404);
  assert.equal((await call(env,'DELETE',path,undefined,{headers:{...cap,'If-Match':'"'+ '0'.repeat(64) +'"'}})).status,412);
  assert.equal((await acknowledge(env,v1.id)).status,204);
  assert.deepEqual(await ids(),[]);assert.deepEqual(await ids(opted),[cable.id]);
  assert.equal((await call(env,'DELETE',path,undefined,{headers:{...cap,'If-Match':tag}})).status,204);
  assert.equal((await (await call(env,'POST',undefined,cable,opted)).json()).acknowledged,true);
});
