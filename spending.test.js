// Every purchase here is made up.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readStatement, merchant, categoryOf, addRows, byCategory, repeating, newBills, setBills } from './spending.js';

const out = (text) => readStatement(text).map((r) => [r.date, r.name, r.cents]);

test('reads a file with one signed amount', () => {
  assert.deepEqual(out('Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #\nDEBIT,01/05/2027,"SHELL OIL 123, LA",-40.25,DEBIT_CARD,100.00,,\nCREDIT,01/04/2027,PAYROLL,1400.00,ACH_CREDIT,140.25,,\n'), [['2027-01-05', 'SHELL OIL 123, LA', 4025]]);
});
test('skips a summary above the headings', () => {
  assert.deepEqual(out('Description,,Summary Amt.\nBeginning balance as of 01/01/2027,,"1,000.00"\n\nDate,Description,Amount,Running Bal.\n01/02/2027,"KROGER 55","-1,012.10","0.00"\n'), [['2027-01-02', 'KROGER 55', 101210]]);
});
test('reads separate debit and credit columns', () => {
  assert.deepEqual(out('Status,Date,Description,Debit,Credit\nCleared,01/03/2027,NETFLIX,15.49,\nCleared,01/03/2027,REFUND,,20.00\n'), [['2027-01-03', 'NETFLIX', 1549]]);
});
test('uses the type column when every amount is positive', () => {
  assert.deepEqual(out('Account Number,Transaction Description,Transaction Date,Transaction Type,Transaction Amount,Balance\n1234,Withdrawal from GEICO,01/10/27,Debit,90,10\n1234,Deposit from JOB,01/09/27,Credit,500,100\n'), [['2027-01-10', 'Withdrawal from GEICO', 9000]]);
});
test('reads a file with no headings', () => {
  assert.deepEqual(out('"01/02/2027","-12.00","*","","TACO BELL 1"\n"01/03/2027","900.00","*","","PAYROLL"\n'), [['2027-01-02', 'TACO BELL 1', 1200]]);
});
test('reads day-first dates, semicolons, brackets and windows line ends', () => {
  assert.deepEqual(out('\uFEFFDate;Description;Amount\r\n25/01/2027;A shop;(5.5)\r\n02/01/2027;B shop;-6\r\n'), [['2027-01-25', 'A shop', 550], ['2027-01-02', 'B shop', 600]]);
});
test('reads the format money apps use', () => {
  assert.deepEqual(out('<OFX><STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20270105120000[-8:PST]<TRNAMT>-9.99<FITID>1<NAME>A&amp;B</STMTTRN><STMTTRN><DTPOSTED>20270106<TRNAMT>50.00<NAME>IN</STMTTRN></OFX>'), [['2027-01-05', 'A&B', 999]]);
});
test('says what to do with files it can’t read', () => {
  assert.throws(() => readStatement('PK\u0003'), /Excel/);
  for (const text of ['', 'hello', '{"version":1}', 'Date,Description,Amount\n', 'Date,Description,Amount\nx,y,z']) assert.throws(() => readStatement(text), /no spending/);
});
test('finds the place in a bank’s wording', () => {
  for (const [raw, who] of [['POS DEBIT 0412 SHELL OIL 57444 LOS ANGELES CA', 'Shell Oil'], ['PURCHASE AUTHORIZED ON 01/02 TRADER JOE S #123 IRVINE CA', 'Trader Joe S'], ['SQ *CORNER BAGELS', 'Corner Bagels'], ['NETFLIX.COM 408-540', 'Netflix'], ['AMZN MKTP US*2K4', 'Amazon'], ['CHECK 1042', 'Check'], ['GEICO DES:INSURANCE ID:123 INDN:X', 'Geico'], ['7-ELEVEN 33021', '7-Eleven'], ['1234', '1234']]) assert.equal(merchant(raw), who);
});
test('sorts places, and a person’s own choice wins', () => {
  for (const [raw, key] of [['UBER *EATS', 'eating'], ['UBER TRIP', 'gas'], ['COSTCO GAS 1', 'gas'], ['COSTCO WHSE 1', 'groceries'], ['ONLINE TRANSFER TO SAV', 'moved'], ['ZELLE TO SAM', 'cash'], ['MYSTERY LLC', 'other']]) assert.equal(categoryOf(raw), key, raw);
  assert.equal(categoryOf('MYSTERY LLC 2204', { 'Mystery Llc': 'health' }), 'health');
});
test('overlapping files count each purchase once', () => {
  const a = { date: '2027-01-02', name: 'X', cents: 100 }, b = { date: '2027-01-03', name: 'X', cents: 100 };
  const first = addRows([], [a, a]);
  assert.equal(first.added, 2);
  const second = addRows(first.rows, [a, a, b]);
  assert.equal(second.added, 1);
  assert.equal(second.rows.length, 3);
  assert.equal(second.rows[0].date, '2027-01-03');
});
test('categories add up to the total, and moved money isn’t spending', () => {
  const rows = addRows([], [['SHELL', 1033], ['KROGER', 2033], ['NETFLIX', 1034], ['ONLINE TRANSFER TO SAV', 50000]].map(([name, cents]) => ({ date: '2027-01-02', name, cents }))).rows;
  const seen = byCategory({ rows, rules: {} });
  assert.equal(seen.total, 4100);
  assert.equal(seen.groups.reduce((sum, g) => sum + g.shown, 0), seen.total);
  assert.equal(seen.moved.cents, 50000);
  assert.equal(seen.last, null);
});
const months = (name, day, amounts) => amounts.map((cents, i) => ({ date: `2026-${String(12 - i).padStart(2, '0')}-${String(day).padStart(2, '0')}`, name, cents }));
test('a month holds each monthly bill once', () => {
  const rows = addRows([], [...months('CHECK 1', 1, [70000, 70000, 70000]), { date: '2026-12-31', name: 'KROGER', cents: 100 }, { date: '2026-10-01', name: 'KROGER', cents: 100 }]).rows;
  const seen = byCategory({ rows, rules: {} });
  assert.deepEqual([seen.from, seen.to, seen.total, seen.last], ['2026-12-01', '2026-12-31', 70100, 70000]);
  const early = byCategory({ rows: rows.filter((row) => row.date < '2026-12-02'), rules: {} });
  assert.deepEqual([early.from, early.to, early.total], ['2026-11-02', '2026-12-01', 70000]);
});
test('finds monthly bills and leaves everyday spending alone', () => {
  const rows = addRows([], [...months('CHECK 1', 1, [70000, 70000, 70000]), ...months('CITY ELECTRIC', 12, [9000, 8000, 7500]), ...months('KROGER', 9, [5000, 5000, 5000]), ...months('APPLE.COM/BILL', 5, [999, 999]), ...months('APPLE.COM/BILL', 20, [299, 299]), ...months('ONE TIME LLC', 3, [4000]), { date: '2026-12-20', name: 'KROGER', cents: 100 }]).rows;
  const found = repeating({ rows, rules: {} }).map((b) => [b.name, b.amount, b.dueDay, b.varies]);
  assert.deepEqual(found, [['Check', 70000, 1, false], ['City Electric', 9000, 12, true], ['Apple', 999, 5, false], ['Apple', 299, 20, false]]);
  assert.equal(repeating({ rows, rules: {}, no: ['Apple'] }).length, 2);
});
test('a bill that stopped isn’t offered', () => {
  const rows = addRows([], [...months('OLD GYM', 3, [3000, 3000]).map((r) => ({ ...r, date: r.date.replace('-12-', '-08-').replace('-11-', '-07-') })), { date: '2026-12-20', name: 'KROGER', cents: 100 }]).rows;
  assert.deepEqual(repeating({ rows, rules: {} }), []);
});
test('bills already on the list aren’t offered again', () => {
  const found = [{ name: 'Check', amount: 70000, dueDay: 1 }, { name: 'Geico', amount: 9000, dueDay: 10 }, { name: 'Netflix', amount: 1549, dueDay: 7 }];
  assert.deepEqual(newBills(found, [{ name: 'Rent', amount: 70000, dueDay: 31 }, { name: 'Geico car', amount: 5000, dueDay: 20 }, { name: 'Other bills', amount: 1549, guess: true }]).map((b) => b.name), ['Netflix']);
});

