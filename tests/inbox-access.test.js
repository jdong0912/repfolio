import test from 'node:test';
import assert from 'node:assert/strict';
import {handle,TTL_MS} from '../relay/worker-core.js';
import gateway from '../edge/inbox-gateway.js';
import {makeEnv,writer,signer,candidate} from './inbox-access-fixture.mjs';

test('Access sender verifies signed, app-specific, current identity and never grants read or bearer privileges',async()=>{
  const env=makeEnv(), now=Date.now(), signed=await signer(env,now), item=candidate();
  const token=await signed.token(), originalFetch=globalThis.fetch;
  let keyRequests=0, rates=[], writes=0;
  const prepare=env.DB.prepare;
  env.DB.prepare=(...args)=>{writes++;return prepare(...args)};
  env.RATE_LIMITER.limit=async({key})=>{rates.push(key);return {success:true}};
  globalThis.fetch=async(url,opts)=>{
    assert.equal(url,env.ACCESS_ISSUER+'/cdn-cgi/access/certs');
    assert.equal(opts.redirect,'manual');keyRequests++;
    return Response.json({keys:[signed.jwk]});
  };
  const request=(method='POST',{path='/sender',url=env.SENDER_ORIGIN,assertion=token,
    bearer,origin=env.SENDER_ORIGIN,flag='1',data=item,headers={}}={})=>handle(new Request(url+path,{
      method,headers:{...(assertion?{'Cf-Access-Jwt-Assertion':assertion}:{}),
        ...(bearer?{Authorization:'Bearer '+bearer}:{}),...(origin?{Origin:origin}:{}),
        ...(flag?{'X-Repfolio-Sender':flag}:{}),'Content-Type':'application/json',...headers},
      body:method==='POST'?JSON.stringify(data):undefined}),env,now);
  try {
    const badClaims=[
      {email:'other@example.invalid'},{iss:'https://evil.invalid'},{aud:['f'.repeat(64)]},
      {type:'org'},{sub:''},{nbf:signed.claims.exp},{iat:signed.claims.exp},
      {exp:Math.floor(now/1000)},{exp:'9999999999'},{nbf:undefined},{email:undefined}
    ];
    for (const p of badClaims) assert.equal((await request('POST',{assertion:await signed.token(p)})).status,401);
    for (const h of [{alg:'none'},{alg:'HS256'},{typ:'notJWT'},{crit:['x']},{kid:'https://attacker.invalid/key'}]) {
      assert.equal((await request('POST',{assertion:await signed.token({},h)})).status,401);
    }
    assert.equal(keyRequests,0);
    const noSig=token.slice(0,token.lastIndexOf('.')+1)+'AAAA';
    assert.equal((await request('POST',{assertion:noSig})).status,401);
    assert.equal((await request('POST',{assertion:''})).status,401);
    assert.equal((await request('POST',{assertion:'',bearer:writer})).status,401);
    assert.equal((await request('POST',{assertion:await signed.token({},{kid:'unknown'})})).status,401);
    for (const opts of [{origin:''},{origin:env.APP_ORIGIN},{flag:''},{headers:{'Sec-Fetch-Site':'cross-site'}}]) {
      assert.equal((await request('POST',opts)).status,403);
    }
    assert.equal((await request('GET',{url:env.APP_ORIGIN})).status,403);
    assert.equal((await request('DELETE')).status,405);
    assert.equal((await request('OPTIONS')).status,405);
    assert.equal((await request('GET',{path:'/sender?data=bad'})).status,404);
    assert.equal((await request('GET',{path:'/sender/'})).status,404);
    assert.equal((await request('GET',{path:'/v1/items',origin:''})).status,403);
    assert.equal((await request('GET',{path:'/v1/items',url:env.APP_ORIGIN,origin:''})).status,401);
    assert.equal((await request('DELETE',{path:'/v1/items/'+item.id,url:env.APP_ORIGIN,origin:''})).status,401);
    assert.equal((await request('POST',{path:'/v1/items',origin:''})).status,401);
    assert.equal(writes,0);assert.deepEqual(rates,[]);
    const page=await request('GET',{origin:''});
    assert.equal(page.status,200);assert.equal(page.headers.get('Cache-Control'),'no-store');
    assert.match(page.headers.get('Content-Security-Policy'),/frame-ancestors 'none'/);
    assert.match(page.headers.get('Content-Security-Policy'),/connect-src 'self'/);
    assert.match(page.headers.get('Content-Security-Policy'),/script-src 'nonce-[^']+'/);
    assert.equal(page.headers.get('Access-Control-Allow-Origin'),null);
    const html=await page.text();
    assert.match(html,/<form id="sender" method="post"/);
    for (const secret of [token,env.ACCESS_EMAIL,env.READ_TOKEN,env.WRITE_VERIFIER,env.ACCESS_AUD]) assert(!html.includes(secret));
    assert.equal(writes,0);assert.deepEqual(rates,[]);
    const first=await request();
    assert.equal(first.status,201);assert.deepEqual(await first.json(),{id:item.id,expiresAt:now+TTL_MS,acknowledged:false});
    const retry=await request();assert.equal(retry.status,200);
    assert.deepEqual(await retry.json(),{id:item.id,expiresAt:now+TTL_MS,acknowledged:false});
    assert.equal((await request('POST',{data:{...item,name:'Mismatch'}})).status,409);
    assert.equal((await request('POST',{data:{...candidate(),url:'https://not-fetched.invalid'}})).status,400);
    assert.equal((await request('POST',{data:{...candidate(),image:{mime:'image/png',base64:'AAAA'}}})).status,400);
    const cable={...candidate(),version:2,kind:'cable'};delete cable.actions;
    assert.equal((await request('POST',{data:cable})).status,400);
    assert.equal((await request('POST',{data:cable,headers:{'X-Repfolio-Candidate-Version':'2'}})).status,201);
    assert(rates.every(k=>k==='writer'));
    assert.equal(keyRequests,1);
    // The existing receiver is unaffected. Cookie/JWT is not a receiver credential.
    const receive=()=>request('GET',{url:env.APP_ORIGIN,path:'/v1/items',origin:'',assertion:'',bearer:env.READ_TOKEN});
    assert.deepEqual((await (await receive()).json()).items.map(i=>i.id),[item.id]);
    const old=await request('POST',{path:'/v1/items',origin:'',assertion:'',bearer:writer,data:candidate()});
    assert.equal(old.status,201);
    env.DISABLE_LEGACY_WRITER='true';
    assert.equal((await request('POST',{path:'/v1/items',origin:'',assertion:'',bearer:writer,data:candidate()})).status,401);
    delete env.WRITE_VERIFIER;
    assert.equal((await receive()).status,200);
    assert.equal((await request('POST',{data:candidate()})).status,201);
    const originalApp=env.APP_ORIGIN;
    env.APP_ORIGIN='https://repfolio-7vc.pages.dev';
    const pairBase=env.APP_ORIGIN+'/api/equipment-inbox/';
    const viaGateway=(path,method,headers={})=>gateway.fetch(new Request(pairBase+path,{method,
      headers:{'X-Repfolio-Inbox':'1',...headers}}),{EQUIPMENT_INBOX:{fetch:req=>handle(req,env,now)}});
    const pair=await viaGateway('pair','POST',{Authorization:'Bearer '+env.READ_TOKEN});
    assert.equal(pair.status,204);
    const cookie=pair.headers.get('set-cookie').split(';')[0];
    const listing=await viaGateway('v1/items','GET',{Cookie:cookie});
    assert.equal(listing.status,200);assert((await listing.json()).items.some(r=>r.id===item.id));
    const detailPath='v1/items/'+item.id;
    const preview=await viaGateway(detailPath,'GET',{Cookie:cookie});assert.equal(preview.status,200);
    assert.deepEqual(await preview.json(),item);
    const receiptTag=preview.headers.get('x-repfolio-receipt');assert.match(receiptTag,/^"[a-f0-9]{64}"$/);
    assert.equal((await viaGateway(detailPath,'DELETE',{Cookie:cookie,'If-Match':receiptTag})).status,204);
    assert.equal((await viaGateway(detailPath,'GET',{Cookie:cookie})).status,404);
    assert.equal((await (await request('POST',{data:item})).json()).acknowledged,true);
    env.APP_ORIGIN=originalApp;
    // Misconfigured Access route fails closed; app pairing and reader remain unaffected.
    delete env.ACCESS_AUD;
    assert.equal((await request('POST',{data:candidate()})).status,404);
    assert.equal((await receive()).status,200);
  } finally {globalThis.fetch=originalFetch;env.DB.sqlite.close();}
});

