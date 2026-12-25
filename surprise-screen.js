// A bill nobody planned for: what can cover it, and how long savings takes to recover.
import { coverSurprise, formatMoney, parseMoney, addDays } from './money.js';
import { button, line, moneyField, topLine, safe, toggle, math, newId } from './parts.js';
import { monthDay, plural, sentences } from './words.js';

export function surpriseScreen(app, { bill, draft, plan: from } = {}) {
  const { state, period } = app.data;
  if (!bill) return ask(app, draft);

  // If payday has come and gone, a bill due by today still needs an answer now.
  const through = state.billsCoveredThrough ?? app.today;
  const covered = through < app.today ? app.today : through;
  const running = period?.nextPayday > app.today;
  // Due after the next payday: that check, and the look ahead, will handle it.
  if (bill.date > covered) {
    return {
      html: `${topLine('Surprise bill')}<section class="last" aria-label="What to do next">
        <h1 class="result" tabindex="-1">You have until ${monthDay(bill.date)}</h1>
        <p class="why">${safe(bill.name)}, ${formatMoney(bill.amount)}, goes on your list. Your next check will set money aside for it.</p>
        <div class="bottom actions">${button('add', 'Add to my bills', 'primary')}<div class="others">${button('back', 'Go back')}</div></div></section>`,
      do: { add: () => finish({ state: withBill(state, bill) }, `${bill.name} is on your list for ${monthDay(bill.date)}.`), back },
    };
  }

  const many = bill.name === 'New bills';
  const plan = coverSurprise(state, bill.amount, running ? Math.max(0, period.kept) : 0);
  const { fromPayday, fromSavings, gap, savingsAfter, paydaysToRefill } = plan;
  const refill = !fromSavings ? '' : paydaysToRefill === null
    ? 'Your usual check has nothing left over right now, so there’s no date for refilling it.'
    : `It should take about ${plural(paydaysToRefill, 'payday')} to fill it back up.`;
  const left = gap ? `The other ${formatMoney(gap)} isn’t covered yet. It goes first on your next payday. Until then, you could ask about paying part of it now.` : '';
  const checking = fromPayday ? `${formatMoney(fromPayday)} can come from what you left in checking.` : '';
  const amount = formatMoney(fromSavings);

  const heading = fromSavings
    ? `<h1 tabindex="-1"><span class="words">Move</span><button type="button" class="big" ${toggle('surprise')} style="--digits:${amount.length}">${amount}</button><span class="words">from savings to checking</span></h1>
       ${math('surprise', `<p>${formatMoney(state.savings)} in savings minus ${amount} leaves ${formatMoney(savingsAfter)}.</p>`)}`
    : `<h1 class="result" tabindex="-1">${gap ? `${formatMoney(gap)} isn’t covered yet` : 'Checking can cover it'}</h1>`;
  const why = fromSavings
    ? sentences(checking, `This is what savings is for. It leaves ${formatMoney(savingsAfter)}.`, refill)
    : gap ? sentences(checking, 'Savings is empty right now.') : sentences(checking, 'Savings can stay where it is.');

  return {
    html: `${topLine('Surprise bill')}<section class="last" aria-label="What to do next">${heading}
      <p class="why">${why}</p>
      ${gap ? `<p class="rest">${fromSavings ? left : `It goes first on your next payday. Until then, you could ask about paying part of it now.`}</p>` : ''}
      <div class="bottom">${fromSavings ? '<p class="bank">You move the money in your bank app.</p>' : ''}
      <div class="actions">${button('cover', fromSavings ? 'I moved it' : 'Okay', 'primary')}<div class="others">${button('back', 'Go back')}</div></div></div></section>`,
    do: {
      back,
      cover: () => {
        // Monthly bills added in My plan join the list too. What's due now is handled here.
        let next = { ...state, savings: savingsAfter, bills: from ? [...state.bills.map(({ unset, ...b }) => (unset && !from.settles?.includes(b.id) ? { ...b, unset } : b)), ...from.bills] : state.bills };
        const first = addDays(through, 1);
        if (gap) next = withBill(next, { name: gap < bill.amount ? `Rest of ${many ? 'new bills' : bill.name}` : bill.name, amount: gap, date: first, rest: true });
        const spent = fromPayday && { ...period, kept: period.kept - fromPayday, bills: [...period.bills, { name: bill.name, amount: fromPayday, due: bill.date < app.today ? app.today : bill.date }] };
        finish({ ...from?.changes, state: next, ...(spent ? { period: spent } : {}) }, gap ? '' : `${bill.name} ${many ? 'are' : 'is'} covered.${fromSavings ? ` Savings is at ${formatMoney(savingsAfter)}.` : ''}`);
      },
    },
  };

  function finish(changes, note) { app.change(changes, 'Undo bill'); app.flow = null; app.home({ note }); }
  function back() {
    if (from) app.go(from.back.to ?? 'edit', from.back);
    else app.go('surprise', { draft: bill });
  }
}

const withBill = (state, bill) => ({ ...state, bills: [...state.bills, { id: newId(), ...bill }] });

function ask(app, draft) {
  return {
    html: `${topLine('Surprise bill', button('home', 'Close'))}
      <form class="paper entry" data-submit="bill" novalidate>
        <h1 tabindex="-1">How much is it?</h1>
        <div data-first>${moneyField('Bill', draft?.amount)}</div>
        <p class="note" id="note" aria-live="polite">See what can cover it before you pay.</p>
        ${line({ name: 'name', label: 'What it’s for (optional)', value: draft?.name })}
        ${line({ name: 'date', label: 'When it’s due', type: 'date', value: draft?.date ?? app.today, min: app.today })}
        <div class="actions"><button class="primary">See what covers it</button></div>
      </form>`,
    submit: {
      bill: ({ amount, name, date }) => {
        const cents = parseMoney(amount);
        if (!cents) return 'Enter a dollar amount, like 250.';
        if (!date || date < app.today) return { date: 'Pick today or a later date.' };
        return void app.go('surprise', { bill: { name: name.trim() || 'Surprise bill', amount: cents, date } });
      },
    },
    do: {},
  };
}
