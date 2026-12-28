import test from 'node:test';
import assert from 'node:assert/strict';
import { buildShow } from './checks.js';
import { toState, toTotals, fromState, nameFrom, dayRange, thumb } from './saved.js';

const trip = (o) => JSON.parse(JSON.stringify(o));

test('a saved show comes back with every piece where it was left', () => {
  const show = buildShow({ days: 3 }, { widthM: 14 });
  show.items.at(-1).x += 1.25;
  const { show: back, fits } = fromState(trip(toState(show, { concept: 'A lawn stage' })));
  assert.equal(fits, true);
  assert.deepEqual(back.items.map((i) => [i.id, i.x, i.y]), show.items.map((i) => [i.id, i.x, i.y]));
  assert.deepEqual(back.room, show.room);
  assert.equal(back.params.days, show.params.days);
  assert.deepEqual(toTotals(back), toTotals(show));
});

test('saved positions are dropped, not guessed at, when the pieces no longer match', () => {
  const state = trip(toState(buildShow({}, {})));
  state.items.pop();
  assert.equal(fromState(state).fits, false);
  assert.equal(fromState({ ...state, items: null }).fits, false);
});

test('names and dates read the way a person would write them', () => {
  assert.equal(nameFrom('I want a jazz trio on the lawn, with two speakers'), 'Jazz trio on the lawn');
  assert.equal(nameFrom(''), 'Untitled show');
  assert.equal(dayRange('2027-02-05', '2027-02-06'), 'Feb 5 to Feb 6, 2027');
  assert.equal(dayRange('2026-12-31', '2027-01-01'), 'Dec 31, 2026 to Jan 1, 2027');
  assert.equal(dayRange('', ''), '');
});

test('the small stage picture ignores anything that is not a number', () => {
  assert.equal(thumb([{ id: 'deck', x: '"><script>', y: 0, w: 1, d: 1 }]), '');
  assert.match(thumb([{ id: 'deck', x: 0, y: 0, w: 2, d: 1 }]), /^<svg/);
});
