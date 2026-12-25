// Every number here is made up. Never put real pay or bills in this file.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createFlow } from './payday-flow.js';
import { state, today } from './sample.js';

const start = (paycheck, changes = {}) => {
  const flow = createFlow({ ...state, ...changes }, today);
  assert.equal(flow.enterPaycheck(paycheck), null);
  return flow;
};
const says = (flow) => {
  const { step, move, message } = flow.view();
  if (step === 'short') return [step, flow.view().short.gap];
  return move ? [step, move.amount, move.place] : [step, message.title];
};

describe('the kinds of payday', () => {
  test('one move', () => {
    const flow = start('1,400');
    assert.deepEqual(says(flow), ['ask', '$220', 'starter savings']);
    assert.equal(flow.view().move.why, 'It’s your cushion for surprise bills. This brings it to $400 of $500.');
    assert.equal(flow.view().move.rest, '');
    flow.moved();
    assert.deepEqual(says(flow), ['finished', 'Starter savings is at $400']);
  });

  test('a filled target asks for one move at a time and says where the rest goes', () => {
    const flow = start('3000');
    assert.deepEqual(says(flow), ['ask', '$320', 'starter savings']);
    assert.equal(flow.view().move.why, 'This reaches your $500 goal.');
    assert.equal(flow.view().move.rest, 'Also move $900 to Credit card and $600 to savings.');
    flow.moved();
    assert.deepEqual(says(flow), ['ask', '$900', 'Credit card']);
    assert.equal(flow.view().move.why, 'Its 24.9% interest is your highest rate. This pays it off.');
    flow.moved();
    assert.deepEqual(says(flow), ['ask', '$600', 'savings']);
    flow.moved();
    assert.deepEqual(says(flow), ['finished', 'You moved $1,820']);
    assert.match(flow.view().message.text, /^Credit card is paid off\. Savings is at \$1,100\./);
    assert.deepEqual([flow.result().savings, flow.result().debts[0].balance], [110_000, 0]);
  });

  test('nothing left is a fine payday', () => {
    const flow = start('1180');
    assert.deepEqual(says(flow), ['finished', 'You’re set until January 15']);
    assert.match(flow.view().message.text, /fine payday\.$/);
    assert.equal(flow.view().canChangePaycheck, true);
    assert.equal(flow.result().held, 17_000);
  });

  test('nothing left, and a later bill still needs more', () => {
    const { message, pieces } = start('1100').view();
    assert.equal(message.text, 'After that, Car repair ($1,310, due January 20) is coming up. Even with the $90 held here and your usual $1,400 check, you’d be $80 short.');
    assert.equal(pieces.at(-1).note, 'held toward $1,310');
  });

  test('not enough for bills shows the exact gap, even for a $0 paycheck', () => {
    assert.deepEqual(says(start('900')), ['short', '$110']);
    assert.equal(start('0').view().short.savings, 'Savings can cover $180 of it. You’d still need $830.');
  });

  test('every goal full, with no investing on the list', () => {
    const flow = start('1400', { savings: 50_000, priorities: [state.priorities[0]] });
    assert.deepEqual(says(flow), ['finished', 'Your list is done']);
    assert.equal(flow.view().pieces.at(-1).amount, '$220');
    assert.match(flow.view().message.text, /\$220 left over stays in checking/);
  });
});

describe('done, change, skip and undo', () => {
  test('moving less keeps the rest in checking', () => {
    const flow = start('1400');
    flow.change();
    assert.equal(flow.enterAmount('150'), null);
    assert.deepEqual([flow.view().pieces.at(-1).name, flow.view().pieces.at(-1).amount], ['Stays in checking', '$70']);
    flow.moved();
    assert.match(flow.view().message.text, /\$170 more reaches your \$500 goal\. \$70 stays in checking\./);
  });

  test('moving more takes it from what comes next', () => {
    const flow = start('2000'); // $820: $320 to savings, then $500 to the card
    flow.change();
    flow.enterAmount('820');
    assert.equal(flow.view().move.why, 'This brings it to $1,000, past your $500 goal.');
    assert.equal(flow.view().move.rest, '');
    flow.moved();
    assert.equal(flow.view().step, 'finished');
  });

  test('bad amounts explain the fix and change nothing', () => {
    const flow = start('1400');
    flow.change();
    for (const text of ['', 'abc', '-5', '0', '220.01']) assert.ok(flow.enterAmount(text), text);
    assert.equal(flow.view().step, 'edit');
    flow.cancel();
    assert.deepEqual(says(flow), ['ask', '$220', 'starter savings']);
    assert.ok(createFlow(state, today).enterPaycheck('lots'));
  });

  test('skip passes over one move and offers the next', () => {
    const flow = start('3000');
    flow.skip();
    assert.deepEqual(says(flow), ['ask', '$900', 'Credit card']);
    assert.match(flow.view().move.math, /^\$1,820 was left after bills, and \$1,500 of it isn’t decided yet\. \$900 of that/);
    flow.moved();
    flow.skip();
    assert.deepEqual(says(flow), ['finished', 'Credit card is paid off']);
    assert.match(flow.view().message.text, /\$920 stays in checking/);
    assert.deepEqual([flow.result().savings, flow.result().debts[0].balance], [18_000, 0]);
    const all = start('1400');
    all.skip();
    assert.deepEqual(says(all), ['finished', 'Nothing moved this time']);
    assert.equal(all.result().savings, state.savings);
  });

  test('skip after changing the amount skips the move as first offered', () => {
    const flow = start('2000');
    flow.change();
    flow.enterAmount('820');
    flow.skip();
    assert.deepEqual(says(flow), ['ask', '$500', 'Credit card']);
    assert.equal(flow.view().pieces.at(-1).amount, '$320');
  });

  test('undo goes back one step at a time, all the way', () => {
    const flow = start('3000');
    const seen = [];
    for (let i = 0; i < 3; i++) { seen.push(JSON.stringify(flow.view())); flow.moved(); }
    while (seen.length) { flow.undo(); assert.equal(JSON.stringify(flow.view()), seen.pop()); }
    assert.equal(flow.view().canUndo, false);
  });
});

