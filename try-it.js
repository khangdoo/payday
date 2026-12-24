// See one payday in plain words. Run it with: node try-it.js
// Change the numbers below and run it again. Keep them made up: this file is
// saved in the project's history.
import { newState, planPayday, progress, finishPayday, coverSurprise, formatMoney, parseMoney } from './money.js';

const today = '2027-01-01';
const nextPayday = '2027-01-15';
const paycheck = '1,400';
const surpriseBill = '300';

const me = newState({
  usualPaycheck: parseMoney('1,400'),
  foodAndGas: parseMoney('260'), // per payday
  schedule: { everyDays: 14 }, // or { monthDays: [15, 31] }
  savings: parseMoney('180'),
  bills: [
    { id: 'rent', name: 'Rent', amount: parseMoney('700'), dueDay: 5 },
    { id: 'phone', name: 'Phone', amount: parseMoney('50'), dueDay: 15 },
    { id: 'car', name: 'Car repair', amount: parseMoney('1,310'), date: '2027-01-20' }, // one-time
  ],
  debts: [{ id: 'card', name: 'Credit card', balance: parseMoney('900'), rate: 24.9 }],
});

const row = (label, cents) => console.log('  ' + label.padEnd(38) + formatMoney(cents).padStart(10));
const plan = planPayday(me, { paycheck: parseMoney(paycheck), date: today, nextPayday });

console.log(`\nPayday ${today}, next one ${nextPayday}\n`);
row('Paycheck', plan.paycheck);
if (plan.heldBefore) row('Held from last time', plan.heldBefore);
row('Food and gas', -plan.foodAndGas);
for (const bill of plan.bills) row(`${bill.name}, due ${bill.due}`, -bill.amount);
if (plan.hold) row('Hold in checking for later bills', -plan.hold);

if (plan.shortfall) {
  row('Short by', plan.shortfall.gap);
  row('Savings can cover', plan.shortfall.fromSavings);
  for (const bill of plan.shortfall.bills) if (bill.short) row(`Not covered: ${bill.name}`, bill.short);
} else {
  row('Left', plan.left);
  console.log();
  if (!plan.moves.length) console.log('  Nothing left to move. That is a fine payday.');
  plan.moves.forEach((move, i) =>
    console.log(`  ${i ? 'Then move' : 'MOVE'} ${formatMoney(move.amount)} to ${move.debtName ?? move.name}`));
  if (plan.laterGap) row('Later bills are still short by', plan.laterGap);
}

const after = finishPayday(me, plan, 'done');
const now = progress(after);
console.log('\nAfter you tap Done\n');
if (now) {
  console.log(`  Working on: ${now.name}${now.percent === null ? '' : `, ${now.percent}% there`}`);
  console.log(`  Average left per payday: ${formatMoney(now.averageLeft)}`);
  console.log(`  Estimated finish: ${now.finishDate ?? 'no estimate'}`);
}

const surprise = coverSurprise(after, parseMoney(surpriseBill));
console.log(`\nIf a ${formatMoney(surprise.amount)} surprise bill came next\n`);
row('Savings would cover', surprise.fromSavings);
row('Still missing', surprise.gap);
console.log(`  Paydays to refill savings: ${surprise.paydaysToRefill ?? 'no estimate'}\n`);
