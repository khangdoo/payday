// The number and the two weeks. They are one sheet of paper with one big number:
// tapping the number turns "what's left to spend" into "what's in checking", and
// a line under it follows that money to the next payday.
import { formatMoney, foodLeft, dayByDay } from './money.js';
import { big, button, label, topLine, safe } from './parts.js';
import { longDate, monthDay, weekdayDate, shortDate, list, sentences } from './words.js';

// These balances are estimates, so cents would only make them look exact.
const about = (cents) => formatMoney(Math.round(cents / 100) * 100);
const still = matchMedia('(prefers-reduced-motion: reduce)');
let showing = null; // the last big number, so the next one can count from it

export const nav = () => `<div class="others nav">${button('go', 'Surprise bill', 'quiet', 'data-to="surprise"')}${button('go', 'Progress', 'quiet', 'data-to="progress"')}${button('go', 'My plan', 'quiet', 'data-to="plan"')}</div>`;
export const undoButton = (app) => (app.canUndo() ? button('undoChange', app.data.undo.label) : '');

// ---------- The number ----------

export function homeScreen(app) {
  const { period } = app.data;
  const food = foodLeft(period, app.today);
  const until = monthDay(period.nextPayday);
  const days = dayByDay(period);
  const now = days.find((day) => day.date === app.today) ?? days[0];
  const next = days.find((day) => day.date >= app.today && day.bills.length);
  // With nothing set aside for food, the useful number is what checking should hold.
  const [above, amount, below, why] = period.foodAndGas
    ? ['For food and gas', food, `until ${until}`, 'This goes down a little each day, as if you spend evenly.']
    : ['In checking', now.balance, `today, if every bill is paid on time`, ''];
  const extra = sentences(
    period.kept > 0 && `You also left ${formatMoney(period.kept)} in checking.`,
    period.hold && `${formatMoney(period.hold)} is held for later bills, so leave that alone.`,
  );

  const html = `${topLine(longDate(app.today), undoButton(app))}
    <section class="day" aria-label="Today">
      <h1 tabindex="-1"><span class="words">${above}</span>${big(Math.round(amount / 100) * 100, 'data-do="days" aria-description="Shows your money day by day"')}<span class="words">${below}</span></h1>
      ${why ? `<p class="why">${why}</p>` : ''}
      ${extra ? `<p class="rest">${extra}</p>` : ''}
      ${period.short > 0 ? `<p class="rest">Bills before then are still ${formatMoney(period.short)} short.</p>` : ''}
      <div class="bottom">
        ${next ? `<div class="next"><p>Next bill</p><p class="row">${label({ name: list(next.bills.map((bill) => bill.name)), note: next.date === app.today ? 'due today' : weekdayDate(next.date), amount: formatMoney(next.bills.reduce((sum, bill) => sum + bill.amount, 0)) })}</p></div>`
          : '<div class="next"><p>No more bills before your next payday.</p></div>'}
        ${app.data.seenPlan ? '' : `<div class="others tell">${button('go', 'Tell Payday about savings and debts', 'quiet', 'data-to="plan"')}</div>`}
        <div class="actions">${button('paid', 'I got paid', 'primary')}${nav()}</div>
      </div>
    </section>`;

  return {
    html,
    after: ({ focus }) => { app.focus(focus); return countTo(app.root.querySelector('.big'), amount); },
    do: { days: () => app.go('days'), paid: () => app.go('payday') },
  };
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

// ---------- The two weeks ----------

export function daysScreen(app, { period = app.data.period, day }) {
  const days = dayByDay(period);
  const inPayday = Boolean(app.data.flow) || !app.data.period;
  const last = days.length - 1;
  let at = day ?? Math.max(0, days.findIndex((d) => d.date === app.today));
  const dueOn = period.bills.map((bill) => ({ ...bill, i: Math.max(0, days.findIndex((d) => d.date === bill.due)) }));

  // What happens that day, in words.
  const story = ({ date, bills }, i) => sentences(
    bills.length ? `${list(bills.map((bill) => `${bill.name} (${formatMoney(bill.amount)})`))} ${bills.length === 1 ? 'goes' : 'go'} out.` : 'No bills this day.',
    i === last && 'This is before your next check.',
    i === last && period.hold && `${formatMoney(period.hold)} is held for later.`,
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
      <ul class="due">${dueOn.map((bill) => `<li class="piece"><button type="button" data-do="day" data-day="${bill.i}">${label({ name: bill.name, note: weekdayDate(bill.due), amount: formatMoney(bill.amount) })}</button></li>`).join('')}</ul>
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
      let path = `M${pad} ${y(period.opening)}`;
      days.forEach((d, i) => {
        const bills = d.bills.reduce((sum, bill) => sum + bill.amount, 0);
        path += `L${x(i)} ${y(d.balance + bills)}V${y(d.balance)}`;
      });
      svg.setAttribute('viewBox', `0 0 ${wide} ${tall}`);
      svg.innerHTML = `<path class="under" d="${path}V${y(0)}H${pad}Z"/><path class="zero" d="M${pad} ${y(0)}H${wide - pad}"/><path class="money" d="${path}"/>
        ${days.map((d, i) => (d.bills.length ? `<circle class="drop" cx="${x(i)}" cy="${y(d.balance)}" r="4"/>` : '')).join('')}
        <path class="now" d="M0 0V${tall}"/><circle class="spot" r="9"/>`;
      place();
    }
    function place() {
      const d = days[at];
      showing = d.balance;
      number.textContent = about(d.balance);
      $('[data-above]').textContent = above(at);
      $('[data-story]').textContent = story(d, at);
      svg.querySelector('.now').setAttribute('transform', `translate(${x(at)} 0)`);
      svg.querySelector('.spot').setAttribute('transform', `translate(${x(at)} ${y(d.balance)})`);
      slider.value = at;
      slider.setAttribute('aria-valuetext', `${longDate(d.date)}, ${about(d.balance)} in checking. ${story(d, at)}`);
      app.root.querySelectorAll('[data-day]').forEach((el) => el.toggleAttribute('data-here', Number(el.dataset.day) === at));
    }
    const pick = (i) => { const next = Math.min(last, Math.max(0, i)); if (next !== at) { stopCount(); at = next; place(); } };
    daysScreen.pick = pick;

    const follow = (event) => {
      const box = chart.getBoundingClientRect();
      pick(Math.round(((event.clientX - box.left - 8) / (box.width - 16)) * days.length) - 1);
    };
    chart.addEventListener('pointerdown', (event) => { if (event.button) return; chart.setPointerCapture(event.pointerId); follow(event); });
    chart.addEventListener('pointermove', (event) => { if (chart.hasPointerCapture(event.pointerId)) follow(event); });
    slider.addEventListener('input', () => pick(Number(slider.value)));

    const from = showing;
    const watcher = new ResizeObserver(draw);
    draw();
    watcher.observe(chart);
    showing = from;
    const stopCount = countTo(number, days[at].balance);
    app.focus();
    return () => { stopCount(); watcher.disconnect(); };
  }

  return {
    html, after,
    do: {
      back: () => app.go(inPayday ? 'payday' : 'home', {}, { focus: '.big' }),
      day: (pressed) => { daysScreen.pick(Number(pressed.dataset.day)); scrollTo({ top: 0, behavior: still.matches ? 'auto' : 'smooth' }); },
    },
  };
}
