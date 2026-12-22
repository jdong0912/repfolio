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
  for(const r of calls){assert.deepEqual(Array.from(r.headers.keys()),r.method==='DELETE' ? ['authorization','if-match'] : ['authorization']);if(r.method==='DELETE')assert.equal(r.headers.get('If-Match'),tag);assert.equal(r.headers.get('authorization'),'Bearer '+key);assert.equal(r.body,null);assert.equal(r.redirect,'manual');}
  const remove=await gateway.fetch(make('pair','DELETE',h),env); assert.equal(remove.status,204);assert.match(remove.headers.get('Set-Cookie'),/Max-Age=0/);
  assert.equal(calls.length,3);
});
test('only a validated relay version yields a same-origin detail receipt',async()=>{
  const id=randomUUID(), cookie='__Secure-repfolio_inbox_receiver='+randomBytes(32).toString('hex');
  const good='"'+'a'.repeat(64)+'"';
  const client={...h,Cookie:cookie,'X-Repfolio-Receipt':'incoming-must-not-be-used'};
  for (const etag of [null,'W/'+good,'bad',good]) {
    const env={EQUIPMENT_INBOX:{fetch:async r=>{
      assert.equal(r.headers.has('X-Repfolio-Receipt'),false);
      return new Response('{}',{headers:{'X-Repfolio-Receipt':'upstream-must-not-be-used',...(etag?{ETag:etag}:{})}});
    }}};
    const detail=await gateway.fetch(make('v1/items/'+id,'GET',client),env);
    assert.equal(detail.status,etag===good?200:502);
    assert.equal(detail.headers.get('X-Repfolio-Receipt'),etag===good?good:null);
    if (etag===good) {assert.equal(detail.headers.get('ETag'),good);assert.match(detail.headers.get('Cache-Control'),/no-transform/);}
    const list=await gateway.fetch(make('v1/items','GET',client),env);
    assert.equal(list.headers.has('X-Repfolio-Receipt'),false);
  }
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
    make('pair','POST',{...h,Origin:'null',Authorization:'Bearer '+key}),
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

test('gateway distinguishes an EOF stream from payload without forwarding bytes',async()=>{
  const key=randomBytes(32).toString('hex'), headers={...h, Authorization:'Bearer '+key};
  const calls=[];
  const stub={EQUIPMENT_INBOX:{fetch(r){calls.push(r);return new Response('{}');}}};
  const req=(stream,extra={})=>new Request(app+prefix+'pair',{method:'POST',headers:{...headers,...extra},body:stream,duplex:'half'});
  for (const extra of [{},{'Content-Length':'0'}]) {
    const stream=new ReadableStream({start(c){c.close();}});
    assert.equal((await gateway.fetch(req(stream,extra),stub)).status,204);
  }
  let stalledCancelled=false;
  const inputs=[
    req(new Uint8Array([1]),{'Content-Length':'0'}),
    req(new Uint8Array(),{'Content-Length':'1'}),
    req(new Uint8Array(),{'Transfer-Encoding':'chunked'}),
    req(new ReadableStream({start(c){c.error(new Error('synthetic read failure'));}})),
    req(new ReadableStream({cancel(){stalledCancelled=true;} })),
  ];
  for (const input of inputs) {
    const res=await gateway.fetch(input,stub);
    assert.equal(res.status,400);assert.equal(res.headers.has('Set-Cookie'),false);
  }
  assert(stalledCancelled);assert.equal(calls.length,2);
  assert(calls.every(r=>r.body===null && r.method==='GET' && r.redirect==='manual'));
});
test('service redirects are never followed, exposed to the client, or accepted as a pairing',async()=>{
  const key=randomBytes(32).toString('hex');
  for(const status of [301,302,303,307,308]){
    let n=0;
    const env={EQUIPMENT_INBOX:{fetch(r){n++;assert.equal(r.redirect,'manual');
      assert.equal(r.url,app+'/v1/items');return Response.redirect('https://example.invalid/unused',status);}}};
    const res=await gateway.fetch(make('pair','POST',{...h,Authorization:'Bearer '+key}),env);
    assert.equal(n,1);assert.equal(res.status,502);
    assert.equal(res.headers.has('Location'),false);assert.equal(res.headers.has('Set-Cookie'),false);
  }
});
