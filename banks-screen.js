// Connected banks. TEST VERSION, with pretend banks only.
import { formatMoney } from './money.js';
import { button, label, newId, safe, topLine } from './parts.js';
import { planFound } from './plan-screen.js';
import { connect, disconnect, loosen, merge, update } from './bank-link.js';
import { fill, release } from './bank-fill.js';
import { monthDay, plural, sentences } from './words.js';

const KIND = { checking: 'checking', savings: 'savings', investing: 'investing', card: 'card, owed', loan: 'loan, owed', other: '' };
const TEST = '<p class="rest">This is a test. It only works with pretend banks.</p>';
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

// A connection can't be undone the way a typed amount can, so an older undo
// can't bring back a bank that's gone or lose one that's here.
function settle(app, changes) { app.change(changes, null); app.start({ ...app.data, undo: null }); }

export function banksScreen(app, { message, sure, set } = {}) {
  const banks = app.data.banks ?? [];
  const asked = banks.find((bank) => bank.id === sure);
  if (asked) return certain(app, asked);

  // Runs one thing at a time, says what's happening, then shows how it went.
  const busy = (words, work) => async (pressed) => {
    const old = pressed.textContent;
    app.root.querySelectorAll('[data-do]').forEach((each) => { each.disabled = true; });
    pressed.textContent = words;
    let result;
    try { result = await work(pressed); } catch (error) { result = { message: error.message }; }
    if (!pressed.isConnected) return;
    pressed.textContent = old;
    app.go('banks', result ?? {});
  };

  const bringIn = async (ids) => {
    let added = 0, set, waiting = false;
    const first = !app.data.filled;
    const wrong = [];
    for (const id of ids) {
      try {
        const bank = app.data.banks.find((each) => each.id === id);
        let news = await update(id, bank.cursor ?? null);
        // A new connection takes a few seconds to fill, and can say it's finished
        // before it is. So it's read until two reads in a row bring the same purchases.
        for (let tries = 0, before = 0; !bank.cursor && tries < 8 && !(news.complete && before && before === news.added.length); tries++) {
          before = news.added.length;
          await wait(2000);
          news = await update(id, null);
        }
        waiting ||= !news.complete;
        const banks = app.data.banks.map((each) => (each.id === id ? { ...each, cursor: news.cursor, accounts: news.accounts, on: app.today, again: false } : each));
        const { spending } = app.data;
        const next = merge(spending?.rows ?? [], news, banks.some((each) => each.accounts.some((account) => account.kind === 'card')), id);
        added += next.added;
        settle(app, { banks });
        settle(app, fill(app.data, app.today, newId));
        if (!next.rows.length) continue;
        const found = { rows: next.rows, rules: spending?.rules ?? {}, no: spending?.no ?? [] };
        const planned = planFound(app, found);
        if (planned.set.added.length || planned.set.changed.length) set = planned.set;
        settle(app, { spending: found, state: planned.state });
      } catch (error) {
        wrong.push(error.message);
        if (error.code === 'ITEM_LOGIN_REQUIRED') settle(app, { banks: app.data.banks.map((each) => (each.id === id ? { ...each, again: true } : each)) });
      }
    }
    const news = wrong.length < ids.length && sentences(added ? `Added ${plural(added, 'purchase')}.` : 'You’re up to date.', set?.added.length && `Set up ${plural(set.added.length, 'bill')} that ${set.added.length === 1 ? 'repeats' : 'repeat'}.`, first && app.data.filled && 'Your savings, debts and net worth now use these balances.', waiting && 'Older months may take another minute, so update again soon.');
    return { message: sentences(news, ...wrong), set };
  };

  const add = busy('Opening…', async (pressed) => {
    const bank = await connect();
    if (!bank) return { message: 'No bank was connected.' };
    settle(app, { banks: [...app.data.banks ?? [], { ...bank, cursor: null, accounts: [], on: app.today }] });
    pressed.textContent = 'Reading your purchases…';
    return bringIn([bank.id]);
  });

  return {
    html: `${topLine('Banks', button('close', 'Close'))}
      <div class="cards"><section class="day" aria-label="Banks">
        <h1 tabindex="-1">${banks.length ? 'Your banks' : 'Connect your bank'}</h1>
        ${message ? `<p class="rest" role="status">${safe(message)}</p>` : ''}
        ${banks.length ? '' : '<p class="why">Your spending and bills fill in by themselves, with no files to download.</p>'}
        ${TEST}
        ${banks.length ? '' : '<ol class="steps"><li>You sign in to your bank in Plaid’s window. This app never sees your password.</li><li>It can read purchases and balances. It can’t move money.</li><li>You can disconnect at any time.</li></ol>'}
        ${banks.some((bank) => bank.accounts.length) ? `<div class="tell">${set?.added.length || set?.changed.length ? `${button('bills', 'See your bills')}` : ''}${button('go', 'See your net worth', 'quiet', 'data-to="worth"')}</div>` : ''}
        <div class="actions">${banks.length ? button('fresh', 'Update now', 'primary') + `<div class="others">${button('add', 'Connect another bank')}</div>` : button('add', 'Connect a bank', 'primary')}</div>
      </section>
      ${banks.map((bank) => `<section class="day" aria-label="${safe(bank.name)}"><h2 class="small">${safe(bank.name)}</h2>
        <p class="why">${bank.again ? 'Your bank wants you to sign in again.' : `Updated ${bank.on === app.today ? 'today' : monthDay(bank.on)}.`}</p>
        <ul class="parts">${bank.accounts.map((account) => `<li class="part">${label({ name: account.name, note: KIND[account.kind], amount: account.cents === null ? 'Not given' : formatMoney(account.cents) })}</li>`).join('')}</ul>
        <div class="tell">${bank.again ? button('again', 'Sign in again', 'quiet', `data-id="${safe(bank.id)}"`) : ''}${button('ask', 'Disconnect', 'quiet', `data-id="${safe(bank.id)}" aria-label="Disconnect ${safe(bank.name)}"`)}</div></section>`).join('')}
      </div>
      <p class="fine">Purchases and balances are kept in this browser. The server on this computer keeps only a locked key for each bank.</p>`,
    do: {
      close: () => { app.way = 'back'; app.go('spending'); },
      add,
      fresh: busy('Updating…', () => bringIn(app.data.banks.map((bank) => bank.id))),
      again: busy('Opening…', async (pressed) => { const { id } = pressed.dataset; return (await connect(id)) ? bringIn([id]) : {}; }),
      ask: (pressed) => app.go('banks', { sure: pressed.dataset.id }),
      bills: () => app.go('spending', { set }),
    },
  };
}

