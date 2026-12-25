// Next Dollar's money math. No screens, no storage, no clock: you pass in the facts,
// you get back an answer and the numbers behind it.
//
// Three rules hold everywhere in this file:
//   - Money is a whole number of cents. $12.50 is 1250.
//   - Dates are text like '2027-01-31'.
//   - Nothing you pass in is ever changed. You get a new copy back, so undo is
//     just going back to the old copy.
//
// The person's data ("state") looks like this:
//   {
//     usualPaycheck,                    cents, per payday
//     foodAndGas, foodPer?,             cents, per 'week', 'month' or (if left out) 'payday'
//     schedule,                         { everyDays: 14 } or { monthDays: [15, 31] }
//     nextPayday,                       date, or null before the first payday
//     billsCoveredThrough,              date, or null before the first payday
//     held,                             cents kept in checking for later bills
//     savings, invested,                cents
//     bills,                            [{ id, name, amount, dueDay }] monthly, 
//                                       [{ id, name, amount, date }] one-time
//                                       [{ id, name, amount, guess: true }] one monthly guess
//     debts,                            [{ id, name, balance, rate, startBalance? }]
//     highInterestRate,                 percent; debts at or above it get extra money
//     priorities,                       [{ kind, name, target? }] in order
//   }

const LOOK_AHEAD_DAYS = 31;
const MAX_CENTS = 99_999_999_999;

// ---------- Starting point ----------

export function defaultPriorities() {
  return [
    { kind: 'starter', name: 'Starter savings', target: 50_000 },
    { kind: 'debt', name: 'High-interest debt' },
    { kind: 'expenses', name: '3 months of expenses' },
    { kind: 'investing', name: 'Investing' },
  ];
}

export function newState(facts) {
  return {
    foodAndGas: 0,
    nextPayday: null,
    billsCoveredThrough: null,
    held: 0,
    savings: 0,
    invested: 0,
    bills: [],
    debts: [],
    highInterestRate: 10,
    priorities: defaultPriorities(),
    ...facts,
  };
}

// ---------- Typing and showing money ----------

// Turns what someone typed into cents. Returns null if it isn't a clear amount.
// Works on the text itself because decimal math on dollars can lose a cent.
export function parseMoney(text) {
  const match = /^\$?(\d{1,3}(?:,\d{3})+|\d*)(?:\.(\d{0,2}))?$/.exec(String(text).trim());
  if (!match || !/\d/.test(match[0])) return null;
  const dollars = match[1].replaceAll(',', '') || '0';
  const cents = Number(dollars) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  return cents <= MAX_CENTS ? cents : null;
}

export function formatMoney(cents) {
  checkCents(cents, 'amount', { allowNegative: true });
  const size = Math.abs(cents);
  const dollars = String(Math.floor(size / 100)).replace(/\B(?=(\d{3})+$)/g, ',');
  const rest = size % 100 ? '.' + String(size % 100).padStart(2, '0') : '';
  return (cents < 0 ? '-' : '') + '$' + dollars + rest;
}

// ---------- Dates ----------

const DAY_MS = 86_400_000;

function toDayNumber(date) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const ms = match ? Date.UTC(+match[1], +match[2] - 1, +match[3]) : NaN;
  if (Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== date) {
    throw new RangeError(`Not a real date: ${date}`);
  }
  return ms / DAY_MS;
}

export function addDays(date, days) {
  return new Date((toDayNumber(date) + days) * DAY_MS).toISOString().slice(0, 10);
}

export function daysBetween(from, to) {
  return toDayNumber(to) - toDayNumber(from);
}

// The date for "the 31st" in a given month. Short months use their last day.
// monthIndex counts months from year 0, so adding 1 always means next month.
function dayInMonth(monthIndex, day) {
  const year = Math.floor(monthIndex / 12);
  const month = monthIndex % 12;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(day, lastDay))).toISOString().slice(0, 10);
}

function monthIndexOf(date) {
  return Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1;
}

