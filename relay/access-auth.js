// Cloudflare-native authenticated context. No sender secrets, JWT parsing,
// caller-controlled identity header or external verification fetch.
const audPattern=/^[a-f0-9]{64}$/;
const emailPattern=/^[^\s@]+@[^\s@]+$/;
export function validAccessConfig(env) {
  return typeof env.ACCESS_AUD==='string' && audPattern.test(env.ACCESS_AUD) &&
    typeof env.ACCESS_EMAIL==='string' && env.ACCESS_EMAIL.length<=320 && emailPattern.test(env.ACCESS_EMAIL);
}
export async function verifyAccess(ctx,env) {
  if (!validAccessConfig(env)) return false;
  try {
    // Cloudflare sets this context only for a directly Access-authenticated
    // invocation. Exact audience identifies the intended self-hosted app.
    const access=ctx?.access;
    if (!access || access.aud!==env.ACCESS_AUD) return false;
    const identity=await access.getIdentity();
    return identity?.email===env.ACCESS_EMAIL &&
      identity.service_token_status!==true && !identity.service_token_id;
  } catch { return false; }
}
