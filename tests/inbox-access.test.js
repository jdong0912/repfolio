import test from 'node:test';
import assert from 'node:assert/strict';
import {handle,TTL_MS} from '../relay/worker-core.js';
import gateway from '../edge/inbox-gateway.js';
import {makeEnv,writer,signer,candidate} from './inbox-access-fixture.mjs';

test('Access sender requires trusted native app audience and exact human identity, never grants read or bearer privileges',async()=>{
  const env=makeEnv(), now=Date.now(), signed=await signer(env,now), item=candidate();
  const token=await signed.token(), originalFetch=globalThis.fetch;
  const context={access:{aud:env.ACCESS_AUD,getIdentity:async()=>({email:env.ACCESS_EMAIL})}};
  let networkRequests=0, rates=[], writes=0;
  const prepare=env.DB.prepare;
  env.DB.prepare=(...args)=>{writes++;return prepare(...args)};
  env.RATE_LIMITER.limit=async({key})=>{rates.push(key);return {success:true}};
  globalThis.fetch=async()=>{networkRequests++;throw Error('Unexpected external request');};
  const request=(method='POST',{path='/sender',url=env.SENDER_ORIGIN,assertion=token,
    bearer,origin=env.SENDER_ORIGIN,flag='1',data=item,headers={},ctx=context}={})=>handle(new Request(url+path,{
      method,headers:{...(assertion?{'Cf-Access-Jwt-Assertion':assertion}:{}),
        ...(bearer?{Authorization:'Bearer '+bearer}:{}),...(origin?{Origin:origin}:{}),
        ...(flag?{'X-Repfolio-Sender':flag}:{}),'Content-Type':'application/json',...headers},
      body:method==='POST'?JSON.stringify(data):undefined}),env,now,ctx);
  try {
    const invalidContexts=[
      null,{}, {access:null}, {access:{aud:'f'.repeat(64),getIdentity:async()=>({email:env.ACCESS_EMAIL})}},
      {access:{aud:[env.ACCESS_AUD],getIdentity:async()=>({email:env.ACCESS_EMAIL})}},
      {access:{aud:env.ACCESS_AUD,getIdentity:async()=>null}},
      {access:{aud:env.ACCESS_AUD,getIdentity:async()=>({email:'other@example.invalid'})}},
      {access:{aud:env.ACCESS_AUD,getIdentity:async()=>({email:env.ACCESS_EMAIL,service_token_status:true})}},
      {access:{aud:env.ACCESS_AUD,getIdentity:async()=>({email:env.ACCESS_EMAIL,service_token_id:'synthetic-service'})}},
      {access:{aud:env.ACCESS_AUD,getIdentity:async()=>{throw Error('Unavailable identity')}}},
      {access:{aud:env.ACCESS_AUD}}
    ];
    // Even a valid synthetic old-style signed assertion or matching caller
    // header is not an alternative to Cloudflare's authenticated context.
    for (const ctx of invalidContexts) for (const method of ['GET','POST']) {
      assert.equal((await request(method,{ctx,headers:{'Cf-Access-Authenticated-User-Email':env.ACCESS_EMAIL}})).status,401);
    }
    assert.equal((await request('POST',{ctx:null,assertion:'',bearer:writer})).status,401);
    assert.equal(networkRequests,0);
    for (const opts of [{origin:''},{origin:env.APP_ORIGIN},{flag:''},{headers:{'Sec-Fetch-Site':'cross-site'}}]) {
      assert.equal((await request('POST',opts)).status,403);
    }
    assert.equal((await request('GET',{url:env.APP_ORIGIN})).status,403);
    assert.equal((await request('DELETE')).status,405);
    assert.equal((await request('OPTIONS')).status,405);
    assert.equal((await request('GET',{path:'/sender?data=bad'})).status,404);
    assert.equal((await request('GET',{path:'/sender?access-diagnose=1'})).status,404);
    assert.equal((await request('GET',{path:'/sender/'})).status,404);
    assert.equal((await request('GET',{path:'/v1/items',origin:''})).status,403);
    assert.equal((await request('GET',{path:'/v1/items',url:env.APP_ORIGIN,origin:''})).status,401);
    assert.equal((await request('DELETE',{path:'/v1/items/'+item.id,url:env.APP_ORIGIN,origin:''})).status,401);
    assert.equal((await request('POST',{path:'/v1/items',origin:''})).status,401);
    assert.equal(writes,0);assert.deepEqual(rates,[]);
    const page=await request('GET',{origin:'',assertion:''});
    assert.equal(page.status,200);assert.equal(page.headers.get('Cache-Control'),'no-store');
    assert.match(page.headers.get('Content-Security-Policy'),/frame-ancestors 'none'/);
    assert.match(page.headers.get('Content-Security-Policy'),/connect-src 'self'/);
    assert.match(page.headers.get('Content-Security-Policy'),/script-src 'nonce-[^']+'/);
    assert.equal(page.headers.get('Access-Control-Allow-Origin'),null);
    const html=await page.text();
    assert.match(html,/<form id="sender" method="post"/);
    for (const secret of [token,env.ACCESS_EMAIL,env.READ_TOKEN,env.WRITE_VERIFIER,env.ACCESS_AUD]) assert(!html.includes(secret));
    assert.equal(writes,0);assert.deepEqual(rates,[]);
    const first=await request('POST',{assertion:''});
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
    assert.equal(networkRequests,0);
    // The existing receiver is unaffected. Access context or JWT is not a receiver credential.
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

test('native context fails closed without reading request claims or accepting absent configuration',async()=>{
  const env=makeEnv(), now=Date.now(), signed=await signer(env,now);
  const token=await signed.token(), headers={'Cf-Access-Jwt-Assertion':token,'Cf-Access-Authenticated-User-Email':env.ACCESS_EMAIL};
  let identityCalls=0;
  const call=ctx=>handle(new Request(env.SENDER_ORIGIN+'/sender',{headers}),env,now,ctx);
  try {
    const mismatched={access:{aud:'f'.repeat(64),getIdentity:async()=>{identityCalls++;return {email:env.ACCESS_EMAIL}}}};
    assert.equal((await call(mismatched)).status,401);
    assert.equal(identityCalls,0);
    const valid={access:{aud:env.ACCESS_AUD,getIdentity:async()=>({email:env.ACCESS_EMAIL,service_token_status:false})}};
    // The issuer is now validated by Access itself, never a caller-supplied URL.
    delete env.ACCESS_ISSUER;
    assert.equal((await call(valid)).status,200);
    assert.equal((await call(undefined)).status,401);
    delete env.ACCESS_EMAIL;
    assert.equal((await call(valid)).status,404);
    assert.equal(env.DB.sqlite.prepare('SELECT COUNT(*) AS n FROM inbox').get().n,0);
  } finally {env.DB.sqlite.close();}
});
