// My plan: everything the app knows, and the forms that change it. Also the
// person's data: save a copy, bring one back, or delete it all.
import { setBills } from './spending.js';
import { daysBetween, parseMoney, formatMoney, defaultPriorities, targetFor, addDays, comingPayday, billsDue, guessBill } from './money.js';
import { button, label, line, topLine, safe, FOOD_PER, newId } from './parts.js';
import { COMMON, pickForm, readPicked, billForm, readBill } from './bills.js';
import { badge } from './profile-screen.js';
import { remind } from './reminder.js';
import { undoButton } from './home-screen.js';
import { NOTHING } from './worth.js';
import { UNFILLED, rateWords, without } from './bank-fill.js';
import { exportText, read } from './store.js';
import { monthDay, ordinal, plural } from './words.js';

const row = (item, facts) => `<li class="piece"><button type="button" data-do="go" data-to="edit" data-item="${safe(item)}">${label(facts)}</button></li>`;
const add = (item, words) => `<li class="piece add"><button type="button" data-do="go" data-to="edit" data-item="${item}">${words}</button></li>`;
const group = (title, rows, note = '') => `<section class="group"><h2>${title}</h2>${note ? `<p class="note">${note}</p>` : ''}<ul class="paper">${rows}</ul></section>`;

const often = ({ everyDays, monthDays }) => {
  if (everyDays === 7) return 'Every week';
  if (everyDays) return everyDays === 14 ? 'Every 2 weeks' : `Every ${everyDays} days`;
  return monthDays.length === 1 ? `Monthly, on the ${ordinal(monthDays[0])}` : `The ${monthDays.map(ordinal).join(' and ')}`;
};

// One-time bills that have been paid don't need to be listed.
const waiting = (state) => state.bills.filter((bill) => !bill.date || !state.billsCoveredThrough || bill.date > state.billsCoveredThrough);

const guessOf = (state) => state.bills.find((bill) => bill.guess);
const withGuess = (state, cents) => ({ ...state, bills: [...state.bills.filter((bill) => !bill.guess), ...(cents > 0 ? [guessBill(cents)] : [])] });

export function planScreen(app) {
  if (!app.data.seenPlan) app.change({ seenPlan: true }, null);
  const { state } = app.data;
  return {
    html: `${topLine(`<b>My plan</b>`, `<span class="pair">${undoButton(app)}${button('home', 'Close')}</span>`)}
      <h1 class="sr" tabindex="-1">My plan</h1>
      <section class="group"><button type="button" class="day me" data-do="go" data-to="profile">${badge(app.data.profile?.name)}<span class="name">${app.data.profile ? safe(app.data.profile.name) : 'Add your name'}</span><span class="amount">Profile</span></button></section>
      ${group('Pay', row('pay', { name: 'Usual paycheck', note: often(state.schedule), amount: formatMoney(state.usualPaycheck) })
        + row('food', { name: 'Food and gas', note: `each ${state.foodPer ?? 'payday'}`, amount: formatMoney(state.foodAndGas) }))}
      ${group('Bills', waiting(state).map((bill) => row(bill.guess ? 'other' : `bill:${bill.id}`, { name: bill.name, note: bill.guess ? 'your guess, each month' : bill.rest ? 'from last time' : bill.date ? `once, ${monthDay(bill.date)}` : `the ${ordinal(bill.dueDay)}`, amount: formatMoney(bill.amount) })).join('') + add('bills', 'Add bills') + `<li class="piece add"><button type="button" data-do="go" data-to="spending">Find them in a bank file</button></li>` + (guessOf(state) ? '' : add('other', 'Add one guess for the rest')))}
      ${group('Savings and debts', row('savings', { name: 'Savings', amount: formatMoney(state.savings) })
        + state.debts.filter((debt) => debt.balance > 0).map((debt) => row(`debt:${debt.id}`, { name: debt.name, note: rateWords(debt), amount: formatMoney(debt.balance) })).join('') + add('debt:new', 'Add a debt'))}
      ${group('Where extra money goes, in order', state.priorities.map((p) => {
        const target = targetFor(state, p);
        return row('priorities', { name: p.name, amount: p.kind === 'debt' ? `${state.highInterestRate}% and up` : target === null ? 'No limit' : formatMoney(Math.round(target / 100) * 100) });
      }).join(''))}
      <div class="others">${button('remind', 'Remind me on payday')}${button('howTo', 'How Next Dollar works')}${button('go', 'Save, bring back or delete my data', 'quiet', 'data-to="data"')}</div>
      <p class="fine">Next Dollar is for learning, not financial advice. Everything stays on this device.</p>`,
    do: { remind: (pressed) => remind(app, pressed), howTo: () => app.go('tour', { again: true }) },
  };
}