export function paydayAfter(date, schedule) {
  if (schedule.everyDays) return addDays(date, schedule.everyDays);
  const days = [...schedule.monthDays].sort((a, b) => a - b);
  for (let month = monthIndexOf(date); ; month++) {
    const found = days.map((day) => dayInMonth(month, day)).find((d) => d > date);
    if (found) return found;
  }
}

// The first payday after today, following the schedule from the last one we knew.
export function comingPayday(state, today) {
  if (!state.nextPayday) return paydayAfter(today, state.schedule);
  let next = state.nextPayday;
  while (next <= today) next = paydayAfter(next, state.schedule);
  return next;
}

function paydaysPerYear(schedule) {
  return schedule.everyDays ? 365 / schedule.everyDays : schedule.monthDays.length * 12;
}

// ---------- Bills ----------

// One monthly number for the bills nobody listed.
export const guessBill = (amount) => ({ id: 'other', name: 'Other bills', amount, guess: true });

// Nobody knows which part of a guess is due when, so each check sets aside its
// share of the month and 10% more, rounded up to a whole dollar.
function guessShare(amount, after, through) {
  const share = monthsBetween(addDays(after, 1), addDays(through, 1));
  return Math.ceil((amount * share * 1.1) / 100 - 1e-6) * 100;
}

// Every bill due after `after`, up to and including `through`, soonest first.
export function billsDue(bills, after, through) {
  const due = [];
  for (const bill of bills) {
    if (bill.date) {
      if (bill.date > after && bill.date <= through) due.push({ ...bill, due: bill.date });
      continue;
    }
    if (bill.guess) {
      if (through > after) due.push({ ...bill, monthly: bill.amount, amount: guessShare(bill.amount, after, through), due: through });
      continue;
    }
    for (let month = monthIndexOf(after); month <= monthIndexOf(through); month++) {
      const date = dayInMonth(month, bill.dueDay);
      if (date > after && date <= through) due.push({ ...bill, due: date });
    }
  }
  // Sorting keeps the original order for bills due the same day.
  return due.sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0));
}

const total = (items) => items.reduce((sum, item) => sum + item.amount, 0);

// ---------- Food and gas ----------

// How many months a stretch of days is, using each month's real length.
function monthsBetween(from, to) {
  let share = 0;
  for (let i = 0; i < daysBetween(from, to); i++) share += 1 / Number(dayInMonth(monthIndexOf(addDays(from, i)), 31).slice(8));
  return share;
}

// What food and gas costs from one date to another. By the week or month it
// follows the real number of days, so a check that lasts longer sets aside more.
// Part weeks and months round up to a whole dollar, so it's never a little short.
export function foodFor({ foodAndGas, foodPer = 'payday' }, from, to) {
  const days = daysBetween(from, to);
  if (foodPer === 'payday') return days > 0 ? foodAndGas : 0;
  if (days <= 0) return 0;
  if (foodPer === 'week' && days % 7 === 0) return (foodAndGas * days) / 7;
  const share = foodPer === 'month' ? monthsBetween(from, to) : days / 7;
  // The tiny subtraction keeps decimal dust from adding a dollar to a whole month.
  return Math.ceil((foodAndGas * share) / 100 - 1e-6) * 100;
}

// What this check needs for food. Days an earlier check already covers aren't
// counted twice.
export function plannedFood(state, { date, nextPayday }) {
  const covered = state.billsCoveredThrough;
  if (covered >= nextPayday) return 0;
  const from = state.foodPer && state.foodPer !== 'payday' && covered > date ? covered : date;
  return foodFor(state, from, nextPayday);
}

// The average over a year, for estimates.
export function foodPerPayday({ foodAndGas, foodPer, schedule }) {
  if (foodPer === 'week') return Math.round((foodAndGas * 365) / 7 / paydaysPerYear(schedule));
  if (foodPer === 'month') return Math.round((foodAndGas * 12) / paydaysPerYear(schedule));
  return foodAndGas;
}

