// First run: paycheck, next payday, biggest bills, and then an answer. Everything
// else can wait. Food and gas comes with the answer, because without it the app
// would tell people to put away money they need.
import { newState, parseMoney, formatMoney, addDays, daysBetween, planPayday } from './money.js';
import { saveSetup, loadSetup, eraseSetup } from './store.js';
import { button, label, line, moneyField, topLine, safe } from './parts.js';
import { monthDay, weekdayDate, list, ordinal } from './words.js';

// The bills most people have, so nobody has to type their names.
const COMMON = ['Rent', 'Car payment', 'Insurance', 'Phone', 'Internet', 'Electricity', 'Credit card', 'Loan'];
const DEBTS = new Set(['Credit card', 'Loan']);

const fresh = () => ({ step: 'paycheck', paycheck: null, nextPayday: null, bills: [] });
let draft = loadSetup() ?? fresh();

// A first guess at how often someone is paid. They can fix it in My plan.
function guessSchedule(from, next) {
  const days = daysBetween(from, next);
  if (days <= 10) return { everyDays: 7 };
  return days <= 20 ? { everyDays: 14 } : { monthDays: [Number(next.slice(8))] };
}

const stateFor = (app, food = 0) => newState({
  usualPaycheck: draft.paycheck, foodAndGas: food, schedule: guessSchedule(app.today, draft.nextPayday), bills: draft.bills,
});

