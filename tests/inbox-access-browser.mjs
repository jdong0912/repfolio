// Local browser smoke of the real form and production relay handler, with
// synthetic native Access context or actual workerd Access simulation.
// No hosted calls, no secrets or HTTP assertion authentication.
import {chromium} from 'playwright';
import {createServer} from 'node:https';
import {once} from 'node:events';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {handle} from '../relay/worker-core.js';
import {makeEnv,candidate,png} from './inbox-access-fixture.mjs';

const dir=await mkdtemp(join(tmpdir(),'repfolio-access-browser-'));
const env=makeEnv(), now=Date.now(), originalFetch=globalThis.fetch;
delete env.ACCESS_ISSUER;
const native={access:{aud:env.ACCESS_AUD,getIdentity:async()=>({email:env.ACCESS_EMAIL})}};
const miniflarePath=process.argv[2]?resolve(process.argv[2]):null;
let browser,server,runtime,dispatch,outboundRequests=0;
if (!miniflarePath) globalThis.fetch=async()=>{outboundRequests++;throw Error('Unexpected external fetch');};
try {
  const key=join(dir,'key.pem'),cert=join(dir,'cert.pem');
  execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout',key,'-out',cert,'-days','1',
    '-subj','/CN=127.0.0.1','-addext','subjectAltName=IP:127.0.0.1'],{stdio:'ignore'});
  server=createServer({key:await readFile(key),cert:await readFile(cert)},async(req,res)=>{
    try {
      const chunks=[];for await(const chunk of req) chunks.push(chunk);
      const body=Buffer.concat(chunks),headers=new Headers();
      for(const [k,v] of Object.entries(req.headers)) if(v!==undefined) headers.set(k,String(v));
      // The test harness simulates native Access at the dispatch boundary;
      // no assertion or identity is injected into the browser request headers.
      const response=await dispatch(new Request(env.SENDER_ORIGIN+req.url,{method:req.method,headers,
        body:body.length?body:undefined}));
      res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
    } catch {res.writeHead(503);res.end();}
  });
  server.listen(0,'127.0.0.1');await once(server,'listening');
  env.SENDER_ORIGIN=env.RELAY_ORIGIN='https://127.0.0.1:'+server.address().port;
  // Cutover scenario; no local writer profile, no old bearer key or verifier.
  env.DISABLE_LEGACY_WRITER='true';delete env.WRITE_VERIFIER;
  if (miniflarePath) {
    const {Miniflare,convertV4MiniflareOptions}=await import(pathToFileURL(miniflarePath));
    const {DB,RATE_LIMITER,...bindings}=env;
    let script;
    if(process.env.WORKER_BUNDLE) script=await readFile(process.env.WORKER_BUNDLE,'utf8');
    else {
      const {build}=createRequire(miniflarePath)('esbuild');
      const entry=fileURLToPath(new URL('../relay/worker.js',import.meta.url));
      script=(await build({entryPoints:[entry],bundle:true,platform:'browser',format:'esm',write:false})).outputFiles[0].text;
    }
    const options={workers:[{name:'relay',modules:true,compatibilityDate:'2026-12-01',script,bindings,
      d1Databases:{DB:'synthetic-native-access'},ratelimits:{RATE_LIMITER:{namespace_id:'333117',simple:{limit:30,period:60}}},
      access:{aud:env.ACCESS_AUD,identity:{email:env.ACCESS_EMAIL}},
      outboundService:async()=>{outboundRequests++;return new Response('Unexpected external fetch',{status:503})}}]};
    runtime=new Miniflare(convertV4MiniflareOptions?convertV4MiniflareOptions(options):options);
    await runtime.ready;
    const db=await runtime.getD1Database('DB','relay');
    for(const sql of (await readFile(new URL('../relay/0001.sql',import.meta.url),'utf8')).split(';').map(s=>s.trim()).filter(Boolean))
      await db.prepare(sql).run();
    dispatch=request=>runtime.dispatchFetch(request.url,request);
  } else dispatch=request=>handle(request,env,now,native);
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
  const page=await browser.newPage({ignoreHTTPSErrors:true,viewport:{width:440,height:956}});
  const errors=[];page.on('pageerror',error=>errors.push(String(error)));
  const posts=[];page.on('response',response=>{if (response.request().method()==='POST') posts.push(response.status())});
  const url=env.SENDER_ORIGIN+'/sender';
  assert.equal((await page.goto(url)).status(),200);
  assert.equal(await page.getByRole('heading',{level:1}).textContent(),'Repfolio · 私人器械投送');
  await page.keyboard.press('Tab');assert.equal(await page.locator(':focus').getAttribute('id'),'metadata');
  await page.keyboard.press('Tab');assert.equal(await page.locator(':focus').getAttribute('id'),'image');
  await page.keyboard.press('Tab');assert.equal(await page.locator(':focus').getAttribute('id'),'submit');
  const payload=candidate(), {image,...metadata}=payload;
  const metaField=page.getByLabel('器械资料 JSON（必填）');
  await metaField.fill(JSON.stringify(metadata));
  await page.getByLabel('已规范化的 PNG（必填）').setInputFiles({name:'synthetic.png',mimeType:'image/png',buffer:png()});
  const button=page.getByRole('button',{name:'投送到器械收件箱'}), status=page.getByRole('status');
  await button.click();await status.getByText(/投送成功/).waitFor();
  assert.equal(posts[0],201);assert.match(await status.textContent(),new RegExp(metadata.id));
  await button.click();await page.waitForFunction(()=>!document.getElementById('submit').disabled);
  assert.equal(posts[1],200);assert.match(await status.textContent(),/投送成功/);
  const detailURL=env.APP_ORIGIN+'/v1/items/'+metadata.id, receiver={Authorization:'Bearer '+env.READ_TOKEN};
  const preview=await dispatch(new Request(detailURL,{headers:receiver}));assert.equal(preview.status,200);
  assert.deepEqual(await preview.json(),payload);const etag=preview.headers.get('etag');assert.match(etag,/^"[a-f0-9]{64}"$/);
  await metaField.fill(JSON.stringify({...metadata,name:'Modified'}));
  await button.click();await status.getByText(/相同 UUID/).waitFor();
  assert.equal(posts[2],409);assert.deepEqual(errors,[]);
  // Real receiver acknowledgement and exact browser receipt retry after ack.
  assert.equal((await dispatch(new Request(detailURL,{method:'DELETE',headers:{...receiver,'If-Match':etag}}))).status,204);
  await metaField.fill(JSON.stringify(metadata));await button.click();
  await status.getByText(/已确认导入/).waitFor();assert.equal(posts[3],200);
  // UI does not navigate away or disclose account identity or receiver credential.
  assert.equal(page.url(),url);const body=await page.locator('body').textContent();
  assert(!body.includes(env.ACCESS_EMAIL));assert(!body.includes(env.READ_TOKEN));assert.equal(outboundRequests,0);
  console.log((runtime?'Actual workerd native Access + D1':'Synthetic native Access + SQLite')+
    ' -> Chromium form -> 201 + 200 exact retry + 409 conflict + 204 receiver ack + 200 acknowledged: PASS');
} finally {
  globalThis.fetch=originalFetch;await browser?.close();await runtime?.dispose();
  if(server?.listening) {server.closeAllConnections();await new Promise(r=>server.close(r));}
  env.DB.sqlite.close();await rm(dir,{recursive:true,force:true});
}
