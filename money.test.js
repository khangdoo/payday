// Every number here is made up. Never put real pay or bills in this file.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  newState, defaultPriorities, parseMoney, formatMoney, addDays, daysBetween, paydayAfter,
  billsDue, planPayday, changeAmount, finishPayday, coverSurprise, averageLeft, progress,
  monthlyExpenses, comingPayday, startPeriod, carryOver, foodLeft, dayByDay,
  guessBill, gainFrom, weeksCovered, foodFor, plannedFood, foodPerPayday, changeFoodLeft, mostFoodLeft,
} from './money.js';

const $ = (dollars) => Math.round(dollars * 100);
const monthly = (name, dollars, dueDay) => ({ id: name, name, amount: $(dollars), dueDay });
const once = (name, dollars, date) => ({ id: name, name, amount: $(dollars), date });
const debt = (name, dollars, rate) => ({ id: name, name, balance: $(dollars), rate });
const names = (list) => list.map((item) => item.name);
const amounts = (plan) => plan.moves.map((move) => [move.debtName ?? move.kind, move.amount]);

const person = (facts = {}) =>
  newState({ usualPaycheck: $(1400), foodAndGas: $(260), schedule: { everyDays: 14 }, ...facts });
const jan1 = (paycheck = $(1400)) => ({ paycheck, date: '2027-01-01', nextPayday: '2027-01-15' });

describe('a normal payday', () => {
  test('gives one instruction for what is left', () => {
    const plan = planPayday(person({ bills: [monthly('Rent', 750, 5)] }), jan1());
    assert.equal(plan.afterBills, $(390));
    assert.equal(plan.hold, 0);
    assert.deepEqual(amounts(plan), [['starter', $(390)]]);
  });

  test('matches the example in the plan: hold $170, move $220', () => {
    const bills = [monthly('Rent', 750, 5), monthly('Car', 1310, 20)];
    const plan = planPayday(person({ bills }), jan1());
    assert.equal(plan.hold, $(170));
    assert.equal(plan.moves[0].amount, $(220));
  });

  test('keeps odd cents exact', () => {
    const state = person({ foodAndGas: 25_999, bills: [{ ...monthly('Phone', 0, 5), amount: 3_333 }] });
    assert.equal(planPayday(state, jan1(100_001)).left, 70_669);
  });
});

describe('$0 and negative paydays', () => {
  test('exactly nothing left is not a shortfall', () => {
    const plan = planPayday(person({ bills: [monthly('Rent', 1140, 5)] }), jan1());
    assert.equal(plan.left, 0);
    assert.equal(plan.shortfall, null);
    assert.deepEqual(plan.moves, []);
  });

  test('one cent short is a shortfall', () => {
    const plan = planPayday(person({ bills: [monthly('Rent', 1140, 5)] }), jan1($(1400) - 1));
    assert.equal(plan.shortfall.gap, 1);
  });

  test('shows the gap, which bills fall short in due order, and what savings can cover', () => {
    const state = person({
      savings: $(100),
      bills: [monthly('Car', 300, 12), monthly('Rent', 900, 5), monthly('Phone', 60, 14)],
    });
    const { shortfall, moves } = planPayday(state, jan1($(1300)));
    assert.equal(shortfall.gap, $(220));
    assert.deepEqual(shortfall.bills.map((b) => [b.name, b.short]),
      [['Rent', 0], ['Car', $(160)], ['Phone', $(60)]]);
    assert.equal(shortfall.fromSavings, $(100));
    assert.equal(shortfall.stillShort, $(120));
    assert.deepEqual(moves, []);
  });

  test('a $0 paycheck still works, and food is protected first', () => {
    const { shortfall } = planPayday(person({ bills: [monthly('Rent', 900, 5)] }), jan1(0));
    assert.equal(shortfall.gap, $(1160));
    assert.equal(shortfall.foodShort, $(260));
    assert.equal(shortfall.bills[0].short, $(900));
  });

  test('done uses the savings, skip leaves them alone', () => {
    const state = person({ savings: $(100), bills: [monthly('Rent', 1200, 5)] });
    const plan = planPayday(state, jan1());
    assert.equal(finishPayday(state, plan, 'done').savings, $(40));
    assert.equal(finishPayday(state, plan, 'skip').savings, $(100));
  });
});