// Between paydays: sets what's left for food and gas from today on. More comes out
// of what was left in checking, then savings. Less stays in checking.
// Returns null when there isn't enough.
export function changeFoodLeft(state, period, today, amount) {
  checkCents(amount, 'amount');
  const more = amount - foodLeft(period, today);
  if (more > mostFoodLeft(state, period, today) - foodLeft(period, today)) return null;
  const fromSavings = Math.max(0, more - Math.max(0, period.kept));
  const bills = period.bills.filter((bill) => bill.due >= today);
  const kept = period.kept - more + fromSavings;
  return {
    fromSavings,
    state: { ...state, savings: state.savings - fromSavings },
    period: { ...period, date: today, foodAndGas: amount, bills, kept, opening: total(bills) + amount + period.hold + kept - period.short },
  };
}

export const mostFoodLeft = (state, period, today) => foodLeft(period, today) + Math.max(0, period.kept) + state.savings;

// ---------- Payday ----------

// The main question: what do I do with this paycheck?
// `food` is only passed in when this check's food and gas isn't the usual amount.
export function planPayday(state, { paycheck, date, nextPayday, food }) {
  checkState(state);
  checkCents(paycheck, 'paycheck');
  if (daysBetween(date, nextPayday) <= 0) {
    throw new RangeError('The next payday must be after this one.');
  }

  // Start where the last payday stopped, so no bill is counted twice or missed.
  // The first payday has no "last time", so it includes bills due today.
  const coveredThrough = state.billsCoveredThrough ?? addDays(date, -1);
  const foodAndGas = food ?? plannedFood(state, { date, nextPayday });
  checkCents(foodAndGas, 'food');
  const bills = billsDue(state.bills, coveredThrough, nextPayday);

  const available = paycheck + state.held;
  const afterBills = available - foodAndGas - total(bills);

  const plan = {
    date,
    nextPayday,
    paycheck,
    heldBefore: state.held,
    available,
    foodAndGas,
    bills,
    billsTotal: total(bills),
    afterBills,
    hold: 0,
    laterGap: 0,
    laterPeriods: [],
    left: 0,
    moves: [],
    unassigned: 0,
    shortfall: null,
  };

  if (afterBills < 0) {
    plan.shortfall = describeShortfall(state, plan);
    return plan;
  }

  const later = lookAhead(state, date, nextPayday);
  plan.hold = Math.min(afterBills, later.needed);
  plan.laterGap = later.needed - plan.hold;
  plan.laterPeriods = later.periods;
  plan.left = afterBills - plan.hold;
  plan.moves = allocate(state, plan.left);
  plan.unassigned = plan.left - total(plan.moves);
  return plan;
}

// Plays out the pay periods that start in the next month or so, each one to its
// end, using the usual paycheck. `needed` is the deepest hole along the way: a
// good check can fill a later hole, but it can't fill an earlier one.
function lookAhead(state, date, nextPayday) {
  const lastStart = addDays(date, LOOK_AHEAD_DAYS);
  const periods = [];
  let running = 0;
  let lowest = 0;
  for (let start = nextPayday; start <= lastStart; ) {
    const end = paydayAfter(start, state.schedule);
    // If the next payday was moved earlier, some of these bills are already covered.
    const covered = state.billsCoveredThrough > start ? state.billsCoveredThrough : start;
    const bills = billsDue(state.bills, covered, end);
    const leftOver = state.usualPaycheck - foodFor(state, start, end) - total(bills);
    running += leftOver;
    lowest = Math.min(lowest, running);
    periods.push({ start, end, bills, leftOver });
    start = end;
  }
  return { needed: Math.max(0, -lowest), periods };
}

