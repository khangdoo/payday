import test from 'node:test';
import assert from 'node:assert/strict';
import { fill, release, without } from './bank-fill.js';
import { changeOf, track, worthOf } from './worth.js';

const a = (id, name, kind, cents) => ({ id, name, kind, cents });
const bank = (...accounts) => [{ id: 'b', accounts }];
const base = (more = {}) => ({ state: { savings: 0, invested: 0, debts: [], ...more.state }, worth: more.worth, banks: more.banks, filled: more.filled });
let n = 0; const id = () => `n${++n}`;
// Fills in and writes the change down, the way app.change does.
const go = (data, banks, today = '2026-12-10') => { const next = { ...data, banks: banks ?? data.banks }; const after = { ...next, ...fill(next, today, id) }; return { ...after, worth: track(next, after, today) }; };
const debts = (data) => data.state.debts.map((d) => [d.name, d.balance]);

test('every account lands in one place, and the total is right', () => {
  const data = go(base(), bank(a('1', 'Saver', 'savings', 21000), a('2', 'Market', 'savings', 1000), a('3', '401k', 'investing', 50000), a('4', 'Checking', 'checking', 11000), a('5', 'Card', 'card', 41000), a('6', 'Car loan', 'loan', 90000), a('7', 'No balance', 'checking', null)));
  assert.deepEqual([data.state.savings, data.state.invested], [22000, 50000]);
  assert.deepEqual(debts(data), [['Card', 41000], ['Car loan', 90000]]);
  assert.deepEqual([data.state.debts[0].guess, data.state.debts[1].noRate, data.state.debts[1].rate], [true, true, 0]);
  assert.equal(worthOf(data).total, 22000 + 50000 + 11000 - 41000 - 90000);
  // Connecting isn't a gain or a loss.
  assert.equal(changeOf(data, '2026-12-10')?.amount ?? 0, 0);
});
test('later balances are real changes, and nothing is added twice', () => {
  let data = go(base(), bank(a('1', 'Saver', 'savings', 20000), a('5', 'Card', 'card', 40000)));
  data = go(data, bank(a('1', 'Saver', 'savings', 25000), a('5', 'Card', 'card', 30000)), '2026-12-20');
  assert.deepEqual([data.state.savings, debts(data)], [25000, [['Card', 30000]]]);
  assert.equal(changeOf(data, '2026-12-20').amount, 15000);
  data = go(data, bank(a('1', 'Saver', 'savings', 25000), a('5', 'Card', 'card', -500)), '2026-12-21');
  assert.deepEqual(debts(data), [['Card', 0]]);
});
test('a debt or account typed in earlier is matched, not doubled', () => {
  let data = base({ state: { savings: 10000, debts: [{ id: 'v', name: 'Visa', balance: 40000, rate: 24.9 }] }, worth: { things: [{ id: 'c', name: 'Checking', amount: 5000, on: '2026-12-01' }], past: [{ date: '2026-12-01', total: -25000 }], known: ['savings'] } });
  data = go(data, bank(a('5', 'Visa Platinum', 'card', 41000), a('4', 'Plaid Checking', 'checking', 11000), a('1', 'Saver', 'savings', 30000)));
  assert.deepEqual([debts(data), data.state.debts[0].rate], [[['Visa', 41000]], 24.9]);
  assert.deepEqual(data.worth.things.map((t) => [t.name, t.amount]), [['Checking', 11000]]);
  assert.equal(changeOf(data, '2026-12-10').amount, 0);
});
test('what someone changed or took off stays that way', () => {
  const accounts = bank(a('1', 'Saver', 'savings', 20000), a('5', 'Card', 'card', 40000), a('4', 'Checking', 'checking', 11000));
  let data = go(base(), accounts);
  data = { ...data, state: { ...data.state, savings: 777, debts: [{ ...data.state.debts[0], balance: 100, auto: false }] }, worth: { ...data.worth, things: [] }, filled: { ...without(data.filled, '4').filled, savings: false } };
  data = go(data, accounts);
  assert.deepEqual([data.state.savings, debts(data), data.worth.things.length], [777, [['Card', 100]], 0]);
});
test('disconnecting one of two banks with savings keeps the whole total', () => {
  const two = [{ id: 'b', accounts: [a('1', 'Saver', 'savings', 20000)] }, { id: 'c', accounts: [a('2', 'Other', 'savings', 5000)] }];
  const data = go(base(), two);
  const free = { ...data, ...release(data, two[0]), banks: [two[1]] };
  assert.equal(go(free, [two[1]]).state.savings, 25000);
  const none = { ...free, ...release(free, two[1]), banks: [] };
  assert.equal(go(none, [{ id: 'd', accounts: [a('3', 'New', 'savings', 700)] }]).state.savings, 700);
});
test('disconnecting keeps every number, and lets go of it', () => {
  const accounts = bank(a('1', 'Saver', 'savings', 20000), a('5', 'Card', 'card', 40000), a('4', 'Checking', 'checking', 11000));
  const data = go(base(), accounts);
  const free = { ...data, ...release(data, accounts[0]), banks: [] };
  assert.equal(worthOf(free).total, worthOf(data).total);
  assert.ok(!JSON.stringify([free.state, free.worth.things]).includes('account'));
  // The same bank again, with new ids: matched by name.
  const again = go(free, bank(a('9', 'Saver', 'savings', 20000), a('8', 'Card', 'card', 40000), a('7', 'Checking', 'checking', 11000)));
  assert.deepEqual([debts(again).length, again.worth.things.length, worthOf(again).total], [1, 1, worthOf(data).total]);
});