// ---------- Forms ----------

const money = (values, name, errors, { zero = true } = {}) => {
  const cents = parseMoney(values[name]);
  if (cents === null || (!zero && !cents)) errors[name] = 'Enter a dollar amount, like 85.';
  return cents;
};
const words = (values, name, errors) => {
  if (!values[name].trim()) errors[name] = 'Give it a name.';
  return values[name].trim();
};
const dayOf = (text) => (/^\d{1,2}$/.test(text.trim()) && +text >= 1 && +text <= 31 ? +text : null);
const wrong = (errors) => Object.keys(errors).length > 0;

const BY_HAND = 'This comes from your bank. If you change it, your bank won’t update it anymore.';

// Each form: what to ask, and how the answers change the plan.
const forms = {
  pay: ({ state, today }) => {
    const { everyDays, monthDays = [] } = state.schedule;
    const now = everyDays === 7 ? '7' : everyDays ? '14' : String(monthDays.length);
    return {
      title: 'Your pay',
      fields: [
        { name: 'usual', label: 'Usual paycheck', type: 'money', value: state.usualPaycheck, hint: 'If it changes a lot, use a low one. The app plans later bills with it.' },
        { name: 'often', label: 'How often', type: 'choice', value: now, options: [['7', 'Every week'], ['14', 'Every 2 weeks'], ['2', 'Twice a month'], ['1', 'Once a month']] },
        { name: 'day1', label: 'Day of the month', type: 'day', value: monthDays[0] ?? '', on: ['1', '2'], hint: 'For the last day of the month, use 31.' },
        { name: 'day2', label: 'Second day', type: 'day', value: monthDays[1] ?? '', on: ['2'] },
        { name: 'next', label: 'Next payday', type: 'date', value: comingPayday(state, today), min: addDays(today, 1), on: ['7', '14'] },
      ],
      save(values, errors) {
        const usualPaycheck = money(values, 'usual', errors);
        if (values.often === '7' || values.often === '14') {
          if (!(values.next > today)) errors.next = 'Pick a date after today.';
          return { ...state, usualPaycheck, schedule: { everyDays: +values.often }, nextPayday: values.next };
        }
        const days = (values.often === '2' ? ['day1', 'day2'] : ['day1']).map((name) => {
          const day = dayOf(values[name]);
          if (!day) errors[name] = 'Enter a day from 1 to 31.';
          return day;
        });
        const schedule = { monthDays: days };
        return { ...state, usualPaycheck, schedule, nextPayday: wrong(errors) ? null : comingPayday({ schedule, nextPayday: null }, today) };
      },
    };
  },

  food: ({ state }) => ({
    title: 'Food and gas',
    note: 'This is your usual amount. It starts with your next check.',
    fields: [
      { name: 'food', label: 'Amount', type: 'money', value: state.foodAndGas, hint: 'Include anything you buy often, like diapers or bus fare.' },
      { name: 'per', label: 'For each', type: 'segments', value: state.foodPer ?? 'payday', options: FOOD_PER },
    ],
    save: (values, errors) => ({ ...state, foodAndGas: money(values, 'food', errors), foodPer: values.per }),
  }),

  savings: ({ state, filled }) => ({
    title: 'Savings',
    fields: [{ name: 'savings', label: 'What’s in savings now', type: 'money', value: state.savings, hint: filled?.savings ? BY_HAND : undefined }],
    save: (values, errors) => ({ ...state, savings: money(values, 'savings', errors) }),
  }),

  investing: ({ state, filled }) => ({
    title: 'Investing',
    fields: [{ name: 'invested', label: 'What it’s worth now', type: 'money', value: state.invested, hint: filled?.invested ? BY_HAND : 'Money you move with this app is added by itself.' }],
    save: (values, errors) => ({ ...state, invested: money(values, 'invested', errors) }),
  }),

  other: ({ state }) => ({
    title: 'Other bills',
    note: 'One guess for every bill that isn’t on your list. It starts with your next check.',
    fields: [{ name: 'other', label: 'About how much each month', type: 'money', value: guessOf(state)?.amount }],
    save: (values, errors) => withGuess(state, money(values, 'other', errors)),
    remove: guessOf(state) && (() => withGuess(state, 0)),
  }),

  bill: ({ state, today, draft }, id) => {
    const bill = state.bills.find((b) => String(b.id) === id);
    const next = bill && (bill.date ?? billsDue([bill], addDays(today, -1), addDays(today, 62))[0]?.due);
    return {
      title: bill ? bill.name : 'Add a one-time bill',
      fields: [
        { name: 'name', label: 'Name', value: bill?.name ?? draft?.name },
        { name: 'amount', label: 'Amount', type: 'money', value: bill?.amount ?? draft?.amount, hint: bill ? 'For a debt, use the smallest payment allowed.' : undefined },
        ...(bill ? [{ name: 'day', label: 'Tap the day it’s due', type: 'monthday', value: bill.dueDay ?? Number(bill.date.slice(8)) }] : []),
        { name: 'date', label: 'When it’s due', type: 'date', value: next ?? draft?.date, min: bill ? undefined : today },
        ...(bill ? [{ name: 'monthly', label: 'Repeats every month', type: 'check', value: !bill.date }] : []),
      ],
      save(values, errors) {
        const facts = { id: bill?.id ?? newId(), name: words(values, 'name', errors), amount: money(values, 'amount', errors, { zero: false }) };
        if (!values.monthly && !values.date) errors.date = 'Pick the date it’s due.';
        // The next time that day comes around, today included.
        if (values.monthly && values.day) values.date = billsDue([{ ...facts, amount: facts.amount ?? 1, dueDay: Number(values.day) }], addDays(today, -1), addDays(today, 62))[0].due;
        // Changed by hand, so a bank file won't change it back.
        const from = { ...(bill?.who && { who: bill.who }), ...(bill?.unset && { unset: bill.unset }) };
        const saved = values.monthly ? { ...facts, ...from, dueDay: Number(values.day) } : { ...facts, date: values.date };
        return { ...state, bills: bill ? state.bills.map((b) => (b === bill ? saved : b)) : [...state.bills, saved] };
      },
      remove: bill && (() => ({ ...state, bills: state.bills.filter((b) => b !== bill) })),
    };
  },

  debt: ({ state, linked }, id) => {
    const debt = state.debts.find((d) => String(d.id) === id);
    return {
      title: debt ? debt.name : 'Add a debt',
      note: 'Add its smallest payment as a bill too, so it’s always covered.',
      fields: [
        { name: 'name', label: 'Name', value: debt?.name },
        { name: 'balance', label: 'What you owe', type: 'money', value: debt?.balance, hint: debt?.auto && linked(debt.account) ? BY_HAND : undefined },
        { name: 'rate', label: 'Interest rate', type: 'percent', value: debt?.noRate ? '' : debt?.rate, hint: `${debt?.guess ? 'This is a guess. The real one is' : 'It’s'} on your statement, often called APR.` },
      ],
      save(values, errors) {
        const balance = money(values, 'balance', errors, { zero: Boolean(debt) });
        const rate = Number(values.rate.trim().replace(/%$/, ''));
        if (!values.rate.trim() || !(rate >= 0 && rate <= 1000)) errors.rate = 'Enter a percent, like 24.9.';
        const saved = { id: debt?.id ?? newId(), name: words(values, 'name', errors), balance, rate, startBalance: Math.max(debt?.startBalance ?? 0, balance ?? 0), ...(debt?.account && { account: debt.account, auto: Boolean(debt.auto) && balance === debt.balance }) };
        return { ...state, debts: debt ? state.debts.map((d) => (d === debt ? saved : d)) : [...state.debts, saved] };
      },
      remove: debt && (() => ({ ...state, debts: state.debts.filter((d) => d !== debt) })),
    };
  },

  priority: ({ state }, kind) => {
    const priority = state.priorities.find((p) => p.kind === kind);
    const suggested = defaultPriorities().find((p) => p.kind === kind);
    const target = targetFor(state, priority);
    return {
      title: priority.name,
      back: 'priorities',
      fields: [
        { name: 'name', label: 'Name', value: priority.name },
        kind === 'debt'
          ? { name: 'rate', label: 'Pay extra on debts at or above', type: 'percent', value: state.highInterestRate }
          : { name: 'target', label: 'Target', type: 'money', value: priority.target ?? null, hint: kind === 'expenses' ? `Leave it empty to use 3 months of your bills and food, about ${formatMoney(Math.round((target ?? 0) / 100) * 100)} now.` : kind === 'investing' ? 'Leave it empty for no limit.' : `Many people start with ${formatMoney(suggested.target)}.` },
      ],
      save(values, errors) {
        const { target: _, ...rest } = priority;
        const saved = { ...rest, name: words(values, 'name', errors) };
        let { highInterestRate } = state;
        if (kind === 'debt') {
          highInterestRate = Number(values.rate.trim().replace(/%$/, ''));
          if (!values.rate.trim() || !(highInterestRate >= 0 && highInterestRate <= 1000)) errors.rate = 'Enter a percent, like 10.';
        } else if (values.target.trim() || kind === 'starter') saved.target = money(values, 'target', errors);
        return { ...state, highInterestRate, priorities: state.priorities.map((p) => (p === priority ? saved : p)) };
      },
    };
  },
};

