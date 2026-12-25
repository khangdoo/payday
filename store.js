// Keeps everything on this device. Nothing is ever sent anywhere.
//
// What's saved:
//   { version, state, period, flow, playedOn, undo }
//   state   the person's facts (see money.js)
//   period  what the last check has to do until the next one
//   flow    a payday that isn't finished yet, so leaving for a bank app is safe
//   playedOn  the last day the slip animation played
//   seenPlan  whether My plan has been opened
//   reminded  whether the payday reminder has been added
//   gain    what the last payday changed (gainFrom in money.js), for home
//   came    { since, moved }, everything moved toward goals so far
//   again   { paycheck, until, food }, a payday to work out again after a plan change
//   lower   a check smaller than usual, so home can offer to plan with it
//   profile { name }, only for saying hello; asked means home won't ask for it
//   spending { rows, rules, no }, what came from bank files (see spending.js)
//   worth   { things, past, known }, net worth beyond the plan (see worth.js)
//   banks   [{ id, name, cursor, accounts, on }], connected banks (see bank-link.js)
//   filled  which numbers come from those banks (see bank-fill.js)
//   undo    { label, date, data }, the way everything was one change ago
import { checkState, dayByDay } from './money.js';
import { CATEGORIES } from './spending.js';

const KEY = 'payday';
export const VERSION = 1;

// Returns { data } or { broken: text }. An empty phone gives { data: null }.
export function load() {
  let text = null;
  try {
    text = localStorage.getItem(KEY);
    return { data: text ? read(text) : null };
  } catch {
    return { data: null, broken: text ?? '' };
  }
}

export function save(data) {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

export const erase = () => localStorage.removeItem(KEY);

// Setup answers so far, so looking up a due date never loses them.
const SETUP = 'payday-setup';
export function saveSetup(draft) { try { localStorage.setItem(SETUP, JSON.stringify(draft)); } catch { /* it still works until the app closes */ } }
export function loadSetup() { try { return JSON.parse(localStorage.getItem(SETUP)); } catch { return null; } }
export const eraseSetup = () => localStorage.removeItem(SETUP);

// Turns saved or imported text back into data. Throws if any of it isn't right,
// so a damaged file can never give wrong money advice.
export function read(text) {
  const data = JSON.parse(text);
  if (data?.version !== VERSION) throw new Error('This isn’t a Next Dollar file.');
  checkState(data.state);
  if (data.period) dayByDay(data.period);
  if (data.period && !dayByDay(data.period).every((day) => Number.isSafeInteger(day.balance))) throw new Error('The amounts are damaged.');
  return { version: VERSION, state: data.state, period: data.period ?? null, flow: data.flow ?? null, playedOn: data.playedOn ?? null, seenPlan: Boolean(data.seenPlan), reminded: Boolean(data.reminded), gain: readGain(data.gain), came: cents(data.came?.moved) && isDay(data.came.since) ? { since: data.came.since, moved: data.came.moved } : null, asked: Boolean(data.asked), again: data.again ?? null, lower: data.lower ?? null, profile: typeof data.profile?.name === 'string' && data.profile.name.trim() ? { name: data.profile.name.slice(0, 40) } : null, spending: readSpending(data.spending), worth: readWorth(data.worth), banks: readBanks(data.banks), filled: readFilled(data.filled), undo: data.undo ?? null };
}

// These only fill in words on home, so a damaged one is left out, not refused.
const cents = (value) => Number.isSafeInteger(value) && value >= 0;
const isDay = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));
function readGain(gain) {
  const ok = gain && [gain.used, gain.saved, gain.invested, gain.was, gain.now].every(cents)
    && Array.isArray(gain.reached) && gain.reached.every((name) => typeof name === 'string')
    && Array.isArray(gain.debts) && gain.debts.every((debt) => typeof debt?.name === 'string' && cents(debt.amount));
  return ok ? gain : null;
}

function readSpending(spending) {
  const ok = Array.isArray(spending?.rows) && spending.rows.length && spending.rows.every((row) => isDay(row?.date) && typeof row.name === 'string' && cents(row.cents))
    && Array.isArray(spending.no) && spending.no.every((name) => typeof name === 'string')
    && spending.rules && Object.values(spending.rules).every((key) => Object.hasOwn(CATEGORIES, key));
  return ok ? spending : null;
}

function readWorth(worth) {
  const ok = Array.isArray(worth?.things) && worth.things.every((thing) => thing?.id && typeof thing.name === 'string' && cents(thing.amount) && isDay(thing.on))
    && Array.isArray(worth.past) && worth.past.every((each) => isDay(each?.date) && Number.isSafeInteger(each.total))
    && Array.isArray(worth.known) && worth.known.every((key) => ['savings', 'invested'].includes(key));
  return ok ? { things: worth.things, past: worth.past, known: worth.known } : null;
}

function readBanks(banks) {
  const ok = Array.isArray(banks) && banks.every((bank) => typeof bank?.id === 'string' && typeof bank.name === 'string' && isDay(bank.on) && (bank.cursor === null || typeof bank.cursor === 'string')
    && Array.isArray(bank.accounts) && bank.accounts.every((account) => typeof account?.name === 'string' && (account.cents === null || Number.isSafeInteger(account.cents))));
  return ok ? banks : [];
}

function readFilled(filled) {
  const ok = Array.isArray(filled?.off) && filled.off.every((id) => typeof id === 'string') && [filled.savings, filled.invested].every((from) => from === null || from === false || typeof from === 'string');
  return ok ? { savings: filled.savings, invested: filled.invested, off: filled.off } : null;
}

// The file someone keeps. Bank connections aren't in it. It leaves out undo and unfinished paydays.
// Nothing that points at a bank account goes in it.
const unlinked = ({ account, auto, ...rest }) => rest;
export const exportText = ({ state, period, gain, came, profile, spending, worth }) => JSON.stringify({
  version: VERSION, state: { ...state, debts: state.debts.map(unlinked) }, period, gain, came, profile, spending,
  worth: worth && { ...worth, things: worth.things.map(unlinked) },
}, null, 2);
