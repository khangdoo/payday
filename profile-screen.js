// The person's own page: their name and how far they've come. It's all on this
// device, so there's no login. Also the plain words about investing.
import { formatMoney, progress } from './money.js';
import { button, line, topLine, safe, means, pathLine } from './parts.js';
import { fullDate, sentences } from './words.js';

const initial = (name) => [...name.trim()][0]?.toUpperCase() ?? '';
export const badge = (name) => `<span class="badge" aria-hidden="true">${name ? safe(initial(name)) : '<svg viewBox="0 0 24 24"><circle cx="12" cy="9" r="4"/><path d="M4.5 20c1.4-3.7 4.2-5 7.5-5s6.1 1.3 7.5 5"/></svg>'}</span>`;

export function profileScreen(app) {
  const { state, came, profile } = app.data;
  const name = profile?.name ?? '';
  const now = progress(state);
  return {
    html: `${topLine('Profile', button('plan', 'Close'))}
      <div class="cards"><form class="day" data-submit="save" novalidate>
        <div class="who">${badge(name)}<h1 tabindex="-1">${name ? safe(name) : 'What should we call you?'}</h1></div>
        ${line({ name: 'name', label: 'First name', value: name })}
        <button class="primary wide">Save</button></form>
      <section class="day" aria-label="How far you’ve come"><h2 class="first">How far you’ve come</h2>
        <p class="rest">${came ? `You’ve put ${formatMoney(came.moved)} toward your goals since ${fullDate(came.since)}.` : 'Your first payday starts it.'}</p>
        ${means(state) ? `<p class="why">${means(state)}</p>` : ''}
        ${pathLine(state)}
        <div class="tell">${button('go', now ? 'See your progress' : 'See your list', 'quiet', 'data-to="progress"')}${button('go', 'What is investing?', 'quiet', 'data-to="learn"')}</div></section></div>
      <p class="fine">There’s no account or password. Your name stays on this device.</p>`,
    do: { plan: () => { app.way = 'back'; app.go('plan'); } },
    submit: {
      save: ({ name: typed }) => {
        const next = typed.trim();
        app.change({ profile: next ? { name: next } : null }, 'Undo change');
        app.home();
      },
    },
  };
}

const PARTS = [
  ['What it is', 'You buy small pieces of companies, or lend money, and hope they’re worth more years from now.'],
  ['Why it comes last', 'The value goes up and down, and some years it drops a lot. Savings and paid-off debt mean you won’t have to sell on a bad day.'],
  ['How long to leave it', 'Many people only invest money they won’t need for at least 5 years.'],
  ['Free money to ask about', 'Some jobs add money when you put some in a retirement plan, often called a 401(k) match. Ask at work if yours does.'],
  ['Spreading it out', 'A fund can hold hundreds of companies at once, so one doing badly matters less. No mix is safe from a loss.'],
  ['What it costs', 'Funds take a yearly fee, shown as a percent. On $1,000, 1% is $10 a year and 0.1% is $1.'],
];

export function learnScreen(app) {
  return {
    html: `${topLine('Investing', button('home', 'Close'))}<section class="day" aria-label="Investing">
      <h1 tabindex="-1">Investing, in plain words</h1>
      <dl class="learn">${PARTS.map(([title, words]) => `<div><dt>${title}</dt><dd>${words}</dd></div>`).join('')}</dl>
      <p class="fine">This is for learning. Next Dollar won’t tell you what to buy.</p></section>`,
    do: {},
  };
}
