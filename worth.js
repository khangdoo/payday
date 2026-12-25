// Net worth: what someone has, minus what they owe, and how that changes.
//
// Savings, investing and debts are already in the plan (see money.js), so they're
// read from there. `worth` only holds the rest:
//   things  [{ id, name, amount, on }]  a car or an account, and the day it was entered
//   past    [{ date, total }]           the total on each day it changed, oldest first
//   known   ['savings', 'invested']     the ones someone has entered by hand
import { addDays } from './money.js';

const LONGEST = 500;
export const NOTHING = { things: [], past: [], known: [] };

const sum = (list, key) => list.reduce((total, each) => total + each[key], 0);

export function worthOf({ state, worth }) {
  const things = (worth ?? NOTHING).things;
  const have = state.savings + state.invested + sum(things, 'amount');
  const owe = sum(state.debts, 'balance');
  return { have, owe, total: have - owe };
}

// Everything that can be added or removed, by id, as an amount up or down.
const pieces = ({ state, worth }) => new Map([
  ...(worth ?? NOTHING).things.map((thing) => [`thing:${thing.id}`, thing.amount]),
  ...state.debts.map((debt) => [`debt:${debt.id}`, -debt.balance]),
]);

// Writes down the total after a change. Listing something isn't the same as gaining
// it: a car they already had, or savings from before the app, moves the past too, so
// the change since then is only what really changed.
export function track(before, after, today) {
  const worth = after.worth ?? NOTHING;
  if (!before?.state) return worth;
  let shift = 0;
  const [was, is] = [pieces(before), pieces(after)];
  for (const [id, amount] of is) if (!was.has(id)) shift += amount;
  for (const [id, amount] of was) if (!is.has(id)) shift -= amount;
  for (const key of worth.known) if (!(before.worth ?? NOTHING).known.includes(key)) shift += after.state[key] - before.state[key];

  const start = worth.past.length ? worth.past : [{ date: today, total: worthOf(before).total }];
  const past = start.map((each) => ({ ...each, total: each.total + shift }));
  const { total } = worthOf(after);
  const last = past.at(-1);
  if (last.total !== total) {
    // One line a day, but the very first one stays, to measure from.
    if (last.date >= today && past.length > 1) last.total = total;
    else past.push({ date: today, total });
  }
  return { ...worth, past: past.slice(-LONGEST) };
}

// How much it moved over the last year, or since the first day there is.
export function changeOf(data, today) {
  const past = data.worth?.past ?? [];
  const { total } = worthOf(data);
  const from = addDays(today, -365);
  const inside = past.filter((each) => each.date >= from);
  // What it was a year ago is the last total from before then.
  const older = past.filter((each) => each.date < from).at(-1);
  const points = [...(older ? [{ ...older, date: from }] : []), ...inside];
  if (!points.length) return null;
  return { since: points[0].date, amount: total - points[0].total, points: [...points, { date: today, total }] };
}
