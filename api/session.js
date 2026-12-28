// Sign in with a Career Navigator account, sign out of this browser only, or ask who is signed in.
import { guard, call, setSession, accessToken } from './_session.js';

export default async function handler(req, res) {
  if (!guard(req, res)) return;
  const { do: action, email, password } = req.body || {};
  try {
    if (action === 'in') {
      if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) return res.status(400).json({ error: 'missing' });
      const r = await call('/auth/v1/token?grant_type=password', { email: email.trim(), password });
      if (r.status === 429) return res.status(429).json({ error: 'slow_down' });
      if (r.status >= 500) return res.status(503).json({ error: 'unavailable' });
      if (!r.ok) return res.status(401).json({ error: 'no_match' });
      setSession(res, await r.json());
      return res.status(200).json({ signedIn: true });
    }
    if (action === 'out') {
      const token = await accessToken(req, res).catch(() => null);
      if (token) await call('/auth/v1/logout?scope=local', {}, token).catch(() => {}); // local: other devices stay signed in
      setSession(res, null);
      return res.status(200).json({ signedIn: false });
    }
    if (action === 'who') return res.status(200).json({ signedIn: Boolean(await accessToken(req, res)) });
    return res.status(400).json({ error: 'unknown' });
  } catch {
    return res.status(503).json({ error: 'unavailable' });
  }
}