describe('priorities', () => {
  test('a target reached partway through sends the rest to the next priority', () => {
    const state = person({ savings: $(450), debts: [debt('Card', 900, 24.9)] });
    const plan = planPayday(state, jan1($(480)));
    assert.deepEqual(amounts(plan), [['starter', $(50)], ['Card', $(170)]]);
    assert.equal(plan.moves[0].fills, true);
    assert.equal(plan.moves[1].fills, false);
  });

  test('highest rate first, and debts under the cutoff get nothing extra', () => {
    const state = person({
      savings: $(500),
      debts: [debt('Car loan', 5000, 9.99), debt('Card A', 100, 19), debt('Card B', 200, 29), debt('Edge', 50, 10)],
    });
    assert.deepEqual(amounts(planPayday(state, jan1())).slice(0, 3),
      [['Card B', $(200)], ['Card A', $(100)], ['Edge', $(50)]]);
    assert.ok(planPayday(state, jan1()).moves.every((move) => move.debtName !== 'Car loan'));
  });

  test('savings already set aside count toward 3 months of expenses', () => {
    const state = person({ foodAndGas: 0, savings: $(500), bills: [monthly('Rent', 300, 20)] });
    const plan = planPayday(state, jan1());
    assert.deepEqual(amounts(plan), [['expenses', $(400)], ['investing', $(1000)]]);
  });

  test('order can change', () => {
    const [starter, debts, ...rest] = defaultPriorities();
    const state = person({ priorities: [debts, starter, ...rest], debts: [debt('Card', 40, 25)] });
    assert.deepEqual(names(planPayday(state, jan1()).moves).slice(0, 2), ['High-interest debt', 'Starter savings']);
  });

  test('names and targets can change', () => {
    const state = person({ priorities: [{ kind: 'starter', name: 'Rainy day', target: $(200) }] });
    const plan = planPayday(state, jan1());
    assert.deepEqual([plan.moves[0].name, plan.moves[0].amount], ['Rainy day', $(200)]);
    assert.equal(plan.unassigned, $(940));
  });
});

describe('looking ahead', () => {
  test('a large bill next pay period is held for now, then paid from the held money', () => {
    const state = person({ bills: [once('Insurance', 1500, '2027-01-20')] });
    const plan = planPayday(state, jan1());
    assert.equal(plan.hold, $(360));
    const after = finishPayday(state, plan, 'done');
    const next = planPayday(after, { paycheck: $(1400), date: '2027-01-15', nextPayday: '2027-01-29' });
    assert.equal(next.heldBefore, $(360));
    assert.equal(next.afterBills, 0);
    assert.equal(next.shortfall, null);
  });

  test('says how much is still missing when holding everything is not enough', () => {
    const plan = planPayday(person({ bills: [once('Roof', 5000, '2027-01-20')] }), jan1());
    assert.equal(plan.hold, $(1140));
    assert.equal(plan.laterGap, $(3860) - $(1140));
    assert.equal(plan.left, 0);
  });

  test('a good check cannot fix a hole that comes before it', () => {
    const plan = planPayday(person({ bills: [once('Early', 1240, '2027-01-20')] }), jan1());
    assert.equal(plan.hold, $(100));
  });

  test('an earlier good check does cover a later hole', () => {
    const plan = planPayday(person({ bills: [once('Later', 1240, '2027-02-05')] }), jan1());
    assert.equal(plan.hold, 0);
  });

  test('monthly pay in a 31-day month still sees the next period', () => {
    const state = person({ schedule: { monthDays: [1] }, bills: [once('Big', 1240, '2027-02-20')] });
    const plan = planPayday(state, { paycheck: $(1400), date: '2027-01-01', nextPayday: '2027-02-01' });
    assert.equal(plan.hold, $(100));
  });
});

