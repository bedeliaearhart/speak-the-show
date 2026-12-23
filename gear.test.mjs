import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CATALOG } from './catalog.js';
import { layout } from './checks.js';
import { toCatalogItem, mergeGear, loadGear } from './gear.js';
import handler from './api/gear.js';

const copy = () => structuredClone(CATALOG);
const speaker = { planner_key: 'speaker', name: 'K12.2', width_in: '14.0', depth_in: 13.8, height_in: '23.7', weight_lb: 39, watts: '228', planner_data: {} };

test('speaker row converts to meters and kilograms', () => {
  assert.deepEqual(toCatalogItem(speaker), { name: 'K12.2', w: 0.36, d: 0.35, h: 0.6, kg: 17.7, watts: 228 });
  assert.equal(toCatalogItem({ ...speaker, watts: 0 }).watts, 0);
  assert.equal(toCatalogItem({ ...speaker, planner_data: { plannerName: 'QSC K12.2 powered speaker' } }).name, 'QSC K12.2 powered speaker');
});

test('unknown values keep the built-in ones', () => {
  const c = copy();
  const row = { planner_key: 'backdrop', name: null, width_in: null, depth_in: null, height_in: null, weight_lb: null, watts: null, planner_data: null };
  assert.equal(mergeGear([row], c), 1);
  assert.deepEqual(c, CATALOG);
  assert.deepEqual(toCatalogItem({ width_in: 'wide', depth_in: -3, height_in: '', weight_lb: NaN, watts: -1, planner_data: { lumens: '12000', amps: 0, spec: 5 } }), {});
});

test('only the 8 build items merge', () => {
  const c = copy();
  const rows = ['__proto__', 'constructor', 'operator', 'nope', undefined].map((planner_key) => ({ ...speaker, planner_key }));
  assert.equal(mergeGear([...rows, null], c), 0);
  assert.deepEqual(c, CATALOG);
  assert.equal({}.watts, undefined);
  assert.equal(mergeGear([speaker], {}), 0);
  assert.equal(mergeGear({ items: [] }, c), 0);
});

test('projector layout depth wins over the body depth', () => {
  const row = { planner_key: 'projector', depth_in: 19.4, planner_data: { layoutDepthM: 0.65, lumens: 12000 } };
  assert.deepEqual(toCatalogItem(row), { d: 0.65, lumens: 12000 });
  assert.equal(toCatalogItem({ ...row, planner_data: {} }).d, 0.49);
});

test('truss segment does not set the whole item height or weight', () => {
  const c = copy();
  mergeGear([{ planner_key: 'truss', width_in: 11.4, depth_in: 11.4, height_in: 78.7, weight_lb: 31.1, planner_data: { unitLengthM: 2 } }], c);
  assert.equal(c.truss.h, CATALOG.truss.h);
  assert.equal(c.truss.kg, null);
  assert.equal(c.truss.segmentKg, 14.1);
  assert.equal(c.truss.segmentLengthM, 2);
});

test('bad prices are ignored', () => {
  const price = (p) => toCatalogItem({ planner_data: { price: p } }).price;
  for (const bad of [null, 345, {}, { low: 10, high: 5, period: 'per week' }, { low: -1, high: 5, period: 'per week' }, { low: 1, high: 5 }, { low: '1', high: 5, period: 'per week' }]) {
    assert.equal(price(bad), undefined);
  }
  assert.deepEqual(price({ low: 1, high: 5, period: 'per week', extra: 1 }), { low: 1, high: 5, period: 'per week' });
});