export function editScreen(app, { item, draft, walk, from }) {
  if (item === 'priorities') return orderScreen(app);
  if (item === 'bills') return addBills(app, walk);
  const [kind, id] = item.split(/:(.*)/s);
  const form = forms[kind]({ state: app.data.state, today: app.today, draft, filled: app.data.filled, linked: (account) => (app.data.banks ?? []).some((bank) => bank.accounts.some((each) => each.id === account)) }, id);
  const leave = () => (app.data.again && item === 'savings' ? app.home() : from ? app.go(from) : form.back ? app.go('edit', { item: form.back }) : app.go('plan'));
  const show = (often) => form.fields.forEach(({ name, on }) => {
    if (on) app.root.querySelector(`[name="${name}"]`).closest('.line').hidden = !on.includes(often);
  });
  // A monthly bill needs a day. A one-time bill needs a date. Never both.
  const repeats = () => {
    const box = app.root.querySelector('[name=monthly]');
    if (!box) return;
    app.root.querySelector('[data-line=day]').hidden = !box.checked;
    app.root.querySelector('[name=date]').closest('.line').hidden = box.checked;
  };
  return {
    html: `${topLine(from === 'worth' ? 'Net worth' : 'My plan', button('leave', 'Cancel'))}
      <form class="paper entry" data-submit="save" novalidate>
        <h1 tabindex="-1">${safe(form.title)}</h1>
        ${form.note ? `<p class="note">${form.note}</p>` : ''}
        ${form.fields.map(line).join('')}
        <div class="actions"><button class="primary">Save</button>${form.remove ? `<div class="others">${button('remove', 'Remove')}</div>` : ''}</div>
      </form>`,
    after: () => { const often = app.root.querySelector('[name=often]'); if (often) show(often.value); repeats(); app.focus(); return () => {}; },
    changed: (input) => { if (input.name === 'often') show(input.value); if (input.name === 'monthly') repeats(); },
    submit: {
      save: (values) => {
        const errors = {};
        const state = form.save(values, errors);
        if (wrong(errors)) return errors;
        // This payday's money is already planned, so a new bill due before the next
        // one can't wait for the next check. The surprise bill screen covers it.
        const covered = app.data.state.billsCoveredThrough;
        if (item === 'bill:new' && covered && values.date <= covered && values.date >= app.today) {
          const { name, amount, date } = state.bills.at(-1);
          return void app.go('surprise', { bill: { name, amount, date }, plan: { bills: [], back: { item, draft: { name, amount, date } } } });
        }
        // Entered by hand the first time, this was there before the app was. It isn't a gain.
        const worth = app.data.worth ?? NOTHING;
        const hand = { savings: 'savings', investing: 'invested' }[item];
        const typed = hand && state[hand] !== app.data.state[hand];
        app.change({
          state, ...(hand && { worth: { ...worth, known: [...new Set([...worth.known, hand])] } }),
          ...(typed && app.data.filled?.[hand] && { filled: { ...UNFILLED, ...app.data.filled, [hand]: false } }),
        }, 'Undo change');
        app.flow = null;
        leave();
      },
    },
    do: {
      leave,
      remove: () => {
        // A bill from a bank file that's removed stays removed when the next file comes in.
        const { spending } = app.data;
        const { who } = app.data.state.bills.find((b) => item === `bill:${b.id}`) ?? {};
        const { account } = app.data.state.debts.find((d) => item === `debt:${d.id}`) ?? {};
        app.change({ state: form.remove(), ...without(app.data.filled, account), ...(who && spending ? { spending: { ...spending, no: [...new Set([...spending.no, who])] } } : {}) }, 'Undo remove'); app.flow = null; leave();
      },
    },
  };
}