describe('bills due on payday', () => {
  const state = person({ bills: [monthly('Phone', 50, 15)] });

  test('a bill due on the next payday is covered now, and not again on that day', () => {
    const plan = planPayday(state, jan1());
    assert.deepEqual(names(plan.bills), ['Phone']);
    const next = planPayday(finishPayday(state, plan, 'done'),
      { paycheck: $(1400), date: '2027-01-15', nextPayday: '2027-01-29' });
    assert.deepEqual(next.bills, []);
  });

  test('the very first payday includes a bill due that day', () => {
    const plan = planPayday(state, { paycheck: $(1400), date: '2027-01-15', nextPayday: '2027-01-29' });
    assert.deepEqual(names(plan.bills), ['Phone']);
  });

  test('a late paycheck picks up bills that came due while waiting', () => {
    const covered = { ...person({ bills: [monthly('Phone', 50, 17)] }), billsCoveredThrough: '2027-01-15' };
    const plan = planPayday(covered, { paycheck: $(1400), date: '2027-01-18', nextPayday: '2027-01-29' });
    assert.deepEqual(names(plan.bills), ['Phone']);
  });

  test('an extra check before the next payday does not pay for bills or food twice', () => {
    const after = finishPayday(state, planPayday(state, jan1()), 'skip');
    const plan = planPayday(after, { paycheck: $(100), date: '2027-01-08', nextPayday: '2027-01-15' });
    assert.equal(plan.left, $(100));
  });
});

describe('months with 28 to 31 days', () => {
  const due = (day, after, through) => billsDue([monthly('Bill', 1, day)], after, through).map((b) => b.due);

  test('a bill on the 31st uses the last day of shorter months, then goes back to the 31st', () => {
    assert.deepEqual(due(31, '2027-01-01', '2027-05-31'),
      ['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30', '2027-05-31']);
  });
  test('leap years use February 29', () => assert.deepEqual(due(30, '2028-02-01', '2028-02-29'), ['2028-02-29']));
  test('works across New Year', () => assert.deepEqual(due(2, '2026-12-25', '2027-01-08'), ['2027-01-02']));

  test('paydays on the 15th and 31st follow the same rule', () => {
    const schedule = { monthDays: [31, 15] };
    const dates = ['2027-01-15'];
    while (dates.length < 5) dates.push(paydayAfter(dates.at(-1), schedule));
    assert.deepEqual(dates, ['2027-01-15', '2027-01-31', '2027-02-15', '2027-02-28', '2027-03-15']);
  });

  test('daylight saving changes do not shift dates', () => {
    assert.equal(addDays('2027-03-13', 2), '2027-03-15');
    assert.equal(daysBetween('2027-10-31', '2027-11-08'), 8);
  });
});

describe('change, skip and undo', () => {
  const state = person({ savings: $(450), debts: [debt('Card', 100, 25)] });
  const plan = planPayday(state, jan1($(400))); // $140 left: $50 starter, then $90 card

  test('done saves every move', () => {
    const after = finishPayday(state, plan, 'done');
    assert.equal(after.savings, $(500));
    assert.equal(after.debts[0].balance, $(10));
  });
  test('moving less leaves the difference in checking', () => {
    const changed = changeAmount(plan, $(20));
    assert.deepEqual(amounts(changed), [['starter', $(20)], ['Card', $(90)]]);
    assert.equal(changed.unassigned, $(30));
    assert.equal(changed.moves[0].fills, false);
  });
  test('moving more takes it from the later moves', () => {
    assert.deepEqual(amounts(changeAmount(plan, $(120))), [['starter', $(120)], ['Card', $(20)]]);
    assert.deepEqual(amounts(changeAmount(plan, $(140))), [['starter', $(140)]]);
  });
  test('moving more than what is left is refused', () => {
    assert.throws(() => changeAmount(plan, $(140) + 1), /most you can move is \$140/);
  });
  test('a debt cannot be overpaid', () => {
    const onlyDebt = person({ savings: $(500), debts: [debt('Card', 100, 25)] });
    assert.throws(() => changeAmount(planPayday(onlyDebt, jan1()), $(101)), /\$100/);
  });
  test('skip changes no balances and does not count the money next time', () => {
    const after = finishPayday(state, plan, 'skip');
    assert.equal(after.savings, state.savings);
    assert.deepEqual(after.debts, state.debts);
    assert.equal(after.held, 0);
  });
  test('undo works because the old data is never touched', () => {
    const before = structuredClone(state);
    const planBefore = structuredClone(plan);
    finishPayday(state, changeAmount(plan, $(120)), 'done');
    assert.deepEqual(state, before);
    assert.deepEqual(plan, planBefore);
  });
});