// Food and gas come first, then bills in the order they're due.
function describeShortfall(state, plan) {
  const gap = -plan.afterBills;
  let money = plan.available;
  const foodCovered = Math.min(money, plan.foodAndGas);
  money -= foodCovered;
  const bills = plan.bills.map((bill) => {
    const covered = Math.min(money, bill.amount);
    money -= covered;
    return { ...bill, covered, short: bill.amount - covered };
  });
  const fromSavings = Math.min(state.savings, gap);
  return {
    gap,
    foodShort: plan.foodAndGas - foodCovered,
    bills,
    fromSavings,
    stillShort: gap - fromSavings,
  };
}

// ---------- Priorities ----------

// Walks down the priorities, filling each one before moving to the next.
function allocate(state, amount) {
  const moves = [];
  let money = amount;
  let savings = state.savings;

  const move = (priority, room, extra) => {
    const part = Math.min(money, room);
    if (part <= 0) return 0;
    money -= part;
    moves.push({ kind: priority.kind, name: priority.name, amount: part, fills: part === room, ...extra });
    return part;
  };

  for (const priority of state.priorities) {
    if (priority.kind === 'debt') {
      for (const debt of highInterestDebts(state)) {
        move(priority, debt.balance, { debtId: debt.id, debtName: debt.name });
      }
    } else if (priority.kind === 'investing') {
      const target = targetFor(state, priority);
      move(priority, target === null ? Infinity : target - state.invested);
    } else {
      // Starter savings and 3 months of expenses are one pot with two targets.
      savings += move(priority, targetFor(state, priority) - savings);
    }
  }
  return moves;
}

// Highest rate first, because it costs the most. Ties go to the smaller debt.
function highInterestDebts(state) {
  return state.debts
    .filter((debt) => debt.rate >= state.highInterestRate && debt.balance > 0)
    .sort((a, b) => b.rate - a.rate || a.balance - b.balance);
}

// A target the person set always wins. Investing has none unless they set one.
export function targetFor(state, priority) {
  if (priority.target !== undefined) return priority.target;
  return priority.kind === 'expenses' ? 3 * monthlyExpenses(state) : null;
}

export function monthlyExpenses(state) {
  const food = state.foodPer === 'month' ? state.foodAndGas
    : state.foodPer === 'week' ? Math.ceil((state.foodAndGas * 365) / 84)
    : Math.ceil((state.foodAndGas * paydaysPerYear(state.schedule)) / 12);
  return food + total(state.bills.filter((bill) => !bill.date));
}

// ---------- Done, change, skip ----------

// The most the first move can be. Paying more than a debt's balance makes no
// sense, so it stops there.
export function mostYouCanMove(plan) {
  const [first] = plan.moves;
  if (!first) return 0;
  return first.debtId && first.fills ? first.amount : plan.left;
}

// "Change the amount" for the instruction on screen (the first move).
// Less than suggested: the rest stays in checking and later moves don't change.
// More than suggested: it comes out of the later moves, last one first.
export function changeAmount(plan, amount) {
  checkCents(amount, 'amount');
  const [first, ...rest] = plan.moves;
  if (!first) throw new RangeError('There is nothing to change.');
  const most = mostYouCanMove(plan);
  if (amount > most) throw new RangeError(`The most you can move is ${formatMoney(most)}.`);

  let over = Math.max(0, amount - first.amount - plan.unassigned);
  const trimmed = rest.reverse().map((move) => {
    const cut = Math.min(over, move.amount);
    over -= cut;
    return cut ? { ...move, amount: move.amount - cut, fills: false } : move;
  });
  const fills = amount === first.amount ? first.fills : first.fills && amount > first.amount;
  const moves = [{ ...first, amount, fills }, ...trimmed.reverse()].filter((m) => m.amount > 0);
  return { ...plan, moves, unassigned: plan.left - total(moves) };
}