// Puts new monthly bills on the list. `inside` takes them out of the guess, so
// nothing is counted twice.
export function addToPlan(app, added, { inside, back, then, changes = {} }) {
  const { state } = app.data;
  const guess = guessOf(state);
  const all = { ...state, bills: [...state.bills, ...added] };
  const done = (saved) => { app.change({ ...changes, state: saved }, 'Undo add'); app.flow = null; then(); };
  if (inside && guess) return done(withGuess(all, guess.amount - added.reduce((sum, b) => sum + b.amount, 0)));
  // Due before the next check, which nobody has set money aside for yet.
  const covered = state.billsCoveredThrough;
  const early = covered >= app.today ? billsDue(added, addDays(app.today, -1), covered) : [];
  if (!early.length) return done(all);
  app.go('surprise', {
    bill: { name: early.length > 1 ? 'New bills' : early[0].name, amount: early.reduce((sum, b) => sum + b.amount, 0), date: early[0].due },
    plan: { bills: added, back, changes },
  });
}

// Bills found in a bank file go straight on the list. One that's due before the next
// check, and hasn't been paid yet, is marked: that check never set money aside for it.
export function planFound(app, spending) {
  const { state } = app.data;
  const { bills, added, changed } = setBills(state.bills, spending, newId);
  const guess = guessOf(state);
  const total = added.reduce((sum, bill) => sum + bill.amount, 0);
  const covered = state.billsCoveredThrough;
  const soon = guess || !(covered >= app.today) ? [] : billsDue(added, addDays(app.today, -1), covered).filter((bill) => daysBetween(bill.paid, bill.due) > 20);
  const next = { ...state, bills: bills.map((bill) => { const due = soon.find((each) => each.id === bill.id)?.due; return due ? { ...bill, unset: due } : bill; }) };
  return { state: guess && total ? withGuess(next, guess.amount - total) : next, set: { added: added.map((bill) => bill.id), changed, less: Boolean(guess && total) } };
}