describe('the pieces of the slip', () => {
  const cents = (text) => Number(text.replace(/[^\d.]/g, '')) * 100;

  test('always add up to the paycheck', () => {
    for (const pay of ['1180', '1400', '2000', '3000', '9000.37']) {
      const flow = start(pay);
      for (;;) {
        const { step, pieces, move } = flow.view();
        const paper = pieces.reduce((total, piece) => total + cents(piece.amount), 0);
        const ahead = move ? cents(move.amount) + [...move.rest.matchAll(/\$([\d,.]*\d) to/g)].reduce((t, m) => t + cents(m[1]), 0) : 0;
        assert.equal(Math.round(paper + ahead), Math.round(cents(pay)), `${pay} ${step}`);
        if (step !== 'ask') break;
        if (move.place === 'Credit card') flow.skip();
        else flow.moved();
      }
    }
  });

  test('a long list of bills folds into one piece that opens', () => {
    const bills = Array.from({ length: 7 }, (_, i) => ({ id: i, name: `Bill ${i}`, amount: 1_000, dueDay: 4 + i }));
    const { pieces } = start('1400', { bills }).view();
    assert.deepEqual(pieces.map((p) => p.name), ['Food and gas', '7 bills']);
    assert.equal(pieces[1].lines.length, 7);
  });
});

describe('the slip animation', () => {
  test('its bills and what is left add up to the total', () => {
    for (const pay of ['1180', '1400', '3000', '9000.37']) {
      const { slip } = start(pay).view();
      assert.equal(slip.bills.reduce((t, b) => t + b.amount, 0) + slip.left, slip.total, pay);
    }
  });
  test('counts money held from last payday', () => {
    const { slip, held } = start('1400', { held: 9_000 }).view();
    assert.equal(slip.total, 149_000);
    assert.equal(held, '$90');
  });
  test('has nothing to play when money is short or a move is done', () => {
    assert.equal(start('900').view().slip, null);
    const flow = start('1400');
    flow.moved();
    assert.equal(flow.view().slip, null);
  });
});

describe('a check that is too small', () => {
  test('says the gap, what it misses and what savings can do', () => {
    const { short } = start('900').view();
    assert.equal(short.text, 'It doesn’t fully cover Rent, due January 5 and Phone, due January 15.');
    assert.equal(short.savings, 'Savings can cover all of it and still have $70.');
  });
  test('savings only moves if the person says so', () => {
    const flow = start('900');
    flow.useSavings();
    assert.deepEqual(says(flow), ['finished', 'You’re covered until January 15']);
    assert.equal(flow.result().savings, 7_000);
    assert.equal(flow.period(null).short, 0);
    flow.undo();
    flow.keepSavings();
    assert.deepEqual(says(flow), ['finished', '$110 still to find']);
    assert.equal(flow.result().savings, 18_000);
    assert.equal(flow.result().bills.filter((bill) => bill.rest).reduce((sum, bill) => sum + bill.amount, 0), 11_000);
  });
  test('works with no savings, no bills and a $0 check', () => {
    assert.equal(start('0', { savings: 0 }).view().short.fromSavings, '');
    const flow = start('0', { savings: 0, bills: [] });
    flow.keepSavings();
    assert.equal(says(flow)[1], '$260 still to find');
  });
});

test('a payday can be saved half done and picked up again', () => {
  const flow = start('3000');
  flow.moved();
  const again = createFlow(state, today, JSON.parse(JSON.stringify(flow.snapshot())));
  assert.deepEqual(says(again), says(flow));
  again.moved();
  again.undo();
  again.undo();
  assert.deepEqual(says(again), ['ask', '$320', 'starter savings']);
});