describe('surprise bills', () => {
  const base = { usualPaycheck: $(1400), foodAndGas: $(200), schedule: { monthDays: [1, 15] }, bills: [monthly('Rent', 2200, 3)] };
  // $1,400 - $200 - half of $2,200 = $100 left per payday on average

  test('savings cover it, with paydays to refill', () => {
    const result = coverSurprise(person({ ...base, savings: $(500) }), $(250));
    assert.deepEqual([result.fromSavings, result.gap, result.paydaysToRefill], [$(250), 0, 3]);
  });
  test('bigger than savings shows the gap', () => {
    const result = coverSurprise(person({ ...base, savings: $(500) }), $(800));
    assert.deepEqual([result.fromSavings, result.gap, result.savingsAfter, result.paydaysToRefill], [$(500), $(300), 0, 5]);
  });
  test('this payday\'s leftover money goes first', () => {
    const result = coverSurprise(person({ ...base, savings: $(500) }), $(250), $(300));
    assert.deepEqual([result.fromPayday, result.fromSavings, result.paydaysToRefill], [$(250), 0, 0]);
  });
  test('no refill estimate when nothing is usually left over', () => {
    const result = coverSurprise(person({ ...base, foodAndGas: $(300), savings: $(500) }), $(100));
    assert.equal(result.paydaysToRefill, null);
  });
});

describe('progress', () => {
  const state = person({
    foodAndGas: $(200), schedule: { monthDays: [1, 15] }, bills: [monthly('Rent', 2200, 3)],
    savings: $(180), nextPayday: '2027-01-15', billsCoveredThrough: '2027-01-15',
  });

  test('current priority, how close, and an estimated finish date', () => {
    const now = progress(state);
    assert.deepEqual([now.name, now.remaining, now.percent, now.paydays, now.finishDate],
      ['Starter savings', $(320), 36, 4, '2027-03-01']);
  });
  test('one-time bills lower the yearly average', () => {
    const bills = [...state.bills, once('Tax', 1200, '2027-04-15')];
    assert.equal(averageLeft({ ...state, bills }), $(50));
  });
  test('every-two-weeks pay averages over 26 checks, not 24', () => {
    const every14 = person({ foodAndGas: 0, usualPaycheck: $(1000), bills: [monthly('Rent', 1000, 1)] });
    assert.equal(averageLeft(every14), $(1000) - Math.ceil((1_200_000 * 14) / 365));
  });
  test('no date when nothing is usually left over', () => {
    const now = progress({ ...state, foodAndGas: $(300) });
    assert.deepEqual([now.paydays, now.finishDate], [null, null]);
  });
  test('debt counts what has been paid off, and never rounds up to 100%', () => {
    const now = progress({ ...state, savings: $(500), debts: [{ ...debt('Card', 0.01, 25), startBalance: $(1000) }] });
    assert.equal(now.kind, 'debt');
    assert.equal(now.percent, 99);
  });
  test('investing has no finish line unless one is set', () => {
    const now = progress({ ...state, savings: $(100000) });
    assert.deepEqual([now.kind, now.target, now.finishDate], ['investing', null, null]);
  });
  test('3 months of expenses counts bills and food', () => assert.equal(monthlyExpenses(state), $(2600)));
});