export function setupScreen(app) {
  const show = (step, options) => {
    draft.step = step;
    saveSetup(draft);
    history.pushState({ inner: true }, '');
    app.draw(options);
  };
  const before = { payday: 'paycheck', bills: 'payday', bill: 'bills', food: 'bills' }[draft.step];
  // The phone's back button goes back one question.
  const goBack = () => { if (!before) return false; draft.step = before; saveSetup(draft); app.draw(); return true; };
  const { today } = app;

  const steps = {
    paycheck: () => ({
      html: `${topLine('Payday')}<form class="paper entry" data-submit="paycheck" novalidate>
        <h1 tabindex="-1">How much is this paycheck?</h1>
        <div data-first>${moneyField('Paycheck', draft.paycheck)}</div>
        <p class="note" id="note" aria-live="polite">A few quick questions, then you’ll know what to do with it.</p>
        <div class="actions"><button class="primary">Next</button></div></form>
        <p class="fine">Payday is for learning, not financial advice. What you type stays on this device.</p>
        <div class="others">${button('go', 'I have a saved file', 'quiet', 'data-to="data"')}</div>`,
    }),
    payday: () => ({
      html: `${topLine('Payday', button('back', 'Back'))}<form class="paper entry" data-submit="payday" novalidate>
        <h1 tabindex="-1">When is your next payday?</h1>
        <div class="choices">${[7, 14].map((n) => button('soon', `<span>In ${n / 7 === 1 ? 'a week' : '2 weeks'}</span> <small>${weekdayDate(addDays(today, n))}</small>`, 'choice', `data-days="${n}"`)).join('')}</div>
        ${line({ name: 'date', label: 'Or pick a date', type: 'date', value: draft.nextPayday, min: addDays(today, 1), max: addDays(today, 92) })}
        <div class="actions"><button class="primary">Next</button></div></form>`,
    }),
    bills: () => {
      const left = COMMON.filter((name) => !draft.bills.some((bill) => bill.name === name));
      return {
        html: `${topLine('Payday', button('back', 'Back'))}<section class="paper entry" aria-label="Your bills">
        <h1 tabindex="-1">${draft.bills.length ? 'Any other big bills?' : 'Which bills do you pay?'}</h1>
        ${draft.bills.length ? `<ul class="added">${draft.bills.map((bill, i) => `<li class="piece"><button type="button" data-do="edit" data-i="${i}">${label({ name: bill.name, note: `due the ${ordinal(bill.dueDay)}`, amount: formatMoney(bill.amount) })}<span class="take">Change</span></button></li>`).join('')}</ul>` : '<p class="note">Tap a big one to start. You can add small ones later.</p>'}
        <div class="choices names">${left.map((name) => button('add', name, 'choice', `data-name="${name}"`)).join('')}${button('add', 'Something else', 'choice', 'data-name=""')}</div>
        <div class="actions">${draft.bills.length ? button('billsDone', 'That’s all of them', 'primary') : `<div class="others">${button('billsDone', 'I don’t have any')}</div>`}</div></section>`,
      };
    },
    // One bill: type the amount, tap the day, and it's on the list.
    bill: () => {
      const bill = draft.bills[draft.at];
      const name = bill?.name ?? draft.name;
      return {
        html: `${topLine('Payday', button('back', 'Back'))}<form class="paper entry" data-submit="bill" novalidate>
        <h1 tabindex="-1">${name ? `How much is ${COMMON.includes(name) ? 'your ' : ''}${safe(COMMON.includes(name) ? name.toLowerCase() : name)}?` : 'What’s the bill?'}</h1>
        ${name ? '' : `<div data-first>${line({ name: 'name', label: 'Name' })}</div>`}
        <div ${name ? 'data-first' : ''}>${moneyField('Amount each month', bill?.amount)}</div>
        <p class="note" id="note" aria-live="polite">${DEBTS.has(name) ? 'Use the smallest payment allowed each month.' : 'What you pay each month.'}</p>
        <button class="sr" tabindex="-1" aria-hidden="true">Next</button>
        <fieldset class="pick"><legend>${bill ? 'Day it’s due' : 'Tap the day it’s due'}</legend>${Array.from({ length: 31 }, (_, i) => `<button value="${i + 1}" aria-label="The ${ordinal(i + 1)}" ${bill?.dueDay === i + 1 ? 'aria-current="true"' : ''}>${i + 1}</button>`).join('')}</fieldset>
        ${bill ? `<div class="actions"><button class="primary" value="${bill.dueDay}">Save</button><div class="others">${button('remove', 'Remove')}</div></div>` : ''}</form>`,
      };
    },
    food: () => {
      const plan = planPayday(stateFor(app), { paycheck: draft.paycheck, date: today, nextPayday: draft.nextPayday });
      const spare = draft.paycheck - plan.billsTotal;
      const left = Math.abs(spare);
      const now = draft.bills.filter((bill) => plan.bills.some((b) => b.id === bill.id)).map((bill) => safe(bill.name));
      const later = draft.bills.filter((bill) => !plan.bills.some((b) => b.id === bill.id)).map((bill) => safe(bill.name));
      const until = monthDay(draft.nextPayday);
      const split = later.length ? `${now.length ? `${list(now)} ${now.length === 1 ? 'comes' : 'come'} out of this check. ` : ''}${list(later)} ${later.length === 1 ? 'is' : 'are'} due after ${until}, so a later check covers ${later.length === 1 ? 'it' : 'them'}.` : '';
      return {
        html: `${topLine('Payday', button('back', 'Back'))}<form class="paper entry" data-submit="food" novalidate>
          <h1 tabindex="-1"><span class="words">${spare < 0 ? 'Bills are' : 'You have'}</span><span class="big" style="--digits:${formatMoney(left).length}">${formatMoney(left)}</span><span class="words">${spare < 0 ? 'more than this check' : 'after bills'}</span></h1>
          ${split ? `<p class="note">${split}</p>` : ''}
          <p class="ask">${spare < 0 ? 'About how much' : 'How much of it'} do you need for food and gas until ${until}?</p>
          ${moneyField('Food and gas')}
          <p class="note" id="note" aria-live="polite">A guess is fine. You can change it later.</p>
          <div class="actions"><button class="primary">See what to do</button></div></form>`,
      };
    },
  };

  const finish = (food) => {
    const { paycheck, nextPayday } = draft;
    app.start({ version: 1, state: stateFor(app, food), period: null, flow: null, undo: null });
    const flow = app.payday();
    flow.setNextPayday(nextPayday);
    flow.enterPaycheck(String(paycheck / 100));
    app.change({ flow: flow.snapshot() });
    draft = fresh();
    eraseSetup();
    navigator.storage?.persist?.(); // asks the browser not to clear this data
    app.home();
  };

  // Adds the bill, or saves a change to it. Returns what's wrong, or nothing.
  function keepBill(values, day) {
    const old = draft.bills[draft.at];
    const name = (old?.name ?? (draft.name || values.name)).trim();
    const amount = parseMoney(values.amount);
    if (!name) return { name: 'Give this bill a name.' };
    if (!amount) return 'Enter a dollar amount, like 850.';
    // "Next" on a keyboard: the day is the only thing left to answer.
    if (!day) return void app.root.querySelector('.pick button').focus();
    const bill = { id: old?.id ?? crypto.randomUUID(), name, amount, dueDay: Number(day) };
    if (old) draft.bills[draft.at] = bill; else draft.bills.push(bill);
    show('bills');
  }

  return {
    step: `setup-${draft.step}`,
    ...steps[draft.step](),
    back: goBack,
    submit: {
      paycheck: ({ amount }) => {
        const cents = parseMoney(amount);
        if (cents === null) return 'Enter a dollar amount, like 1,250.';
        draft.paycheck = cents;
        show('payday');
      },
      payday: ({ date }) => {
        if (!date || date <= today) return { date: 'Pick a date after today.' };
        draft.nextPayday = date;
        show('bills');
      },
      bill: keepBill,
      food: ({ amount }) => {
        const cents = parseMoney(amount);
        if (cents === null) return 'Enter a dollar amount, like 200.';
        finish(cents);
      },
    },
    do: {
      back: goBack,
      soon: (pressed) => { draft.nextPayday = addDays(today, Number(pressed.dataset.days)); show('bills'); },
      add: (pressed) => { draft.at = null; draft.name = pressed.dataset.name; show('bill'); },
      edit: (pressed) => { draft.at = Number(pressed.dataset.i); show('bill'); },
      remove: () => { draft.bills.splice(draft.at, 1); show('bills'); },
      billsDone: () => show('food'),
    },
  };
}
