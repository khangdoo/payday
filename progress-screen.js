// One screen: what you're working on, how close it is, and about when you'll get there.
import { progress, formatMoney, targetFor, averageLeft, foodPerPayday } from './money.js';
import { big, button, label, math, toggle, topLine, safe, means, pathLine } from './parts.js';
import { fullDate, monthDay, plural, sentences } from './words.js';

const about = (cents) => formatMoney(Math.round(cents / 100) * 100);

export function progressScreen(app) {
  const { state } = app.data;
  const now = progress(state);
  const average = averageLeft(state);
  const averageMath = `Your usual ${formatMoney(state.usualPaycheck)} check, minus ${about(foodPerPayday(state))} for food and gas and about ${about(state.usualPaycheck - foodPerPayday(state) - average)} for bills. Bills are averaged over a year.`;

  const when = () => {
    if (average <= 0) return 'There’s no finish date yet. Your usual check goes to bills and food, so there’s nothing left over to add.';
    if (!now.finishDate) return 'At this pace it’s too far off to give a date.';
    return `You’d finish around ${fullDate(now.finishDate)}, about ${plural(now.paydays, 'payday')} from now.`;
  };

  // The math behind the big number, and separately behind the estimate.
  const toGo = now?.target ? `${formatMoney(now.saved)} ${now.kind === 'debt' ? 'paid off' : 'in savings'}. ${about(now.target)} minus that leaves ${about(now.target - now.saved)} to go.` : now ? `${formatMoney(now.saved)} moved to investing so far.` : '';
  const averageNumber = `<button type="button" class="inline" ${toggle('average')}>${about(average)}</button>`;

  const { came } = app.data;
  const far = sentences(came && `You’ve put ${formatMoney(came.moved)} toward your goals since ${monthDay(came.since)}.`, means(state));

  const others = state.priorities.map((priority) => {
    const current = now?.kind === priority.kind;
    const target = targetFor(state, priority);
    const owed = state.debts.filter((d) => d.rate >= state.highInterestRate).reduce((sum, d) => sum + d.balance, 0);
    const reached = priority.kind === 'debt' ? owed === 0 : target !== null && (priority.kind === 'investing' ? state.invested : state.savings) >= target;
    const goal = priority.kind === 'debt' ? (owed ? `${formatMoney(owed)} owed` : state.debts.length ? 'Nothing owed' : 'None added') : target === null ? 'No limit' : about(target);
    return `<li class="piece still">${label({ name: priority.name, note: current ? 'now' : reached && !(priority.kind === 'debt' && !state.debts.length) ? 'done' : '', amount: goal })}</li>`;
  }).join('');

  const main = !now
    ? '<h1 class="result" tabindex="-1">Every goal on your list is full</h1><p class="why">You can add a new target in My plan.</p>'
    : `<h1 tabindex="-1"><span class="words">${safe(now.name)}</span>${big(now.saved, toggle('saved'))}<span class="words">${now.target === null ? 'so far' : now.kind === 'debt' ? `paid off of ${formatMoney(now.target)}` : `of ${about(now.target)}`}</span></h1>
      ${math('saved', `<p>${toGo}</p>`)}
      ${now.target ? `<div class="bar" role="img" aria-label="${now.percent}% of the way" style="--share:${(now.saved / now.target) * 100}%"><span></span></div>` : ''}
      ${now.target === null ? '' : `<p class="rest">${when()}</p><p class="why">This is an estimate${average > 0 ? `. It uses the ${averageNumber} you’d have left from an average payday over a year` : ''}.</p>${average > 0 ? math('average', `<p>${averageMath}</p>`) : ''}`}`;

  return {
    html: `${topLine('Progress', button('home', 'Close'))}
      <section class="day" aria-label="Progress">${main}
        ${far ? `<p class="rest">${far}</p>` : ''}
        ${pathLine(state)}
        <h2>Your list, in order</h2><ul>${others}</ul>
        <div class="bottom actions">${button('go', 'Change my list', 'quiet', 'data-to="edit" data-item="priorities"')}${button('go', 'What is investing?', 'quiet', 'data-to="learn"')}</div>
      </section>`,
    do: {},
  };
}
