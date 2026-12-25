// Adding bills, in setup and in My plan: tap every bill you pay, then answer two
// things about each one. Tapping the day moves on to the next bill by itself.
import { parseMoney } from './money.js';
import { button, line, moneyField, safe, newId } from './parts.js';
import { ordinal } from './words.js';

// The bills most people have, so nobody has to type their names.
export const COMMON = ['Rent', 'Car payment', 'Insurance', 'Phone', 'Internet', 'Electricity', 'Credit card', 'Loan'];
const DEBTS = new Set(['Credit card', 'Loan']);
const same = (a, b) => a.toLowerCase() === b.toLowerCase();

// The days of a month to tap. Each button is described by `look`.
export const dayGrid = (words, look) => `<fieldset class="pick"><legend>${words}</legend>${Array.from({ length: 31 }, (_, i) => `<button ${look(i + 1)} aria-label="The ${ordinal(i + 1)}">${i + 1}</button>`).join('')}</fieldset>`;

export function pickForm({ names, picked = [], more = '', others = '' }) {
  const typed = picked.filter((name) => !names.includes(name)).join(', ');
  return `<form class="paper entry" data-submit="picked" novalidate>
    <h1 tabindex="-1">Which bills do you pay?</h1>
    <p class="note">Tap all of them. Next, you’ll add the amount and day for each.</p>
    <div class="choices names picks">${names.map((name, i) => `<label><input type="checkbox" name="pick-${i}" value="${name}" ${picked.includes(name) ? 'checked' : ''}><span>${name}</span></label>`).join('')}</div>
    ${line({ name: 'typed', label: 'Anything else?', value: typed, hint: 'Put a comma between them, like gym, daycare.' }).replace('maxlength="40"', 'maxlength="300"')}
    ${more}
    <div class="actions"><button class="primary">Next</button>${others ? `<div class="others">${others}</div>` : ''}</div></form>`;
}

// The names someone picked and typed, each one once.
export function readPicked(values, taken = []) {
  const typed = values.typed.split(',').map((name) => name.trim().slice(0, 40)).filter(Boolean).map((name) => name[0].toUpperCase() + name.slice(1));
  const all = [...Object.keys(values).filter((key) => key.startsWith('pick-')).map((key) => values[key]), ...typed];
  return all.filter((name, i) => all.findIndex((other) => same(name, other)) === i && !taken.some((other) => same(name, other)));
}

export function billForm({ name, bill, title, others }) {
  return `<form class="paper entry" data-submit="bill" novalidate>
    <h1 tabindex="-1">${title ?? `How much is ${COMMON.includes(name) ? `your ${name.toLowerCase()}${['Phone', 'Internet', 'Electricity'].includes(name) ? ' bill' : ''}` : safe(name)}?`}</h1>
    <div data-first>${moneyField('Amount each month', bill?.amount)}</div>
    <p class="note" id="note" aria-live="polite">${DEBTS.has(name) ? 'Use the smallest payment allowed each month.' : 'What you pay each month.'}</p>
    <button class="sr" tabindex="-1" aria-hidden="true">Next</button>
    ${dayGrid(bill ? 'Day it’s due' : 'Tap the day it’s due', (day) => `value="${day}" ${bill?.dueDay === day ? 'aria-current="true"' : ''}`)}
    <div class="actions" ${bill ? '' : 'hidden'}><button class="primary" value="${bill?.dueDay ?? ''}">Save</button></div>
    <div class="others">${others}</div></form>`;
}

// The finished bill, or what's wrong with it, or nothing when only the day is left.
export function readBill(root, { name, bill }, values, day) {
  const amount = parseMoney(values.amount);
  if (!amount) {
    // The day is kept, so it isn't asked for twice.
    const save = root.querySelector('.actions .primary');
    if (day) {
      root.querySelectorAll('.pick button').forEach((el) => el.setAttribute('aria-current', el.value === day));
      save.value = day;
      save.parentElement.hidden = false;
    }
    return { wrong: 'Enter a dollar amount, like 85.' };
  }
  // "Next" on a keyboard: the day is the only thing left to answer.
  if (!day) { root.querySelector('.pick button').focus(); return {}; }
  return { bill: { id: bill?.id ?? newId(), name, amount, dueDay: Number(day) } };
}