// Tap every bill you pay, then a screen for each. Nothing is saved until the end,
// so one undo takes them all back.
function addBills(app, walk) {
  const { state } = app.data;
  const guess = guessOf(state);
  const go = (next) => app.go('edit', { item: 'bills', walk: { ...walk, ...next } });
  if (walk?.at === undefined) {
    const has = state.bills.map((bill) => bill.name);
    return {
      html: topLine('My plan', button('plan', 'Cancel')) + pickForm({
        names: COMMON.filter((name) => !has.includes(name)),
        picked: walk?.names,
        more: guess ? line({ name: 'inside', label: `They’re part of my ${formatMoney(guess.amount)} guess for other bills`, type: 'check', value: walk?.inside ?? true }) : '',
        others: button('go', 'Add a one-time bill', 'quiet', 'data-to="edit" data-item="bill:new"'),
      }),
      submit: {
        picked: (values) => {
          const names = readPicked(values, has);
          if (!names.length) return { typed: values.typed.trim() ? 'That one is already on your list.' : 'Tap a bill or type one.' };
          go({ names, inside: Boolean(values.inside), made: walk?.made ?? [], at: 0 });
        },
      },
      do: { plan: () => app.go('plan') },
    };
  }

  const { names, at, made } = walk;
  const name = names[at];
  const bill = made.find((b) => b.name === name);
  const next = (list, left = names, to = at + 1) => {
    if (to < left.length) return go({ names: left, made: list, at: to });
    finish(list.filter((b) => left.includes(b.name)));
  };
  const finish = (added) => (added.length ? addToPlan(app, added, {
    inside: walk.inside, back: { item: 'bills', walk: { ...walk, made: added, at: names.length - 1 } }, then: () => app.go('plan'),
  }) : app.go('plan'));
  const back = () => { app.way = 'back'; go({ at: at ? at - 1 : undefined }); return true; };
  return {
    key: `bill-${at}`,
    html: topLine(`Bill ${at + 1} of ${names.length}`, button('back', 'Back')) + billForm({ name, bill, others: button('skipBill', 'Skip this one') }),
    back,
    submit: {
      bill: (values, day) => {
        const read = readBill(app.root, { name, bill }, values, day);
        if (!read.bill) return read.wrong;
        next([...made.filter((b) => b.name !== name), read.bill]);
      },
    },
    do: { back, skipBill: () => next(made, names.filter((n) => n !== name), at) },
  };
}

