// The number and the two weeks. They are one sheet of paper with one big number:
// tapping the number turns "what's left to spend" into "what's in checking", and
// a line under it follows that money to the next payday.
import { formatMoney, foodLeft, dayByDay, daysBetween, changeFoodLeft, mostFoodLeft, parseMoney, progress } from './money.js';
import { big, button, label, moneyField, topLine, safe, gained, roadLeft } from './parts.js';
import { remind } from './reminder.js';
import { worthOf } from './worth.js';
import { moved } from './worth-screen.js';
import { longDate, monthDay, weekdayDate, shortDate, list, sentences } from './words.js';

// These balances are estimates, so cents would only make them look exact.
const about = (cents) => formatMoney(Math.round(cents / 100) * 100);
const still = matchMedia('(prefers-reduced-motion: reduce)');
let showing = null; // home's last number, so a new one can count from it

const HELLO = (app) => (app.data.profile ? `Hi, ${safe(app.data.profile.name)}` : longDate(app.today));
const WORDS = { progress: 'Progress', spending: 'Spending' };
export const nav = (also) => `<div class="others nav">${button('go', 'Surprise bill', 'quiet', 'data-to="surprise"')}${button('go', WORDS[also], 'quiet', `data-to="${also}"`)}${button('go', 'My plan', 'quiet', 'data-to="plan"')}</div>`;
export const undoButton = (app) => (app.canUndo() ? button('undoChange', app.data.undo.label) : '');

// Bills a bank file found that are due before the next check, with no money set aside.
export function notSet(app) {
  const { state } = app.data;
  const bills = state.bills.filter((bill) => bill.unset >= app.today && bill.unset <= state.billsCoveredThrough).sort((a, b) => (a.unset < b.unset ? -1 : 1));
  const total = bills.reduce((sum, bill) => sum + bill.amount, 0);
  const names = bills.map((bill) => safe(bill.name));
  return {
    html: bills.length ? `<div class="owed"><p class="rest">${list(names)} ${bills.length > 1 ? `come to ${formatMoney(total)}, due from` : `is ${formatMoney(total)}, due`} ${monthDay(bills[0].unset)}. That isn’t set aside yet.</p>${button('coverSoon', 'Plan for it')}${button('paidSoon', 'Already paid')}</div>` : '',
    do: (back) => ({
      coverSoon: () => app.go('surprise', { bill: { name: bills.length > 1 ? 'New bills' : bills[0].name, amount: total, date: bills[0].unset }, plan: { bills: [], settles: bills.map((bill) => bill.id), back } }),
      paidSoon: () => { app.change({ state: { ...state, bills: state.bills.map(({ unset, ...bill }) => bill) } }, 'Undo paid'); app.go(back.to, back); },
    }),
  };
}

// ---------- The number ----------

const MOST_BILLS = 3; // more than this fold into one row, as on the slip

// How far they've come, right where they already look. Tapping it opens Progress.
// The holes in the bar mark where the goal stood before this payday.
function goal({ state, gain }) {
  const now = progress(state);
  const marked = gain && now?.target && gain.now === now.saved && gain.was > 0 && gain.was < gain.now;
  // One line only: what this payday did, or else how far investing is.
  const line = gained(gain) || roadLeft(state);
  const amount = !now ? '' : now.target ? `${about(now.saved)}${now.kind === 'debt' ? ' paid' : ''} of ${about(now.target)}` : `${formatMoney(now.saved)} so far`;
  return `<button type="button" class="goal" data-do="go" data-to="progress" aria-description="Opens your progress">
    <span class="row"><span class="name">${now ? safe(now.name) : 'Every goal on your list is full'}</span><span class="amount">${amount}</span></span>
    ${now?.target ? `<span class="bar" style="--share:${(now.saved / now.target) * 100}%">${now.saved ? `<span>${marked ? `<i style="left:${(gain.was / gain.now) * 100}%"></i>` : ''}</span>` : ''}</span>` : ''}
    ${line ? `<span class="won">${safe(line)}</span>` : ''}
  </button>`;
}