function certain(app, bank) {
  const back = (message) => { app.way = 'back'; app.go('banks', { message }); };
  return {
    key: 'disconnect',
    html: `${topLine('Banks', button('back', 'Cancel'))}<section class="day" aria-label="Disconnect">
      <h1 tabindex="-1">Disconnect ${safe(bank.name)}?</h1>
      <p class="why">Next Dollar can’t read this bank anymore. Your purchases and balances stay as they are now, and you can change them yourself.</p>
      <p class="rest" role="alert" data-wrong></p>
      <div class="actions">${button('yes', 'Disconnect', 'primary')}</div></section>`,
    back: () => { back(); return true; },
    do: {
      back: () => back(),
      yes: async (pressed) => {
        pressed.disabled = true;
        try { await disconnect(bank.id); } catch (error) {
          if (error.code !== 'NOT_CONNECTED') { pressed.disabled = false; app.root.querySelector('[data-wrong]').textContent = `${error.message} It’s still connected.`; return; }
        }
        const { spending } = app.data;
        settle(app, { ...release(app.data, bank), banks: app.data.banks.filter((each) => each.id !== bank.id), ...(spending ? { spending: { ...spending, rows: loosen(spending.rows, bank.id) } } : {}) });
        back(`${bank.name} is disconnected.`);
      },
    },
  };
}
