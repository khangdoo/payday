// One number for everything: what you have, minus what you owe.
import { formatMoney, dayByDay, daysBetween, parseMoney } from './money.js';
import { button, label, line, math, newId, safe, segments, toggle, topLine } from './parts.js';
import { undoButton } from './home-screen.js';
import { without } from './bank-fill.js';
import { NOTHING, changeOf, worthOf } from './worth.js';
import { fullDate, monthDay, sentences, shortDate } from './words.js';

const whole = (cents) => formatMoney(Math.round(cents / 100) * 100);
const KINDS = [['Checking', 'Checking'], ['Retirement', 'Retirement'], ['Car', 'Car'], ['Home', 'Home'], ['other', 'Something else']];

const since = (date, today) => (date.slice(0, 4) === today.slice(0, 4) ? monthDay(date) : fullDate(date));
export function moved(app) {
  const change = changeOf(app.data, app.today);
  if (!change || Math.abs(change.amount) < 100) return '';
  return `${change.amount > 0 ? 'Up' : 'Down'} ${whole(Math.abs(change.amount))} ${change.since === app.today ? 'today' : `since ${since(change.since, app.today)}`}`;
}

const BANK = 'from your bank';
const fromBank = (app, account) => (app.data.banks ?? []).some((bank) => bank.accounts.some((each) => each.id === account));

export function worthScreen(app, { item } = {}) {
  if (item) return thingScreen(app, item);
  const { state, filled } = app.data;
  const { things } = app.data.worth ?? NOTHING;
  const { have, owe, total } = worthOf(app.data);
  const debts = state.debts.filter((debt) => debt.balance > 0);
  const row = (id, name, cents, note) => `<li><button type="button" class="part" data-do="open" data-item="${safe(id)}">${label({ name, note, amount: formatMoney(cents) })}</button></li>`;
  const add = (id, words) => `<li>${button('open', words, 'quiet', `data-item="${id}"`)}</li>`;
  const amount = whole(total);
  const change = moved(app);
  // Kind, and true: it says what moves the number, never how it compares.
  const why = total < 0 ? 'You owe more than you have right now. Every dollar you save or pay off moves this up.' : !have && !owe ? 'It starts at zero. Add what you have and what you owe.' : '';
  return {
    html: `${topLine('Net worth', `<span class="pair">${undoButton(app)}${button('home', 'Close')}</span>`)}
      <div class="cards">
      <section class="day" aria-label="Net worth">
        <h1 tabindex="-1"><span class="words">What you have, minus what you owe</span><button type="button" class="big" ${toggle('worth')} style="--digits:${amount.length}">${amount}</button></h1>
        ${math('worth', `<p>You have ${formatMoney(have)}. You owe ${formatMoney(owe)}.</p>`)}
        ${change ? `<p class="rest">${change}</p>` : ''}
        ${why ? `<p class="why">${why}</p>` : ''}
        ${trend(app)}
      </section>
      <section class="day" aria-label="What you have"><h2 class="small">What you have</h2><ul class="parts">
        ${row('savings', 'Savings', state.savings, filled?.savings ? BANK : '')}${row('investing', 'Investing', state.invested, filled?.invested ? BANK : '')}
        ${things.map((thing) => row(`thing:${thing.id}`, thing.name, thing.amount, thing.auto && fromBank(app, thing.account) ? BANK : daysBetween(thing.on, app.today) > 30 ? `from ${since(thing.on, app.today)}` : '')).join('')}
        ${add('new', 'Add something you have')}</ul></section>
      <section class="day" aria-label="What you owe"><h2 class="small">What you owe</h2><ul class="parts">
        ${debts.map((debt) => row(`debt:${debt.id}`, debt.name, debt.balance, debt.auto && fromBank(app, debt.account) ? BANK : '')).join('')}
        ${add('debt:new', 'Add a debt')}</ul></section>
      </div>`,
    do: {
      open: ({ dataset }) => (/^(new|thing:)/.test(dataset.item) ? app.go('worth', { item: dataset.item }) : app.go('edit', { item: dataset.item, from: 'worth' })),
    },
  };
}