describe('typing and showing money', () => {
  test('reads normal ways of typing money', () => {
    for (const [text, cents] of [['1400', 140000], ['$1,400.50', 140050], [' 19.99 ', 1999], ['0.1', 10], ['.5', 50], ['0', 0], ['12.', 1200]])
      assert.equal(parseMoney(text), cents, text);
  });
  test('refuses anything unclear', () => {
    for (const text of ['', '$', '.', 'abc', '-5', '1.234', '12,34', '1 400', '99999999999999']) assert.equal(parseMoney(text), null, text);
  });
  test('shows money', () => {
    assert.deepEqual([22000, 140005, 0, -5, 123456789].map(formatMoney), ['$220', '$1,400.05', '$0', '-$0.05', '$1,234,567.89']);
  });
});

describe('bad input is refused', () => {
  test('fractions of a cent, negatives, and impossible dates', () => {
    assert.throws(() => planPayday(person(), jan1(10.5)), /whole cents/);
    assert.throws(() => planPayday(person(), jan1(-1)), /whole cents/);
    assert.throws(() => planPayday(person(), { ...jan1(), nextPayday: '2027-01-01' }), /after/);
    assert.throws(() => planPayday(person(), { ...jan1(), nextPayday: '2027-02-30' }), /real date/);
    assert.throws(() => planPayday(person({ bills: [monthly('X', 1, 32)] }), jan1()), /due day/);
  });
});

describe('5,000 made-up lives', () => {
  // Same "random" numbers every run, so a failure can be repeated.
  let seed = 7;
  const random = (max) => (seed = (seed * 48271) % 2147483647) % max;
  const schedules = [{ everyDays: 7 }, { everyDays: 14 }, { monthDays: [15, 31] }, { monthDays: [30] }];

  test('every cent is accounted for, and holding money really prevents a shortfall', () => {
    let holds = 0;
    for (let life = 0; life < 5000; life++) {
      const start = addDays('2027-01-01', random(800));
      let state = newState({
        usualPaycheck: random(200_000), foodAndGas: random(40_000), schedule: schedules[random(4)],
        savings: random(80_000), debts: [{ id: 'c', name: 'Card', balance: random(90_000), rate: 5 + random(25) }],
        bills: Array.from({ length: random(6) }, (_, i) => random(4)
          ? { id: i, name: `Bill ${i}`, amount: random(70_000), dueDay: 1 + random(31) }
          : { id: i, name: `Bill ${i}`, amount: random(150_000), date: addDays(start, random(60)) }),
      });
      let date = start;
      let safeThrough = null;
      for (let i = 0; i < 6; i++) {
        const nextPayday = paydayAfter(date, state.schedule);
        const plan = planPayday(state, { paycheck: state.usualPaycheck, date, nextPayday });
        const where = `life ${life}, payday ${i}`;

        const used = plan.foodAndGas + plan.billsTotal + plan.hold + plan.moves.reduce((s, m) => s + m.amount, 0) + plan.unassigned;
        assert.equal(used - (plan.shortfall?.gap ?? 0), state.usualPaycheck + state.held, where);
        for (const n of [plan.hold, plan.left, plan.unassigned, ...plan.moves.map((m) => m.amount)])
          assert.ok(Number.isSafeInteger(n) && n >= 0, where);
        if (plan.shortfall) assert.equal(plan.shortfall.foodShort + plan.shortfall.bills.reduce((s, b) => s + b.short, 0), plan.shortfall.gap, where);

        // Once a plan says the next month is covered, no payday in it may fall short.
        if (safeThrough && nextPayday <= safeThrough) assert.equal(plan.shortfall, null, where);
        if (!plan.shortfall && plan.laterGap === 0) safeThrough = plan.laterPeriods.at(-1).end;
        if (plan.hold) holds++;

        // Day by day, the balance ends on exactly the money that's held or missing.
        const moved = plan.moves.reduce((s, m) => s + m.amount, 0);
        const period = startPeriod(null, plan, { moved });
        assert.equal(dayByDay(period).at(-1).balance, period.hold + period.kept - period.short, where);

        state = finishPayday(state, plan, 'done');
        assert.ok(state.savings >= 0 && state.debts[0].balance >= 0, where);
        date = nextPayday;
      }
    }
    assert.ok(holds > 500, `only ${holds} paydays held money, so this test proves little`);
  });
});

