import {validateCandidate} from '../app/inbox-candidate.js';
import {validatePng} from './png.js';
import {validAccessConfig,verifyAccess} from './access-auth.js';
import {senderPage} from './sender-page.js';

export const TTL_MS = 3 * 86400_000;
export const MAX_PENDING = 8;
export const MAX_TOTAL = 256;
const MAX_BODY = 540 * 1024;
const tokenPattern = /^[a-f0-9]{64}$/;
const idPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const encoder = new TextEncoder();
const digest = async (text) => new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(text)));
function equalDigests(left, right) {
  if (typeof crypto.subtle.timingSafeEqual === 'function') return crypto.subtle.timingSafeEqual(left, right);
  let diff = 0;
  for (let i = 0; i < left.length; i++) diff |= left[i] ^ right[i];
  return diff === 0;
}
const verifierBytes = (value) => Uint8Array.from(value.match(/.{2}/g), b => Number.parseInt(b,16));
async function matchesVerifier(token, verifier) { return equalDigests(await digest(token), verifierBytes(verifier)); }
async function matches(a,b) { const [left,right] = await Promise.all([digest(a),digest(b)]); return equalDigests(left,right); }
function decodeBase64(encoded) { const binary=atob(encoded), bytes=new Uint8Array(binary.length); for(let i=0;i<binary.length;i++) bytes[i]=binary.charCodeAt(i); return bytes; }
const hex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
const validOrigin = (value) => {
  try { const url = new URL(value); return url.origin === value && url.protocol === 'https:'; }
  catch { return false; }
};
class HttpError extends Error { constructor(status, code) { super(code); this.status = status; this.code = code; } }
function require(condition, status, code) { if (!condition) throw new HttpError(status, code); }
async function cappedBody(request) {
  const size = request.headers.get('content-length');
  require(!size || (/^\d+$/.test(size) && Number(size) <= MAX_BODY), 413, 'too_large');
  require(request.body, 400, 'invalid_candidate');
  const reader = request.body.getReader();
  const chunks = []; let length = 0;
  try {
    while (true) {
      const {value, done} = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > MAX_BODY) { await reader.cancel(); throw new HttpError(413, 'too_large'); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(length); let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  try { return JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(bytes)); }
  catch { throw new HttpError(400, 'invalid_candidate'); }
}
async function parse(request, supportsCable) {
  require(request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() === 'application/json', 415, 'unsupported_type');
  try {
    const candidate = validateCandidate(await cappedBody(request));
    require(idPattern.test(candidate.id) && candidate.image.mime === 'image/png', 400, 'invalid_candidate');
    const decoded = typeof Uint8Array.fromBase64 === 'function' ? Uint8Array.fromBase64(candidate.image.base64) : decodeBase64(candidate.image.base64);
    require(decoded.length <= 384 * 1024, 413, 'too_large');
    await validatePng(decoded);
    require(candidate.version === 1 || supportsCable,400,'invalid_candidate');
    return candidate;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(400, 'invalid_candidate');
  }
}
const purge = (db, now) => db.prepare('DELETE FROM inbox WHERE expiresAt <= ?').bind(now);
export async function handle(request, env, now = Date.now(), ctx) {
  const origin = request.headers.get('origin');
  const headers = new Headers({'Cache-Control':'no-store','Content-Type':'application/json; charset=utf-8',
    'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Cross-Origin-Resource-Policy':'same-origin'});
  const reply = (status, body) => new Response(body === undefined ? null : JSON.stringify(body), {status,headers});
  try {
    const url = new URL(request.url);
    // Disabling the legacy writer is explicit; the read token and app gateway
    // keep the same protocol, independent of any Access settings.
    const legacyDisabled = env.DISABLE_LEGACY_WRITER === 'true';
    require(validOrigin(env.APP_ORIGIN) && validOrigin(env.RELAY_ORIGIN) && env.APP_ORIGIN !== env.RELAY_ORIGIN &&
      tokenPattern.test(env.READ_TOKEN || '') && (legacyDisabled && !env.WRITE_VERIFIER ||
        tokenPattern.test(env.WRITE_VERIFIER || '') && !(await matchesVerifier(env.READ_TOKEN,env.WRITE_VERIFIER))) &&
      env.DB && env.RATE_LIMITER,503,'unavailable');
    require(!url.search && !url.hash, 404, 'not_found');
    const sender = url.pathname === '/sender';
    const list = url.pathname === '/v1/items';
    const item = /^\/v1\/items\/([a-f0-9-]+)$/.exec(url.pathname)?.[1];
    require(sender || list || (item && idPattern.test(item)),404,'not_found');
    let write=false;
    if (sender) {
      require(validOrigin(env.SENDER_ORIGIN) && env.SENDER_ORIGIN !== env.APP_ORIGIN &&
        validAccessConfig(env),404,'not_found');
      require(url.origin===env.SENDER_ORIGIN,403,'forbidden');
      require(request.method==='GET' || request.method==='POST',405,'method_not_allowed');
      write=request.method==='POST';
      // Origin plus a non-simple header (never grant CORS) is the browser CSRF
      // boundary; even a cross-site form with a valid session cannot mutate.
      require(write ? origin===env.SENDER_ORIGIN && request.headers.get('X-Repfolio-Sender')==='1' &&
        (!request.headers.has('Sec-Fetch-Site') || request.headers.get('Sec-Fetch-Site')==='same-origin') :
        (!origin || origin===env.SENDER_ORIGIN),403,'forbidden');
      require(await verifyAccess(ctx,env),401,'unauthorized');
      if (!write) return senderPage(headers);
    } else {
      write=request.method === 'POST' && list;
      require(write || request.method === 'GET' || (request.method === 'DELETE' && !list),405,'method_not_allowed');
      require(write ? url.origin===env.RELAY_ORIGIN && !origin : url.origin===env.APP_ORIGIN &&
        (!origin || origin===env.APP_ORIGIN),403,'forbidden');
      require(!write || !legacyDisabled,401,'unauthorized');
      const supplied = /^Bearer ([a-f0-9]{64})$/.exec(request.headers.get('authorization') || '')?.[1];
      require(supplied && (write ? await matchesVerifier(supplied,env.WRITE_VERIFIER) : await matches(supplied,env.READ_TOKEN)),401,'unauthorized');
    }
    // Invalid credentials never reach storage; legitimate callers also have a bounded per-role rate.
    const rate = await env.RATE_LIMITER.limit({key: write ? 'writer' : 'reader'});
    if (!rate.success) { headers.set('Retry-After','60'); return reply(429, {error:'rate_limited'}); }
    const capability = request.headers.get('X-Repfolio-Candidate-Version');
    require(capability === null || capability === '2',400,'invalid_version');
    const supportsCable = capability === '2';
    // D1 holds at most eight active payloads. No schema migration or new binding.
    // v1 clients can list, fetch and acknowledge only v1 active payloads.
    const visible = supportsCable ? '1' : "json_extract(payload,'$.version') = 1";
    const db = env.DB;
    if (write) {
      const candidate = await parse(request, supportsCable);
      const payload = JSON.stringify(candidate);
      const hash = hex(await digest(payload));
      // Atomic D1 batch: hard caps, insertion or exact idempotent response, and expiry cleanup.
      const [,insert,existing] = await db.batch([
        purge(db, now),
        db.prepare(`INSERT INTO inbox(id,createdAt,expiresAt,name,brand,model,payload,hash)
          SELECT ?,?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM inbox WHERE payload IS NOT NULL) < ?
          AND (SELECT COUNT(*) FROM inbox) < ? ON CONFLICT(id) DO NOTHING`).bind(candidate.id,now,now+TTL_MS,candidate.name,candidate.brand,candidate.model,payload,hash,MAX_PENDING,MAX_TOTAL),
        db.prepare('SELECT hash,expiresAt, payload IS NULL AS acknowledged FROM inbox WHERE id = ?').bind(candidate.id)
      ]);
      const row = existing.results?.[0];
      require(row,429,'inbox_full');
      require(row.hash === hash,409,'id_reused');
      return reply(insert.meta?.changes ? 201 : 200,{id:candidate.id,expiresAt:row.expiresAt,acknowledged:Boolean(row.acknowledged)});
    }
    if (list) {
      const {results} = await db.prepare(`SELECT id,name,brand,model,expiresAt FROM inbox WHERE payload IS NOT NULL AND ${visible} AND expiresAt > ? ORDER BY createdAt ASC,id ASC LIMIT ?`).bind(now,MAX_PENDING).all();
      return reply(200,{items:results});
    }
    if (request.method === 'DELETE') {
      // Bind the acknowledgement to the exact reviewed payload, even if a UUID is reused after TTL.
      const ifMatch = request.headers.get('if-match');
      require(ifMatch,428,'receipt_required');
      const hash = /^"([0-9a-f]{64})"$/.exec(ifMatch)?.[1];
      require(hash,412,'receipt_mismatch');
      const [,existing] = await db.batch([
        db.prepare(`UPDATE inbox SET name='',brand='',model='',payload=NULL WHERE id=? AND expiresAt>? AND hash=? AND payload IS NOT NULL AND ${visible}`).bind(item,now,hash),
        db.prepare(`SELECT hash, (payload IS NULL OR ${visible}) AS visible FROM inbox WHERE id=? AND expiresAt>?`).bind(item,now)
      ]);
      require(!existing.results.length || existing.results[0].visible,404,'not_found');
      require(!existing.results.length || existing.results[0].hash===hash,412,'receipt_mismatch');
      return reply(204);
    }
    const row = await db.prepare(`SELECT payload,hash FROM inbox WHERE id=? AND expiresAt>? AND payload IS NOT NULL AND ${visible}`).bind(item,now).first();
    require(row,404,'not_found');
    headers.set('ETag','"'+row.hash+'"');
    return reply(200,JSON.parse(row.payload));
  } catch (error) {
    return error instanceof HttpError ? reply(error.status,{error:error.code}) : reply(503,{error:'unavailable'});
  }
}
export default {
  fetch(request, env, ctx) { return handle(request, env, Date.now(), ctx); },
  async scheduled(_controller, env) { await purge(env.DB, Date.now()).run(); },
};
