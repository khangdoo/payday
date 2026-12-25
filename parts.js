// The small pieces of HTML every screen shares.
import { formatMoney, weeksCovered, path } from './money.js';
import { ordinal, plural, sentences } from './words.js';

// People type their own names for things, so they're shown as text, never as code.
export const safe = (text) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// Enough to tell bills apart. crypto.randomUUID would crash the app wherever the
// address isn't https, like a phone opening it over home Wi-Fi.
export const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

// A number that opens its math right below it.
export const math = (key, content) => `<div class="explain" id="math-${key}"><div>${content}</div></div>`;
export const toggle = (key) => `data-math aria-expanded="false" aria-controls="math-${key}"`;

export const button = (action, words, look = 'quiet', extra = '') =>
  `<button type="button" class="${look}" data-do="${action}" ${extra}>${words}</button>`;

export const label = ({ name, note, amount }) =>
  `<span class="name">${safe(name)}${note ? ` <small>${safe(note)}</small>` : ''}</span><span class="amount">${safe(amount)}</span>`;

// The line above the paper: where you are on the left, one small action on the right.
export const topLine = (words, action = '') => `<div class="from"><p><span>${words}</span>${action}</p></div>`;

export const big = (cents, extra = '') => {
  const text = formatMoney(cents);
  return `<button type="button" class="big" ${extra} style="--digits:${text.length}">${text}</button>`;
};

// ---------- Typing ----------

const plain = (cents) => (cents === null || cents === undefined ? '' : String(cents / 100));

export const moneyField = (label, cents, name = 'amount') => `<span class="field"><span aria-hidden="true">$</span><input name="${name}"
  inputmode="decimal" autocomplete="off" enterkeyhint="done" aria-label="${label}, in dollars" aria-describedby="note" value="${plain(cents)}"></span>`;

// A row of choices where one is always picked.
export const segments = (name, legend, options, value) => `<fieldset class="segments"><legend>${legend}</legend>${options.map(([key, words]) => `<label><input type="radio" name="${name}" value="${key}" ${key === value ? 'checked' : ''}><span>${words}</span></label>`).join('')}</fieldset>`;
// What a payday did, and what it means in daily life. Only things the numbers show.
export function gained(gain) {
  if (!gain) return '';
  return sentences(
    ...gain.reached.map((name) => `${name} is full.`),
    gain.used && `Savings covered ${formatMoney(gain.used)} of a short check. That’s what it’s for.`,
    gain.saved && `You added ${formatMoney(gain.saved)} this payday.`,
    ...gain.debts.map((debt) => (debt.gone ? `${debt.name} is paid off, so that’s one less payment every month.` : `You paid ${formatMoney(debt.amount)} off ${debt.name}.`)),
    gain.invested && `You moved ${formatMoney(gain.invested)} to investing.`,
  );
}

// The road to investing, in the person's own order. No debt means no debt step.
const road = (state) => path(state).filter((step) => step.kind !== 'debt' || state.debts.length);

export function roadLeft(state) {
  const steps = road(state);
  const at = steps.findIndex((step) => step.now), last = steps.findIndex((step) => step.kind === 'investing');
  if (at < 0) return '';
  if (steps[at].kind === 'investing') return 'You’ve reached investing';
  const left = steps.slice(at, Math.max(at, last)).filter((step) => !step.done).length;
  return last > at ? `${plural(left, 'step')} until investing` : `Step ${at + 1} of ${steps.length}`;
}

// The same road as a picture, with one piece for each goal.
export function pathLine(state) {
  const words = roadLeft(state);
  return words && `<span class="path"><span class="dots" aria-hidden="true">${road(state).map((step) => `<i class="${step.now ? 'now' : step.done ? 'done' : ''}"></i>`).join('')}</span><span>${words}</span></span>`;
}

export function means(state) {
  const weeks = weeksCovered(state);
  if (weeks >= 9) return `Savings could cover about ${Math.floor((weeks * 7 * 12) / 365)} months of bills and food.`;
  if (weeks) return `Savings could cover ${plural(weeks, 'week')} of bills and food.`;
  return state.savings ? `You could cover a ${formatMoney(state.savings)} surprise without borrowing.` : '';
}

export const FOOD_PER = [['week', 'Week'], ['payday', 'Payday'], ['month', 'Month']];

// One labeled line in a form. Types: money, text, date, percent, day, choice, check.
export function line({ name, label, type = 'text', value, options, min, max, hint }) {
  if (type === 'segments') return segments(name, label, options, value);
  // A day of the month is tapped, never typed or hunted for in a date picker.
  if (type === 'monthday') {
    return `<fieldset class="pick" data-line="${name}"><legend>${label}</legend>${Array.from({ length: 31 }, (_, i) => `<label><input type="radio" id="field-${name}${i ? `-${i + 1}` : ''}" name="${name}" value="${i + 1}" ${value === i + 1 ? 'checked' : ''} aria-label="The ${ordinal(i + 1)}" aria-describedby="field-${name}-error"><span>${i + 1}</span></label>`).join('')}<p class="wrong" id="field-${name}-error"></p></fieldset>`;
  }
  if (type === 'check') return `<label class="line check"><input type="checkbox" name="${name}" ${value ? 'checked' : ''}><span>${label}</span></label>`;
  const id = `field-${name}`;
  const about = `aria-describedby="${id}-error${hint ? ` ${id}-hint` : ''}"`;
  const input = type === 'choice'
    ? `<select id="${id}" name="${name}" ${about}>${options.map(([key, words]) => `<option value="${key}" ${key === value ? 'selected' : ''}>${words}</option>`).join('')}</select>`
    : type === 'date'
      ? `<input id="${id}" name="${name}" type="date" required ${about} value="${value ?? ''}" ${min ? `min="${min}"` : ''} ${max ? `max="${max}"` : ''}>`
      : `<span class="typed">${type === 'money' ? '<span aria-hidden="true">$</span>' : ''}<input id="${id}" name="${name}" ${about} autocomplete="off"
          ${type === 'text' ? 'maxlength="40"' : `inputmode="${type === 'day' ? 'numeric' : 'decimal'}"`} value="${type === 'money' ? plain(value) : safe(value ?? '')}">${type === 'percent' ? '<span aria-hidden="true">%</span>' : ''}</span>`;
  return `<div class="line"><label for="${id}">${label}</label>${input}${hint ? `<p class="hint-line" id="${id}-hint">${hint}</p>` : ''}<p class="wrong" id="${id}-error"></p></div>`;
}
