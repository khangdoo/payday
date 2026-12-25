// Keeps everything on this device. Nothing is ever sent anywhere.
//
// What's saved:
//   { version, state, period, flow, playedOn, undo }
//   state   the person's facts (see money.js)
//   period  what the last check has to do until the next one
//   flow    a payday that isn't finished yet, so leaving for a bank app is safe
//   playedOn  the last day the slip animation played
//   seenPlan  whether My plan has been opened
//   undo    { label, date, data }, the way everything was one change ago
import { checkState, dayByDay } from './money.js';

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

// Turns saved or imported text back into data. Throws if any of it isn't right,
// so a damaged file can never give wrong money advice.
export function read(text) {
  const data = JSON.parse(text);
  if (data?.version !== VERSION) throw new Error('This isn’t a Payday file.');
  checkState(data.state);
  if (data.period) dayByDay(data.period);
  if (data.period && !dayByDay(data.period).every((day) => Number.isSafeInteger(day.balance))) throw new Error('The amounts are damaged.');
  return { version: VERSION, state: data.state, period: data.period ?? null, flow: data.flow ?? null, playedOn: data.playedOn ?? null, seenPlan: Boolean(data.seenPlan), undo: data.undo ?? null };
}

// The file someone keeps. It leaves out undo and unfinished paydays.
export const exportText = ({ state, period }) => JSON.stringify({ version: VERSION, state, period }, null, 2);