// Up and down buttons instead of dragging, so it works one-handed and by voice.
function orderScreen(app) {
  const { state } = app.data;
  const last = state.priorities.length - 1;
  const arrow = (up) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${up ? 'M6 14l6-6 6 6' : 'M6 10l6 6 6-6'}"/></svg>`;
  return {
    html: `${topLine('My plan', button('plan', 'Close'))}
      <section class="day" aria-label="Your list"><h1 tabindex="-1">Where extra money goes</h1>
      <p class="why">It fills the first one, then moves down the list.</p>
      <ol class="order">${state.priorities.map((p, i) => `<li class="piece"><button type="button" class="open" data-do="go" data-to="edit" data-item="priority:${p.kind}">${label({ name: p.name, amount: 'Edit' })}</button>
        <button type="button" class="move" data-do="move" data-i="${i}" data-by="-1" aria-label="Move ${safe(p.name)} up" ${i ? '' : 'disabled'}>${arrow(true)}</button>
        <button type="button" class="move" data-do="move" data-i="${i}" data-by="1" aria-label="Move ${safe(p.name)} down" ${i === last ? 'disabled' : ''}>${arrow(false)}</button></li>`).join('')}</ol>
      </section>`,
    do: {
      plan: () => app.go('plan'),
      move: ({ dataset }) => {
        const [i, by] = [Number(dataset.i), Number(dataset.by)];
        const priorities = [...state.priorities];
        [priorities[i], priorities[i + by]] = [priorities[i + by], priorities[i]];
        app.change({ state: { ...state, priorities } }, 'Undo change');
        app.flow = null;
        // Focus follows the item, so pressing again keeps moving it.
        const at = i + by;
        const way = (by < 0 && at === 0) || (by > 0 && at === last) ? -by : by;
        app.draw({ focus: `[data-do="move"][data-i="${at}"][data-by="${way}"]` });
      },
    },
  };
}

// ---------- The person's data ----------

