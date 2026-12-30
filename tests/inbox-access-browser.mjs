// Local browser smoke of the real form and production relay handler, with
// synthetic Access edge injection and signing keys. No hosted calls, no secrets.
import {chromium} from 'playwright';
import {createServer} from 'node:https';
import {once} from 'node:events';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {handle} from '../relay/worker-core.js';
import {makeEnv,signer,candidate,png} from './inbox-access-fixture.mjs';

const dir=await mkdtemp(join(tmpdir(),'repfolio-access-browser-'));
const env=makeEnv(), now=Date.now(), signed=await signer(env,now);
const token=await signed.token(), originalFetch=globalThis.fetch;
globalThis.fetch=async(url,options)=>{
  assert.equal(url,env.ACCESS_ISSUER+'/cdn-cgi/access/certs');
  assert.equal(options.redirect,'manual');return Response.json({keys:[signed.jwk]});
};
let browser,server;
try {
  const key=join(dir,'key.pem'),cert=join(dir,'cert.pem');
  execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout',key,'-out',cert,'-days','1',
    '-subj','/CN=127.0.0.1','-addext','subjectAltName=IP:127.0.0.1'],{stdio:'ignore'});
  server=createServer({key:await readFile(key),cert:await readFile(cert)},async(req,res)=>{
    try {
      const chunks=[];for await(const chunk of req) chunks.push(chunk);
      const body=Buffer.concat(chunks),headers=new Headers();
      for(const [k,v] of Object.entries(req.headers)) if(v!==undefined) headers.set(k,String(v));
      // Simulate Access authenticating only this test browser. Real Cloudflare
      // login and edge routing are separate mandatory deployment checks.
      headers.set('Cf-Access-Jwt-Assertion',token);
      const response=await handle(new Request(env.SENDER_ORIGIN+req.url,{method:req.method,headers,
        body:body.length?body:undefined}),env,now);
      res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
    } catch {res.writeHead(503);res.end();}
  });
  server.listen(0,'127.0.0.1');await once(server,'listening');
  env.SENDER_ORIGIN=env.RELAY_ORIGIN='https://127.0.0.1:'+server.address().port;
  // Cutover scenario; no local writer profile, no old bearer key or verifier.
  env.DISABLE_LEGACY_WRITER='true';delete env.WRITE_VERIFIER;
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
  const row=env.DB.sqlite.prepare('SELECT payload FROM inbox WHERE id = ?').get(metadata.id);
  assert.deepEqual(JSON.parse(row.payload),payload);
  await metaField.fill(JSON.stringify({...metadata,name:'Modified'}));
  await button.click();await status.getByText(/相同 UUID/).waitFor();
  assert.equal(posts[2],409);assert.deepEqual(errors,[]);
  // UI does not navigate away or expose credentials. Write-only receipt.
  assert.equal(page.url(),url);assert(!await page.locator('body').textContent().then(s=>s.includes(token)));
  console.log('Synthetic Access -> Chromium form -> 201 + 200 exact retry + 409 conflict: PASS');
} finally {
  globalThis.fetch=originalFetch;await browser?.close();
  if(server?.listening) {server.closeAllConnections();await new Promise(r=>server.close(r));}
  env.DB.sqlite.close();await rm(dir,{recursive:true,force:true});
}
