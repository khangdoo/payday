// One payday, step by step. The paycheck is a piece of paper. Bills drop off it,
// and the last piece is the instruction. slip.js does the moving, and
// payday-flow.js decides every step and most of the words.
import { formatMoney, addDays, parseMoney, foodLeft, gainFrom } from './money.js';
import { safe, math, toggle, button, label, moneyField, line, topLine } from './parts.js';
import { startSlip, dropAway } from './slip.js';
import { nav, undoButton } from './home-screen.js';
import { longDate, monthDay } from './words.js';

// ---------- Parts ----------

function piece({ key, name, note, amount, share, math: words, lines }) {
  const inside = lines
    ? `<ul class="lines">${lines.map((line) => `<li>${label(line)}</li>`).join('')}</ul>`
    : `<p>${safe(words)}</p>`;
  return `<li class="piece" style="--share:${share * 100}%"><button ${toggle(key)}>${label({ name, note, amount })}</button>${math(key, inside)}</li>`;
}

function paper({ step, paycheck, pieces, canChangePaycheck }) {
  return `
    <section class="paper" aria-label="Your paycheck">
      <ul>
        <li class="piece head">
          <button ${toggle('paycheck')}>
            <span class="name">Paycheck <small>${paycheck.date}</small></span><span class="amount">${paycheck.amount}</span>
          </button>
          ${math('paycheck', canChangePaycheck
            ? '<p>What you entered for this payday.</p><button class="quiet" data-do="changePaycheck">Change paycheck</button>'
            : `<p>What you entered for this payday. To change it, ${step === 'edit' ? 'tap Cancel first' : 'tap Undo until you’re back at the first step'}.</p>`)}
        </li>
        ${pieces.map(piece).join('')}
      </ul>
      ${canChangePaycheck ? button('plan', 'Add or change a bill') : ''}
    </section>`;
}

// The line above the slip. It opens the full list, where every amount shows its math.
const from = (v, list = true) => `
    <div class="from">
      <p><span>Paycheck ${v.paycheck.amount}${v.held ? ` + ${v.held} held` : ''}</span>
        ${list ? `<button class="quiet" ${toggle('bills')} data-bills-button>Show bills</button>` : ''}</p>
      ${list ? math('bills', paper(v)) : ''}
    </div>`;

// The whole paycheck, drawn once and then moved by slip.js. The first bill to go
// is at the bottom.
const sheet = ({ slip }) => slip ? `
      <div class="sheet" role="group" tabindex="-1" aria-label="Your paycheck, with your bills coming out of it">
        <div class="bit first"></div>
        <ul>${slip.bills.map((bill) => `<li class="bit">${label({ ...bill, amount: formatMoney(bill.amount) })}</li>`).join('')}</ul>
      </div>
      <div class="count" aria-hidden="true"><span class="lead"><span>What’s left</span><span>Move</span></span><span class="big"></span></div>
      <div class="guide"><p class="hint">Drag up or down</p><button type="button" data-finish>Skip to the answer</button></div>` : '';

// A check that came before the last one ran out. Nothing has to happen yet.
const early = (app) => app.data.period?.nextPayday > app.today;

// ---------- Screens ----------

// A check that comes early lands on top of food money that's already set aside.
function alreadySet(v, app) {
  const { period } = app.data;
  const left = period && period.nextPayday > v.today ? foodLeft(period, v.today) : 0;
  return left ? `On top of the ${formatMoney(Math.round(left / 100) * 100)} you already have for it.` : 'Change it if this time is different.';
}

// What the app already worked out, in one line. Opening it is the only way to
// see the fields, because most paydays don't need them.
function lasts(until, food, app) {
  const words = food ? `${formatMoney(food)} for food and gas` : early(app) ? 'food and gas already set aside' : 'nothing for food and gas';
  return `Lasts until ${monthDay(until)}, with ${words}`;
}

