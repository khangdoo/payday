// One payday, step by step: the wording, and done / change / skip / undo.
// The math comes from money.js. This file never does its own.
import { planPayday, changeAmount, finishPayday, targetFor, formatMoney, parseMoney } from './money.js';
import { state, today } from './sample.js';

export { formatMoney };

const dateText = (date, options) =>
  new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...options }).format(new Date(date + 'T00:00:00Z'));
export const longDate = (date) => dateText(date, { weekday: 'long', month: 'long', day: 'numeric' });
export const shortDate = (date) => dateText(date, { month: 'short', day: 'numeric' });
const monthDay = (date) => dateText(date, { month: 'long', day: 'numeric' });

export function createFlow(onChange) {
  const suggested = planPayday(state, today);
  const priority = state.priorities[0];
  const target = targetFor(state, priority);
  const later = suggested.laterPeriods.find((period) => period.leftOver < 0);

  const flow = {
    status: 'ask', // ask, edit, done, skipped
    plan: suggested,
    max: suggested.left,
    get amount() { return flow.plan.moves[0].amount; },
    // Everything that comes out of the paycheck before the instruction.
    parts: [
      { key: 'food', name: 'Food and gas', amount: suggested.foodAndGas },
      ...suggested.bills.map((bill) => ({ key: bill.id, name: bill.name, note: `due ${shortDate(bill.due)}`, amount: bill.amount, due: bill.due })),
      { key: 'hold', name: later.bills[0].name, note: `due ${shortDate(later.bills[0].due)}`, amount: suggested.hold, held: true },
    ],

    set(status) { flow.status = status; onChange(flow); },
    setAmount(cents) { flow.plan = changeAmount(suggested, cents); },
    // Returns an error to show, or null if the amount was accepted.
    typeAmount(text) {
      const cents = parseMoney(text);
      if (cents === null) return 'Enter a dollar amount, like 150.';
      if (cents === 0) return 'Enter more than $0, or go back and tap Skip.';
      if (cents > flow.max) return `You have ${formatMoney(flow.max)} left to move. Enter that or less.`;
      flow.setAmount(cents);
      flow.set('ask');
      return null;
    },

    why() {
      const total = formatMoney(state.savings + flow.amount);
      const kept = flow.max - flow.amount;
      return `It’s first on your list, and this brings it to ${total} of ${formatMoney(target)}.`
        + (kept ? ` The other ${formatMoney(kept)} stays in checking.` : '');
    },
    result() {
      const after = finishPayday(state, flow.plan, flow.status === 'done' ? 'done' : 'skip');
      const next = `Your next payday is ${longDate(suggested.nextPayday)}.`;
      return flow.status === 'done'
        ? { title: `Starter savings is at ${formatMoney(after.savings)}`, text: `${formatMoney(target - after.savings)} more reaches your ${formatMoney(target)} goal. ${next}` }
        : { title: 'Nothing moved this time', text: `The ${formatMoney(flow.max)} stays in checking. ${next}` };
    },
    explain(key) {
      if (key === 'paycheck') return `The paycheck you entered for ${longDate(suggested.date)}.`;
      if (key === 'food') return `What you set aside for food and gas each payday.`;
      if (key === 'bills') return suggested.bills.map((b) => `${b.name} is ${formatMoney(b.amount)}, due ${monthDay(b.due)}.`).join(' ');
      if (key === 'hold') {
        const bill = later.bills[0];
        return `${bill.name} is ${formatMoney(bill.amount)}, due ${monthDay(bill.due)}. Your next check won’t cover all of it, so ${formatMoney(suggested.hold)} from this one waits in checking.`;
      }
      if (key === 'left') return `${formatMoney(suggested.paycheck)}, minus ${formatMoney(suggested.foodAndGas)} for food and gas, ${formatMoney(suggested.billsTotal)} for bills, and ${formatMoney(suggested.hold)} held for later, leaves ${formatMoney(flow.max)}.`;
      const part = flow.parts.find((p) => p.key === key);
      return part.due === suggested.nextPayday
        ? `Due ${longDate(part.due)}, the same day as your next payday. This check covers it.`
        : `Due ${longDate(part.due)}, before your next payday.`;
    },
  };
  return flow;
}

// The type-an-amount form. `before` and `after` let a screen put words around it.
export function editor(flow, { before = '', after = '' } = {}) {
  return `
    <form class="editor" novalidate>
      <div class="editor-line">${before}<span class="field"><span aria-hidden="true">$</span><input
        name="amount" inputmode="decimal" autocomplete="off" aria-label="Amount to move, in dollars"
        aria-describedby="editor-note" value="${(flow.amount / 100).toFixed(flow.amount % 100 ? 2 : 0)}"></span>${after}</div>
      <p class="editor-note" id="editor-note" aria-live="polite">You can move up to ${formatMoney(flow.max)}.</p>
      <div class="actions">
        <button class="primary">Use this amount</button>
        <div class="others"><button type="button" class="quiet" data-do="ask">Cancel</button></div>
      </div>
    </form>`;
}

export const actions = `
  <p class="bank">Use your bank app. Payday can’t move money.</p>
  <div class="actions">
    <button class="primary" data-do="done">I moved it</button>
    <div class="others">
      <button class="quiet" data-do="edit">Change amount</button>
      <button class="quiet" data-do="skipped">Skip</button>
    </div>
  </div>`;

export function resultView(flow) {
  const { title, text } = flow.result();
  return `
    <h1 class="result" tabindex="-1">${title}</h1>
    <p class="why">${text}</p>
    <div class="actions"><button class="quiet undo" data-do="ask">Undo</button></div>`;
}

// Buttons, the amount form, tap-to-see-the-math, and where focus goes next.
export function wire(root, flow) {
  root.addEventListener('click', (event) => {
    const action = event.target.closest('[data-do]');
    if (action) {
      const cameFrom = flow.status;
      flow.set(action.dataset.do);
      const input = root.querySelector('.editor input');
      input?.focus();
      input?.select();
      // Otherwise land on the new heading, so a screen reader says what changed.
      if (!input) root.querySelector(cameFrom === 'edit' ? '[data-do="edit"]' : 'h1').focus();
      return;
    }
    const number = event.target.closest('[data-explain]');
    if (!number) return;
    const open = number.getAttribute('aria-expanded') === 'true';
    root.querySelectorAll('[data-explain]').forEach((el) => el.setAttribute('aria-expanded', 'false'));
    root.querySelectorAll('.explain').forEach((el) => el.removeAttribute('data-open'));
    if (open) return;
    number.setAttribute('aria-expanded', 'true');
    const box = root.querySelector('#' + number.getAttribute('aria-controls'));
    box.querySelector('p').textContent = flow.explain(number.dataset.explain);
    box.setAttribute('data-open', '');
  });

  root.addEventListener('submit', (event) => {
    event.preventDefault();
    const input = event.target.elements.amount;
    const error = flow.typeAmount(input.value);
    if (!error) {
      root.querySelector('h1').focus();
      return;
    }
    const note = event.target.querySelector('.editor-note');
    note.textContent = error;
    note.setAttribute('data-error', '');
    input.setAttribute('aria-invalid', 'true');
    input.select();
  });
}

export const explainBox = (id) => `<div class="explain" id="${id}"><div><p></p></div></div>`;