export function dataScreen(app, { confirm, incoming, message } = {}) {
  const has = Boolean(app.data);
  const close = button(has ? 'plan' : 'home', 'Close');

  if (confirm === 'replace') {
    const { state } = incoming;
    return {
      html: `${topLine('My data', close)}<section class="day" aria-label="Bring back a copy"><h1 tabindex="-1">Use this copy?</h1>
        <p class="why">It has ${plural(state.bills.length, 'bill')}, ${plural(state.debts.length, 'debt')} and ${formatMoney(state.savings)} in savings.${has ? ' It replaces everything here now.' : ''}</p>
        <div class="bottom actions">${button('replace', 'Use this copy', 'primary')}<div class="others">${button('data', 'Cancel')}</div></div></section>`,
      do: { plan: () => app.go('plan'), data: () => app.go('data'), replace: () => { const { state, period, gain, came, profile, spending, worth } = incoming; const kept = { state, period, gain, came, profile, spending, worth, flow: null }; app.broken = undefined; app.flow = null; if (has) app.change(kept, 'Undo bring back', { whole: true }); else app.start({ version: 1, ...kept, undo: null }); app.home(); } },
    };
  }
  if (confirm === 'delete') {
    return {
      html: `${topLine('My data', close)}<section class="day" aria-label="Delete everything"><h1 tabindex="-1">Delete everything?</h1>
        <p class="why">Your bills, savings, debts, paydays and spending will be gone from this device. This is the one thing Next Dollar can’t undo.</p>
        <div class="bottom actions">${button('data', 'Keep my data', 'primary')}<div class="others">${button('erase', 'Delete everything')}</div></div></section>`,
      do: { plan: () => app.go('plan'), data: () => app.go('data'), erase: () => { app.erase(); app.home(); } },
    };
  }

  return {
    html: `${topLine('My data', close)}<section class="day" aria-label="My data"><h1 tabindex="-1">${has ? 'Your data stays here' : 'Bring back your copy'}</h1>
      <p class="why">${has ? 'It’s saved on this device and nowhere else. If you lose the device or clear the browser, it’s gone, so keep a copy somewhere safe.' : 'Choose the file you saved. Its name starts with next-dollar-export.'}</p>
      <p class="rest" role="status" tabindex="-1">${message ? safe(message) : ''}</p>
      <div class="bottom actions">${has ? `${button('export', 'Save a copy', 'primary')}<div class="others">${button('choose', 'Bring back a copy')}${button('delete', 'Delete everything')}</div>` : button('choose', 'Choose the file', 'primary')}
        <input type="file" accept=".json,application/json" hidden></div></section>`,
    after: () => { app.focus(message ? '[role=status]' : undefined); return () => {}; },
    do: {
      plan: () => app.go('plan'),
      delete: () => app.go('data', { confirm: 'delete' }),
      choose: () => app.root.querySelector('input[type=file]').click(),
      export: async () => {
        const file = new File([exportText(app.data)], `next-dollar-export-${app.today}.json`, { type: 'application/json' });
        try {
          const saved = await saveFile(file);
          if (saved) app.go('data', { message: 'Your copy is saved. It isn’t locked, so keep it private.' });
        } catch {
          app.go('data', { message: 'The copy didn’t save. Try again.' });
        }
      },
    },
    changed: async (input) => {
      const [file] = input.files ?? [];
      if (!file) return;
      try {
        if (file.size > 5_000_000) throw new Error();
        app.go('data', { confirm: 'replace', incoming: read(await file.text()) });
      } catch {
        app.go('data', { message: 'That file didn’t work. Choose one you saved from this app.' });
      }
    },
  };
}

// Phones get the share sheet, where "Save to Files" is. Computers download it.
async function saveFile(file) {
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true; } catch (error) {
      if (error.name === 'AbortError') return false; // they closed it
      throw error;
    }
  }
  const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: file.name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  return true;
}

// Saved data that can't be read. It's never thrown away without asking.
export function brokenScreen(app) {
  return {
    html: `${topLine('Next Dollar')}<section class="day" aria-label="Problem"><h1 tabindex="-1">Your saved data can’t be opened</h1>
      <p class="why">Something changed it. If you kept a copy, you can bring it back. Starting over deletes what’s here.</p>
      <div class="bottom actions">${button('go', 'Bring back a copy', 'primary', 'data-to="data"')}
        <div class="others">${button('keep', 'Save the damaged file')}${button('over', 'Start over')}</div></div></section>`,
    do: {
      keep: () => saveFile(new File([app.broken], 'next-dollar-export-damaged.json', { type: 'application/json' })).catch(() => {}),
      over: () => { app.erase(); app.home(); },
    },
  };
}
