// First run: paycheck, next payday, biggest bills, and then an answer. Everything
// else can wait. Food and gas comes with the answer, because without it the app
// would tell people to put away money they need.
import { newState, parseMoney, formatMoney, addDays, comingPayday, planPayday, foodFor, guessBill, billsDue } from './money.js';
import { COMMON, dayGrid, pickForm, readPicked, billForm, readBill } from './bills.js';
import { saveSetup, loadSetup, eraseSetup } from './store.js';
import { button, label, line, moneyField, topLine, safe, segments, FOOD_PER } from './parts.js';
import { monthDay, weekdayDate, list, ordinal } from './words.js';

const fresh = () => ({ step: 'paycheck', paycheck: null, nextPayday: null, bills: [] });
let draft = loadSetup() ?? fresh();

// A setup someone left halfway, from before the app asked this.
if (draft.step !== 'paycheck' && !draft.schedule) draft.step = 'often';
if (draft.listed === undefined && draft.bills.some((bill) => bill.name !== 'Rent')) draft.listed = true;

// From when bills were added one at a time.
if (!draft.names) {
  draft.names = draft.bills.filter((bill) => bill.name !== 'Rent').map((bill) => bill.name);
  if (draft.step === 'bill') draft.step = 'bills';
}

const OTHER_HINT = 'Phone, car, insurance, loans, subscriptions. A guess is fine.';

const OFTEN = [['week', 'Every week'], ['2weeks', 'Every 2 weeks'], ['twice', 'Twice a month'], ['month', 'Once a month']];

const stateFor = (app, food = 0, per = 'payday') => newState({
  usualPaycheck: draft.paycheck, foodAndGas: food, foodPer: per, schedule: draft.schedule, bills: [...draft.bills, ...(draft.other ? [guessBill(draft.other)] : [])],
});

// What the app does, shown instead of explained: one made-up check, sorted. The
// first question is right under it, so the intro never costs a tap.
const EXAMPLE = [['Rent', 60000], ['Phone', 5000], ['Food and gas', 25000]];
const intro = () => {
  const pay = 120000, left = EXAMPLE.reduce((sum, [, cents]) => sum - cents, pay);
  return `<section class="intro"><h1 tabindex="-1">Know what to do with your next dollar</h1>
    <p>Bills first, then savings, then investing. One clear step every payday.</p>
    <div class="demo" role="img" aria-label="An example. From a ${formatMoney(pay)} check, ${EXAMPLE.map(([name, cents]) => `${name} takes ${formatMoney(cents)}`).join(', ')}. The answer: move ${formatMoney(left)} to savings.">
      <div class="demo-slip"><p><span>Example paycheck</span><b>${formatMoney(pay)}</b></p>${EXAMPLE.map(([name, cents]) => `<p><span>${name}</span><b>−${formatMoney(cents)}</b></p>`).join('')}</div>
      <div class="demo-answer"><span>Move</span><b>${formatMoney(left)}</b><span>to savings</span></div>
    </div></section>`;
};

export function setupScreen(app) {
  const show = (step, options) => {
    draft.step = step;
    saveSetup(draft);
    history.pushState({ inner: true }, '');
    app.draw(options);
  };
  const before = { often: 'paycheck', payday: 'often', rent: 'payday', other: 'rent', bills: 'other', bill: draft.at ? 'bill' : 'bills', food: !draft.listed ? 'other' : draft.names.length ? 'bill' : 'bills' }[draft.step];
  // The bill being asked about, and what's already known about it.
  const asking = () => { const name = draft.step === 'rent' ? 'Rent' : draft.names[draft.at]; return { name, bill: draft.bills.find((bill) => bill.name === name) }; };
  // The phone's back button goes back one question.
  const goBack = () => { if (!before) return false; if (draft.step === 'bill' && draft.at) draft.at--; else if (before === 'bill') draft.at = draft.names.length - 1; draft.step = before; saveSetup(draft); app.way = 'back'; app.draw(); return true; };
  const { today } = app;

  const steps = {
    paycheck: () => ({
      html: `${topLine('Next Dollar')}${intro()}<form class="paper entry" data-submit="paycheck" novalidate>
        <h2 class="ask-first">How much is this paycheck?</h2>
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
    // Every bill but rent: tap them all, then a screen for each.
    bills: () => ({
      html: topLine('Next Dollar', button('back', 'Back')) + pickForm({ names: COMMON.filter((name) => name !== 'Rent'), picked: draft.names ?? [] }),
    }),
    // Rent is the biggest one for most people, so it gets its own date.
    rent: () => ({
      html: topLine('Next Dollar', button('back', 'Back')) + billForm({ ...asking(), title: 'How much is your rent or mortgage?', others: button('noRent', 'I don’t pay any') }),
    }),
    // One guess covers everything else, so nobody has to list bills.
    other: () => ({
      html: `${topLine('Next Dollar', button('back', 'Back'))}<form class="paper entry" data-submit="other" novalidate>
        <h1 tabindex="-1">About how much are all your other bills each month?</h1>
        <div data-first>${moneyField('Other bills each month', draft.other)}</div>
        <p class="note" id="note" aria-live="polite">${OTHER_HINT}</p>
        <div class="actions"><button class="primary">Next</button><div class="others">${button('list', 'List them instead')}${button('noOther', 'I don’t have any')}</div></div></form>`,
    }),
    // One bill: type the amount, tap the day, and the next one comes up.
    bill: () => ({
      html: topLine(`Bill ${draft.at + 1} of ${draft.names.length}`, button('back', 'Back')) + billForm({ ...asking(), others: button('skipBill', 'Skip this one') }),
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

  // Saves this bill and moves to the next question. Returns what's wrong, or nothing.
  function keepBill(values, day) {
    const { wrong, bill } = readBill(app.root, asking(), values, day);
    if (!bill) return wrong;
    draft.bills = [...draft.bills.filter((b) => b.name !== bill.name), bill];
    if (draft.step === 'rent') show('other'); else nextBill(draft.at + 1);
  }
  function nextBill(at) {
    draft.at = at;
    show(at < draft.names.length ? 'bill' : 'food');
  }

  return {
    step: `setup-${draft.step}`,
    key: `setup-${draft.step}-${draft.step === 'bill' ? draft.at : ''}`,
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
      picked: (values) => {
        draft.names = readPicked(values, ['Rent']);
        draft.bills = draft.bills.filter((bill) => bill.name === 'Rent' || draft.names.includes(bill.name));
        nextBill(0);
      },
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
      skipBill: () => {
        const [name] = draft.names.splice(draft.at, 1);
        draft.bills = draft.bills.filter((bill) => bill.name !== name);
        nextBill(draft.at);
      },
      noRent: () => { draft.bills = draft.bills.filter((bill) => bill.name !== 'Rent'); show('other'); },
      noOther: () => { Object.assign(draft, { other: null, listed: false }); show('food'); },
      list: () => { Object.assign(draft, { other: null, listed: true }); show('bills'); },
    },
  };
}