// The total over time. It holds level, then steps, because it only changes when
// something happens. Drawn once there's more than one day to show.
function trend(app) {
  const change = changeOf(app.data, app.today);
  if (!change || change.since === app.today || !change.amount && change.points.every((each) => each.total === change.points[0].total)) return '';
  const { points, since: from } = change;
  const totals = points.map((each) => each.total);
  const [low, high] = [Math.min(...totals), Math.max(...totals)];
  const long = daysBetween(from, app.today);
  const x = (date) => Math.round((daysBetween(from, date) / long) * 1000) / 10;
  const y = (cents) => Math.round((1 - (cents - low) / (high - low)) * 1000) / 10;
  const path = points.map((each, i) => (i ? `H${x(each.date)}V${y(each.total)}` : `M0 ${y(each.total)}`)).join('');
  const zero = low < 0 && high > 0 ? `<path class="zero" d="M0 ${y(0)}H100"/>` : '';
  return `<div class="trend" role="img" aria-label="It went from ${whole(totals[0])} to ${whole(totals.at(-1))}.">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path class="under" d="${path}V100H0Z"/>${zero}<path class="money" d="${path}"/></svg><i style="top:${y(totals.at(-1))}%"></i></div>
    <p class="ends" aria-hidden="true"><span>${shortDate(from)}, ${whole(totals[0])}</span><span>Today, ${whole(totals.at(-1))}</span></p>`;
}

// ---------- Something you have ----------

// The app already works out what should be in checking today, so that's filled in.
function checkingNow({ data, today }) {
  if (!(data.period?.nextPayday > today)) return null;
  const days = dayByDay(data.period);
  return Math.max(0, Math.round((days.find((day) => day.date === today) ?? days[0]).balance / 100) * 100);
}

function thingScreen(app, item) {
  const worth = app.data.worth ?? NOTHING;
  const thing = worth.things.find((each) => item === `thing:${each.id}`);
  const first = KINDS.find(([kind]) => !worth.things.some((each) => each.name === kind))[0];
  const guess = checkingNow(app);
  const hints = {
    Checking: guess === null ? '' : 'This is about what should be there today. Change it if it’s off.',
    Retirement: 'Leave out anything you already count in Investing.',
    Car: 'Your best guess of what it would sell for.',
    Home: 'Your best guess of what it would sell for. Add the mortgage as a debt.',
    other: '',
  };
  const guessed = guess === null ? '' : String(guess / 100);
  const back = () => { app.way = 'back'; app.go('worth'); };
  const save = (things, undo) => { app.change({ worth: { ...worth, things } }, undo); back(); };
  return {
    key: 'thing',
    html: `${topLine('Net worth', button('back', 'Cancel'))}
      <form class="paper entry" data-submit="thing" novalidate>
        <h1 tabindex="-1">${thing ? safe(thing.name) : 'What do you have?'}</h1>
        ${thing ? '' : segments('kind', 'What it is', KINDS, first)}
        <div data-name ${!thing && first !== 'other' ? 'hidden' : ''}>${line({ name: 'name', label: 'Name', value: thing?.name })}</div>
        ${line({ name: 'amount', label: 'What it’s worth now', type: 'money', value: thing ? thing.amount : first === 'Checking' ? guess : null, hint: thing?.auto && fromBank(app, thing.account) ? 'This comes from your bank. If you change it, your bank won’t update it anymore.' : thing ? hints[thing.name] && thing.name !== 'Checking' ? hints[thing.name] : ' ' : hints[first] || ' ' })}
        <div class="actions"><button class="primary">Save</button>${thing ? `<div class="others">${button('remove', 'Remove')}</div>` : ''}</div>
      </form>`,
    back: () => { back(); return true; },
    changed: (input) => {
      if (input.name !== 'kind') return;
      const { amount } = input.form.elements;
      app.root.querySelector('[data-name]').hidden = input.value !== 'other';
      app.root.querySelector('#field-amount-hint').textContent = hints[input.value];
      // What they typed stays. Only the filled-in guess comes and goes.
      if (input.value === 'Checking' && !amount.value) amount.value = guessed;
      else if (input.value !== 'Checking' && amount.value === guessed) amount.value = '';
    },
    submit: {
      thing: (values) => {
        const errors = {};
        const amount = parseMoney(values.amount);
        const name = (thing || values.kind === 'other' ? values.name : values.kind).trim();
        if (amount === null) errors.amount = 'Enter a dollar amount, like 850.';
        if (!name) errors.name = 'Give it a name.';
        if (Object.keys(errors).length) return errors;
        const saved = { id: thing?.id ?? newId(), name, amount, on: app.today, ...(thing?.account && { account: thing.account, auto: Boolean(thing.auto) && amount === thing.amount }) };
        save(thing ? worth.things.map((each) => (each === thing ? saved : each)) : [...worth.things, saved], thing ? 'Undo change' : 'Undo add');
      },
    },
    do: { back, remove: () => { app.change({ worth: { ...worth, things: worth.things.filter((each) => each !== thing) }, ...without(app.data.filled, thing.account) }, 'Undo remove'); back(); } },
  };
}
