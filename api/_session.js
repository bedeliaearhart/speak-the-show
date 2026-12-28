// Shared by session.js and shows.js: the signed-in session lives in cookies the page's scripts cannot read.
// Only the public key is used here. The database functions decide what each person may see.
const { GEAR_URL, GEAR_KEY } = process.env;
export const ready = () => Boolean(GEAR_URL && GEAR_KEY);

const COOKIE = 'HttpOnly; Secure; SameSite=Strict; Path=/api';
export function readCookies(req) {
  return Object.fromEntries((req.headers.cookie || '').split(/;\s*/).filter(Boolean).map((c) => {
    const i = c.indexOf('=');
    return [c.slice(0, i), decodeURIComponent(c.slice(i + 1))];
  }));
}
export function setSession(res, s) {
  res.setHeader('set-cookie', s
    ? [`db_at=${encodeURIComponent(s.access_token)}; ${COOKIE}; Max-Age=${s.expires_in || 3600}`, `db_rt=${encodeURIComponent(s.refresh_token)}; ${COOKIE}; Max-Age=2592000`]
    : [`db_at=; ${COOKIE}; Max-Age=0`, `db_rt=; ${COOKIE}; Max-Age=0`]);
}

export function call(path, body, token) {
  return fetch(GEAR_URL + path, {
    method: 'POST',
    headers: { apikey: GEAR_KEY, 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body ?? {}),
    signal: AbortSignal.timeout(8000),
  });
}

// The current access token, renewed when it has run out. Null means nobody is signed in here.
export async function accessToken(req, res, force = false) {
  const { db_at: at, db_rt: rt } = readCookies(req);
  if (at && !force) return at;
  if (!rt) return null;
  const r = await call('/auth/v1/token?grant_type=refresh_token', { refresh_token: rt });
  if (r.status >= 500) throw new Error('sign-in service unavailable');
  if (!r.ok) { setSession(res, null); return null; }
  const s = await r.json();
  setSession(res, s);
  return s.access_token;
}

// Only this site's own pages may post here.
export function guard(req, res) {
  res.setHeader('cache-control', 'no-store');
  if (req.method !== 'POST') { res.status(405).json({ error: 'POST only' }); return false; }
  const { origin, host } = req.headers;
  let from = null;
  try { from = origin ? new URL(origin).host : null; } catch { from = 'bad'; }
  if (!String(req.headers['content-type'] || '').startsWith('application/json') || (from && from !== host)) { res.status(403).json({ error: 'refused' }); return false; }
  if (!ready()) { res.status(503).json({ error: 'unavailable' }); return false; }
  return true;
}