const screens = {
  enter: (v, app) => {
    // An early check is often something extra, so it isn't guessed.
    const known = v.paycheck ?? (early(app) ? null : v.usual || null);
    const guessed = v.paycheck === null && known;
    return `${topLine('Payday', early(app) ? button('home', 'Close') : undoButton(app))}
    <form class="paper entry" data-submit="enterPaycheck" novalidate>
      <h1 tabindex="-1">How much is this paycheck?</h1>
      <div ${guessed ? '' : 'data-first'}>${moneyField('Paycheck', known)}</div>
      <p class="note" id="note" aria-live="polite">${guessed ? 'This is your usual. Change it if you got a different amount.' : 'Enter what landed in your account.'}</p>
      <details class="more"><summary>${lasts(v.until, v.food, app)}. <span>Change</span></summary>
      ${line({ name: 'until', label: 'It needs to last until', type: 'date', value: v.until, min: addDays(v.today, 1), max: addDays(v.today, 92) })}
      ${line({ name: 'food', label: 'Food and gas until then', type: 'money', value: v.food, hint: alreadySet(v, app) })}</details>
      <div class="actions">
        <button class="primary">See what to do</button>
      </div>
    </form>${early(app) ? '' : nav('progress')}`;
  },

  ask: (v) => `${from(v)}<div class="tear">${sheet(v)}
    <section class="last" aria-label="What to do next">
      <h1 tabindex="-1"><span class="words">Move</span>
        <button class="big" ${toggle('left')} style="--digits:${v.move.amount.length}">${v.move.amount}</button>
        <span class="words">to ${safe(v.move.place)}</span></h1>
      ${math('left', `<p>${v.move.math}</p>${button('days', 'See it day by day')}`)}
      <p class="why">${safe(v.move.why)}</p>
      ${v.move.fill ? `<div class="bar" aria-hidden="true" style="--share:${v.move.fill.now * 100}%"><span>${v.move.fill.was > 0.02 ? `<i style="left:${(v.move.fill.was / v.move.fill.now) * 100}%"></i>` : ''}</span></div>` : ''}
      ${v.move.rest ? `<p class="rest">${safe(v.move.rest)}</p>` : ''}
      <div class="bottom">
        <p class="bank">Use your bank app. Payday can’t move money.</p>
        <div class="actions">
          ${button('doneAll', 'Done', 'primary')}
          <div class="others">${button('change', 'Change amount')}${button('skip', 'Skip')}${v.move.more ? button('moved', 'Only did this one') : ''}${v.canUndo ? button('undo', 'Undo') : ''}</div>
        </div>
      </div>
    </section></div>`,

  // No list of bills here, so the keyboard never covers the button.
  edit: (v) => `${from(v, false)}<div class="tear">
    <form class="last" data-submit="enterAmount" aria-label="Change the amount" novalidate>
      <h1 tabindex="-1"><span class="words">Move</span>${moneyField('Amount to move', v.move.cents / 100)}
        <span class="words">to ${safe(v.move.place)}</span></h1>
      <p class="note" id="note" aria-live="polite">You can move up to ${v.move.most}.</p>
      <div class="actions">
        <button class="primary">Use this amount</button>
        <div class="others">${button('cancel', 'Cancel')}</div>
      </div>
    </form></div>`,

  // The gap is the answer here. Savings only moves if the person says so.
  short: (v) => `${from(v)}<div class="tear">
    <section class="last" aria-label="What to do next">
      <h1 tabindex="-1"><span class="words">This check is</span>
        <button class="big" ${toggle('gap')} style="--digits:${v.short.gap.length}">${v.short.gap}</button>
        <span class="words">short</span></h1>
      ${math('gap', `<p>${v.short.math}</p>`)}
      <p class="why">${safe(v.short.text)}</p>
      ${v.short.savings || v.short.ask ? `<p class="rest">${safe(v.short.savings || v.short.ask)}</p>` : ''}
      ${v.short.lines.length ? `<ul class="lines covers" aria-label="Bills, soonest first">${v.short.lines.map((bill) => `<li>${label(bill)}</li>`).join('')}</ul>` : ''}
      <div class="bottom actions">
        ${v.short.fromSavings
          ? `${button('useSavings', `Done, I moved ${v.short.fromSavings} from savings`, 'primary')}<div class="others">${button('keepSavings', 'Leave savings alone')}${button('changePaycheck', 'Change paycheck')}</div>`
          : `${button('keepSavings', 'Done', 'primary')}<div class="others">${button('addSavings', 'I have savings')}${button('changePaycheck', 'Change paycheck')}</div>`}
      </div>
    </section></div>`,

  // Once the instruction is done, the yellow is gone and the plain paper is left.
  message: (v) => `${from(v)}<div class="tear">${sheet(v)}
    <section class="last ${v.canUndo ? 'plain' : ''}" aria-label="What to do next">
      <h1 class="result" tabindex="-1">${safe(v.message.title)}</h1>
      <p class="why">${safe(v.message.text)}</p>
      <div class="bottom actions">${button('done', 'Done', 'primary')}<div class="others">${v.canUndo ? button('undo', 'Undo') : button('changePaycheck', 'Change paycheck')}</div></div>
    </section></div>`,
};

