import test from 'node:test';
import assert from 'node:assert/strict';
import { worthOf, track, changeOf } from './worth.js';

const at = (state, worth) => ({ state: { savings: 0, invested: 0, debts: [], ...state }, worth });
// Makes a change the way the app does, and returns what's saved.
const next = (before, state, worth, today) => {
  const after = { state: { ...before.state, ...state }, worth: { things: [], past: [], known: [], ...before.worth, ...worth } };
  return { ...after, worth: track(before, after, today) };
};
const totals = (data) => data.worth.past.map((each) => [each.date.slice(5), each.total]);

test('is what you have minus what you owe', () => {
  const data = at({ savings: 50000, invested: 10000, debts: [{ id: 'a', balance: 90000 }] }, { things: [{ id: 'c', amount: 20000 }], past: [], known: [] });
  assert.deepEqual(worthOf(data), { have: 80000, owe: 90000, total: -10000 });
  assert.equal(worthOf(at({ savings: 5 })).total, 5);
});
test('a payday that saves and pays a debt moves it up', () => {
  const debts = [{ id: 'a', balance: 90000 }];
  let data = next(at({ debts }), { savings: 18000 }, {}, '2026-08-04');
  assert.deepEqual(totals(data), [['08-04', -90000], ['08-04', -72000]]);
  data = next(data, { debts: [{ id: 'a', balance: 80000 }] }, {}, '2026-08-18');
  assert.deepEqual(totals(data).at(-1), ['08-18', -62000]);
  assert.equal(changeOf(data, '2026-08-20').amount, 28000);
});
test('listing or removing something you already had is not a change', () => {
  let data = next(at({ savings: 100 }), { savings: 300 }, {}, '2026-08-04');
  data = next(data, {}, { things: [{ id: 'car', amount: 5000 }] }, '2026-08-10');
  assert.equal(changeOf(data, '2026-08-10').amount, 200);
  data = next(data, { debts: [{ id: 'loan', balance: 4000 }] }, {}, '2026-08-11');
  assert.equal(changeOf(data, '2026-08-11').amount, 200);
  assert.equal(worthOf(data).total, 1300);
  data = next(data, {}, { things: [] }, '2026-08-12');
  assert.equal(changeOf(data, '2026-08-12').amount, 200);
  data = next(next(data, {}, { things: [{ id: 'car', amount: 5000 }] }, '2026-08-13'), {}, { things: [{ id: 'car', amount: 4500 }] }, '2026-08-14');
  assert.equal(changeOf(data, '2026-08-14').amount, -300);
});
test('savings entered by hand the first time were there all along', () => {
  let data = next(at({}), { savings: 18000 }, {}, '2026-08-04');
  data = next(data, { savings: 68000 }, { known: ['savings'] }, '2026-08-05');
  assert.equal(changeOf(data, '2026-08-05').amount, 18000);
  data = next(data, { savings: 70000 }, { known: ['savings'] }, '2026-08-06');
  assert.equal(changeOf(data, '2026-08-06').amount, 20000);
});
test('keeps one total a day, and measures over the last year', () => {
  let data = next(at({ savings: 100 }), { savings: 200 }, {}, '2025-01-01');
  data = next(next(data, { savings: 300 }, {}, '2025-06-01'), { savings: 400 }, {}, '2025-06-01');
  assert.deepEqual(totals(data), [['01-01', 100], ['01-01', 200], ['06-01', 400]]);
  data = next(data, { savings: 900 }, {}, '2026-09-01');
  const seen = changeOf(data, '2026-09-10');
  assert.deepEqual([seen.since, seen.amount], ['2025-09-10', 500]);
});
