// Cloudflare Access application assertions only. No token-supplied key URLs,
// bearer token reuse, identity headers, account API tokens or sender secrets.
const issuerPattern = /^https:\/\/[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.cloudflareaccess\.com$/;
const audPattern = /^[a-f0-9]{64}$/;
const kidPattern = /^[a-zA-Z0-9_-]{1,128}$/;
const b64Pattern = /^[A-Za-z0-9_-]+$/;
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', {fatal:true});
const CACHE_MS = 60_000;
const MAX_CERTS = 64 * 1024;
// Public signing keys only, not credentials. A new key takes at most one
// minute to be discovered; no attacker-controlled URL or cache-key growth.
let cached;
const b64url = value => {
  if (!b64Pattern.test(value) || value.length % 4 === 1) throw new Error('Invalid assertion');
  const raw = atob(value.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(value.length/4)*4,'='));
  return Uint8Array.from(raw, ch => ch.charCodeAt(0));
};
const part = value => JSON.parse(decoder.decode(b64url(value)));
const emailPattern = /^[^\s@]+@[^\s@]+$/;
export function validAccessConfig(env) {
  return typeof env.ACCESS_ISSUER === 'string' && issuerPattern.test(env.ACCESS_ISSUER) &&
    typeof env.ACCESS_AUD === 'string' && audPattern.test(env.ACCESS_AUD) &&
    typeof env.ACCESS_EMAIL === 'string' && env.ACCESS_EMAIL.length <= 320 && emailPattern.test(env.ACCESS_EMAIL);
}
async function publicKeys(issuer, now, fetcher) {
  if (cached?.issuer === issuer && now >= cached.at && now-cached.at < CACHE_MS) return cached.keys;
  const response = await fetcher(issuer+'/cdn-cgi/access/certs',{
    // Existing Worker compatibility date predates redirect:error support.
    // manual never follows and the non-OK guard rejects all redirect statuses.
    redirect:'manual',headers:{Accept:'application/json'},signal:AbortSignal.timeout(5000)
  });
  if (!response.ok || !response.body) throw new Error('Key endpoint unavailable');
  const reader = response.body.getReader(), chunks=[];
  let size=0;
  try {
    while (true) {
      const {done,value}=await reader.read();
      if (done) break;
      size+=value.byteLength;
      if (size>MAX_CERTS) { await reader.cancel(); throw new Error('Invalid key response'); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes=new Uint8Array(size); let offset=0;
  for (const chunk of chunks) {bytes.set(chunk,offset);offset+=chunk.byteLength;}
  const {keys}=JSON.parse(decoder.decode(bytes));
  if (!Array.isArray(keys) || keys.length<1 || keys.length>8) throw new Error('Invalid key response');
  cached={issuer,at:now,keys};
  return keys;
}
export async function verifyAccess(request, env, now=Date.now(), fetcher=fetch) {
  if (!validAccessConfig(env)) return false;
  try {
    const token=request.headers.get('cf-access-jwt-assertion');
    if (!token || token.length>8192) return false;
    const parts=token.split('.');
    if (parts.length!==3) return false;
    const [header,payload,signature]=parts;
    const h=part(header), p=part(payload), s=b64url(signature), seconds=Math.floor(now/1000);
    if (h.alg!=='RS256' || h.typ!=='JWT' || typeof h.kid!=='string' || !kidPattern.test(h.kid) ||
        'crit' in h || 'b64' in h || p.iss!==env.ACCESS_ISSUER || p.type!=='app' ||
        !Array.isArray(p.aud) || !p.aud.includes(env.ACCESS_AUD) || !p.aud.every(v=>typeof v==='string') ||
        p.email!==env.ACCESS_EMAIL || typeof p.sub!=='string' || !p.sub ||
        !Number.isSafeInteger(p.exp) || p.exp<=seconds ||
        !Number.isSafeInteger(p.iat) || p.iat>seconds || p.exp<=p.iat ||
        !Number.isSafeInteger(p.nbf) || p.nbf>seconds) return false;
    // Header and claims above only preflight; they grant no access before
    // verification with the key at the pinned account's certificate endpoint.
    const keys=(await publicKeys(env.ACCESS_ISSUER,now,fetcher)).filter(k=>k?.kid===h.kid);
    if (keys.length!==1) return false;
    const jwk=keys[0];
    if (jwk.kty!=='RSA' || jwk.alg!=='RS256' || jwk.use!=='sig' ||
      typeof jwk.n!=='string' || typeof jwk.e!=='string' || jwk.n.length<342 || jwk.n.length>700 || jwk.e.length>16) return false;
    const key=await crypto.subtle.importKey('jwk',{kty:'RSA',n:jwk.n,e:jwk.e,alg:'RS256',ext:true},
      {name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
    if (key.algorithm.modulusLength<2048) return false;
    return await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,s,encoder.encode(header+'.'+payload));
  } catch { return false; }
}
