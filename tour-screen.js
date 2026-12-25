// The walkthrough: what the app does, shown with one made-up paycheck. It ends by
// asking a name. Swipe or tap through it, or skip it and go straight to setup.
import { formatMoney } from './money.js';
import { button, line, topLine } from './parts.js';
import { beginSetup } from './setup-screen.js';

const PAY = 120000;
const COSTS = [['Rent', 60000], ['Phone', 5000], ['Food and gas', 25000]];
const LEFT = COSTS.reduce((left, [, cents]) => left - cents, PAY);
const tick = '<svg class="tick" viewBox="0 0 24 24"><path d="M5 13l4 4L19 7"/></svg>';

const PAGES = [
  {
    title: 'Know what to do with your next dollar',
    words: 'Tell it what you got paid. It takes out your bills and food, then gives you one clear step.',
    said: `An example: from a ${formatMoney(PAY)} paycheck, ${COSTS.map(([name, cents]) => `${name} takes ${formatMoney(cents)}`).join(', ')}. The step is to move ${formatMoney(LEFT)} to savings.`,
    art: `<div class="demo"><div class="demo-slip"><p><span>Example paycheck</span><b>${formatMoney(PAY)}</b></p>${COSTS.map(([name, cents]) => `<p><span>${name}</span><b>−${formatMoney(cents)}</b></p>`).join('')}</div>
      <div class="demo-answer"><span>Move</span><b>${formatMoney(LEFT)}</b><span>to savings</span></div></div>`,
  },
  {
    title: 'A payday takes two taps',
    words: 'Check the amount, then do the step. You can change it, skip it or undo it.',
    art: `<div class="tour-steps"><p>${tick}<span>I got paid</span><b>${formatMoney(PAY)}</b></p><p class="answer">${tick}<span>Move to savings</span><b>${formatMoney(LEFT)}</b></p></div>`,
  },
  {
    title: 'See what’s safe to spend',
    words: 'Until your next check, home shows what’s left for food and gas. Your bills are already set aside.',
    art: `<div class="tour-card"><p>For food and gas</p><b class="tour-big">${formatMoney(25000)}</b><p>until your next payday</p><p class="aside">${tick}Rent and phone are set aside</p></div>`,
  },
  {
    title: 'Save first, then invest',
    words: 'Each payday moves you up. When you reach investing, it explains the basics in plain words.',
    said: 'The order: starter savings, high-interest debt, 3 months of expenses, then investing.',
    art: `<ol class="stairs">${['Starter savings', 'High-interest debt', '3 months of expenses', 'Investing'].map((name) => `<li><span>${name}</span></li>`).join('')}</ol>`,
  },
];

const page = ({ title, words, art, said, more = '' }, i, all) => `<section class="tour-page" role="group" aria-roledescription="step" aria-label="${i + 1} of ${all.length}">
  ${art ? `<div class="art" ${said ? `role="img" aria-label="${said}"` : 'aria-hidden="true"'}>${art}</div>` : ''}<h1 tabindex="-1">${title}</h1><p>${words}</p>${more}</section>`;

export function tourScreen(app, { again } = {}) {
  const pages = again ? PAGES : [...PAGES, {
    title: 'What should we call you?', words: 'It’s only for saying hello, and it stays on this device. You can leave it empty.',
    more: `<div class="day">${line({ name: 'name', label: 'First name' })}</div>`,
  }];
  const last = pages.length - 1;
  const leave = () => { app.way = 'back'; app.go('plan'); };
  let at = 0, tapped = false;

  const track = () => app.root.querySelector('.track-pages');
  // Everything off to the side is out of reach, so a keyboard or screen reader stays on this page.
  const arrive = (now) => {
    at = now;
    const { root } = app;
    [...track().children].forEach((el, i) => { el.inert = i !== at; if (i === at) el.dataset.seen = ''; });
    root.querySelectorAll('.tour-dots i').forEach((dot, i) => dot.classList.toggle('now', i === at));
    root.querySelector('.tour-back').hidden = !at;
    root.querySelector('.tour .primary').textContent = at < last ? 'Next' : again ? 'Done' : 'Start';
    if (!tapped) return;
    tapped = false;
    track().children[at].querySelector('h1').focus({ preventScroll: true });
  };
  const turn = (to) => {
    tapped = true;
    app.settled(); // a double tap turns one page, not two
    scrollTo({ top: 0 });
    track().scrollTo({ left: to * track().clientWidth, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };

  return {
    html: `${topLine('Next Dollar', again ? button('leave', 'Close') : button('skip', 'Skip'))}
      <form class="tour" data-submit="next" novalidate>
        <div class="track-pages" tabindex="-1">${pages.map(page).join('')}</div>
        <div class="tour-dots" aria-hidden="true">${pages.map(() => '<i></i>').join('')}</div>
        <div class="tour-foot">${button('turnBack', 'Back', 'quiet tour-back')}<button class="primary">Next</button></div>
      </form>`,
    after: () => {
      arrive(0);
      const seen = () => {
        const now = Math.round(track().scrollLeft / track().clientWidth);
        if (now !== at && now >= 0 && now <= last) arrive(now);
      };
      const keep = () => track().scrollTo({ left: at * track().clientWidth });
      track().addEventListener('scroll', seen, { passive: true });
      addEventListener('resize', keep);
      return () => removeEventListener('resize', keep);
    },
    submit: {
      next: ({ name = '' }) => {
        if (at < last) return void turn(at + 1);
        if (again) return void leave();
        beginSetup(app, { name: name.trim(), asked: true });
      },
    },
    do: { turnBack: () => turn(at - 1), skip: () => beginSetup(app), leave },
  };
}
