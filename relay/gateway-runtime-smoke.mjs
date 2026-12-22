// Optional local functional test with real workerd HTTP ingress, two Workers,
// one service binding and disposable D1. No hosted services or owner data.
// Usage: node relay/gateway-runtime-smoke.mjs /absolute/path/to/miniflare/dist/src/index.js
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash,randomBytes} from 'node:crypto';
import {createRequire} from 'node:module';
import {request} from 'node:http';
import {resolve,dirname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

const miniflarePath=resolve(process.argv[2] || '');
if(!process.argv[2]) throw new Error('Supply the path to a temporary local Miniflare installation; no remote runtime is used');
const {Miniflare,convertV4MiniflareOptions}=await import(pathToFileURL(miniflarePath));
const {build}=createRequire(miniflarePath)('esbuild');
const root=dirname(dirname(fileURLToPath(import.meta.url)));
const APP='https://repfolio-7vc.pages.dev';
const BASE='/api/equipment-inbox/';
const COOKIE='__Secure-repfolio_inbox_receiver';
const readToken=randomBytes(32).toString('hex');
const writeVerifier=createHash('sha256').update(randomBytes(32)).digest('hex');
const wrongToken='0'.repeat(64);
assert.notEqual(readToken,wrongToken);

// The test-only adapter changes only the loopback URL to the exact production
// origin that the real gateway demands. Preserve the actual HTTP body stream
// (including a truthy zero-length stream), method, headers and search string.
// The diagnostic header proves the ingress representation; do not log credentials.
const front=await build({stdin:{contents:`
  import gateway from './edge/inbox-gateway.js';
  export default { async fetch(req,env) {
    const url=new URL(req.url);
    const mapped=new Request(${JSON.stringify(APP)}+url.pathname+url.search,{method:req.method,headers:req.headers,body:req.body});
    const input='body:'+Boolean(req.body)+';len:'+req.headers.get('content-length')+';transfer:'+req.headers.get('transfer-encoding');
    const answer=await gateway.fetch(mapped,env);
    const out=new Response(answer.body,answer);out.headers.set('x-synthetic-input',input);return out;
  } };
`,resolveDir:root,sourcefile:'gateway-runtime-smoke-adapter.js'},bundle:true,format:'esm',platform:'browser',write:false,logLevel:'silent'});
const relay=await build({entryPoints:[resolve(root,'relay/worker.js')],bundle:true,format:'esm',platform:'browser',write:false,logLevel:'silent'});
const options={workers:[
  {name:'gateway',modules:true,compatibilityDate:'2026-12-19',script:front.outputFiles[0].text,serviceBindings:{EQUIPMENT_INBOX:'relay'}},
  {name:'relay',modules:true,compatibilityDate:'2026-12-01',script:relay.outputFiles[0].text,
    bindings:{APP_ORIGIN:APP,RELAY_ORIGIN:'https://relay.invalid',READ_TOKEN:readToken,WRITE_VERIFIER:writeVerifier},
    d1Databases:{DB:'synthetic-gateway'},ratelimits:{RATE_LIMITER:{namespace_id:'556611',simple:{limit:30,period:60}}}}
]};
const runtime=new Miniflare(convertV4MiniflareOptions?convertV4MiniflareOptions(options):options);
try {
  const url=await runtime.ready;
  assert.equal(url.protocol,'http:');assert(['127.0.0.1','localhost','[::1]'].includes(url.hostname),'Runtime must listen on loopback');
  const db=await runtime.getD1Database('DB','relay');
  for(const sql of (await readFile(resolve(root,'relay/0001.sql'),'utf8')).split(';').map(s=>s.trim()).filter(Boolean)) await db.prepare(sql).run();
  const call=(method,path,headers={},body)=>new Promise((ok,reject)=>{
    const req=request(new URL(BASE+path,url),{method,headers:{'X-Repfolio-Inbox':'1',...headers}},res=>{
      const chunks=[];res.on('data',chunk=>chunks.push(chunk));res.on('error',reject);
      res.on('end',()=>ok({status:res.statusCode,headers:res.headers,body:Buffer.concat(chunks).toString('utf8')}));
    });req.setTimeout(5000,()=>req.destroy(new Error('Local gateway smoke timed out')));
    req.on('error',reject);req.end(body);
  });
  const auth={Authorization:'Bearer '+readToken};
  const report=[];
  function check(label,res,status) {
    assert.equal(res.status,status,label+' returned unexpected HTTP status');
    assert.match(res.headers['cache-control'],/^no-store, private(?:, no-transform)?$/);
    assert.equal(res.headers.location,undefined,'no redirects');
    report.push({case:label,status,input:res.headers['x-synthetic-input']});
    return res;
  }
  const zero=check('POST explicit Content-Length: 0',await call('POST','pair',{...auth,'Content-Length':'0'}),204);
  assert.match(zero.headers['x-synthetic-input'],/len:0(?:;|$)/);
  const setCookie=zero.headers['set-cookie'];assert(Array.isArray(setCookie)&&setCookie.length===1);
  // Compare without printing the actual cookie on assertion failure.
  assert(setCookie[0]===`${COOKIE}=${readToken}; Path=${BASE}; Max-Age=2592000; HttpOnly; Secure; SameSite=Strict`,'incorrect scoped pairing cookie');
  const cookie=setCookie[0].split(';')[0];
  check('POST ordinary empty',await call('POST','pair',auth),204);
  const one=check('POST explicit Content-Length: 1',await call('POST','pair',{...auth,'Content-Length':'1'},'x'),400);
  assert.match(one.headers['x-synthetic-input'],/len:1(?:;|$)/);assert.equal(one.headers['set-cookie'],undefined);
  const chunked=check('POST chunked empty',await call('POST','pair',{...auth,'Transfer-Encoding':'chunked'}),400);
  assert.match(chunked.headers['x-synthetic-input'],/transfer:chunked/);assert.equal(chunked.headers['set-cookie'],undefined);
  const chunkedData=check('POST chunked nonempty',await call('POST','pair',{...auth,'Transfer-Encoding':'chunked'},'x'),400);
  assert.match(chunkedData.headers['x-synthetic-input'],/transfer:chunked/);assert.equal(chunkedData.headers['set-cookie'],undefined);
  const list=check('GET with paired cookie through real service binding',await call('GET','v1/items',{Cookie:cookie}),200);
  assert.deepEqual(JSON.parse(list.body),{items:[]});
  // Preload a single synthetic row to exercise the authenticated detail round-trip
  // through BOTH Workers and D1 without requiring a deployed sender/receiver.
  const id='00000000-0000-4000-8000-000000000123', now=Date.now();
  const payload=JSON.stringify({version:1,id,name:'Synthetic detail',brand:'Test',model:'one',actions:[{name:'row',muscle:'back'}]});
  const hash=createHash('sha256').update(payload).digest('hex'), expected='"'+hash+'"';
  await db.prepare('INSERT INTO inbox (id,createdAt,expiresAt,name,brand,model,payload,hash) VALUES (?,?,?,?,?,?,?,?)')
    .bind(id,now,now+60000,'Synthetic detail','Test','one',payload,hash).run();
  const path='v1/items/'+id, paired={Cookie:cookie};
  const detail=check('detail receipt',await call('GET',path,paired),200);
  assert.equal(detail.body,payload);assert.equal(detail.headers['x-repfolio-receipt'],expected);
  assert.equal(detail.headers.etag,expected);assert.match(detail.headers['cache-control'],/no-transform/);
  check('weak receipt rejected',await call('DELETE',path,{...paired,'If-Match':'W/'+expected}),428);
  check('stale receipt rejected',await call('DELETE',path,{...paired,'If-Match':'"'+wrongToken+'"'}),412);
  check('candidate survives rejected receipts',await call('GET',path,paired),200);
  check('exact application receipt acknowledged',await call('DELETE',path,{...paired,'If-Match':detail.headers['x-repfolio-receipt']}),204);
  check('acknowledged candidate gone',await call('GET',path,paired),404);
  const bad=check('GET dummy cookie',await call('GET','v1/items',{Cookie:COOKIE+'='+wrongToken}),401);
  assert.equal(bad.headers['set-cookie'],undefined);
  const denied=check('GET no cookie',await call('GET','v1/items'),401);
  assert.equal(denied.headers['set-cookie'],undefined);
  const logout=check('DELETE signout explicit Content-Length:0',await call('DELETE','pair',{Cookie:cookie,'Content-Length':'0'}),204);
  assert(Array.isArray(logout.headers['set-cookie'])&&logout.headers['set-cookie'].length===1);
  assert(logout.headers['set-cookie'][0]===`${COOKIE}=; Path=${BASE}; Max-Age=0; HttpOnly; Secure; SameSite=Strict`,'incorrect scoped expiration cookie');
  check('DELETE signout ordinary empty',await call('DELETE','pair',{Cookie:cookie}),204);
  console.log(JSON.stringify({runtime:'Miniflare/workerd two Workers + real D1 and service binding',report}));
} finally {await runtime.dispose();}
