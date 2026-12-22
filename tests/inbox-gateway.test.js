import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import gateway from '../edge/inbox-gateway.js';
import {readFile} from 'node:fs/promises';
const app = 'https://repfolio-7vc.pages.dev', prefix='/api/equipment-inbox/';
const h={'X-Repfolio-Inbox':'1','Origin':app,'Sec-Fetch-Site':'same-origin'};
const make=(path, method, headers, body) => new Request(app+prefix+path,{method,headers,body});
test('inbox cookie is HttpOnly host-only path-scoped; original cookies, origins and headers never forwarded',async()=>{
  const key=randomBytes(32).toString('hex'), id=randomUUID(), calls=[], tag='"'+randomBytes(32).toString('hex')+'"';
  const binding={async fetch(r){calls.push(r); return new Response(r.method === 'GET' ? JSON.stringify({items:[]}) : null,{status:r.method==='GET'?200:204,headers:{'X-Untrusted':'omit','ETag':tag}});}};
  const env={EQUIPMENT_INBOX:binding};
  const pair=await gateway.fetch(make('pair','POST',{...h,Authorization:'Bearer '+key}),env);
  assert.equal(pair.status,204);
  const cookie=pair.headers.get('Set-Cookie'); assert(cookie.includes('HttpOnly') && cookie.includes('Secure') && cookie.includes('SameSite=Strict'));
  assert(cookie.includes('Path='+prefix) && !cookie.includes('Domain='));
  const cookies='user_session=unrelated; '+cookie.split(';')[0];
  const read=await gateway.fetch(make('v1/items','GET',{...h,Cookie:cookies,'X-Other':'private'}),env);
  assert.equal(read.status,200); assert.deepEqual(await read.json(),{items:[]}); assert.equal(read.headers.get('X-Untrusted'),null);
  assert.equal((await gateway.fetch(make('v1/items/'+id,'DELETE',{...h,Cookie:cookies,'If-Match':tag}),env)).status,204);
  assert.deepEqual(calls.map(r=>[r.url,r.method]),[[app+'/v1/items','GET'],[app+'/v1/items','GET'],[app+'/v1/items/'+id,'DELETE']]);
  for(const r of calls){assert.deepEqual(Array.from(r.headers.keys()),r.method==='DELETE' ? ['authorization','if-match'] : ['authorization']);if(r.method==='DELETE')assert.equal(r.headers.get('If-Match'),tag);assert.equal(r.headers.get('authorization'),'Bearer '+key);assert.equal(r.body,null);assert.equal(r.redirect,'error');}
  const remove=await gateway.fetch(make('pair','DELETE',h),env); assert.equal(remove.status,204);assert.match(remove.headers.get('Set-Cookie'),/Max-Age=0/);
  assert.equal(calls.length,3);
});
test('gateway fails closed on missing binding, bad/ambiguous authentication, cross-origin and irrelevant requests',async()=>{
  const key=randomBytes(32).toString('hex'), cookie='__Secure-repfolio_inbox_receiver='+key;
  const denied=[];
  const stub={EQUIPMENT_INBOX:{async fetch(){denied.push(1);return new Response(null,{status:401});}}};
  for(const req of [
    make('v1/items','GET',{}),make('v1/items','GET',h),make('v1/items','GET',{...h,Cookie:cookie+'; '+cookie}),
    make('v1/items','GET',{...h,Authorization:'Bearer '+key}),
    make('pair','POST',{...h,Authorization:'Bearer '+key},'never-upload'),
    make('v1/items','POST',{...h,Cookie:cookie}),make('v1/items','OPTIONS',h),
    make('v1/items','DELETE',{...h,Cookie:cookie}),make('v1/items?offset=0','GET',{...h,Cookie:cookie}),
    make('pair','POST',{...h,Origin:'https://unrelated.invalid',Authorization:'Bearer '+key}),
    make('v1/items','GET',{...h,'Sec-Fetch-Site':'cross-site',Cookie:cookie}),
    new Request('https://preview.invalid'+prefix+'pair',{method:'POST',headers:{...h,Authorization:'Bearer '+key}}),
  ]){
    const res=await gateway.fetch(req,stub);assert(res.status>=400);assert.match(res.headers.get('Cache-Control'),/no-store/);assert.equal(res.headers.get('Access-Control-Allow-Origin'),null);assert.equal(res.headers.get('Set-Cookie'),null);
  }
  assert.equal(denied.length,0);
  assert.equal((await gateway.fetch(make('pair','POST',{...h,Authorization:'Bearer '+key}),{})).status,503);
  const invalid=await gateway.fetch(make('pair','POST',{...h,Authorization:'Bearer '+key}),stub);
  assert.equal(invalid.status,401);assert.equal(invalid.headers.has('Set-Cookie'),false);
  assert.equal(denied.length,1);
});
test('release artifact routes only scoped inbox paths; no SW precache or CSP changes for relay',async()=>{
  assert.deepEqual(JSON.parse(await readFile('dist/_routes.json','utf8')), {version:1,include:['/api/equipment-inbox/*'],exclude:[]});
  assert.equal(await readFile('dist/_worker.js','utf8'),await readFile('edge/inbox-gateway.js','utf8'));
  const sw=await readFile('dist/sw.js','utf8');assert(!sw.includes('/api/equipment-inbox')&&!sw.includes('_worker.js')&&!sw.includes('_routes.json'));
  const headers=await readFile('dist/_headers','utf8');assert.match(headers,/connect-src 'self';/);
});
