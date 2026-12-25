// First run: paycheck, next payday, biggest bills, and then an answer. Everything
// else can wait. Food and gas comes with the answer, because without it the app
// would tell people to put away money they need.
import { newState, parseMoney, formatMoney, addDays, comingPayday, planPayday, foodFor, guessBill, billsDue } from './money.js';
import { saveSetup, loadSetup, eraseSetup } from './store.js';
import { button, label, line, moneyField, topLine, safe, segments, FOOD_PER } from './parts.js';
import { monthDay, weekdayDate, list, ordinal } from './words.js';

// The bills most people have, so nobody has to type their names.
const COMMON = ['Rent', 'Car payment', 'Insurance', 'Phone', 'Internet', 'Electricity', 'Credit card', 'Loan'];
const DEBTS = new Set(['Credit card', 'Loan']);

const fresh = () => ({ step: 'paycheck', paycheck: null, nextPayday: null, bills: [] });
let draft = loadSetup() ?? fresh();

// A setup someone left halfway, from before the app asked this.
if (draft.step !== 'paycheck' && !draft.schedule) draft.step = 'often';
if (draft.listed === undefined && draft.bills.some((bill) => bill.name !== 'Rent')) draft.listed = true;

const OTHER_HINT = 'Phone, car, insurance, loans, subscriptions. A guess is fine.';

const OFTEN = [['week', 'Every week'], ['2weeks', 'Every 2 weeks'], ['twice', 'Twice a month'], ['month', 'Once a month']];

// The days of a month to tap. Each button is described by `look`.
const dayGrid = (words, look) => `<fieldset class="pick"><legend>${words}</legend>${Array.from({ length: 31 }, (_, i) => `<button ${look(i + 1)} aria-label="The ${ordinal(i + 1)}">${i + 1}</button>`).join('')}</fieldset>`;

const stateFor = (app, food = 0, per = 'payday') => newState({
  usualPaycheck: draft.paycheck, foodAndGas: food, foodPer: per, schedule: draft.schedule, bills: [...draft.bills, ...(draft.other ? [guessBill(draft.other)] : [])],
});