// Saves the result of a payday. `choice` is 'done' or 'skip'.
// Skipped money is not counted next time, because it may have been spent.
export function finishPayday(state, plan, choice) {
  if (choice !== 'done' && choice !== 'skip') throw new RangeError(`Unknown choice: ${choice}`);
  const next = {
    ...state,
    held: plan.hold,
    nextPayday: plan.nextPayday,
    billsCoveredThrough:
      state.billsCoveredThrough > plan.nextPayday ? state.billsCoveredThrough : plan.nextPayday,
  };
  if (choice === 'skip') return next;

  if (plan.shortfall) next.savings -= plan.shortfall.fromSavings;
  for (const move of plan.moves) {
    if (move.kind === 'debt') {
      next.debts = next.debts.map((debt) =>
        debt.id === move.debtId ? { ...debt, balance: debt.balance - move.amount } : debt,
      );
    } else if (move.kind === 'investing') {
      next.invested += move.amount;
    } else {
      next.savings += move.amount;
    }
  }
  return next;
}

// What a short check leaves unpaid after any help from savings. Like the check
// itself, that help goes to food first, then to bills in the order they're due.
function stillOwed(plan, fromSavings) {
  let help = fromSavings;
  const after = (short) => { const used = Math.min(help, short); help -= used; return short - used; };
  const { foodShort = 0, bills = [] } = plan.shortfall ?? {};
  return { food: after(foodShort), bills: bills.map((bill) => ({ ...bill, short: after(bill.short) })).filter((bill) => bill.short) };
}

// Bills the check didn't reach stay on the list and come first next payday, so
// the next check never calls that money spare. `rest` marks them.
export function carryOver(state, plan, fromSavings = 0) {
  const date = addDays(state.billsCoveredThrough, 1);
  const owed = stillOwed(plan, fromSavings).bills.map((bill) => ({
    id: `rest-${bill.id}-${bill.due}`, name: bill.rest || bill.short === bill.amount ? bill.name : `Rest of ${bill.name}`, amount: bill.short, date, rest: true,
  }));
  return owed.length ? { ...state, bills: [...state.bills, ...owed] } : state;
}

// ---------- Between paydays ----------

// What this check has to do until the next one:
//   { date, nextPayday, opening, foodAndGas, bills, hold, kept, short }
// `opening` is what's in checking once the moves are made. After food and every
// bill, what remains is hold + kept - short.
// `previous` matters only when a check comes before the last one ran out.
export function startPeriod(previous, plan, { moved = 0, fromSavings = 0 } = {}) {
  const gap = plan.shortfall?.gap ?? 0;
  // Only what this check and savings can really pay. carryOver keeps the rest.
  const owed = stillOwed(plan, fromSavings);
  const unpaid = (bill) => owed.bills.find((b) => b.id === bill.id && b.due === bill.due)?.short ?? 0;
  const period = {
    date: plan.date,
    nextPayday: plan.nextPayday,
    opening: plan.available + fromSavings - moved,
    foodAndGas: plan.foodAndGas - owed.food,
    bills: plan.bills.map((bill) => ({ name: bill.name, amount: bill.amount - unpaid(bill), due: bill.due, ...(bill.guess && { guess: true }) })).filter((bill) => bill.amount),
    hold: plan.hold,
    kept: gap ? 0 : plan.left - moved,
    short: 0,
  };
  if (!previous || previous.nextPayday <= plan.date) return period;

  const waiting = previous.bills.filter((bill) => bill.due >= plan.date);
  const food = foodLeft(previous, plan.date);
  return {
    ...period,
    opening: total(waiting) + food + previous.hold + previous.kept - previous.short + plan.paycheck + fromSavings - moved,
    foodAndGas: food + plan.foodAndGas,
    bills: [...waiting, ...period.bills].sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0)),
    kept: previous.kept + period.kept,
    short: previous.short + period.short,
  };
}

// Food and gas left at the start of a day, if it's spent evenly. Always whole cents.
export function foodLeft(period, date) {
  const days = daysBetween(period.date, period.nextPayday);
  const gone = Math.min(days, Math.max(0, daysBetween(period.date, date)));
  return period.foodAndGas - Math.round((period.foodAndGas * gone) / days);
}

