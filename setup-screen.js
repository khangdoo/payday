// First run: paycheck, next payday, biggest bills, and then an answer. Everything
// else can wait. Food and gas comes with the answer, because without it the app
// would tell people to put away money they need.
import { newState, parseMoney, formatMoney, addDays, daysBetween, planPayday } from './money.js';
import { saveSetup, loadSetup, eraseSetup } from './store.js';
import { button, label, line, moneyField, topLine, safe } from './parts.js';
import { monthDay, weekdayDate, list } from './words.js';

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
  const before = { payday: 'paycheck', bills: 'payday', food: 'bills' }[draft.step];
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
    bills: () => ({
      html: `${topLine('Payday', button('back', 'Back'))}<form class="paper entry" data-submit="bill" novalidate>
        <h1 tabindex="-1">${draft.bills.length ? 'Any other big bills?' : 'What are your biggest bills?'}</h1>
        ${draft.bills.length ? `<ul class="added">${draft.bills.map((bill, i) => `<li class="piece"><button type="button" data-do="remove" data-i="${i}" aria-label="Remove ${safe(bill.name)}, ${formatMoney(bill.amount)}">${label({ name: bill.name, note: `due ${monthDay(bill.first)}`, amount: formatMoney(bill.amount) })}<span class="take">Remove</span></button></li>`).join('')}</ul>` : '<p class="note">Rent, car, loans. You can add the small ones later.</p>'}
        <div data-first>${line({ name: 'name', label: 'Bill' })}</div>
        ${line({ name: 'amount', label: 'Amount', type: 'money' })}
        ${line({ name: 'date', label: 'Next due', type: 'date', min: today, max: addDays(today, 365) })}
        <div class="actions"><button class="primary" value="next">See what’s left</button>
          <div class="others"><button class="quiet" value="more">Add another</button></div></div></form>`,
    }),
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

  // Adds the bill that's typed in. Returns errors, or null.
  function addBill({ name, amount, date }) {
    const cents = parseMoney(amount);
    const errors = {};
    if (!name.trim()) errors.name = 'Give this bill a name.';
    if (!cents) errors.amount = 'Enter a dollar amount, like 850.';
    if (!date || date < today) errors.date = 'Pick today or a later date.';
    if (Object.keys(errors).length) return errors;
    draft.bills.push({ id: crypto.randomUUID(), name: name.trim(), amount: cents, dueDay: Number(date.slice(8)), first: date });
    return null;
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
      bill: (values, which) => {
        const empty = !values.name.trim() && !values.amount.trim() && !values.date;
        if (!(empty && which === 'next')) {
          const errors = addBill(values);
          if (errors) return errors;
        }
        if (which === 'more') return show('bills');
        show('food');
      },
      food: ({ amount }) => {
        const cents = parseMoney(amount);
        if (cents === null) return 'Enter a dollar amount, like 200.';
        finish(cents);
      },
    },
    do: {
      back: goBack,
      soon: (pressed) => { draft.nextPayday = addDays(today, Number(pressed.dataset.days)); show('bills'); },
      remove: (pressed) => { draft.bills.splice(Number(pressed.dataset.i), 1); show('bills'); },
    },
  };
}