const sheet = (...groups) => ({ rows: addRows([], [...groups.flat(), { date: '2026-12-28', name: 'KROGER', cents: 100 }]).rows, rules: {}, no: [] });
const ids = () => { let n = 0; return () => `new${++n}`; };
const facts = (bills) => bills.map((b) => [b.name, b.amount, b.dueDay]);
test('bills that repeat go on the list by themselves', () => {
  const mine = [{ id: 'a', name: 'Rent', amount: 70000, dueDay: 1 }];
  const { bills, added, changed } = setBills(mine, sheet(months('CHECK 1', 1, [70000, 70000]), months('GEICO', 10, [9000, 9000])), ids());
  assert.deepEqual(facts(bills), [['Rent', 70000, 1], ['Geico', 9000, 10]]);
  assert.deepEqual([added.length, added[0].paid, changed.length, 'paid' in bills[1]], [1, '2026-12-10', 0, false]);
});
test('a newer file updates a bill it set up, but not one changed by hand', () => {
  const newer = sheet(months('GEICO', 12, [9900, 9900, 9900]));
  const auto = { id: 'a', name: 'Geico', who: 'Geico', auto: true, amount: 9000, dueDay: 10 };
  assert.deepEqual(facts(setBills([auto], newer, ids()).bills), [['Geico', 9900, 12]]);
  const { auto: gone, ...hand } = { ...auto, name: 'Car', amount: 2000 };
  assert.deepEqual(facts(setBills([hand], newer, ids()).bills), [['Car', 2000, 10]]);
});
test('a removed bill stays removed, and the same file changes nothing twice', () => {
  const file = sheet(months('GEICO', 10, [9000, 9000]), months('APPLE.COM/BILL', 5, [999, 999]), months('APPLE.COM/BILL', 20, [299, 299]));
  assert.equal(setBills([], { ...file, no: ['Geico'] }, ids()).added.length, 2);
  const once = setBills([], file, ids()).bills;
  const twice = setBills(once, file, ids());
  assert.deepEqual([once.length, twice.added.length, twice.changed.length], [3, 0, 0]);
});
test('the due day handles weekends and the end of a month', () => {
  const day = (...dates) => repeating({ rows: addRows([], [...dates.map((date) => ({ date, name: 'GEICO', cents: 9000 })), { date: '2026-12-31', name: 'KROGER', cents: 1 }]).rows, rules: {} })[0].dueDay;
  assert.equal(day('2026-12-12', '2026-11-10'), 10);
  assert.equal(day('2026-12-01', '2026-10-31', '2026-10-01'), 1);
  assert.equal(day('2026-12-02', '2026-10-31'.replace('10-31', '11-01'), '2026-10-01'), 1);
});
