// Saved shows. Each action maps to one database function, which checks the owner itself.
import { guard, call, accessToken } from './_session.js';

const ACTIONS = {
  list: () => ['downbeat_my_shows', {}],
  open: (b) => ['downbeat_open_show', { p_id: b.id }],
  save: (b) => ['downbeat_save_show', { p_show: b.show }],
  rename: (b) => ['downbeat_rename_show', { p_id: b.id, p_name: b.name }],
  delete: (b) => ['downbeat_delete_show', { p_id: b.id, p_undo: false }],
  undelete: (b) => ['downbeat_delete_show', { p_id: b.id, p_undo: true }],
  share: (b) => ['downbeat_share_show', { p_id: b.id, p_on: b.on === true, p_prices: b.prices === true }],
  shared: (b) => ['downbeat_shared_show', { p_code: String(b.code || '') }],
};

export default async function handler(req, res) {
  if (!guard(req, res)) return;
  const body = req.body || {};
  if (!Object.hasOwn(ACTIONS, body.do)) return res.status(400).json({ error: 'unknown' });
  const [fn, args] = ACTIONS[body.do](body);
  const open = body.do === 'shared'; // the client's page needs no sign-in
  try {
    let token = open ? null : await accessToken(req, res);
    if (!open && !token) return res.status(401).json({ error: 'sign_in_needed' });
    let r = await call(`/rest/v1/rpc/${fn}`, args, token);
    if (!open && r.status === 401) {
      token = await accessToken(req, res, true);
      if (!token) return res.status(401).json({ error: 'sign_in_needed' });
      r = await call(`/rest/v1/rpc/${fn}`, args, token);
    }
    if (r.status >= 500) return res.status(503).json({ error: 'unavailable' });
    const j = await r.json().catch(() => null);
    if (!r.ok) {
      const code = j?.code;
      if (code === '28000' || r.status === 401) return res.status(401).json({ error: 'sign_in_needed' });
      if (code === '23514') return res.status(400).json({ error: 'not_valid' });
      if (code === '54000') return res.status(400).json({ error: 'too_many_shows' });
      return res.status(400).json({ error: 'refused' });
    }
    if (open) return res.status(j ? 200 : 404).json(j ? { show: j } : { error: 'link_off' });
    if (body.do === 'list') return res.status(200).json({ shows: j });
    const status = { not_found: 404, changed_elsewhere: 409, name_needed: 400 }[j?.error] || 200;
    return res.status(status).json(j);
  } catch {
    return res.status(503).json({ error: 'unavailable' });
  }
}