test('loadGear merges a gear list and falls back on any problem', async () => {
  const builtIn = { source: 'built-in', count: 0 };
  const reply = (body, ok = true) => async () => ({ ok, json: async () => body });
  const c = copy();
  assert.deepEqual(await loadGear(async () => { throw new Error('offline'); }, c), builtIn);
  assert.deepEqual(await loadGear(reply({ source: 'gear-list', items: [speaker] }, false), c), builtIn);
  assert.deepEqual(await loadGear(reply({ source: 'built-in', items: [] }), c), builtIn);
  assert.deepEqual(await loadGear(reply(null), c), builtIn);
  assert.deepEqual(c, CATALOG);
  assert.deepEqual(await loadGear(reply({ source: 'gear-list', items: [{ ...speaker, watts: 300 }] }), c), { source: 'gear-list', count: 1 });
  assert.equal(c.speaker.watts, 300);
});

test('layout reads speaker and wash sizes from the catalog', () => {
  const size = (id) => { const { w, d, h } = layout().items.find((i) => i.id === id); return [w, d, h]; };
  assert.deepEqual(size('speaker'), [0.36, 0.35, 0.6]);
  assert.deepEqual(size('wash'), [0.25, 0.2, 0.3]);
  const { w } = CATALOG.wash;
  try {
    CATALOG.wash.w = 0.4;
    assert.deepEqual(size('wash'), [0.4, 0.2, 0.3]);
  } finally { CATALOG.wash.w = w; }
});

async function call(env, fetchStub, method = 'GET') {
  const saved = { fetch: globalThis.fetch, GEAR_URL: process.env.GEAR_URL, GEAR_KEY: process.env.GEAR_KEY };
  const out = { headers: {} };
  const res = {
    setHeader(k, v) { out.headers[k.toLowerCase()] = v; },
    status(s) { out.status = s; return this; },
    json(b) { out.body = b; return this; },
  };
  delete process.env.GEAR_URL; delete process.env.GEAR_KEY;
  Object.assign(process.env, env);
  globalThis.fetch = fetchStub;
  try { await handler({ method }, res); } finally {
    globalThis.fetch = saved.fetch;
    for (const k of ['GEAR_URL', 'GEAR_KEY']) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
  }
  return out;
}

const ENV = { GEAR_URL: 'https://gear.example', GEAR_KEY: 'test-key-123' };
const noFetch = async () => { assert.fail('should not fetch'); };

test('api/gear answers built-in without settings, GET only', async () => {
  for (const env of [{}, { GEAR_URL: ENV.GEAR_URL }, { GEAR_KEY: ENV.GEAR_KEY }]) {
    const out = await call(env, noFetch);
    assert.equal(out.status, 200);
    assert.deepEqual(out.body, { source: 'built-in', items: [] });
  }
  assert.equal((await call(ENV, noFetch, 'POST')).status, 405);
});

test('api/gear returns the list with caching', async () => {
  let sent;
  const out = await call(ENV, async (url, opts) => { sent = { url, ...opts }; return { ok: true, json: async () => [speaker] }; });
  assert.equal(sent.url, 'https://gear.example/rest/v1/rpc/downbeat_planner_catalog');
  assert.equal(sent.method, 'POST');
  assert.equal(sent.body, '{}');
  assert.equal(sent.headers.apikey, ENV.GEAR_KEY);
  assert.deepEqual(out.body, { source: 'gear-list', items: [speaker] });
  assert.equal(out.headers['cache-control'], 's-maxage=300, stale-while-revalidate=3600');
});

test('api/gear leaks nothing when upstream fails', async () => {
  const leak = `${ENV.GEAR_URL} refused ${ENV.GEAR_KEY}`;
  const failures = [
    async () => { throw new Error(leak); },
    async () => ({ ok: false, status: 401, json: async () => ({ message: leak }) }),
    async () => ({ ok: true, json: async () => ({ message: leak }) }),
  ];
  for (const f of failures) {
    const out = await call(ENV, f);
    assert.equal(out.status, 200);
    assert.deepEqual(out.body, { source: 'built-in', items: [] });
    assert.equal(out.headers['cache-control'], 'no-store');
    assert.doesNotMatch(JSON.stringify(out), /test-key-123|gear\.example|refused/);
  }
});
