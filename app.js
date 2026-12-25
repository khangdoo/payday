// Runs the app: which screen is showing, what happens on a tap, and saving.
// Each screen is a function that returns { step, html, after, do, submit }:
//   html    what to draw          after   what to start once it's drawn
//   do      what each button does  submit  what each form does
import { load, save, erase, loadSetup } from './store.js';
import { comingPayday } from './money.js';
import { createFlow } from './payday-flow.js';
import { paydayScreen } from './payday-screen.js';
import { homeScreen, daysScreen, foodScreen } from './home-screen.js';
import { progressScreen } from './progress-screen.js';
import { surpriseScreen } from './surprise-screen.js';
import { spendingScreen } from './spending-screen.js';
import { worthScreen } from './worth-screen.js';
import { banksScreen } from './banks-screen.js';
import { forget } from './bank-link.js';
import { track } from './worth.js';
import { profileScreen, learnScreen } from './profile-screen.js';
import { tourScreen } from './tour-screen.js';
import { setupScreen } from './setup-screen.js';
import { planScreen, editScreen, dataScreen, brokenScreen } from './plan-screen.js';

const root = document.querySelector('main');
const screens = {
  home: homeScreen, days: daysScreen, food: foodScreen, payday: paydayScreen, progress: progressScreen, surprise: surpriseScreen,
  tour: tourScreen, setup: setupScreen, plan: planScreen, edit: editScreen, data: dataScreen, broken: brokenScreen,
  spending: spendingScreen, profile: profileScreen, learn: learnScreen, worth: worthScreen, banks: banksScreen,
};

const localToday = () => {
  const now = new Date();
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
};

const started = load();
let outdated = false; // a newer version is ready
let shown = null; // what was on screen last, so only a new screen glides in
let screen, stop = () => {}, shownAt = -Infinity, name = '', params = {};

export const app = {
  root,
  data: started.data,
  broken: started.broken,
  today: localToday(),
  flow: null,

  // Saves a change. With words for `undo`, the change can be taken back.
  // `whole` is a saved copy brought back, which already has its own history.
  change(changes, undo, { whole } = {}) {
    const { undo: old, ...before } = app.data ?? {};
    if (!whole && (changes.state || changes.worth)) changes = { ...changes, worth: track(before, { ...before, ...changes }, app.today) };
    app.data = { version: 1, period: null, flow: null, ...app.data, ...changes, undo: undo === null ? old ?? null : null };
    // Purchases replaced or deleted: the next bank update starts over and fills them in.
    if (app.data.banks?.length && (whole || changes.spending === null)) app.data.banks = app.data.banks.map((bank) => ({ ...bank, cursor: null }));
    if (undo) app.data.undo = { label: undo, date: app.today, data: before };
    app.unsaved = !save(app.data);
  },
  undo() {
    app.data = { ...app.data.undo.data, undo: null };
    app.flow = null;
    app.unsaved = !save(app.data);
  },
  canUndo: () => app.data?.undo?.date === app.today && app.data.undo.label,
  start(data) { app.data = data; app.flow = null; app.unsaved = !save(data); },
  erase() { forget(); erase(); app.data = null; app.flow = null; app.broken = undefined; },

  // The payday in progress, or a new one that hasn't been entered yet.
  payday() {
    const { state, flow } = app.data;
    app.flow ??= createFlow(state, { date: app.today, nextPayday: comingPayday(state, app.today) }, flow ?? undefined);
    // Back from changing the plan: same paycheck, new answer.
    const { again } = app.data;
    if (again) {
      if (again.until > app.today) app.flow.setNextPayday(again.until);
      app.flow.setFood(again.food);
      app.flow.enterPaycheck(String(again.paycheck / 100));
      app.change({ again: null, flow: app.flow.snapshot() }, null);
    }
    return app.flow;
  },

  // Home is whatever matters now: setup, a payday that's due, or the everyday number.
  home(options) {
    if (outdated) return location.reload();
    if (app.broken !== undefined) return app.go('broken', {}, options);
    if (!app.data) return app.go(loadSetup() ? 'setup' : 'tour', {}, options);
    const { period, flow, again } = app.data;
    if (flow || again || !period || period.nextPayday <= app.today) return app.go('payday', {}, options);
    app.go('home', { note: options?.note, grow: options?.grow }, options);
  },

  go(next, nextParams = {}, options = {}) {
    // The phone's back button goes home from any screen.
    const top = ['home', 'payday', 'setup', 'tour', 'broken'].includes(next) && !nextParams.early && !nextParams.again;
    if (!options.fromBack) history[top || history.state?.inner ? 'replaceState' : 'pushState']({ inner: !top }, '');
    [name, params] = [next, nextParams];
    app.draw(options);
  },

  // Puts focus where it helps: in a field that needs typing, or on the heading,
  // so a screen reader says what changed.
  focus(place) {
    const field = root.querySelector('[data-first] input, input[data-first]');
    (place && root.querySelector(place) || field || root.querySelector('h1'))?.focus({ preventScroll: true });
    if (!place) field?.select?.();
  },
  settled() { shownAt = performance.now(); },

  draw({ focus, first } = {}) {
    stop();
    stop = () => {};
    screen = screens[name](app, params);
    root.dataset.step = screen.step ?? name;
    // The payday slip and the day by day line have their own motion.
    const key = screen.key ?? screen.step ?? name;
    if (first || key === shown || ['payday', 'days'].includes(name)) delete root.dataset.enter;
    else root.dataset.enter = app.way ?? 'next';
    [shown, app.way] = [key, undefined];
    for (const mark of ['data-moving', 'data-ready', 'data-bills']) root.removeAttribute(mark);
    root.innerHTML = (app.unsaved ? '<p class="notice" role="alert">This didn’t save. Your phone may be full, or private browsing may be on.</p>' : '') + screen.html;
    app.settled();
    scrollTo(0, 0);
    if (screen.after) stop = screen.after({ focus });
    else if (!first) app.focus(focus);
  },
};