describe('between paydays', () => {
  const bills = [monthly('Rent', 700, 5), monthly('Phone', 50, 15)];
  const plan = planPayday(person({ bills }), jan1());
  const period = startPeriod(null, plan, { moved: $(390) });

  test('money drops by food each day and by each bill on its day', () => {
    const days = dayByDay(period);
    assert.equal(days.length, 15);
    assert.equal(period.opening, $(1010));
    assert.equal(days[0].balance, $(1010));
    assert.equal(days[3].balance - days[4].balance - (foodLeft(period, '2027-01-04') - foodLeft(period, '2027-01-05')), $(700));
    assert.deepEqual(names(days[14].bills), ['Phone']); // due on payday
    assert.equal(days[14].balance, 0);
    // The balance is always the food and the bills still to come, so both views agree.
    days.forEach((day, i) => {
      const later = days.slice(i + 1).flatMap((d) => d.bills).reduce((sum, bill) => sum + bill.amount, 0);
      assert.equal(day.balance, foodLeft(period, day.date) + later + period.hold + period.kept);
    });
  });

  test('food and gas is spread evenly and ends at zero', () => {
    assert.equal(foodLeft(period, '2027-01-01'), $(260));
    assert.equal(foodLeft(period, '2027-01-08'), $(130));
    assert.equal(foodLeft(period, '2027-01-15'), 0);
    assert.equal(foodLeft(period, '2027-02-15'), 0);
  });

  test('an early check adds to what is already there and counts nothing twice', () => {
    const state = finishPayday(person({ bills }), plan, 'done');
    const early = planPayday(state, { paycheck: $(200), date: '2027-01-08', nextPayday: '2027-01-15' });
    assert.equal(early.left, $(200));
    const both = startPeriod(period, early, { moved: $(200) });
    assert.deepEqual(names(both.bills), ['Phone']);
    assert.equal(both.opening, dayByDay(period)[7].balance);
    assert.equal(dayByDay(both).at(-1).balance, 0);
  });

  test('bills a check didn’t reach come first next payday', () => {
    const state = person({ bills, savings: $(50) });
    const short = planPayday(state, jan1($(900)));
    for (const [help, owed] of [[0, [['Rest of Rent', $(60)], ['Phone', $(50)]]], [$(50), [['Rest of Rent', $(10)], ['Phone', $(50)]]], [$(110), []]]) {
      const next = carryOver(finishPayday(state, { ...short, moves: [], shortfall: null }, 'done'), short, help);
      const rest = next.bills.filter((bill) => bill.rest);
      assert.deepEqual(rest.map((bill) => [bill.name, bill.amount]), owed);
      const then = planPayday(next, { paycheck: $(900), date: '2027-01-15', nextPayday: '2027-01-29' });
      assert.equal(then.billsTotal, $(110) - help);
      const period = startPeriod(null, short, { fromSavings: help });
      assert.ok(dayByDay(period).every((day) => day.balance >= 0));
      assert.equal(dayByDay(period).at(-1).balance, 0);
    }
  });

  test('a check too small for food only plans the food it can buy', () => {
    const short = planPayday(person({ bills, savings: 0 }), jan1($(100)));
    assert.equal(startPeriod(null, short).foodAndGas, $(100));
  });

  test('savings used on a short check closes the gap', () => {
    const short = planPayday(person({ bills, savings: $(500) }), jan1($(900)));
    assert.equal(dayByDay(startPeriod(null, short, { fromSavings: $(110) })).at(-1).balance, 0);
  });

  test('the next payday follows the schedule, even after a long break', () => {
    const at = (nextPayday, schedule) => ({ nextPayday, schedule });
    assert.equal(comingPayday(at('2027-01-15', { everyDays: 14 }), '2027-01-10'), '2027-01-15');
    assert.equal(comingPayday(at('2027-01-15', { everyDays: 14 }), '2027-01-15'), '2027-01-29');
    assert.equal(comingPayday(at('2027-01-15', { everyDays: 14 }), '2027-03-01'), '2027-03-12');
    assert.equal(comingPayday(at(null, { monthDays: [31] }), '2027-02-01'), '2027-02-28');
  });
});

