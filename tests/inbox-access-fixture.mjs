// Synthetic credentials and SQLite only. Never imports a sender profile.
import {randomUUID,createHash} from 'node:crypto';
import {deflateSync,crc32} from 'node:zlib';
import {dbAdapter} from '../relay/local-smoke.mjs';

export const writer='a'.repeat(64);
export const makeEnv=()=>({
  APP_ORIGIN:'https://example.invalid',RELAY_ORIGIN:'https://relay.invalid',SENDER_ORIGIN:'https://relay.invalid',
  READ_TOKEN:'b'.repeat(64),WRITE_VERIFIER:createHash('sha256').update(writer).digest('hex'),
  ACCESS_ISSUER:'https://synthetic-'+randomUUID()+'.cloudflareaccess.com',ACCESS_AUD:'e'.repeat(64),
  ACCESS_EMAIL:'synthetic@example.invalid',DB:dbAdapter(),RATE_LIMITER:{limit:async()=>({success:true})}
});
function chunk(type,body) {
  const data=Buffer.concat([Buffer.from(type),body]),h=Buffer.alloc(4),c=Buffer.alloc(4);
  h.writeUInt32BE(body.length);c.writeUInt32BE(crc32(data));return Buffer.concat([h,data,c]);
}
export function png(extra=[]) {
  const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(1);ihdr.writeUInt32BE(1,4);ihdr[8]=8;ihdr[9]=2;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),...extra,
    chunk('IDAT',deflateSync(Buffer.from([0,10,20,30]))),chunk('IEND',Buffer.alloc(0))]);
}
export const candidate=()=>({version:1,id:randomUUID(),brand:'Synthetic',name:'Sample',model:'TEST',
  actions:[{name:'Sample',muscle:'back'}],image:{mime:'image/png',base64:png().toString('base64')}});
export async function signer(env, now=Date.now()) {
  const key=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,
    publicExponent:Uint8Array.of(1,0,1),hash:'SHA-256'},true,['sign','verify']);
  const jwk={...await crypto.subtle.exportKey('jwk',key.publicKey),kid:'synthetic-test',alg:'RS256',use:'sig'};
  const seconds=Math.floor(now/1000);
  const claims={iss:env.ACCESS_ISSUER,aud:[env.ACCESS_AUD],email:env.ACCESS_EMAIL,type:'app',
    sub:'synthetic-user',iat:seconds-1,nbf:seconds-1,exp:seconds+600};
  const encode=obj=>Buffer.from(JSON.stringify(obj)).toString('base64url');
  return {jwk,claims,async token(payload={},header={}) {
    const text=encode({alg:'RS256',typ:'JWT',kid:jwk.kid,...header})+'.'+encode({...claims,...payload});
    return text+'.'+Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key.privateKey,Buffer.from(text))).toString('base64url');
  }};
}