test('Access key retrieval fails closed and never follows arbitrary key URLs',async()=>{
  const env=makeEnv(), now=Date.now(), signed=await signer(env,now), originalFetch=globalThis.fetch;
  const token=await signed.token();
  try {
    for (const fetcher of [()=>{throw Error('offline')},()=>Response.json({keys:[{...signed.jwk,n:'xxx'}]}),
      ()=>new Response('bad',{status:503}),()=>new Response('redirect',{status:302,headers:{Location:'https://never-fetch.invalid'}}),()=>new Response('x'.repeat(70*1024))]) {
      // Each issuer is independent; failed key import cannot pin valid identity.
      env.ACCESS_ISSUER='https://synthetic-'+crypto.randomUUID()+'.cloudflareaccess.com';
      const assertion=await signed.token({iss:env.ACCESS_ISSUER});
      globalThis.fetch=async(url,options)=>{
        assert.equal(url,env.ACCESS_ISSUER+'/cdn-cgi/access/certs');assert.equal(options.redirect,'manual');
        return fetcher();
      };
      assert.equal((await handle(new Request(env.SENDER_ORIGIN+'/sender',{headers:{'Cf-Access-Jwt-Assertion':assertion}}),env,now)).status,401);
    }
    assert.equal((await handle(new Request(env.SENDER_ORIGIN+'/sender',{headers:{'Cf-Access-Jwt-Assertion':token}}),env,now)).status,401);
    assert.equal(env.DB.sqlite.prepare('SELECT COUNT(*) AS n FROM inbox').get().n,0);
  } finally {globalThis.fetch=originalFetch;env.DB.sqlite.close();}
});
