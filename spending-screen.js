// Where the money goes, from a file the bank gives out. The file is read on this
// device. Only the date, place and amount of each purchase are kept.
import { formatMoney } from './money.js';
import { button, label, safe, topLine, newId } from './parts.js';
import { CATEGORIES, readStatement, addRows, byCategory, repeating, newBills, categoryOf, merchant } from './spending.js';
import { addToPlan } from './plan-screen.js';
import { undoButton } from './home-screen.js';
import { monthDay, ordinal, plural, sentences } from './words.js';

const about = (cents) => formatMoney(Math.round(cents / 100) * 100);
const picker = '<input type="file" hidden aria-label="Bank file">';
const choose = (app) => () => app.root.querySelector('input[type=file]').click();
// Things people can often spend a little less on. Rent and medicine aren't here.
const TRIM = ['eating', 'fun', 'shopping'];

export function spendingScreen(app, params = {}) {
  const { spending } = app.data;
  if (!spending) return empty(app, params);
  if (params.review) return review(app);
  if (params.who) return place(app, params);
  if (params.category) return category(app, params);
  return results(app, params);
}

async function bringIn(app, input) {
  const [file] = input.files ?? [];
  if (!file) return;
  const { spending } = app.data;
  try {
    if (file.size > 8_000_000) throw new Error('That file is too big. Try one with 3 months in it.');
    const { rows, added } = addRows(spending?.rows ?? [], readStatement(await file.text()));
    const next = { rows, rules: spending?.rules ?? {}, no: spending?.no ?? [] };
    app.change({ spending: next }, 'Undo file');
    app.go('spending', { message: added ? `Added ${plural(added, 'purchase')}.` : 'Everything in that file was already here.' });
  } catch (error) {
    app.go('spending', { message: error.message });
  }
}

function empty(app, { message }) {
  return {
    html: `${topLine('Spending', button('home', 'Close'))}<section class="day" aria-label="Spending">
      <h1 tabindex="-1">See where your money goes</h1>
      <p class="why">Choose a file from your bank. This sorts your spending and finds the bills that repeat, so you don’t type them.</p>
      ${message ? `<p class="rest" role="alert">${safe(message)}</p>` : ''}
      <ol class="steps"><li>Open your bank’s website and pick your checking account.</li><li>Look for Download or Export.</li><li>Choose CSV and the last 3 months.</li></ol>
      <div class="actions">${button('choose', 'Choose the file', 'primary')}</div>${picker}
      <p class="fine">The file is read on this device and never sent anywhere. You don’t need to share your bank password.</p></section>`,
    do: { choose: choose(app) },
    changed: (input) => bringIn(app, input),
  };
}

const found = (app) => newBills(repeating(app.data.spending), app.data.state.bills);

// One category as a bar. Its length is the true share of everything spent.
const bar = ({ name, note, amount, share, extra }) => `<li><button type="button" class="part" ${extra}>${label({ name, note, amount })}<span class="track"><span style="--share:${share}"></span></span></button></li>`;

function results(app, { message }) {
  const seen = byCategory(app.data.spending);
  const bills = found(app);
  const change = seen.last === null ? 0 : Math.round((seen.total - seen.last) / 100) * 100;
  const than = seen.last === null ? '' : change ? `That’s ${formatMoney(Math.abs(change))} ${change < 0 ? 'less' : 'more'} than the month before.` : 'That’s the same as the month before.';
  const trim = seen.groups.find((group) => TRIM.includes(group.key));
  const free = trim ? Math.floor(trim.cents / 400) * 100 : 0;
  const most = seen.groups[0]?.cents ?? 1;
  return {
    html: `${topLine('Spending', `<span class="pair">${undoButton(app)}${button('home', 'Close')}</span>`)}
      <div class="cards">
      ${bills.length ? `<section class="day" aria-label="Bills that repeat"><h2 class="small">Found ${plural(bills.length, 'bill')} that ${bills.length === 1 ? 'repeats' : 'repeat'}</h2>
        <p class="why">${bills.length === 1 ? 'It isn’t' : 'They aren’t'} on your list yet. The amounts and days are filled in.</p>
        <button type="button" class="primary wide" data-do="review">See ${bills.length === 1 ? 'it' : 'them'}</button></section>` : ''}
      <section class="day" aria-label="Your spending">
        ${message ? `<p class="note" role="status">${safe(message)}</p>` : ''}
        <h1 tabindex="-1"><span class="words">You spent</span><span class="big still-big" style="--digits:${formatMoney(seen.total).length}">${formatMoney(seen.total)}</span><span class="words">${monthDay(seen.from)} to ${monthDay(seen.to)}</span></h1>
        ${than ? `<p class="why">${than}</p>` : ''}
        <ul class="parts">${seen.groups.map((group) => bar({ name: CATEGORIES[group.key], amount: formatMoney(group.shown), share: group.cents / most, extra: `data-do="category" data-key="${group.key}"` })).join('')}</ul>
        ${seen.moved ? `<div class="tell">${button('category', `${about(seen.moved.cents)} moved, not spent`, 'quiet', 'data-key="moved"')}</div>` : ''}
      </section>
      ${free >= 500 ? `<section class="day" aria-label="Room to save"><h2 class="first">Room to save</h2><p class="why">A quarter less on ${CATEGORIES[trim.key].toLowerCase()} would free up about ${formatMoney(free)} a month. That’s ${formatMoney(free * 12)} in a year.</p></section>` : ''}
      </div>
      <div class="others nav">${button('choose', 'Add a newer file')}${button('forget', 'Delete my spending')}</div>${picker}`,
    do: {
      choose: choose(app),
      review: () => app.go('spending', { review: true }),
      category: (pressed) => app.go('spending', { category: pressed.dataset.key }),
      forget: () => { app.change({ spending: null }, 'Undo delete'); app.home({ note: 'Your spending is deleted from this device.' }); },
    },
    changed: (input) => bringIn(app, input),
  };
}

