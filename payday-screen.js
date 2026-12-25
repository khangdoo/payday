// Draws each step. The paycheck is a piece of paper. Bills drop off it, and the
// last piece is the instruction. slip.js does the moving.
import { createFlow } from './payday-flow.js';
import { formatMoney } from './money.js';
import { startSlip, dropAway } from './slip.js';
import { state, today } from './sample.js';

const flow = createFlow(state, today);
const root = document.querySelector('main');

// People type their own bill names, so they're shown as text, never as code.
const safe = (text) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// ---------- Parts ----------

const math = (key, content) => `<div class="explain" id="math-${key}"><div>${content}</div></div>`;
const toggle = (key) => `data-math aria-expanded="false" aria-controls="math-${key}"`;

const label = ({ name, note, amount }) =>
  `<span class="name">${safe(name)}${note ? ` <small>${safe(note)}</small>` : ''}</span><span class="amount">${amount}</span>`;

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
      <div class="guide"><p class="hint">Drag up to go back</p><button type="button" data-finish>Skip to the answer</button></div>` : '';

function moneyField(label, value) {
  return `<span class="field"><span aria-hidden="true">$</span><input name="amount" inputmode="decimal" autocomplete="off"
    enterkeyhint="done" aria-label="${label}, in dollars" aria-describedby="note" value="${value}"></span>`;
}

const button = (action, words, look = 'quiet') => `<button type="button" class="${look}" data-do="${action}">${words}</button>`;

// ---------- Screens ----------

const screens = {
  enter: (v) => `
    <form class="paper entry" data-submit="enterPaycheck" novalidate>
      <h1 tabindex="-1">How much is this paycheck?</h1>
      ${moneyField('Paycheck', v.paycheck === null ? '' : v.paycheck / 100)}
      <p class="note" id="note" aria-live="polite">Paid ${v.date}. It needs to last until ${v.until}.</p>
      <div class="actions">
        <button class="primary">See what to do</button>
        <div class="others">${button('useUsual', `Use my usual, ${v.usual}`)}</div>
      </div>
    </form>`,

  ask: (v) => `${from(v)}<div class="tear">${sheet(v)}
    <section class="last" aria-label="What to do next">
      <h1 tabindex="-1"><span class="words">Move</span>
        <button class="big" ${toggle('left')} style="--digits:${v.move.amount.length}">${v.move.amount}</button>
        <span class="words">to ${safe(v.move.place)}</span></h1>
      ${math('left', `<p>${v.move.math}</p>`)}
      <p class="why">${safe(v.move.why)}</p>
      ${v.move.rest ? `<p class="rest">${safe(v.move.rest)}</p>` : ''}
      <div class="bottom">
        <p class="bank">Use your bank app. Payday can’t move money.</p>
        <div class="actions">
          ${button('moved', 'I moved it', 'primary')}
          <div class="others">${button('change', 'Change amount')}${button('skip', 'Skip')}${v.canUndo ? button('undo', 'Undo') : ''}</div>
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

  message: (v) => `${from(v)}<div class="tear">${sheet(v)}
    <section class="last" aria-label="What to do next">
      <h1 class="result" tabindex="-1">${safe(v.message.title)}</h1>
      <p class="why">${safe(v.message.text)}</p>
      <div class="bottom actions">${v.canUndo ? button('undo', 'Undo') : button('changePaycheck', 'Change paycheck')}</div>
    </section></div>`,
};

const DOUBLE_TAP = 500;
let shownAt = -Infinity;
let stopSlip = () => {};
let played = false; // the slip plays in full once per payday

// Draws the next step, then puts focus where it helps: in the field if there is
// one, otherwise on the heading, so a screen reader says what changed.
function show({ focus, dropped } = {}) {
  stopSlip();
  stopSlip = () => {};
  const old = dropped && root.querySelector('.last');
  const v = flow.view();
  root.dataset.step = v.step;
  for (const name of ['data-moving', 'data-ready', 'data-bills']) root.removeAttribute(name);
  root.innerHTML = (screens[v.step] ?? screens.message)(v);
  shownAt = performance.now();
  scrollTo(0, 0);
  if (old) dropAway(old, root.querySelector('.tear'));

  const answered = () => {
    const field = root.querySelector('input');
    (focus ? root.querySelector(focus) : field ?? root.querySelector('h1')).focus({ preventScroll: true });
    if (!focus) field?.select();
  };
  if (!v.slip || v.step === 'edit') return answered();
  const play = !played;
  played = true;
  if (play) root.querySelector('.sheet').focus({ preventScroll: true });
  // The next button lands under a thumb that may be tapping to skip.
  stopSlip = startSlip(root, v.slip, { play, onReady: () => { shownAt = performance.now(); answered(); } });
}

// ---------- Taps and typing ----------

// The next button often lands under the same thumb. The second half of a double
// tap must not answer a step nobody has read yet. (Keyboard clicks have detail 0.)
root.addEventListener('click', (event) => {
  if (event.detail && performance.now() - shownAt < DOUBLE_TAP) return event.preventDefault();

  const action = event.target.closest('[data-do]')?.dataset.do;
  if (action === 'useUsual') {
    flow.enterPaycheck(flow.view().usualText);
    show();
  } else if (action) {
    flow[action]();
    show({ focus: action === 'cancel' && '[data-do="change"]', dropped: action === 'moved' });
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

root.addEventListener('submit', (event) => {
  event.preventDefault();
  const input = event.target.elements.amount;
  const action = event.target.dataset.submit;
  const error = flow[action](input.value);
  if (!error) return show();
  const note = event.target.querySelector('.note');
  note.dataset.hint ??= note.textContent;
  note.textContent = error;
  note.setAttribute('data-error', '');
  input.setAttribute('aria-invalid', 'true');
  input.focus();
  input.select();
});

// Fixing a mistake clears its message right away.
root.addEventListener('input', (event) => {
  const note = root.querySelector('.note[data-error]');
  if (!note) return;
  note.textContent = note.dataset.hint;
  note.removeAttribute('data-error');
  event.target.removeAttribute('aria-invalid');
});

root.innerHTML = screens.enter(flow.view());