export function paydayScreen(app) {
  const flow = app.payday();
  const v = flow.view();

  // Saved at every step, because people leave for their bank app halfway through.
  const keep = () => app.change({ flow: flow.view().step === 'enter' ? null : flow.snapshot() }, null);
  const next = (options) => { keep(); app.draw(options); };
  // Changing the plan can change the answer, so it's worked out again after.
  const again = (go) => { const { now, today } = flow.snapshot(); app.flow = null; app.change({ flow: null, again: { paycheck: now.paycheck, until: today.nextPayday, food: today.food } }, null); go(); };
  const step = (action, options) => () => { flow[action](); next(options); };

  function finish(note) {
    const period = flow.period(app.data.period);
    const { paycheck } = flow.snapshot().now;
    const lower = paycheck > 0 && paycheck < app.data.state.usualPaycheck ? paycheck : null;
    const { state, came } = app.data;
    const { done, fromSavings = 0 } = flow.snapshot().now;
    const after = flow.result();
    const moved = done.reduce((sum, move) => sum + move.amount, 0);
    // An extra check that moves nothing doesn't wipe out what payday did.
    const gain = !moved && early(app) ? app.data.gain : gainFrom(state, after, done, fromSavings);
    app.change({
      state: after, period, flow: null, lower, gain,
      came: moved ? { since: came?.since ?? app.today, moved: (came?.moved ?? 0) + moved } : came,
    }, 'Undo payday');
    app.flow = null;
    // Home shows what moved on the goal itself, so it isn't said twice.
    app.home(moved ? { grow: true } : { note });
  }
  function endShort() { const { title } = flow.view().message; finish(`${title}.${flow.result().bills.some((bill) => bill.rest) ? ' Asking before a bill is due usually helps.' : ''}`); }

  function after({ focus }) {
    const answered = () => app.focus(focus);
    if (!v.slip || v.step === 'edit') { answered(); return () => {}; }
    // It plays in full once per payday, even if the app closes in between.
    const play = app.data.playedOn !== app.today;
    if (play) app.change({ playedOn: app.today }, null);
    if (play) app.root.querySelector('.sheet').focus({ preventScroll: true });
    // The next button lands under a thumb that may be tapping to skip.
    return startSlip(app.root, v.slip, { play, onReady: () => { app.settled(); answered(); } });
  }

  return {
    step: v.step,
    html: (screens[v.step] ?? screens.message)(v, app),
    after,
    changed: (input) => {
      const summary = app.root.querySelector('.more summary');
      const say = () => { if (summary) summary.firstChild.data = `${lasts(flow.view().until, parseMoney(app.root.querySelector('[name=food]').value), app)}. `; };
      if (input.name === 'food') return say();
      if (input.name !== 'until' || !(input.value > app.today)) return;
      // A new date can need a different amount, unless the person typed their own.
      const food = app.root.querySelector('[name=food]');
      const untouched = parseMoney(food.value) === flow.usualFood();
      flow.setNextPayday(input.value);
      if (untouched) food.value = flow.usualFood() / 100;
      say();
    },
    submit: {
      enterPaycheck: ({ amount, until, food }) => {
        if (!(until > app.today)) return { until: 'Pick a date after today.' };
        const cents = parseMoney(food);
        if (cents === null) return { food: 'Enter a dollar amount, like 200.' };
        flow.setNextPayday(until);
        flow.setFood(cents);
        return flow.enterPaycheck(amount) ?? next();
      },
      enterAmount: ({ amount }) => flow.enterAmount(amount) ?? next(),
    },
    do: {
      // One Done for every move on the screen.
      doneAll: () => { while (flow.view().step === 'ask') flow.moved(); finish(`${flow.view().message.title}.`); },
      moved: () => {
        const old = app.root.querySelector('.last');
        flow.moved();
        next();
        dropAway(old, app.root.querySelector('.tear'));
      },
      skip: step('skip'),
      undo: step('undo'),
      change: step('change'),
      cancel: step('cancel', { focus: '[data-do="change"]' }),
      changePaycheck: step('changePaycheck'),
      useSavings: () => { flow.useSavings(); endShort(); },
      keepSavings: () => { flow.keepSavings(); endShort(); },
      days: () => app.go('days', { period: flow.period(app.data.period) }),
      plan: () => again(() => app.go('plan')),
      addSavings: () => again(() => app.go('edit', { item: 'savings' })),
      done: () => finish(),
    },
  };
}