// Below zero, home says how it's moving, or nothing. The number is one tap away, but
// nobody needs to meet it every time they check their food money.
function worthRow(app) {
  const { total } = worthOf(app.data);
  const words = total >= 0 ? about(total) : /^Up/.test(moved(app)) ? moved(app) : 'See it';
  return `<button type="button" class="worth" data-do="go" data-to="worth"><span class="name">Net worth</span><span class="amount">${words}</span></button>`;
}

export function homeScreen(app, { note, grow } = {}) {
  const { period, state, lower } = app.data;
  const food = foodLeft(period, app.today);
  const until = monthDay(period.nextPayday);
  const days = dayByDay(period);
  const now = days.find((day) => day.date === app.today) ?? days[0];
  // Rounded down, so following it never runs out early.
  const perDay = Math.floor(food / daysBetween(app.today, period.nextPayday) / 100) * 100;
  // With nothing set aside for food, the useful number is what checking should hold.
  const [above, amount, below, why] = period.foodAndGas
    ? ['For food and gas', food, `until ${until}`, perDay ? `That’s about ${formatMoney(perDay)} a day.` : '']
    : ['In checking', now.balance, `on ${monthDay(app.today)}, if every bill is paid on time`, ''];
  const owed = state.bills.filter((bill) => bill.rest && bill.date > state.billsCoveredThrough);
  const unset = notSet(app);
  const extra = sentences(
    period.kept > 0 && `You also left ${formatMoney(period.kept)} in checking.`,
    period.hold && `${formatMoney(period.hold)} is held for later bills, so leave that alone.`,
  );

  // What's still attached to the slip: every bill this check has yet to pay.
  const coming = days.flatMap((day, i) => (day.date < app.today ? [] : day.bills.map((bill) => ({ ...bill, i, date: day.date }))));
  const shown = coming.length > MOST_BILLS ? coming.slice(0, MOST_BILLS - 1) : coming;
  const folded = coming.slice(shown.length);
  const rows = shown.map((bill) => ({ i: bill.i, name: bill.name, note: bill.guess ? `by ${weekdayDate(bill.date)}` : bill.date === app.today ? 'due today' : weekdayDate(bill.date), amount: bill.amount }));
  if (folded.length) rows.push({ i: folded[0].i, name: `${folded.length} more bills`, note: `by ${shortDate(folded.at(-1).date)}`, amount: folded.reduce((sum, bill) => sum + bill.amount, 0) });

  // One suggestion at a time, and only when it would change the advice.
  const change = button('go', period.foodAndGas ? 'Change amount' : 'Add food and gas', 'quiet', 'data-to="food"');
  const tell = owed.length ? ''
    : lower ? `<p class="why">This check was lower than your usual ${formatMoney(state.usualPaycheck)}.</p>${button('useLower', `Plan with ${formatMoney(lower)} from now on`)}`
    : '';
  // Each offer sits with the thing it's about: the reminder with payday, the plan with the goal.
  const askName = !app.data.profile && !app.data.asked;
  const quietly = !owed.length && !lower && !askName && !unset.html;
  const offerReminder = quietly && !app.data.reminded;
  const offerPlan = quietly && app.data.reminded && !app.data.seenPlan;

  const html = `${topLine(HELLO(app), undoButton(app))}
    <div class="cards"><section class="day" aria-label="Today">
      <h1 tabindex="-1"><span class="words">${above}</span>${big(Math.round(amount / 100) * 100, 'data-do="days" aria-description="Shows your money day by day"')}<span class="words">${below}</span></h1>
      ${note ? `<p class="rest">${safe(note)}</p>` : ''}
      ${why ? `<p class="why">${why}</p>` : ''}
      ${extra ? `<p class="rest">${extra}</p>` : ''}
      ${owed.map((bill) => `<div class="owed"><p class="rest">${safe(bill.name)} ${/bills$/.test(bill.name) ? 'still need' : 'still needs'} ${formatMoney(bill.amount)}. It comes first next payday.</p>${button('paidRest', 'I paid it', 'quiet', `data-id="${safe(bill.id)}"`)}</div>`).join('')}
      ${unset.html}
      <div class="tell">${change}${tell}</div>
      <button type="button" class="outline" data-do="paid">I got paid</button>
    </section>
    ${askName ? `<section class="day ask-name" aria-label="Your name"><h2 class="first">What should we call you?</h2><div class="tell">${button('go', 'Add your name', 'quiet', 'data-to="profile"')}${button('noName', 'Not now')}</div></section>` : ''}
    <section class="day" aria-label="Your goal">${goal(app.data)}${offerPlan ? `<div class="tell">${button('go', 'Add savings and debts', 'quiet', 'data-to="plan"')}</div>` : ''}${worthRow(app)}</section>
    <div class="whole"><section class="paper stub" aria-label="Bills still to come">
      ${rows.length ? `<h2>Bills until ${until}</h2><ul>${rows.map((bill) => `<li class="piece"><button type="button" data-do="day" data-day="${bill.i}">${label({ ...bill, amount: formatMoney(bill.amount) })}</button></li>`).join('')}</ul>`
        : '<p class="still">No more bills before your next payday.</p>'}
      ${offerReminder ? `<div class="piece add">${button('remind', 'Remind me on payday', '')}</div>` : ''}
    </section></div></div>${nav('spending')}`;

  return {
    html,
    after: ({ focus }) => {
      app.focus(focus);
      const settle = countTo(app.root.querySelector('.big'), amount);
      const growing = grow && growBar(app.root.querySelector('.goal .bar > span'), app.data.gain);
      return () => { settle(); growing?.cancel(); };
    },
    do: {
      days: () => app.go('days'),
      day: (pressed) => app.go('days', { day: Number(pressed.dataset.day) }),
      paid: () => app.go('payday', { early: true }),
      remind: (pressed) => remind(app, pressed),
      ...unset.do({ to: 'home' }),
      noName: () => { app.change({ asked: true }, null); app.home(); },
      useLower: () => { app.change({ state: { ...state, usualPaycheck: lower }, lower: null }, 'Undo change'); app.flow = null; app.home({ note: `Later bills are now planned with ${formatMoney(lower)} checks.` }); },
      paidRest: (pressed) => {
        const bill = owed.find((b) => String(b.id) === pressed.dataset.id);
        app.change({ state: { ...state, bills: state.bills.filter((b) => b !== bill) } }, 'Undo paid');
        app.flow = null;
        app.home({ note: `${bill.name} is off your list.` });
      },
    },
  };
}

