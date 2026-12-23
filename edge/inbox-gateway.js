// Pages advanced-mode Worker. _routes.json sends ONLY /api/equipment-inbox/* here.
// The application shell and its security headers remain static. Never proxy URLs from input.
const APP = 'https://repfolio-7vc.pages.dev';
const BASE = '/api/equipment-inbox/';
const COOKIE = '__Secure-repfolio_inbox_receiver';
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const token = /^[0-9a-f]{64}$/;
const tag = /^"[0-9a-f]{64}"$/;
const policies = {'Cache-Control':'no-store, private','Referrer-Policy':'no-referrer',
  'X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'"};
const reply = (status, headers = {}) => new Response(null, {status, headers:{...policies,...headers}});
const cookie = (value, maxAge) => COOKIE + '=' + value +
  '; Path=' + BASE + '; Max-Age=' + maxAge + '; HttpOnly; Secure; SameSite=Strict';

// HTTP ingress can represent a zero-byte POST/DELETE with a non-null EOF stream.
// Never trust Content-Length alone. Accept only immediate EOF; do not buffer any upload.
async function emptyBody(req) {
  if (req.headers.has('Transfer-Encoding') ||
      (req.headers.has('Content-Length') && req.headers.get('Content-Length') !== '0')) return false;
  if (!req.body) return true;
  let reader, timeout;
  try {
    reader = req.body.getReader();
    const read = await Promise.race([reader.read(), new Promise(resolve => {
      timeout = setTimeout(() => resolve(null), 1000);
    })]);
    return read?.done === true;
  } catch { return false; }
  finally {
    clearTimeout(timeout);
    if (reader) { reader.cancel().catch(()=>{}); reader.releaseLock(); }
  }
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith(BASE)) return env.ASSETS.fetch(req);
    if (url.origin !== APP || url.search || req.headers.get('X-Repfolio-Inbox') !== '1' ||
        (req.headers.has('Origin') && req.headers.get('Origin') !== APP) ||
        (req.headers.has('Sec-Fetch-Site') && req.headers.get('Sec-Fetch-Site') !== 'same-origin'))
      return reply(403);
    // Only explicit same-origin non-simple requests. No cross-origin preflight, cookies from
    // another path, URL credentials, redirects, public relay, or caller-supplied fetch targets.
    if (!(await emptyBody(req))) return reply(400);
    // Negotiate candidate vocabulary only, never a new authorization or origin.
    const capability = req.headers.get('X-Repfolio-Candidate-Version');
    if (capability !== null && capability !== '2') return reply(400);
    const path = url.pathname.slice(BASE.length), pair = path === 'pair';
    if (pair && req.method === 'DELETE') return reply(204, {'Set-Cookie':cookie('', 0)});
    const list = path === 'v1/items';
    const one = path.startsWith('v1/items/') && ID.test(path.slice(9));
    if (!(pair && req.method === 'POST' || list && req.method === 'GET' || one && ['GET','DELETE'].includes(req.method))) return reply(404);
    const expectedTag = req.headers.get('If-Match');
    if (one && req.method === 'DELETE' && !tag.test(expectedTag || '')) return reply(428);
    const values = (req.headers.get('Cookie') || '').split(';').map(s=>s.trim()).filter(s=>s.startsWith(COOKIE+'='));
    const auth = req.headers.get('Authorization');
    const key = pair ? (/^Bearer ([0-9a-f]{64})$/.exec(auth || '') || [])[1] :
      (values.length === 1 && !auth ? values[0].slice(COOKIE.length+1) : '');
    if (!token.test(key || '')) return reply(401);
    if (!env.EQUIPMENT_INBOX) return reply(503);
    try {
      const res = await env.EQUIPMENT_INBOX.fetch(new Request(APP + '/' + (pair ? 'v1/items' : path), {
        method:pair ? 'GET' : req.method, headers:{Authorization:'Bearer '+key, ...(!pair && capability ? {'X-Repfolio-Candidate-Version':'2'} : {}), ...(one && req.method === 'DELETE' ? {'If-Match':expectedTag} : {})}, redirect:'manual'
      }));
      // Older Workers do not support redirect:error. Never follow or expose a redirect.
      if (!res.ok) return reply([401,403,404,409,410,412,428,429,503].includes(res.status) ? res.status : 502);
      if (pair) {
        await res.body?.cancel();
        return reply(204, {'Set-Cookie':cookie(key, 30 * 86400)});
      }
      if (req.method === 'DELETE') return reply(204);
      const etag = res.headers.get('ETag');
      if (one && !tag.test(etag || '')) return reply(502);
      return new Response(res.body,{status:200,headers:{...policies,'Content-Type':'application/json',
        // ETag describes the HTTP representation and a CDN may rewrite it.
        // Only issue the application receipt from the validated relay tag.
        ...(one ? {'ETag':etag, 'X-Repfolio-Receipt':etag, 'Cache-Control':'no-store, private, no-transform'} : {})}});
    } catch { return reply(503); }
  }
};
