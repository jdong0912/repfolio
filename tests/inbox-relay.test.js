import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {deflateSync, crc32} from 'node:zlib';
import {randomUUID} from 'node:crypto';
import worker,{handle,TTL_MS,MAX_PENDING,MAX_TOTAL} from '../relay/worker.js';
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
const setup = () => ({APP_ORIGIN:'https://example.invalid', RELAY_ORIGIN:'https://relay.invalid', WRITE_TOKEN:'a'.repeat(64), READ_TOKEN:'b'.repeat(64), DB:dbAdapter(),RATE_LIMITER:{limit:async()=>({success:true})}});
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
  const auth=options.token??(method==='POST'?env.WRITE_TOKEN:env.READ_TOKEN);
  return new Request(url,{method,headers:{authorization:`Bearer ${auth}`,'content-type':'application/json',...options.headers},body:data===undefined?undefined:JSON.stringify(data)});
};
const call=(env,method,path,data,options,time=now)=>handle(req(env,method,path,data,options),env,time);

test('relay writer/read capabilities, host restrictions, no anonymous storage access',async()=>{
  const env=setup(), item=candidate();
  for (const [method,path,data,options,status] of [
    ['POST','/v1/items',item,{token:env.READ_TOKEN},401],['POST','/v1/items',item,{token:'wrong'},401],
    ['POST','/v1/items',item,{headers:{origin:env.APP_ORIGIN}},403],['POST','/v1/items',item,{originUrl:env.APP_ORIGIN},403],
    ['GET','/v1/items',undefined,{token:env.WRITE_TOKEN},401],['DELETE',`/v1/items/${item.id}`,undefined,{token:env.WRITE_TOKEN},401],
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
  env.WRITE_TOKEN=env.READ_TOKEN; assert.equal((await call(env,'GET')).status,503); // fail closed on misconfiguration
});
test('expiry, idempotent exact retry, conflicting ID, acknowledgement and hard quota',async()=>{
  const env=setup(), item=candidate(), path=`/v1/items/${item.id}`;
  assert.equal((await call(env,'POST',undefined,item)).status,201);
  assert.equal((await call(env,'POST',undefined,item,{},now+1)).status,200);
  assert.equal((await call(env,'POST',undefined,{...item,name:'Conflicting'})).status,409);
  assert.equal((await call(env,'DELETE',path)).status,204); assert.equal((await call(env,'DELETE',path)).status,204);
  const receipt=await (await call(env,'POST',undefined,item)).json(); assert.equal(receipt.acknowledged,true);
  assert.deepEqual((await (await call(env,'GET')).json()).items,[]); assert.equal((await call(env,'GET',path)).status,404);
  const tombstone=env.DB.sqlite.prepare('SELECT * FROM inbox WHERE id=?').get(item.id);
  assert.equal(tombstone.payload,null); assert.equal(tombstone.name,''); assert.equal(tombstone.brand,''); assert.equal(tombstone.model,'');
  // Bounded hard active quota; concurrent attempts exercise the atomic SQL batch.
  const posts=await Promise.all(Array.from({length:MAX_PENDING+2},()=>call(env,'POST',undefined,candidate())));
  assert.equal(posts.filter(r=>r.status===201).length,MAX_PENDING); assert.equal(posts.filter(r=>r.status===429).length,2);
  const {items}=await (await call(env,'GET')).json(); assert.equal(items.length,MAX_PENDING);
  // Acknowledged tombstones also capped across the TTL window.
  for(const row of items) await call(env,'DELETE',`/v1/items/${row.id}`);
  for(let i=MAX_PENDING+1;i<MAX_TOTAL;i++) {const next=candidate(); assert.equal((await call(env,'POST',undefined,next)).status,201); await call(env,'DELETE',`/v1/items/${next.id}`);}
  assert.equal((await call(env,'POST',undefined,candidate())).status,429);
  assert.equal((await call(env,'POST',undefined,candidate(),{},now+TTL_MS)).status,201);
  assert.equal(env.DB.sqlite.prepare('SELECT COUNT(*) AS n FROM inbox').get().n,1);
  await worker.scheduled(null,env); assert.equal(env.DB.sqlite.prepare('SELECT COUNT(*) AS n FROM inbox').get().n,0);
});
test('strict schema, bounded body/media, no DB writes on rejection or rate limit',async()=>{
  const env=setup(), base=candidate();
  assert.equal((await call(env,'POST',undefined,base,{headers:{'content-length':String(600*1024)}})).status,413);
  const tooLarge=new Request(`${env.RELAY_ORIGIN}/v1/items`,{method:'POST',headers:{authorization:`Bearer ${env.WRITE_TOKEN}`,'content-type':'application/json'},body:'x'.repeat(550*1024)});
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