// What should be in checking each day once that day's bills are paid and before
// that day's food is bought, so it always matches foodLeft. The last day is the next
// payday, before that check arrives.
export function dayByDay(period) {
  const count = daysBetween(period.date, period.nextPayday);
  let billsSoFar = 0;
  return Array.from({ length: count + 1 }, (_, i) => {
    const date = addDays(period.date, i);
    const bills = period.bills.filter((bill) => bill.due === date || (i === 0 && bill.due < date));
    billsSoFar += total(bills);
    const food = period.foodAndGas - foodLeft(period, date);
    return { date, bills, balance: period.opening - food - billsSoFar };
  });
}

// ---------- Surprise bill ----------

// Uses money left from this payday first, then savings, then shows the gap.
export function coverSurprise(state, amount, leftFromPayday = 0) {
  checkState(state);
  checkCents(amount, 'amount');
  checkCents(leftFromPayday, 'leftFromPayday');
  const fromPayday = Math.min(amount, leftFromPayday);
  const fromSavings = Math.min(amount - fromPayday, state.savings);
  return {
    amount,
    fromPayday,
    fromSavings,
    gap: amount - fromPayday - fromSavings,
    savingsAfter: state.savings - fromSavings,
    // null means there's usually nothing left over to refill it with.
    paydaysToRefill: paydaysToReach(fromSavings, averageLeft(state)),
  };
}

// ---------- Progress ----------

// Average money left per payday over a year, not based on any one check.
// One-time bills count if they're due within a year after `from`.
export function averageLeft(state, from = state.billsCoveredThrough) {
  const monthly = total(state.bills.filter((bill) => !bill.date));
  const oneTime = from
    ? total(state.bills.filter((b) => b.date > from && b.date <= addDays(from, 365)))
    : 0;
  const billsPerPayday = Math.ceil((monthly * 12 + oneTime) / paydaysPerYear(state.schedule));
  return state.usualPaycheck - foodPerPayday(state) - billsPerPayday;
}

function paydaysToReach(amount, perPayday) {
  if (amount <= 0) return 0;
  return perPayday > 0 ? Math.ceil(amount / perPayday) : null;
}

// Where the current priority stands, with an estimated finish date.
// Every goal in order: done, the one being filled, or still ahead.
export function path(state) {
  const now = progress(state);
  return state.priorities.map((priority) => {
    const { saved, target } = standing(state, priority);
    return { kind: priority.kind, name: priority.name, now: priority.kind === now?.kind, done: target !== null && saved >= target };
  });
}

export function progress(state) {
  checkState(state);
  const average = averageLeft(state);
  for (const priority of state.priorities) {
    const { saved, target } = standing(state, priority);
    if (target !== null && saved >= target) continue;

    const base = { kind: priority.kind, name: priority.name, saved, target, averageLeft: average };
    if (target === null) {
      return { ...base, remaining: null, percent: null, paydays: null, finishDate: null };
    }
    const remaining = target - saved;
    const paydays = paydaysToReach(remaining, average);
    return {
      ...base,
      remaining,
      // Rounded down, so it never says 100% before it's true.
      percent: Math.floor((saved / target) * 100),
      paydays,
      finishDate: finishDate(state, paydays),
    };
  }
  return null; // Every priority is finished.
}

// What one payday changed: what was added, what got finished, and where the
// current goal stood before. `moves` are the ones the person says they did.
export function gainFrom(before, after, moves, used = 0) {
  const sum = (kind) => total(moves.filter(kind));
  const now = progress(after);
  const goal = now && before.priorities.find((priority) => priority.kind === now.kind);
  return {
    used,
    saved: sum((move) => move.kind !== 'debt' && move.kind !== 'investing'),
    invested: sum((move) => move.kind === 'investing'),
    debts: moves.filter((move) => move.kind === 'debt').map((move) => {
      const debt = after.debts.find((d) => d.id === move.debtId);
      return { name: debt.name, amount: move.amount, gone: debt.balance === 0 };
    }),
    reached: before.priorities.filter((priority) => {
      if (priority.kind === 'debt') return false;
      const [was, is] = [standing(before, priority), standing(after, priority)];
      return is.target !== null && was.saved < is.target && is.saved >= is.target;
    }).map((priority) => priority.name),
    was: goal ? standing(before, goal).saved : 0,
    now: now ? now.saved : 0,
  };
}

