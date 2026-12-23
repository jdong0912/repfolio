// Manual synthetic-only smoke test; no external network or hosted account.
// Requires Node >=22, Python/Pillow, openssl; optionally pass Miniflare's module path
// for a real workerd + D1 runtime (installed outside the app's locked dependencies).
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn,execFileSync} from 'node:child_process';
import {randomBytes,randomUUID} from 'node:crypto';
import {createServer} from 'node:https';
import {fileURLToPath} from 'node:url';
import {once} from 'node:events';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {handle} from './worker-core.js';
import gateway from '../edge/inbox-gateway.js';

const here=fileURLToPath(new URL('.',import.meta.url));
const schema=readFileSync(join(here,'0001.sql'),'utf8');
export function dbAdapter() {
  const sqlite=new DatabaseSync(':memory:'); sqlite.exec(schema);
  function statement(sql,params=[]) {
    const st=sqlite.prepare(sql);
    return {bind:(...p)=>statement(sql,p),all:()=>({results:st.all(...params)}),first:()=>st.get(...params),run:()=>({meta:st.run(...params)}),
      execute:()=>sql.startsWith('SELECT')?{results:st.all(...params)}:{meta:st.run(...params)}};
  }
  return {sqlite,prepare:statement,batch:async(statements)=>{
    sqlite.exec('BEGIN');try{const result=statements.map(s=>s.execute());sqlite.exec('COMMIT');return result;}catch(error){sqlite.exec('ROLLBACK');throw error;}
  }};
}
export async function createHarness(miniflarePath) {
  const dir=await mkdtemp(join(tmpdir(),'repfolio-synthetic-inbox-'));
  const keyPath=join(dir,'key.pem'), certPath=join(dir,'cert.pem');
  execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout',keyPath,'-out',certPath,'-days','1','-subj','/CN=127.0.0.1','-addext','subjectAltName=IP:127.0.0.1'],{stdio:'ignore'});
  const env={APP_ORIGIN:'https://repfolio-7vc.pages.dev',READ_TOKEN:randomBytes(32).toString('hex')};
  let dispatch, closeRuntime=()=>{}, server, runtime;
  const timings=[];
  try {
    server=createServer({key:await readFile(keyPath),cert:await readFile(certPath)},async(req,res)=>{
      try {
        const chunks=[]; for await(const c of req) chunks.push(c);
        const body=Buffer.concat(chunks); const headers=new Headers(); for(const [k,v] of Object.entries(req.headers)) if(v!==undefined) headers.set(k,String(v));
        const start=performance.now();
        const response=await dispatch(new Request(env.RELAY_ORIGIN+req.url,{method:req.method,headers,body:body.length?body:undefined}));
        timings.push(Math.round((performance.now()-start)*100)/100);
        res.writeHead(response.status,Object.fromEntries(response.headers)); res.end(Buffer.from(await response.arrayBuffer()));
      } catch {res.writeHead(503);res.end();}
    });
    server.listen(0,'127.0.0.1');await once(server,'listening');
    env.RELAY_ORIGIN=`https://127.0.0.1:${server.address().port}`;
    env.WRITE_VERIFIER=execFileSync(process.execPath,[join(here,'enroll-writer.mjs'),env.RELAY_ORIGIN],{encoding:'utf8',env:{PATH:process.env.PATH,HOME:dir}}).trim();
    assert.match(env.WRITE_VERIFIER,/^[0-9a-f]{64}$/);
    if (miniflarePath) {
      const {Miniflare,convertV4MiniflareOptions}=await import(miniflarePath);
      // Bundled source resolves the app's shared validator; this is not a hosted build.
      const {build}=createRequire(miniflarePath)('esbuild');
      const built=await build({entryPoints:[join(here,'worker.js')],bundle:true,write:false,format:'esm',platform:'browser'});
      const options={workers:[{name:"relay",script:built.outputFiles[0].text,modules:true,compatibilityDate:'2025-12-01',bindings:env,d1Databases:{DB:'synthetic-inbox'},ratelimits:{RATE_LIMITER:{namespace_id:'1111',simple:{limit:30,period:60}}}}]};
      runtime=new Miniflare(convertV4MiniflareOptions ? convertV4MiniflareOptions(options) : options);
      const db=await runtime.getD1Database('DB','relay');for(const sql of schema.split(';').map(s=>s.trim()).filter(Boolean)) await db.prepare(sql).run();
      dispatch=(request)=>runtime.dispatchFetch(request.url,request);
      closeRuntime=()=>runtime.dispose();
    } else {
      env.DB=dbAdapter();env.RATE_LIMITER={limit:async()=>({success:true})};dispatch=(request)=>handle(request,env);
    }
    const send=async(meta,image)=>{
      const metaPath=join(dir,'metadata.json');await writeFile(metaPath,JSON.stringify(meta),{mode:0o600});
      const child=spawn(process.execPath,[join(here,'publish.mjs'),metaPath,image],{env:{PATH:process.env.PATH,HOME:dir,NODE_EXTRA_CA_CERTS:certPath},stdio:['ignore','pipe','pipe']});
      let out=''; child.stdout.on('data',chunk=>out+=chunk);child.stderr.resume();
      const [code]=await once(child,'exit');assert.equal(code,0,'Synthetic sender CLI failed');return JSON.parse(out);
    };
    const viaGateway=(request)=>gateway.fetch(request,{EQUIPMENT_INBOX:{fetch:dispatch}});
    const close=async()=>{server.closeAllConnections();await new Promise(r=>server.close(r));await closeRuntime();await rm(dir,{recursive:true,force:true});};
    return {receiveToken:env.READ_TOKEN,dispatch,send,viaGateway,close,timings};
  } catch(error) {if(server?.listening) await new Promise(r=>server.close(r));await runtime?.dispose();await rm(dir,{recursive:true,force:true});throw error;}
}
async function main() {
  const harness=await createHarness(process.argv[2]);
  try {
    const meta={version:1,id:randomUUID(),brand:'Synthetic',name:'Smoke Test',model:'SM-1',actions:[{name:'Synthetic',muscle:'back'}]};
    const image=fileURLToPath(new URL('../dist/icon-192.png',import.meta.url));
    const receipt=await harness.send(meta,image);assert.equal(receipt.id,meta.id);
    const base='https://repfolio-7vc.pages.dev/api/equipment-inbox/';
    const pair=await harness.viaGateway(new Request(base+'pair',{method:'POST',headers:{Authorization:'Bearer '+harness.receiveToken,'X-Repfolio-Inbox':'1'}}));assert.equal(pair.status,204);
    const cookie=pair.headers.get('set-cookie').split(';')[0];
    const receive=(path,method='GET',etag,optIn=false)=>harness.viaGateway(new Request(base+'v1/items'+path,{method,headers:{Cookie:cookie,'X-Repfolio-Inbox':'1',...(optIn?{'X-Repfolio-Candidate-Version':'2'}:{}),...(etag?{'If-Match':etag}:{})}}));
    assert.equal((await (await receive('')).json()).items[0].id,meta.id);
    const preview=await receive('/'+meta.id);const etag=preview.headers.get('etag');assert.match(etag,/^"[0-9a-f]{64}"$/);const detail=await preview.json();assert.equal(detail.image.mime,'image/png');assert.equal(detail.model,meta.model);
    assert.equal((await receive('/'+meta.id,'DELETE',etag)).status,204);assert.deepEqual((await(await receive('')).json()).items,[]);
    assert.equal((await harness.send(meta,image)).acknowledged,true);
    const cable={version:2,kind:'cable',id:randomUUID(),brand:'Synthetic',name:'Cable fixture',model:'SM-C'};
    assert.equal((await harness.send(cable,image)).id,cable.id);
    assert.deepEqual((await (await receive('')).json()).items,[]);
    assert.equal((await (await receive('','GET',null,true)).json()).items[0].id,cable.id);
    assert.equal((await receive('/'+cable.id)).status,404);
    const previewCable=await receive('/'+cable.id,'GET',null,true), cableTag=previewCable.headers.get('x-repfolio-receipt');
    assert.equal((await previewCable.json()).kind,'cable');assert.match(cableTag,/^"[0-9a-f]{64}"$/);
    assert.equal((await receive('/'+cable.id,'DELETE',cableTag)).status,404);
    assert.equal((await receive('/'+cable.id,'DELETE',cableTag,true)).status,204);
    assert.equal((await harness.send(cable,image)).acknowledged,true);
    console.log('Synthetic CLI -> local HTTPS -> relay -> gateway -> ack + replay: PASS');
  } finally {await harness.close();}
}
if(process.argv[1] && fileURLToPath(import.meta.url)===process.argv[1]) await main();