// Right after Done, the bar grows from where it stood to where it is now.
function growBar(bar, gain) {
  if (!bar || still.matches || !(gain?.now > gain?.was)) return null;
  const hidden = 100 - (gain.was / gain.now) * 100;
  return bar.animate([{ clipPath: `inset(0 ${hidden}% 0 0 round 9px)` }, { clipPath: 'inset(0 0 0 0 round 9px)' }],
    { duration: 700, delay: 250, fill: 'backwards', easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
}

// A quick count, so it's clear the number changed and which way. Never on first open.
function countTo(el, amount) {
  const from = showing;
  showing = amount;
  if (from === null || from === amount || still.matches) return () => {};
  const started = performance.now();
  let frame = requestAnimationFrame(function step(time) {
    const t = Math.min(1, Math.max(0, time - started) / 280);
    const eased = 1 - (1 - t) ** 3;
    el.textContent = about(from + (amount - from) * eased);
    if (t < 1) frame = requestAnimationFrame(step);
  });
  return () => { cancelAnimationFrame(frame); el.textContent = about(amount); };
}

// ---------- Changing what's left for food and gas ----------

export function foodScreen(app) {
  const { state, period } = app.data;
  const left = foodLeft(period, app.today);
  const most = mostFoodLeft(state, period, app.today);
  const kept = Math.max(0, period.kept);
  const from = [kept && `${formatMoney(kept)} you left in checking`, state.savings && `${formatMoney(state.savings)} in savings`].filter(Boolean);
  return {
    html: `${topLine('Food and gas', button('home', 'Cancel'))}
      <form class="paper entry" data-submit="food" novalidate>
        <h1 tabindex="-1">How much do you need until ${monthDay(period.nextPayday)}?</h1>
        <div data-first>${moneyField('Food and gas', Math.round(left / 100) * 100)}</div>
        <p class="note" id="note" aria-live="polite">${from.length ? `More can come from the ${list(from)}. ` : ''}If you need less, the rest stays in checking.</p>
        <div class="actions"><button class="primary">Save</button>
          <div class="others">${button('go', 'Change my usual amount', 'quiet', 'data-to="edit" data-item="food"')}</div></div>
      </form>`,
    submit: {
      food: ({ amount }) => {
        const cents = parseMoney(amount);
        if (cents === null) return 'Enter a dollar amount, like 120.';
        if (cents === Math.round(left / 100) * 100) return void app.home();
        const next = changeFoodLeft(state, period, app.today, cents);
        if (!next) return `The most you have for this is ${formatMoney(most)}.`;
        app.change({ state: next.state, period: next.period }, 'Undo change');
        app.flow = null;
        app.home({ note: next.fromSavings ? `Now move ${formatMoney(next.fromSavings)} from savings to checking in your bank app.` : 'Food and gas is changed.' });
      },
    },
    do: {},
  };
}

// ---------- The two weeks ----------

export function daysScreen(app, { period = app.data.period, day }) {
  const days = dayByDay(period);
  const inPayday = Boolean(app.data.flow) || !app.data.period;
  const last = days.length - 1;
  let at = day ?? Math.max(0, days.findIndex((d) => d.date === app.today));
  const dueOn = period.bills.map((bill) => ({ ...bill, i: Math.max(0, days.findIndex((d) => d.date === bill.due)) }));

  // What happens that day, or what the balance is for. The parts always add up to it.
  const madeOf = (i) => {
    const { date } = days[i];
    const later = days.slice(i + 1).flatMap((d) => d.bills).reduce((sum, bill) => sum + bill.amount, 0);
    const parts = [
      foodLeft(period, date) && `${about(foodLeft(period, date))} for food and gas`,
      later && `${formatMoney(later)} for bills still to come`,
      period.hold && `${formatMoney(period.hold)} held for later`,
      period.kept > 0 && `${formatMoney(period.kept)} you left in checking`,
    ].filter(Boolean);
    return parts.length ? `That’s ${list(parts)}.` : 'Everything this check was for is done.';
  };
  const story = ({ date, bills }, i) => sentences(
    bills.length && `${list(bills.map((bill) => `${bill.name} (${formatMoney(bill.amount)})`))} ${bills.length === 1 && !bills[0].guess ? 'goes' : 'go'} out.`,
    i === last ? 'This is before your next check.' : '',
    madeOf(i),
  );
  const above = (i) => (days[i].date === app.today ? 'In checking today' : `In checking ${weekdayDate(days[i].date)}`);
  const widest = Math.max(...days.map((d) => about(d.balance).length));

  const html = `${topLine('Until your next payday', button('back', 'Close'))}
    <section class="day days" aria-label="Your money day by day">
      <h1 tabindex="-1"><span class="words" data-above>${above(at)}</span><button type="button" class="big" data-do="back" style="--digits:${widest}" aria-description="Closes the day by day view">${about(days[at].balance)}</button></h1>
      <p class="why" data-story>${safe(story(days[at], at))}</p>
      <div class="chart"><svg aria-hidden="true"></svg>
        <input type="range" min="0" max="${last}" value="${at}" aria-label="Day" aria-valuetext=""></div>
      <p class="ends" aria-hidden="true"><span>${shortDate(days[0].date)}</span><span>${shortDate(days[last].date)}</span></p>
      <ul class="due">${dueOn.map((bill) => `<li class="piece"><button type="button" data-do="day" data-day="${bill.i}">${label({ name: bill.name, note: `${bill.guess ? 'by ' : ''}${weekdayDate(bill.due)}`, amount: formatMoney(bill.amount) })}</button></li>`).join('')}</ul>
      <p class="fine">Food and gas is spread evenly, so your real balance will differ a little.</p>
    </section>`;

  function after() {
    const $ = (selector) => app.root.querySelector(selector);
    const chart = $('.chart'), svg = $('svg'), slider = $('input[type=range]'), number = $('.big');
    const highest = Math.max(1, ...days.map((d) => d.balance), period.opening);
    const lowest = Math.min(0, ...days.map((d) => d.balance));
    let x, y;

    // Each day slopes for food, then steps straight down for its bills.
    function draw() {
      const wide = chart.clientWidth, tall = chart.clientHeight, pad = 8;
      x = (i) => pad + ((wide - 2 * pad) * (i + 1)) / days.length;
      y = (cents) => pad + ((highest - cents) / (highest - lowest)) * (tall - 2 * pad);
      let path = `M${pad} ${y(period.opening)}`, line = path, tears = '';
      days.forEach((d, i) => {
        const bills = d.bills.reduce((sum, bill) => sum + bill.amount, 0);
        path += `L${x(i)} ${y(d.balance + bills)}V${y(d.balance)}`;
        line += `L${x(i)} ${y(d.balance + bills)}M${x(i)} ${y(d.balance)}`;
        if (bills) tears += `M${x(i)} ${y(d.balance + bills)}V${y(d.balance)}`;
      });
      svg.setAttribute('viewBox', `0 0 ${wide} ${tall}`);
      svg.innerHTML = `<path class="under" d="${path}V${y(0)}H${pad}Z"/><path class="zero" d="M${pad} ${y(0)}H${wide - pad}"/><path class="money" d="${line}"/><path class="holes" d="${tears}"/>
        <path class="now" d="M0 0V${tall}"/><circle class="spot" r="9"/>`;
      mark();
    }
    function mark() {
      svg.querySelector('.now').setAttribute('transform', `translate(${x(at)} 0)`);
      svg.querySelector('.spot').setAttribute('transform', `translate(${x(at)} ${y(days[at].balance)})`);
    }
    function place() {
      const d = days[at];
      number.textContent = about(d.balance);
      $('[data-above]').textContent = above(at);
      $('[data-story]').textContent = story(d, at);
      mark();
      slider.value = at;
      slider.setAttribute('aria-valuetext', `${longDate(d.date)}, ${about(d.balance)} in checking. ${story(d, at)}`);
      app.root.querySelectorAll('[data-day]').forEach((el) => el.setAttribute('aria-current', Number(el.dataset.day) === at));
    }
    const pick = (i) => { const next = Math.min(last, Math.max(0, i)); if (next !== at) { at = next; place(); } };
    daysScreen.pick = pick;

    const follow = (event) => {
      const box = chart.getBoundingClientRect();
      pick(Math.round(((event.clientX - box.left - 8) / (box.width - 16)) * days.length) - 1);
    };
    chart.addEventListener('pointerdown', (event) => { if (event.button) return; chart.setPointerCapture(event.pointerId); follow(event); });
    chart.addEventListener('pointermove', (event) => { if (chart.hasPointerCapture(event.pointerId)) follow(event); });
    slider.addEventListener('input', () => pick(Number(slider.value)));

    const watcher = new ResizeObserver(draw);
    draw();
    place();
    watcher.observe(chart);
    app.focus();
    return () => watcher.disconnect();
  }

  return {
    html, after,
    do: {
      back: () => app.go(inPayday ? 'payday' : 'home', {}, { focus: '.big' }),
      day: (pressed) => { daysScreen.pick(Number(pressed.dataset.day)); scrollTo({ top: 0, behavior: still.matches ? 'auto' : 'smooth' }); app.root.querySelector('input[type=range]').focus({ preventScroll: true }); },
    },
  };
}
