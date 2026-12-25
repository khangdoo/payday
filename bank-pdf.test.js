// Every statement here is made up.
import test from 'node:test';
import assert from 'node:assert/strict';
import { linesFrom, readLines } from './bank-pdf.js';
import { addRows, merchant } from './spending.js';

// Words with "@" say where they end across the page, as columns do.
const page = (text) => linesFrom(text.trim().split('\n').flatMap((line, i) => {
  let x = 0;
  return line.trim().split('|').map((part) => {
    const [words, end] = part.split('@');
    const width = words.trim().length * 5;
    x = end ? Number(end) - width : x;
    const item = { text: words.trim(), x, y: 1000 - i * 12, width };
    x += width + 10;
    return item;
  });
}));
const read = (text) => { const { rows, sure } = readLines(page(text), '2027-01-20'); return [sure, ...rows.map((row) => `${row.date} ${merchant(row.name)} ${row.cents}`)]; };

test('uses the headings when amounts have no sign', () => {
  assert.deepEqual(read(`December 01, 2026 through December 31, 2026
    Beginning Balance|$500.00
    Ending Balance|$1,857.25
    DEPOSITS AND ADDITIONS
    12/04|Acme Payroll|$1,400.00
    Total Deposits and Additions|$1,400.00
    ATM & DEBIT CARD WITHDRAWALS
    12/05|Card Purchase 12/04 Shell Oil 57444 LA CA|$42.75
    DAILY ENDING BALANCE
    12/04|1,900.00|12/05|1,857.25`), [true, '2026-12-05 Shell Oil 4275']);
});
test('uses the columns, and finds a place on the next line', () => {
  assert.deepEqual(read(`December 31, 2026
    Date|Description|Additions@300|Subtractions@400|Balance@500
    12/4|Acme|1,400.00@300|1,900.00@500
    12/5|Purchase authorized on 12/04|40.25@400
    Shell Oil 57444 LA CA`), [null, '2026-12-05 Shell Oil 4025']);
});
test('uses the balance when nothing else says which way', () => {
  assert.deepEqual(read(`12/31/2026
    Date|Description|Amount@400|Balance@500
    12/01|Beginning balance|500.00@500
    12/04|Acme|1,400.00@400|1,900.00@500
    12/05|Shell Oil|40.25@400|1,859.75@500
    12/31|Ending balance|1,859.75@500`), [true, '2026-12-05 Shell Oil 4025']);
});
test('reads checks listed side by side', () => {
  assert.deepEqual(read(`12/31/2026
    Checks
    12/02|1042|-650.00|12/03|1043|-50.00`), [null, '2026-12-02 Check 65000', '2026-12-03 Check 5000']);
});
test('gives December to last year in a January statement', () => {
  assert.deepEqual(read(`Dec 15, 2026 - Jan 14, 2027
    Dec 22|Shell Oil|- $40.25
    Jan 10|Geico|- $90.00`), [null, '2026-12-22 Shell Oil 4025', '2027-01-10 Geico 9000']);
});
test('on a credit card, a minus is money back', () => {
  assert.deepEqual(read(`11/20/2026 - 12/19/2026
    Previous Balance|$200.00
    New Balance|$40.25
    Credit Limit|$1,000.00
    PAYMENTS AND OTHER CREDITS
    12/01|Payment Thank You|-200.00
    PURCHASES
    12/05|Shell Oil|40.25`), [true, '2026-12-05 Shell Oil 4025']);
});
test('says when the balances don’t add up', () => {
  assert.equal(read(`12/31/2026
    Beginning balance|$500.00
    Ending balance|$400.00
    Withdrawals
    12/05|Shell Oil|40.25`)[0], false);
});
test('a page with no purchases says so', () => {
  assert.throws(() => read('Hello there\nDear customer, your fee is $5.00.'), /No purchases/);
});
test('a PDF and a CSV of the same month count once', () => {
  const csv = [{ date: '2026-12-04', name: 'SHELL OIL 57444', cents: 4025 }, { date: '2026-12-04', name: 'KROGER', cents: 4025 }];
  const pdf = [{ date: '2026-12-05', name: 'Card Purchase 12/04 Shell', cents: 4025, pdf: true }, { date: '2026-12-05', name: 'Card Purchase 12/04 Kroger', cents: 4025, pdf: true }, { date: '2026-12-09', name: 'Netflix', cents: 1549, pdf: true }];
  assert.equal(addRows(csv, pdf).added, 1);
  assert.equal(addRows(addRows([], pdf).rows, pdf).added, 0);
  assert.equal(addRows(addRows([], pdf).rows, csv).added, 0);
});