describe('food and gas by the week or month', () => {
  const base = newState({ usualPaycheck: 100_000, schedule: { everyDays: 14 } });
  const weekly = { ...base, foodAndGas: 10_000, foodPer: 'week' };
  const monthly = { ...base, foodAndGas: 60_000, foodPer: 'month' };

  test('it follows how long the check has to last', () => {
    assert.equal(foodFor(weekly, '2027-01-01', '2027-01-15'), 20_000);
    assert.equal(foodFor(weekly, '2027-01-01', '2027-01-29'), 40_000);
    assert.equal(foodFor(weekly, '2027-01-01', '2027-01-11'), 14_300); // 10 days, rounded up
    assert.equal(foodFor(monthly, '2027-01-01', '2027-02-01'), 60_000);
    assert.equal(foodFor(monthly, '2027-02-01', '2027-03-01'), 60_000);
    assert.equal(foodFor(monthly, '2027-01-01', '2027-01-15'), 27_100); // 14 of 31 days
    assert.equal(foodFor({ foodAndGas: 26_000 }, '2027-01-01', '2027-01-29'), 26_000);
  });

  test('days an earlier check covers are not counted twice', () => {
    const state = { ...weekly, billsCoveredThrough: '2027-01-15' };
    assert.equal(plannedFood(state, { date: '2027-01-08', nextPayday: '2027-01-22' }), 10_000);
    assert.equal(plannedFood(state, { date: '2027-01-08', nextPayday: '2027-01-15' }), 0);
  });

  test('one payday can be different, and later ones keep the usual amount', () => {
    const plan = planPayday(weekly, { paycheck: 100_000, date: '2027-01-01', nextPayday: '2027-01-15', food: 5_000 });
    assert.equal(plan.foodAndGas, 5_000);
    assert.equal(plan.afterBills, 95_000);
    assert.equal(plan.laterPeriods[0].leftOver, 80_000);
  });

  test('averages match the same food entered per payday', () => {
    assert.equal(foodPerPayday(weekly), 20_000);
    assert.equal(averageLeft(weekly), averageLeft({ ...base, foodAndGas: 20_000 }));
    assert.equal(monthlyExpenses(monthly), 60_000);
  });

  test('a made-up period is refused', () => {
    assert.throws(() => planPayday({ ...weekly, foodPer: 'year' }, { paycheck: 1, date: '2027-01-01', nextPayday: '2027-01-15' }));
  });
});

describe('changing food and gas between paydays', () => {
  const state = newState({ usualPaycheck: 100_000, schedule: { everyDays: 14 }, savings: 5_000 });
  const period = { date: '2027-01-01', nextPayday: '2027-01-15', opening: 60_000, foodAndGas: 28_000, bills: [{ name: 'Old', amount: 2_000, due: '2027-01-03' }, { name: 'Phone', amount: 20_000, due: '2027-01-12' }], hold: 7_000, kept: 3_000, short: 0 };
  const today = '2027-01-08'; // $140 left
  const parts = (p) => p.foodAndGas + p.bills.reduce((sum, b) => sum + b.amount, 0) + p.hold + p.kept;

  test('more comes from checking first, then savings', () => {
    const next = changeFoodLeft(state, period, today, 20_000);
    assert.equal(next.fromSavings, 3_000);
    assert.equal(next.state.savings, 2_000);
    assert.equal(next.period.kept, 0);
    assert.equal(foodLeft(next.period, today), 20_000);
    assert.equal(next.period.opening, parts(next.period));
    // Checking holds what it did before, plus what came from savings.
    assert.equal(next.period.opening, 14_000 + 20_000 + 7_000 + 3_000 + 3_000);
  });

  test('less stays in checking', () => {
    const next = changeFoodLeft(state, period, today, 10_000);
    assert.equal(next.fromSavings, 0);
    assert.equal(next.period.kept, 7_000);
    assert.equal(next.period.opening, 44_000);
  });

  test('it never promises money that is not there', () => {
    assert.equal(mostFoodLeft(state, period, today), 22_000);
    assert.equal(changeFoodLeft(state, period, today, 22_001), null);
    assert.equal(changeFoodLeft(state, period, today, 22_000).state.savings, 0);
  });
});

