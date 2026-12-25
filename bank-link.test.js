import test from 'node:test';
import assert from 'node:assert/strict';
import { merge, loosen } from './bank-link.js';

const p = (id, cents, more) => ({ id, date: '2026-12-02', name: 'Shell', cents, ...more });
test('two equal purchases are two, and the same one is never counted twice', () => {
  const once = merge([], { added: [p('1', 500), p('2', 500)], gone: [] }, false, 'x');
  assert.equal(once.added, 2);
  assert.deepEqual([merge(once.rows, { added: [p('1', 500), p('2', 500)], gone: ['1', '2'] }, false, 'x').rows.length, merge(once.rows, { added: [p('1', 500)], gone: ['1'] }, false, 'x').added], [2, 0]);
});
test('changed purchases change and removed ones go', () => {
  const { rows } = merge([], { added: [p('1', 500), p('2', 600)], gone: [] }, false, 'x');
  assert.deepEqual(merge(rows, { added: [p('1', 550)], gone: ['1', '2'] }, false, 'x').rows.map((row) => row.cents), [550]);
  assert.deepEqual(merge([rows[0]], { added: [], gone: ['1', '2'] }, false, 'x').rows, []);
});
test('a file and a bank count the same purchase once, even after disconnecting', () => {
  const file = [{ date: '2026-12-03', name: 'SHELL OIL 574', cents: 500 }];
  assert.equal(merge(file, { added: [p('1', 500)], gone: [] }, false, 'x').added, 0);
  const free = loosen(merge([], { added: [p('1', 500)], gone: [] }, false, 'x').rows, 'x');
  assert.deepEqual(free, [{ date: '2026-12-02', name: 'Shell', cents: 500 }]);
  assert.equal(merge(free, { added: [p('9', 500)], gone: [] }, false, 'y').added, 0);
});
test('paying a connected card isn’t spending', () => {
  const pay = { added: [p('1', 500, { card: true })], gone: [] };
  assert.equal(merge([], pay, true, 'x').rows[0].name, 'Paid to my card');
  const before = merge([], pay, false, 'x').rows;
  assert.equal(before[0].name, 'Shell');
  assert.equal(merge(before, { added: [], gone: [] }, true, 'y').rows[0].name, 'Paid to my card');
});