export function setupScreen(app) {
  const show = (step, options) => {
    draft.step = step;
    saveSetup(draft);
    history.pushState({ inner: true }, '');
    app.draw(options);
  };
  const before = { often: 'paycheck', payday: 'often', rent: 'payday', other: 'rent', bills: 'other', bill: 'bills', food: draft.listed ? 'bills' : 'other' }[draft.step];
  // The phone's back button goes back one question.
  const goBack = () => { if (!before) return false; draft.step = before; saveSetup(draft); app.draw(); return true; };
  const { today } = app;

  const steps = {
    paycheck: () => ({
      html: `${topLine('Next Dollar')}<form class="paper entry" data-submit="paycheck" novalidate>
        <h1 tabindex="-1">How much is this paycheck?</h1>
        <div data-first>${moneyField('Paycheck', draft.paycheck)}</div>
        <p class="note" id="note" aria-live="polite">A few quick questions, then you’ll know what to do with it.</p>
        <div class="actions"><button class="primary">Next</button></div></form>
        <p class="fine">Next Dollar is for learning, not financial advice. What you type stays on this device.</p>
        <div class="others">${button('go', 'I have a saved file', 'quiet', 'data-to="data"')}</div>`,
    }),
    often: () => ({
      html: `${topLine('Next Dollar', button('back', 'Back'))}<section class="paper entry" aria-label="Your pay">
        <h1 tabindex="-1">How often do you get paid?</h1>
        <p class="note">If it changes, pick the closest one. You can set the date each payday.</p>
        <div class="choices">${OFTEN.map(([key, words]) => button('often', words, 'choice', `data-often="${key}"`)).join('')}</div></section>`,
    }),
    payday: () => {
      const { often, days = [] } = draft;
      const page = (title, inside, form = '') => `${topLine('Next Dollar', button('back', 'Back'))}<${form ? 'form' : 'section'} class="paper entry" ${form || 'aria-label="Your pay"'}>
        <h1 tabindex="-1">${title}</h1>${inside}</${form ? 'form' : 'section'}>`;
      if (often === 'month') {
        return { html: page('Which day do you get paid?', dayGrid('Tap 31 for the last day of the month', (day) => `type="button" data-do="payDay" data-day="${day}"`)) };
      }
      if (often === 'twice') {
        return { html: page('Which days do you get paid?', `<div class="choices">${[[1, 15, '1st and 15th'], [15, 31, '15th and last day']].map(([a, b, words]) => button('payDays', words, 'choice', `data-days="${a},${b}"`)).join('')}</div>
          ${dayGrid(days.length ? 'Now tap the other day' : 'Or tap both days', (day) => `type="button" data-do="payDay" data-day="${day}" aria-pressed="${days.includes(day)}"`)}`) };
      }
      const n = often === 'week' ? 7 : 14;
      return { html: page('When is your next payday?', `<div class="choices">${button('soon', `<span>In ${n === 7 ? 'a week' : '2 weeks'}</span> <small>${weekdayDate(addDays(today, n))}</small>`, 'choice', `data-days="${n}"`)}</div>
        ${line({ name: 'date', label: 'Or pick a date', type: 'date', value: draft.nextPayday, min: addDays(today, 1), max: addDays(today, 92) })}
        <div class="actions"><button class="primary">Next</button></div>`, 'data-submit="payday" novalidate') };
    },
    bills: () => {
      const left = COMMON.filter((name) => !draft.bills.some((bill) => bill.name === name));
      return {
        html: `${topLine('Next Dollar', button('back', 'Back'))}<section class="paper entry" aria-label="Your bills">
        <h1 tabindex="-1">${draft.bills.length ? 'Any other big bills?' : 'Which bills do you pay?'}</h1>
        ${draft.bills.length ? `<ul class="added">${draft.bills.map((bill, i) => `<li class="piece"><button type="button" data-do="edit" data-i="${i}">${label({ name: bill.name, note: `due the ${ordinal(bill.dueDay)}`, amount: formatMoney(bill.amount) })}<span class="take">Change</span></button></li>`).join('')}</ul>` : '<p class="note">Tap a big one to start. You can add small ones later.</p>'}
        <div class="choices names">${left.map((name) => button('add', name, 'choice', `data-name="${name}"`)).join('')}${button('add', 'Something else', 'choice', 'data-name=""')}</div>
        <div class="actions">${draft.bills.length ? button('billsDone', 'That’s all of them', 'primary') : `<div class="others">${button('billsDone', 'I don’t have any')}</div>`}</div></section>`,
      };
    },
    // Rent is the biggest one for most people, so it gets its own date.
    rent: () => {
      draft.name = 'Rent';
      draft.at = draft.bills.findIndex((bill) => bill.name === 'Rent');
      return steps.bill();
    },
    // One guess covers everything else, so nobody has to list bills.
    other: () => ({
      html: `${topLine('Next Dollar', button('back', 'Back'))}<form class="paper entry" data-submit="other" novalidate>
        <h1 tabindex="-1">About how much are all your other bills each month?</h1>
        <div data-first>${moneyField('Other bills each month', draft.other)}</div>
        <p class="note" id="note" aria-live="polite">${OTHER_HINT}</p>
        <div class="actions"><button class="primary">Next</button><div class="others">${button('list', 'List them instead')}${button('noOther', 'I don’t have any')}</div></div></form>`,
    }),
    // One bill: type the amount, tap the day, and it's on the list.
    bill: () => {
      const bill = draft.bills[draft.at];
      const name = bill?.name ?? draft.name;
      return {
        html: `${topLine('Next Dollar', button('back', 'Back'))}<form class="paper entry" data-submit="bill" novalidate>
        <h1 tabindex="-1">${draft.step === 'rent' ? 'How much is your rent or mortgage?' : name ? `How much is ${COMMON.includes(name) ? 'your ' : ''}${safe(COMMON.includes(name) ? name.toLowerCase() : name)}?` : 'What’s the bill?'}</h1>
        ${name ? '' : `<div data-first>${line({ name: 'name', label: 'Name' })}</div>`}
        <div ${name ? 'data-first' : ''}>${moneyField('Amount each month', bill?.amount)}</div>
        <p class="note" id="note" aria-live="polite">${DEBTS.has(name) ? 'Use the smallest payment allowed each month.' : 'What you pay each month.'}</p>
        <button class="sr" tabindex="-1" aria-hidden="true">Next</button>
        ${dayGrid(bill ? 'Day it’s due' : 'Tap the day it’s due', (day) => `value="${day}" ${bill?.dueDay === day ? 'aria-current="true"' : ''}`)}
        <div class="actions" ${bill ? '' : 'hidden'}><button class="primary" value="${bill?.dueDay ?? ''}">Save</button></div>
        ${draft.step === 'rent' ? `<div class="others">${button('noRent', 'I don’t pay any')}</div>` : bill ? `<div class="others">${button('remove', 'Remove')}</div>` : ''}</form>`,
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
        html: `${topLine('Next Dollar', button('back', 'Back'))}<form class="paper entry" data-submit="food" novalidate>
          <h1 tabindex="-1"><span class="words">${spare < 0 ? 'Bills are' : 'You have'}${draft.other ? ' about' : ''}</span><span class="big" style="--digits:${formatMoney(left).length}">${formatMoney(left)}</span><span class="words">${spare < 0 ? 'more than this check' : 'after bills'}</span></h1>
          ${split ? `<p class="note">${split}</p>` : ''}
          <p class="ask">About how much do you spend on food and gas?</p>
          ${moneyField('Food and gas')}
          ${segments('per', 'For each', FOOD_PER, 'week')}
          <p class="note" id="note" aria-live="polite">A guess is fine. You can change it any time.</p>
          <div class="actions"><button class="primary">See what to do</button></div></form>`,
      };
    },
  };

  const finish = (food, per) => {
    const { paycheck, nextPayday } = draft;
    app.start({ version: 1, state: stateFor(app, food, per), period: null, flow: null, undo: null });
    const flow = app.payday();
    flow.setNextPayday(nextPayday);
    flow.enterPaycheck(String(paycheck / 100));
    app.change({ flow: flow.snapshot() });
    draft = fresh();
    eraseSetup();
    navigator.storage?.persist?.(); // asks the browser not to clear this data
    app.home();
  };

  // Pay that lands on set days of the month, so the next date can be worked out.
  function paidOn(days) {
    draft.days = [];
    draft.schedule = { monthDays: days.sort((a, b) => a - b) };
    draft.nextPayday = comingPayday({ schedule: draft.schedule, nextPayday: null }, today);
    show('rent');
  }

  // Adds the bill, or saves a change to it. Returns what's wrong, or nothing.
  function keepBill(values, day) {
    const old = draft.bills[draft.at];
    const name = (old?.name ?? (draft.name || values.name)).trim();
    const amount = parseMoney(values.amount);
    if (!name) return { name: 'Give this bill a name.' };
    if (!amount) {
      // The day is kept, so it isn't asked for twice.
      const save = app.root.querySelector('.actions .primary');
      if (day) {
        app.root.querySelectorAll('.pick button').forEach((el) => el.setAttribute('aria-current', el.value === day));
        save.value = day;
        save.parentElement.hidden = false;
      }
      return 'Enter a dollar amount, like 850.';
    }
    // "Next" on a keyboard: the day is the only thing left to answer.
    if (!day) return void app.root.querySelector('.pick button').focus();
    const bill = { id: old?.id ?? crypto.randomUUID(), name, amount, dueDay: Number(day) };
    if (old) draft.bills[draft.at] = bill; else draft.bills.push(bill);
    show(draft.step === 'rent' ? 'other' : 'bills');
  }

  return {
    step: `setup-${draft.step}`,
    ...steps[draft.step](),
    back: goBack,
    // Shows what the amount comes to for this check, as it's typed.
    typed: ({ form }) => {
      if (draft.step === 'other') {
        const cents = parseMoney(form.elements.amount.value);
        const note = form.querySelector('.note');
        note.textContent = cents ? `This check sets aside ${formatMoney(billsDue([guessBill(cents)], addDays(today, -1), draft.nextPayday)[0].amount)} of it. That’s a little extra, in case some come due early.` : OTHER_HINT;
        delete note.dataset.hint;
        return note.removeAttribute('data-error');
      }
      if (draft.step !== 'food') return;
      const [cents, per] = [parseMoney(form.elements.amount.value), form.elements.per.value];
      const note = form.querySelector('.note[id]');
      note.textContent = cents && per !== 'payday' ? `That’s ${formatMoney(foodFor({ foodAndGas: cents, foodPer: per }, today, draft.nextPayday))} until ${monthDay(draft.nextPayday)}.` : 'A guess is fine. You can change it any time.';
      delete note.dataset.hint;
      note.removeAttribute('data-error');
    },
    submit: {
      paycheck: ({ amount }) => {
        const cents = parseMoney(amount);
        if (cents === null) return 'Enter a dollar amount, like 1,250.';
        draft.paycheck = cents;
        show('often');
      },
      payday: ({ date }) => {
        if (!date || date <= today) return { date: 'Pick a date after today.' };
        draft.nextPayday = date;
        show('rent');
      },
      bill: keepBill,
      other: ({ amount }) => {
        const cents = parseMoney(amount);
        if (cents === null) return 'Enter a dollar amount, like 300.';
        Object.assign(draft, { other: cents, listed: false });
        show('food');
      },
      food: ({ amount, per }) => {
        const cents = parseMoney(amount);
        if (cents === null) return 'Enter a dollar amount, like 200.';
        finish(cents, per);
      },
    },
    do: {
      back: goBack,
      soon: (pressed) => { draft.nextPayday = addDays(today, Number(pressed.dataset.days)); show('rent'); },
      often: ({ dataset: { often } }) => {
        Object.assign(draft, { often, days: [], nextPayday: null, schedule: { everyDays: often === 'week' ? 7 : 14 } });
        show('payday');
      },
      payDays: (pressed) => paidOn(pressed.dataset.days.split(',').map(Number)),
      payDay: (pressed) => {
        const day = Number(pressed.dataset.day);
        const { often, days = [] } = draft;
        if (often === 'month') return paidOn([day]);
        draft.days = days.includes(day) ? [] : [...days, day];
        if (draft.days.length === 2) return paidOn(draft.days);
        saveSetup(draft);
        app.draw({ focus: `[data-day="${day}"]` });
      },
      add: (pressed) => { draft.at = null; draft.name = pressed.dataset.name; show('bill'); },
      edit: (pressed) => { draft.at = Number(pressed.dataset.i); show('bill'); },
      remove: () => { draft.bills.splice(draft.at, 1); show('bills'); },
      billsDone: () => show('food'),
      noRent: () => { draft.bills = draft.bills.filter((bill) => bill.name !== 'Rent'); show('other'); },
      noOther: () => { Object.assign(draft, { other: null, listed: false }); show('food'); },
      list: () => { Object.assign(draft, { other: null, listed: true }); show('bills'); },
    },
  };
}
