// Merges rows from the gear list into the built-in catalog. Unknown values never overwrite a built-in one.
import { CATALOG } from './catalog.js';

const KEYS = ['deck', 'truss', 'scrim', 'backdrop', 'projector', 'lensUST', 'speaker', 'wash'];
const round = (v, places) => Math.round(v * 10 ** places) / 10 ** places;
// Database numerics can arrive as strings.
const num = (v) => (typeof v === 'number' || (typeof v === 'string' && v.trim()) ? Number(v) : NaN);
const positive = (v) => Number.isFinite(v) && v > 0;
const text = (v) => typeof v === 'string' && v.trim() !== '';

export function toCatalogItem(row) {
  const p = row?.planner_data ?? {};
  const out = {};
  const set = (k, v) => { if (positive(v)) out[k] = v; };
  const meters = (inches) => round(num(inches) * 0.0254, 2);
  const kg = round(num(row?.weight_lb) * 0.45359237, 1);

  const name = [p.plannerName, row?.name].find(text);
  if (name) out.name = name;
  set('w', meters(row?.width_in));
  set('d', positive(p.layoutDepthM) ? p.layoutDepthM : meters(row?.depth_in));
  // A row for one segment of a longer item (truss) cannot give the whole item's height or weight.
  if (positive(p.unitLengthM)) {
    set('segmentKg', kg);
    out.segmentLengthM = p.unitLengthM;
  } else {
    set('h', meters(row?.height_in));
    set('kg', kg);
  }
  const watts = num(row?.watts);
  if (Number.isFinite(watts) && watts >= 0) out.watts = watts;

  for (const k of ['spec', 'source', 'compare']) if (text(p[k])) out[k] = p[k];
  for (const k of ['lumens', 'throwMin', 'throwMax', 'throwRatio', 'amps', 'coverage']) set(k, p[k]);
  const { low, high, period } = p.price ?? {};
  if (Number.isFinite(low) && low >= 0 && Number.isFinite(high) && high >= low && text(period)) out.price = { low, high, period };
  return out;
}

export function mergeGear(rows, catalog = CATALOG) {
  if (!Array.isArray(rows)) return 0;
  let count = 0;
  for (const row of rows) {
    const key = row?.planner_key;
    if (!KEYS.includes(key) || !Object.hasOwn(catalog, key)) continue;
    Object.assign(catalog[key], toCatalogItem(row));
    count++;
  }
  return count;
}

export async function loadGear(fetchFn = fetch, catalog = CATALOG) {
  try {
    const r = await fetchFn('/api/gear', { signal: AbortSignal.timeout(3000) });
    if (r.ok) {
      const { source, items } = await r.json();
      const count = source === 'gear-list' ? mergeGear(items, catalog) : 0;
      if (count) return { source, count };
    }
  } catch { /* keep the built-in catalog */ }
  return { source: 'built-in', count: 0 };
}