// ---------- Bills it found ----------

function review(app) {
  const bills = found(app);
  const words = (count) => (count ? `Add ${plural(count, 'bill')}` : 'Add none');
  if (!bills.length) return results(app, {});
  return {
    key: 'review',
    html: `${topLine('Spending', button('back', 'Back'))}<form class="paper entry" data-submit="add" novalidate>
      <h1 tabindex="-1">Are these your bills?</h1>
      <p class="note">Untick any that aren’t. You can change the rest later in My plan.</p>
      <div class="ticks">${bills.map((bill, i) => `<label><input type="checkbox" name="bill-${i}" checked><span class="name">${safe(bill.name)} <small>the ${ordinal(bill.dueDay)}${bill.varies ? ', changes each month' : ''}</small></span><span class="amount">${formatMoney(bill.amount)}</span></label>`).join('')}</div>
      <div class="actions"><button class="primary">${words(bills.length)}</button></div></form>`,
    back: () => { app.way = 'back'; app.go('spending'); return true; },
    changed: () => { app.root.querySelector('.primary').textContent = words(app.root.querySelectorAll('.ticks :checked').length); },
    submit: {
      add: (values) => {
        const yes = bills.filter((bill, i) => values[`bill-${i}`]);
        const no = bills.filter((bill, i) => !values[`bill-${i}`]).map((bill) => bill.who);
        // An answer here is remembered, so it isn't asked again with the next file.
        const spending = { ...app.data.spending, no: [...new Set([...app.data.spending.no, ...no])] };
        const added = yes.map((bill) => ({ id: newId(), name: bill.name, amount: bill.amount, dueDay: bill.dueDay }));
        if (!added.length) { app.change({ spending }, 'Undo'); return void app.go('spending', { message: 'Okay, those won’t be offered again.' }); }
        addToPlan(app, added, {
          inside: true, changes: { spending }, back: { to: 'spending', review: true },
          then: () => app.go('spending', { message: `${plural(added.length, 'bill')} added to your plan.` }),
        });
      },
    },
    do: { back: () => { app.way = 'back'; app.go('spending'); } },
  };
}

// ---------- Inside a category ----------

function category(app, { category: key, message }) {
  const seen = byCategory(app.data.spending);
  const group = key === 'moved' ? seen.moved : seen.groups.find((g) => g.key === key);
  if (!group) return results(app, { message });
  const back = () => { app.way = 'back'; app.go('spending'); return true; };
  const total = formatMoney(group.shown ?? Math.round(group.cents / 100) * 100);
  return {
    key: `category-${key}`,
    html: `${topLine('Spending', button('back', 'Back'))}<section class="day" aria-label="${CATEGORIES[key]}">
      ${message ? `<p class="note" role="status">${safe(message)}</p>` : ''}
      <h1 tabindex="-1"><span class="words">${CATEGORIES[key]}</span><span class="big still-big" style="--digits:${total.length}">${total}</span><span class="words">${monthDay(seen.from)} to ${monthDay(seen.to)}</span></h1>
      <p class="why">${key === 'moved' ? 'Money you moved to another account of yours, so it isn’t counted as spending. ' : ''}In the wrong place? Tap it to move it.</p>
      <ul class="parts">${group.places.map((spot) => bar({ name: spot.who, note: spot.times > 1 ? `${spot.times} times` : '', amount: formatMoney(spot.cents), share: spot.cents / group.places[0].cents, extra: `data-do="place" data-who="${safe(spot.who)}"` })).join('')}</ul></section>`,
    back,
    do: { back, place: (pressed) => app.go('spending', { category: key, who: pressed.dataset.who }) },
  };
}

function place(app, { category: from, who }) {
  const back = () => { app.way = 'back'; app.go('spending', { category: from }); return true; };
  return {
    key: 'place',
    html: `${topLine('Spending', button('back', 'Back'))}<section class="paper entry" aria-label="Move it">
      <h1 tabindex="-1">Where does ${safe(who)} belong?</h1>
      <p class="note">It’ll be remembered for your next file.</p>
      <div class="choices names">${Object.entries(CATEGORIES).map(([key, words]) => button('move', words, 'choice', `data-key="${key}" aria-pressed="${key === from}"`)).join('')}</div></section>`,
    back,
    do: {
      back,
      move: (pressed) => {
        const { key } = pressed.dataset;
        if (key === from) return back();
        const { spending } = app.data;
        app.change({ spending: { ...spending, rules: { ...spending.rules, [who]: key } } }, 'Undo move');
        app.way = 'back';
        app.go('spending', { message: `${who} is in ${CATEGORIES[key]} now.` });
      },
    },
  };
}
