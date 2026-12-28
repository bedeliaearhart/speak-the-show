import test from 'node:test';
import assert from 'node:assert/strict';

process.env.GEAR_URL = 'https://db.example';
process.env.GEAR_KEY = 'public-key';
const { default: shows } = await import('./api/shows.js');
const { default: session } = await import('./api/session.js');

function run(handler, body, { cookie = '', headers = {}, method = 'POST', replies = [] } = {}) {
  const calls = [];
  globalThis.fetch = async (url, opts) => { calls.push({ url: String(url), ...opts }); const [status, json] = replies.shift(); return new Response(status === 204 ? null : JSON.stringify(json), { status }); };
  return new Promise((done) => {
    const set = {};
    const res = { setHeader: (k, v) => { set[k] = v; }, status(c) { this.code = c; return this; }, json(j) { done({ code: this.code, json: j, set, calls }); } };
    handler({ method, body, headers: { host: 'app.example', 'content-type': 'application/json', cookie, ...headers } }, res);
  });
}

test('nothing is read without a sign-in, and other sites are refused', async () => {
  assert.equal((await run(shows, { do: 'list' })).code, 401);
  assert.equal((await run(shows, { do: 'list' }, { headers: { origin: 'https://evil.example' } })).code, 403);
  assert.equal((await run(shows, { do: 'list' }, { method: 'GET' })).code, 405);
  assert.equal((await run(shows, { do: 'toString' }, { cookie: 'db_at=t' })).code, 400);
});

test('the sign-in is kept in cookies the page cannot read, and never sent back', async () => {
  const r = await run(session, { do: 'in', email: 'a@b.co', password: 'x' }, { replies: [[200, { access_token: 'AAA', refresh_token: 'RRR', expires_in: 60 }]] });
  assert.deepEqual(r.json, { signedIn: true });
  for (const c of r.set['set-cookie']) assert.match(c, /HttpOnly; Secure; SameSite=Strict/);
});

test('signing out leaves other devices signed in', async () => {
  const r = await run(session, { do: 'out' }, { cookie: 'db_at=AAA', replies: [[204]] });
  assert.match(r.calls[0].url, /logout\?scope=local$/);
});

test('an expired sign-in is renewed once and the save goes through', async () => {
  const r = await run(shows, { do: 'save', show: {} }, { cookie: 'db_at=old; db_rt=RRR', replies: [[401, {}], [200, { access_token: 'new', refresh_token: 'R2', expires_in: 60 }], [200, { show: { id: '1' } }]] });
  assert.equal(r.code, 200);
  assert.equal(r.calls[2].headers.authorization, 'Bearer new');
});

test('a clash with another device is an error, not a save', async () => {
  const r = await run(shows, { do: 'save', show: {} }, { cookie: 'db_at=t', replies: [[200, { error: 'changed_elsewhere', show: { id: '1' } }]] });
  assert.equal(r.code, 409);
});

test('a client link needs no sign-in and sends none', async () => {
  const on = await run(shows, { do: 'shared', code: 'c' }, { cookie: 'db_at=t', replies: [[200, { name: 'Lawn' }]] });
  assert.equal(on.json.show.name, 'Lawn');
  assert.equal(on.calls[0].headers.authorization, undefined);
  assert.equal((await run(shows, { do: 'shared', code: 'c' }, { replies: [[200, null]] })).code, 404);
});
