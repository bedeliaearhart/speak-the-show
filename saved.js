// What gets saved for a show, and how a saved show turns back into a plan.
import { buildShow } from './checks.js';

const keep = (o, keys) => Object.fromEntries(keys.filter((k) => o?.[k] !== undefined).map((k) => [k, o[k]]));

// A plain copy of the plan: the words, the settings, the room and where every piece stands.
export function toState(show, extra = {}) {
  return {
    v: 1,
    concept: String(extra.concept || '').slice(0, 4000),
    params: { ...show.params },
    room: { ...show.room },
    items: show.items.map((i) => keep(i, ['id', 'x', 'y', 'z', 'w', 'd', 'h'])),
    summary: extra.summary || '',
    steps: extra.steps || [],
    software: extra.software || null,
  };
}

export const toTotals = (show) => ({ low: show.budget.low, high: show.budget.high, quoteOnly: show.budget.quoteOnly });

// Rebuilds the plan with today's gear facts, then puts each piece back where it was left.
// moved is false when the planner now makes a different set of pieces, so saved positions no longer fit.
export function fromState(state) {
  const show = buildShow(state?.params, state?.room);
  const old = Array.isArray(state?.items) ? state.items : [];
  const fits = old.length === show.items.length && old.every((o, n) => o?.id === show.items[n].id && Number.isFinite(o.x) && Number.isFinite(o.y));
  if (fits) old.forEach((o, n) => { show.items[n].x = o.x; show.items[n].y = o.y; });
  return { show, fits };
}

// A name taken from the description, so saving never starts with a blank box.
export function nameFrom(concept) {
  const words = String(concept || '').replace(/\s+/g, ' ').trim().replace(/^(i want|i need|we need|we want|give me|make me|plan)\s+/i, '').replace(/^(a|an|the)\s+/i, '');
  const head = words.split(/[,.;]| for a | for the | with (?:two|three|four|five|\d)/i)[0].trim();
  const cut = head.length > 48 ? head.slice(0, 48).replace(/\s+\S*$/, '') : head;
  return cut ? cut[0].toUpperCase() + cut.slice(1) : 'Untitled show';
}

const day = (iso, opts) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', ...opts });
export function dayRange(first, last) {
  if (!first && !last) return '';
  if (!first || !last || first === last) return day(first || last, { year: 'numeric' });
  return `${day(first, first.slice(0, 4) === last.slice(0, 4) ? {} : { year: 'numeric' })} to ${day(last, { year: 'numeric' })}`;
}

// A small plan of the stage, drawn from the saved pieces.
const TONE = { deck: '#3B3531', truss: '#B5AEA4', scrim: '#F0EDE5', backdrop: '#756E66', projector: '#E76AC7', foh: '#756E66', speaker: '#F0EDE5', wash: '#E3B053', stand: '#5A534D' };
export function thumb(items) {
  const list = (Array.isArray(items) ? items : []).filter((i) => ['x', 'y', 'w', 'd'].every((k) => Number.isFinite(i?.[k])) && i.id !== 'foh');
  if (!list.length) return '';
  const x0 = Math.min(...list.map((i) => i.x - i.w / 2)), x1 = Math.max(...list.map((i) => i.x + i.w / 2));
  const y0 = Math.min(...list.map((i) => i.y - i.d / 2)), y1 = Math.max(...list.map((i) => i.y + i.d / 2));
  const s = Math.max(x1 - x0, y1 - y0) + 1, f = (n) => n.toFixed(2);
  const ox = (s - (x1 - x0)) / 2, oy = (s - (y1 - y0)) / 2;
  return `<svg viewBox="0 0 ${f(s)} ${f(s)}" aria-hidden="true">${list.map((i) => {
    const w = Math.max(i.w, 0.12), d = Math.max(i.d, 0.12);
    return `<rect x="${f(i.x - w / 2 - x0 + ox)}" y="${f(y1 - i.y - d / 2 + oy)}" width="${f(w)}" height="${f(d)}" fill="${TONE[i.id] || '#8F8880'}" stroke="#0F0D0C" stroke-width=".04"/>`;
  }).join('')}</svg>`;
}