// ---------- Taps and typing ----------

// The next button often lands under the same thumb. The second half of a double
// tap must not answer a step nobody has read yet. (Keyboard clicks have detail 0.)
const DOUBLE_TAP = 500;

root.addEventListener('click', (event) => {
  // Closing the day by day view answers nothing, so that works almost at once.
  if (event.detail && performance.now() - shownAt < (name === 'days' ? 200 : DOUBLE_TAP)) return event.preventDefault();
  const pressed = event.target.closest('[data-do]');
  if (pressed) {
    const action = pressed.dataset.do;
    if (action === 'home') { app.way = 'back'; return app.home(); }
    if (action === 'go') return app.go(pressed.dataset.to, { item: pressed.dataset.item });
    if (action === 'undoChange') { app.undo(); return name === 'plan' ? app.draw() : ['spending', 'worth'].includes(name) ? app.go(name) : app.home(); }
    return screen.do[action](pressed);
  }
  const number = event.target.closest('[data-math]');
  if (!number) return;
  const open = number.getAttribute('aria-expanded') !== 'true';
  number.setAttribute('aria-expanded', open);
  document.getElementById(number.getAttribute('aria-controls')).toggleAttribute('data-open', open);
  if (number.matches('[data-bills-button]')) {
    number.textContent = open ? 'Hide bills' : 'Show bills';
    root.toggleAttribute('data-bills', open);
  }
});

// A form's handler returns nothing when all is well, one message for a form with
// one amount, or { field: message } for a longer form.
root.addEventListener('submit', (event) => {
  event.preventDefault();
  const form = event.target;
  const values = Object.fromEntries(new FormData(form));
  const errors = screen.submit[form.dataset.submit](values, event.submitter?.value);
  if (!errors) return;
  if (typeof errors === 'string') return complain(form.querySelector('.note'), form.elements.amount, errors);
  clearNote(form);
  form.querySelectorAll('.wrong').forEach((el) => { el.textContent = ''; });
  form.querySelectorAll('[aria-invalid]').forEach((el) => el.removeAttribute('aria-invalid'));
  const entries = Object.entries(errors);
  for (const [field, words] of entries.reverse()) {
    const found = form.elements[field];
    const input = found.id ? found : found[0]; // a set of days is many inputs
    document.getElementById(`${input.id}-error`).textContent = words;
    input.setAttribute('aria-invalid', 'true');
    input.closest('details')?.setAttribute('open', '');
    input.focus();
  }
});

function complain(note, input, words) {
  note.dataset.hint ??= note.textContent;
  note.textContent = words;
  note.setAttribute('data-error', '');
  input.setAttribute('aria-invalid', 'true');
  input.focus();
  input.select();
}

// A phone's keyboard can cover the days to tap. While it's open, the amount moves
// to the top, so the days show between it and the keyboard.
const seen = window.visualViewport;
seen?.addEventListener('resize', () => {
  const covered = innerHeight - seen.height;
  const typing = document.activeElement?.closest('.field, .line');
  const open = seen.scale < 1.05 && covered > 120 && typing && root.querySelector('.pick:not([hidden])');
  root.style.paddingBottom = open ? `${covered + 16}px` : '';
  if (open) scrollTo({ top: scrollY + typing.getBoundingClientRect().top - 12 });
});

// Tapping an amount that's filled in selects it, so typing replaces it.
root.addEventListener('focusin', ({ target }) => { if (target.matches('.field input')) requestAnimationFrame(() => target.select()); });

// Fixing a mistake clears its message right away.
root.addEventListener('input', ({ target }) => {
  target.removeAttribute('aria-invalid');
  screen.typed?.(target);
  const wrong = document.getElementById(`field-${target.name}-error`);
  if (wrong) wrong.textContent = '';
  if (target.form) clearNote(target.form);
});

function clearNote(form) {
  const note = form.querySelector('.note[data-error]');
  if (!note) return;
  note.textContent = note.dataset.hint;
  note.removeAttribute('data-error');
}

root.addEventListener('change', (event) => screen.changed?.(event.target));
addEventListener('popstate', () => { app.way = 'back'; if (!screen.back?.()) app.home({ fromBack: true }); });

// An app left open overnight wakes up on the right day.
document.addEventListener('visibilitychange', () => {
  if (document.hidden || localToday() === app.today) return;
  app.today = localToday();
  if (!app.data?.flow) app.flow = null;
  if (['home', 'payday', 'days'].includes(name) && !root.querySelector('form')) app.home();
});

app.home({ first: true });

// Keeps a copy of the app on the device, so it opens with no signal. Browsers only
// allow this on localhost or an https address.
navigator.serviceWorker?.register('sw.js').then((kept) => {
  // An app left open looks for a new version each time someone comes back to it.
  document.addEventListener('visibilitychange', () => { if (!document.hidden) kept.update().catch(() => {}); });
}).catch(() => {});

// A new version shows by itself. If someone is typing, it waits until they're done.
if (navigator.serviceWorker?.controller) {
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    outdated = true;
    if (!root.querySelector('form')) location.reload();
  });
}