// How many whole weeks of bills, food and gas savings could pay for.
export function weeksCovered(state) {
  const monthly = monthlyExpenses(state);
  return monthly > 0 ? Math.floor((state.savings * 365) / (monthly * 12 * 7)) : 0;
}

function standing(state, priority) {
  if (priority.kind === 'investing') {
    return { saved: state.invested, target: targetFor(state, priority) };
  }
  if (priority.kind !== 'debt') {
    return { saved: state.savings, target: targetFor(state, priority) };
  }
  // For debt, "saved" is how much has been paid off since the starting balance.
  const debts = state.debts.filter((debt) => debt.rate >= state.highInterestRate);
  const start = debts.reduce((sum, d) => sum + Math.max(d.startBalance ?? d.balance, d.balance), 0);
  const owed = debts.reduce((sum, d) => sum + d.balance, 0);
  return { saved: start - owed, target: start };
}

// null when there's no estimate: nothing left over, or more than 50 years away.
function finishDate(state, paydays) {
  if (paydays === null || !state.nextPayday) return null;
  if (paydays / paydaysPerYear(state.schedule) > 50) return null;
  let date = state.nextPayday;
  for (let i = 1; i < paydays; i++) date = paydayAfter(date, state.schedule);
  return date;
}

// ---------- Checking what comes in ----------

function checkCents(value, name, { allowNegative = false } = {}) {
  if (!Number.isSafeInteger(value) || (!allowNegative && value < 0)) {
    throw new RangeError(`${name} must be whole cents${allowNegative ? '' : ', 0 or more'}.`);
  }
}

export function checkState(state) {
  if (!Array.isArray(state?.bills) || !Array.isArray(state.debts) || !Array.isArray(state.priorities)) throw new RangeError('Something is missing.');
  for (const date of [state.nextPayday, state.billsCoveredThrough]) if (date !== null) toDayNumber(date);
  for (const key of ['usualPaycheck', 'foodAndGas', 'held', 'savings', 'invested']) {
    checkCents(state[key], key);
  }
  if (![undefined, 'payday', 'week', 'month'].includes(state.foodPer)) throw new RangeError('Food and gas is not valid.');
  const { everyDays, monthDays } = state.schedule;
  const isDay = (day) => Number.isInteger(day) && day >= 1 && day <= 31;
  if (!(Number.isInteger(everyDays) && everyDays > 0) && !(monthDays?.length && monthDays.every(isDay))) {
    throw new RangeError('The pay schedule is not valid.');
  }
  for (const bill of state.bills) {
    checkCents(bill.amount, `${bill.name} amount`);
    if (bill.date) toDayNumber(bill.date);
    else if (!bill.guess && !isDay(bill.dueDay)) throw new RangeError(`${bill.name} needs a due day from 1 to 31.`);
  }
  for (const debt of state.debts) {
    checkCents(debt.balance, `${debt.name} balance`);
    if (!Number.isFinite(debt.rate) || debt.rate < 0) throw new RangeError(`${debt.name} needs an interest rate.`);
  }
  if (!Number.isFinite(state.highInterestRate) || state.highInterestRate < 0) throw new RangeError('The interest rate is not valid.');
  const kinds = defaultPriorities().map((p) => p.kind);
  for (const p of state.priorities) {
    if (!kinds.includes(p.kind)) throw new RangeError('A priority is not one this app knows.');
    if (p.target !== undefined) checkCents(p.target, `${p.name} target`);
  }
  if (![...state.bills, ...state.debts, ...state.priorities].every((item) => typeof item.name === 'string')) throw new RangeError('A name is missing.');
}
