// One payday, step by step, and every word it says. No screen code here, so it
// can be tested on its own. The math comes from money.js; this file only asks.
//
// Steps: enter -> ask (once per move) -> finished
//        enter -> finished (nothing left to move)
//        enter -> short -> finished (not enough for bills)
import {
  planPayday, changeAmount, mostYouCanMove, finishPayday, carryOver, startPeriod, plannedFood, targetFor, defaultPriorities, formatMoney, parseMoney,
} from './money.js';
import { longDate, monthDay, shortDate, list, sentences } from './words.js';

const sum = (items) => items.reduce((total, item) => total + item.amount, 0);
// Big goals are estimates, so cents would only make them look exact.
const roughly = (cents) => formatMoney(Math.round(cents / 100) * 100);

// The names we chose read as ordinary words mid-sentence. Names a person typed
// stay exactly as they typed them.
const ourNames = new Set(defaultPriorities().map((priority) => priority.name));
const midSentence = (name) => (ourNames.has(name) ? name.toLowerCase() : name);

const dueNote = (bill) => (bill.rest ? 'from last time' : bill.guess ? `your guess, by ${shortDate(bill.due)}` : `due ${shortDate(bill.due)}`);

const MOST_PIECES = 4;

// `today` is { date, nextPayday }. `saved` is an earlier snapshot() to go on from.
export function createFlow(state, today, saved) {
  // Each step is a new snapshot, so undo is just the snapshot before it.
  let { now, history } = saved ?? {
    now: { step: 'enter', paycheck: null, plan: null, offer: null, moves: null, done: [], kept: 0, fromSavings: 0 },
    history: [],
  };
  const go = (changes) => { now = { ...now, ...changes }; };
  const remember = () => history.push(now);

  const current = () => now.moves?.moves[0] ?? null;
  const target = (move) => targetFor(state, state.priorities.find((p) => p.kind === move.kind));
  const place = (move) => {
    if (move.kind === 'debt') return move.debtName;
    if (move.kind === 'expenses') return 'savings';
    return midSentence(move.name);
  };

  // The person's data after some moves, without saving it.
  const after = (moves) => finishPayday(state, { ...now.plan, moves }, 'done');
  const balance = (data, move) => data.debts.find((debt) => debt.id === move.debtId).balance;

  // ---------- What people do ----------

  function enterPaycheck(text) {
    const paycheck = parseMoney(text);
    if (paycheck === null) return 'Enter a dollar amount, like 1,250.';
    const plan = planPayday(state, { ...today, paycheck });
    const step = plan.shortfall ? 'short' : plan.moves.length ? 'ask' : 'finished';
    history = [];
    now = { step, paycheck, plan, offer: plan, moves: plan, done: [], kept: step === 'finished' ? plan.left : 0, fromSavings: 0 };
    return null;
  }

  function enterAmount(text) {
    const amount = parseMoney(text);
    const most = mostYouCanMove(now.offer);
    if (amount === null) return 'Enter a dollar amount, like 150.';
    if (amount === 0) return 'Enter more than $0, or tap Cancel and then Skip.';
    if (amount > most) return `The most you can move here is ${formatMoney(most)}.`;
    go({ step: 'ask', moves: changeAmount(now.offer, amount) });
    return null;
  }

  // Offers the next move, or ends the payday when there isn't one.
  function next(done, kept, moves) {
    remember();
    if (!moves.length) return go({ step: 'finished', done, kept, moves: null });
    const offer = { ...now.plan, moves, left: sum(moves), unassigned: 0 };
    go({ step: 'ask', done, kept, offer, moves: offer });
  }

  const moved = () => next([...now.done, current()], now.kept + now.moves.unassigned, now.moves.moves.slice(1));

  // Skips only the move on screen, as first offered. Its money stays in checking.
  function skip() {
    const [first, ...others] = now.offer.moves;
    next(now.done, now.kept + first.amount + now.offer.unassigned, others);
  }

  // When the check is short: savings covers what it can, or stays put.
  const endShort = (fromSavings) => { remember(); go({ step: 'finished', fromSavings, moves: null }); };
  const useSavings = () => endShort(now.plan.shortfall.fromSavings);
  const keepSavings = () => endShort(0);

  // ---------- What the slip shows ----------

  // The first later pay period that runs out of money, and what's due in it.
  function laterBills() {
    let running = 0;
    const period = now.plan.laterPeriods.find((p) => (running += p.leftOver) < 0);
    if (!period) return null;
    const { bills } = period;
    const one = bills.length === 1;
    return {
      name: one ? bills[0].name : 'Later bills',
      check: period.start,
      total: sum(bills),
      are: bills.length
        ? `${list(bills.map((b) => `${b.name} (${b.guess ? 'about ' : ''}${formatMoney(b.amount)}, ${b.guess ? 'by' : 'due'} ${monthDay(b.due)})`))} ${one && !bills[0].guess ? 'is' : 'are'} coming up.`
        : 'Food and gas for a later payday is coming up.',
    };
  }

  // Where this check's food and gas amount comes from.
  function foodMath() {
    const until = monthDay(now.plan.nextPayday);
    if (now.plan.foodAndGas !== plannedFood(state, now.plan)) return `What you chose for this payday, until ${until}.`;
    if (state.foodPer === 'week' || state.foodPer === 'month') return `${formatMoney(state.foodAndGas)} a ${state.foodPer}, worked out for the days until ${until}.`;
    return 'What you set aside for food and gas each payday.';
  }

  function pieces() {
    const { plan } = now;
    const later = laterBills();
    const rows = [];
    if (plan.heldBefore) rows.push({ key: 'before', name: 'Held from last payday', sign: '+', amount: plan.heldBefore, math: 'Money an earlier check kept in checking for bills due now.' });
    if (plan.foodAndGas) rows.push({ key: 'food', name: 'Food and gas', amount: plan.foodAndGas, math: foodMath() });

    const extra = [];
    if (plan.hold) {
      extra.push({
        key: 'hold', name: later.name, note: later.total ? `held toward ${formatMoney(later.total)}` : 'held', amount: plan.hold,
        math: `${later.are} Your ${monthDay(later.check)} check won’t cover all of it, so this waits in checking.`,
      });
    }
    now.done.forEach((move, i) => extra.push({ key: `moved-${i}`, name: move.kind === 'expenses' ? 'Savings' : move.debtName ?? move.name, note: 'moved', amount: move.amount, math: 'You marked this as moved.' }));

    const bills = plan.bills.map((bill, i) => ({
      key: `bill-${i}`, name: bill.name, note: dueNote(bill), amount: bill.amount,
      math: bill.rest ? 'An earlier check didn’t reach this, so it comes first. If you’ve paid it, take it off in My plan.'
        : bill.guess ? `Your guess is ${formatMoney(bill.monthly)} a month. This is the part until ${monthDay(bill.due)}, plus 10% in case more comes due early.`
        : bill.due === plan.nextPayday
        ? `Due ${longDate(bill.due)}, the same day as your next payday. This check covers it.`
        : `Due ${longDate(bill.due)}, before your next payday.`,
    }));
    // A long list would push the answer off the screen, so it folds into one piece.
    if (bills.length > 1 && rows.length + bills.length + extra.length > MOST_PIECES) {
      rows.push({ key: 'bills', name: `${bills.length} bills`, note: `due by ${shortDate(plan.nextPayday)}`, amount: plan.billsTotal, lines: bills });
    } else rows.push(...bills);
    rows.push(...extra);

    const kept = now.kept + (now.step === 'ask' ? now.moves.unassigned : 0);
    if (kept) rows.push({ key: 'kept', name: 'Stays in checking', amount: kept, math: 'You didn’t move this part.' });
    return rows.map((row) => ({ ...row, share: plan.available ? Math.min(1, row.amount / plan.available) : 0 }));
  }

  // What the slip animation needs, in cents. The bills and what's left add up to
  // the total. There's nothing to play once a move is made, or if money runs short.
  function slip() {
    if (history.length || now.plan.shortfall) return null;
    const bills = pieces().filter((piece) => !piece.sign && piece.key !== 'kept')
      .map(({ name, note, amount }) => ({ name, note, amount }));
    return { bills, total: now.plan.available, left: now.plan.left, to: current()?.amount ?? null };
  }

  // ---------- What the answer says ----------

  function why() {
    const move = current();
    const data = after([...now.done, move]);
    const goal = target(move);
    if (move.kind === 'starter') {
      if (data.savings > goal) return `This brings it to ${formatMoney(data.savings)}, past your ${formatMoney(goal)} goal.`;
      if (data.savings === goal) return `This reaches your ${formatMoney(goal)} goal.`;
      return `It’s your cushion for surprise bills. This brings it to ${formatMoney(data.savings)} of ${formatMoney(goal)}.`;
    }
    if (move.kind === 'debt') {
      const debt = state.debts.find((d) => d.id === move.debtId);
      const highest = Math.max(...state.debts.filter((d) => d.balance > 0).map((d) => d.rate));
      const left = balance(data, move);
      return sentences(
        debt.guess ? `Cards like this usually have high interest, so paying it down saves you money.` : `Its ${debt.rate}% interest is your ${debt.rate === highest ? 'highest' : 'next highest'} rate.`,
        left ? `This leaves ${formatMoney(left)} to pay.` : 'This pays it off.',
      );
    }
    if (move.kind === 'expenses') return `This brings savings to ${formatMoney(data.savings)}. Your goal for ${midSentence(move.name)} is about ${roughly(goal)}.`;
    return 'Everything before it on your list is done.';
  }

  // How full the goal is before and after this move, from 0 to 1.
  function fill() {
    const move = current();
    const data = after([...now.done, move]);
    if (move.kind === 'debt') {
      const start = state.debts.find((d) => d.id === move.debtId).startBalance;
      const left = balance(data, move);
      return start ? { was: Math.max(0, 1 - (left + move.amount) / start), now: Math.max(0, 1 - left / start) } : null;
    }
    const goal = move.kind === 'investing' ? null : target(move);
    return goal ? { was: Math.min(1, (data.savings - move.amount) / goal), now: Math.min(1, data.savings / goal) } : null;
  }

  function rest() {
    const next = now.moves.moves.slice(1);
    return sentences(
      next.length && `Also move ${list(next.map((move) => `${formatMoney(move.amount)} to ${place(move)}`))}.`,
      now.plan.bills.some((bill) => bill.guess) && 'Your other bills are a guess, so this is an estimate.',
    );
  }

  function leftMath() {
    const { plan } = now;
    const amount = current().amount;
    const part = amount < now.moves.left ? `${formatMoney(amount)} of that goes here.` : '';
    if (history.length) return sentences(`${formatMoney(plan.left)} was left after bills, and ${formatMoney(now.moves.left)} of it isn’t decided yet.`, part);
    const minus = [
      plan.foodAndGas && `${formatMoney(plan.foodAndGas)} for food and gas`,
      plan.billsTotal && `${formatMoney(plan.billsTotal)} for bills`,
      plan.hold && `${formatMoney(plan.hold)} held for later`,
    ].filter(Boolean);
    return sentences(minus.length ? `${formatMoney(plan.available)} minus ${list(minus)} leaves ${formatMoney(plan.left)}.` : 'Nothing else needs this check.', part);
  }

  // One line per move, in order, using the balances at that point.
  function resultLines() {
    // Starter savings and 3 months of expenses are one pot, so it gets one line.
    const onePot = now.done.some((move) => move.kind === 'expenses');
    return now.done.map((move, i) => {
      if (onePot && move.kind === 'starter') return null;
      const data = after(now.done.slice(0, i + 1));
      const goal = target(move);
      if (move.kind === 'starter') {
        return data.savings >= goal
          ? { title: `${move.name} is full at ${formatMoney(data.savings)}` }
          : { title: `${move.name} is at ${formatMoney(data.savings)}`, more: `${formatMoney(goal - data.savings)} more reaches your ${formatMoney(goal)} goal.` };
      }
      if (move.kind === 'debt') {
        const left = balance(data, move);
        return { title: left ? `${move.debtName} is down to ${formatMoney(left)}` : `${move.debtName} is paid off` };
      }
      if (move.kind === 'expenses') return { title: `Savings is at ${formatMoney(data.savings)}`, more: `Your goal is about ${roughly(goal)}.` };
      return { title: `${formatMoney(move.amount)} moved to ${place(move)}` };
    }).filter(Boolean);
  }

  function finished() {
    const { plan, done, kept } = now;
    const next = `Your next payday is ${longDate(plan.nextPayday)}.`;
    const stays = kept ? `${formatMoney(kept)} stays in checking.` : '';
    if (plan.shortfall) return shortEnding(next);
    if (!done.length) {
      if (plan.moves.length) return { title: 'Nothing moved this time', text: sentences(`The ${stays}`, next) };
      return nothingToMove();
    }
    const lines = resultLines();
    if (done.length === 1) return { title: lines[0].title, text: sentences(lines[0].more, stays, next) };
    return { title: `You moved ${formatMoney(sum(done))}`, text: sentences(...lines.map((line) => line.title + '.'), stays, next) };
  }

  function nothingToMove() {
    const { plan } = now;
    if (plan.left) return { title: 'Your list is done', text: `Every goal on it is full, so the ${formatMoney(plan.left)} left over stays in checking.` };
    const title = `You’re set until ${monthDay(plan.nextPayday)}`;
    const later = laterBills();
    if (plan.laterGap) {
      const helpers = [plan.hold && `the ${formatMoney(plan.hold)} held here`, `your usual ${formatMoney(state.usualPaycheck)} check`].filter(Boolean);
      return { title, text: `After that, ${later.are} Even with ${list(helpers)}, you’d be ${formatMoney(plan.laterGap)} short.` };
    }
    return { title, text: 'Everything due by then is covered. Nothing is left to move, and that’s a fine payday.' };
  }

  function short() {
    const { gap, fromSavings, stillShort, bills, foodShort } = now.plan.shortfall;
    const missing = bills.filter((bill) => bill.short);
    const says = [foodShort && 'some of your food and gas', ...missing.map((bill) => (bill.rest ? bill.name : bill.guess ? 'some of your other bills' : `${bill.name}, due ${monthDay(bill.due)}`))].filter(Boolean);
    return {
      gap: formatMoney(gap),
      text: `It doesn’t fully cover ${list(says)}.`,
      savings: !fromSavings ? ''
        : stillShort ? `Savings can cover ${formatMoney(fromSavings)} of it. You’d still need ${formatMoney(stillShort)}.`
        : `Savings can cover all of it and still have ${formatMoney(state.savings - fromSavings)}.`,
      ask: fromSavings ? '' : missing.length ? `You could ask to pay ${missing[0].guess ? 'one of them' : missing[0].name} later. Many places say yes if you ask before it’s due.` : '',
      fromSavings: fromSavings ? formatMoney(fromSavings) : '',
      math: `${formatMoney(now.plan.available)} minus ${list([
        now.plan.foodAndGas && `${formatMoney(now.plan.foodAndGas)} for food and gas`,
        now.plan.billsTotal && `${formatMoney(now.plan.billsTotal)} for bills`,
      ].filter(Boolean))} is ${formatMoney(gap)} short.`,
      // Soonest first, so it's clear what this check reaches.
      lines: bills.map((bill) => ({
        name: bill.name, note: dueNote(bill),
        amount: !bill.short ? 'Covered' : `${formatMoney(bill.short)} short`,
      })),
    };
  }

  function shortEnding(next) {
    const { gap, stillShort, bills } = now.plan.shortfall;
    const until = monthDay(now.plan.nextPayday);
    if (now.fromSavings === gap) return { title: `You’re covered until ${until}`, text: `Savings is at ${formatMoney(state.savings - gap)}. ${next}` };
    const left = now.fromSavings ? stillShort : gap;
    const first = bills.find((bill) => bill.short);
    return {
      title: `${formatMoney(left)} still to find`,
      text: sentences(first ? `${first.guess ? 'Your biggest bill' : first.name} is the first one to ask about. Asking before it’s due usually helps. What’s unpaid comes first next payday.` : 'Bills come after food and gas, so nothing else is due.', next),
    };
  }

  // Everything a screen needs to draw the current step.
  function view() {
    const { step, plan, paycheck } = now;
    const usual = state.usualPaycheck;
    if (step === 'enter') {
      return { step, paycheck, usual, today: today.date, until: today.nextPayday, food: today.food ?? plannedFood(state, today) };
    }
    const move = current();
    return {
      step,
      paycheck: { amount: formatMoney(paycheck), date: longDate(plan.date) },
      canChangePaycheck: step !== 'edit' && !history.length,
      canUndo: history.length > 0,
      held: plan.heldBefore ? formatMoney(plan.heldBefore) : '',
      slip: slip(),
      pieces: pieces().map((piece) => ({ ...piece, amount: (piece.sign ?? '') + formatMoney(piece.amount), lines: piece.lines?.map((l) => ({ ...l, amount: formatMoney(l.amount) })) })),
      ...(step === 'ask' || step === 'edit'
        ? { move: { amount: formatMoney(move.amount), cents: move.amount, place: place(move), why: why(), more: now.moves.moves.length > 1, fill: fill(), rest: rest(), math: leftMath(), most: formatMoney(mostYouCanMove(now.offer)) } }
        : step === 'short' ? { short: short() } : { message: finished() }),
    };
  }

  return {
    view,
    enterPaycheck,
    enterAmount,
    moved,
    skip,
    change: () => go({ step: 'edit' }),
    cancel: () => go({ step: 'ask' }),
    changePaycheck: () => { history = []; go({ step: 'enter' }); },
    undo: () => { now = history.pop(); },
    useSavings,
    keepSavings,
    setNextPayday: (date) => { today = { ...today, nextPayday: date }; },
    // Food and gas for this payday only. The usual amount goes back to following the plan.
    setFood: (cents) => { today = { ...today, food: cents === plannedFood(state, today) ? undefined : cents ?? undefined }; },
    usualFood: () => plannedFood(state, today),
    snapshot: () => ({ now, history, today }),
    // The person's data once the payday is finished, and the pay period it starts.
    result: () => carryOver(
      finishPayday(state, { ...now.plan, moves: now.done, shortfall: now.fromSavings ? now.plan.shortfall : null }, 'done'),
      now.plan, now.fromSavings,
    ),
    period: (previous) => startPeriod(previous, now.plan, {
      moved: sum(now.done) + (now.moves ? sum(now.moves.moves) : 0),
      fromSavings: now.fromSavings,
    }),
  };
}