describe('one guess for other bills', () => {
  const state = newState({ usualPaycheck: 100_000, schedule: { everyDays: 14 }, bills: [guessBill(31_000)] });

  test('each check sets aside its share of the month, plus 10%', () => {
    const [bill] = billsDue(state.bills, '2027-01-15', '2027-01-29'); // 14 of 31 days
    assert.equal(bill.amount, 15_400);
    assert.equal(bill.monthly, 31_000);
    assert.equal(bill.due, '2027-01-29');
    assert.equal(billsDue(state.bills, '2027-01-31', '2027-02-28')[0].amount, 34_100); // a whole month
    assert.deepEqual(billsDue(state.bills, '2027-01-29', '2027-01-29'), []);
  });

  test('a second check in the same stretch does not set it aside twice', () => {
    const covered = { ...state, billsCoveredThrough: '2027-01-15' };
    assert.equal(planPayday(covered, { paycheck: 5_000, date: '2027-01-08', nextPayday: '2027-01-15' }).billsTotal, 0);
  });

  test('goals use the real guess, without the extra', () => {
    assert.equal(monthlyExpenses(state), 31_000);
  });

  test('what a short check cannot reach carries over once', () => {
    const plan = planPayday(state, { paycheck: 10_000, date: '2027-01-01', nextPayday: '2027-01-15' });
    const next = carryOver(finishPayday(state, { ...plan, shortfall: null }, 'done'), plan);
    const rest = next.bills.find((bill) => bill.rest);
    assert.equal(rest.amount, plan.billsTotal - 10_000);
    assert.equal(rest.date, '2027-01-16');
    assert.equal(next.bills.filter((bill) => bill.guess).length, 1);
  });
});

describe('what a payday changed', () => {
  const base = newState({ usualPaycheck: 100_000, schedule: { everyDays: 14 }, bills: [guessBill(100_000)] });

  test('savings that pass a goal say so, and the next goal shows where it stood', () => {
    const before = { ...base, savings: 28_000 };
    const gain = gainFrom(before, { ...before, savings: 127_000 }, [{ kind: 'starter', amount: 22_000 }, { kind: 'expenses', amount: 77_000 }]);
    assert.equal(gain.saved, 99_000);
    assert.deepEqual(gain.reached, [before.priorities[0].name]);
    assert.equal(gain.was, 28_000);
    assert.equal(gain.now, 127_000);
  });

  test('a debt that reaches zero is gone', () => {
    const debt = { id: 'd', name: 'Card', balance: 5_000, startBalance: 9_000, rate: 24, minimum: 0 };
    const before = { ...base, savings: 50_000, debts: [debt] };
    const gain = gainFrom(before, { ...before, debts: [{ ...debt, balance: 0 }] }, [{ kind: 'debt', debtId: 'd', amount: 5_000 }]);
    assert.deepEqual(gain.debts, [{ name: 'Card', amount: 5_000, gone: true }]);
    assert.equal(gain.saved, 0);
  });

  test('weeks covered are whole weeks, rounded down', () => {
    assert.equal(weeksCovered({ ...base, savings: 0 }), 0);
    assert.equal(weeksCovered({ ...base, savings: 23_000 }), 0); // $1,000 a month is $230.14 a week
    assert.equal(weeksCovered({ ...base, savings: 23_100 }), 1);
  });
});
