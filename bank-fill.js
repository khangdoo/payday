// Puts connected bank balances where they belong in the plan and net worth.
//
//   savings accounts     the plan's savings
//   investment accounts  the plan's investing
//   cards and loans      debts
//   everything else      things in net worth
//
// `filled` is { savings, invested, off }. The first two say whether a balance still
// comes from the bank, and `off` lists accounts someone took off. Anything changed by
// hand is left alone from then on.
import { NOTHING } from './worth.js';

export const UNFILLED = { savings: null, invested: null, off: [] };
// Banks don't share a card's rate here. Most cards are well above the line where extra
// money goes to them, so a guess gives the right advice until it's corrected.
export const CARD_GUESS = 22;

const PLAN = { savings: 'savings', investing: 'invested' };
const total = (list) => list.reduce((sum, each) => sum + each.cents, 0);
const alike = (a, b) => { const [x, y] = [a.toLowerCase(), b.toLowerCase()]; return x === y || (Math.min(x.length, y.length) > 3 && (x.includes(y) || y.includes(x))); };

export function fill({ state, worth, banks, filled }, today, newId) {
  let next = state, things = [...(worth ?? NOTHING).things], { known, past } = worth ?? NOTHING, shift = 0;
  const now = { ...UNFILLED, ...filled };
  const accounts = banks.flatMap((bank) => bank.accounts).filter((account) => account.cents !== null && !now.off.includes(account.id));

  for (const [kind, key] of Object.entries(PLAN)) {
    const mine = accounts.filter((account) => account.kind === kind);
    if (!mine.length || now[key] === false) continue;
    const amount = Math.max(0, total(mine));
    // Seeing a balance for the first time isn't a gain. track() handles one that was
    // never entered by hand, and this handles one that was.
    const accountsSeen = mine.map((account) => account.id).sort().join();
    if (now[key] !== accountsSeen) {
      if (known.includes(key)) shift += amount - next[key]; else known = [...known, key];
    }
    now[key] = accountsSeen;
    next = { ...next, [key]: amount };
  }

  let debts = [...next.debts];
  for (const account of accounts) {
    const cents = Math.max(0, account.cents); // a card can owe the person, too
    if (account.kind === 'card' || account.kind === 'loan') {
      const at = debts.findIndex((debt) => debt.account === account.id);
      if (at >= 0) { if (debts[at].auto) debts[at] = { ...debts[at], balance: cents, startBalance: Math.max(debts[at].startBalance ?? 0, cents) }; continue; }
      if (!cents) continue;
      // Typed in earlier: the same debt, so it keeps its name and rate.
      const typed = debts.findIndex((debt) => !debt.account && debt.balance > 0 && (alike(debt.name, account.name) || Math.abs(debt.balance - cents) <= cents * 0.05));
      if (typed >= 0) {
        shift -= cents - debts[typed].balance;
        debts[typed] = { ...debts[typed], balance: cents, startBalance: Math.max(debts[typed].startBalance ?? 0, cents), account: account.id, auto: true };
      } else {
        debts.push({ id: newId(), name: account.name.slice(0, 40), balance: cents, startBalance: cents, rate: account.kind === 'card' ? CARD_GUESS : 0, ...(account.kind === 'card' ? { guess: true } : { noRate: true }), account: account.id, auto: true });
      }
    } else if (!PLAN[account.kind]) {
      const at = things.findIndex((thing) => thing.account === account.id);
      if (at >= 0) { if (things[at].auto) things[at] = { ...things[at], amount: cents, on: today }; continue; }
      const typed = things.findIndex((thing) => !thing.account && alike(thing.name, account.name));
      if (typed >= 0) {
        shift += cents - things[typed].amount;
        things[typed] = { ...things[typed], amount: cents, on: today, account: account.id, auto: true };
      } else things.push({ id: newId(), name: account.name.slice(0, 40), amount: cents, on: today, account: account.id, auto: true });
    }
  }
  return { state: { ...next, debts }, worth: { things, known, past: past.map((each) => ({ ...each, total: each.total + shift })) }, filled: now };
}

// Disconnected: every number stays as it is, and is the person's to change.
export function release({ state, worth, filled, banks }, bank) {
  const ids = new Set(bank.accounts.map((account) => account.id));
  const free = (each) => { if (!ids.has(each.account)) return each; const { account, auto, ...rest } = each; return rest; };
  const kept = { ...UNFILLED, ...filled };
  for (const [kind, key] of Object.entries(PLAN)) {
    const has = (each) => each.accounts.some((account) => account.kind === kind && account.cents !== null);
    if (!has(bank)) continue;
    // Another bank still has some: updating from that one alone would drop the rest,
    // so the total stays put. With none left, connecting again fills it in again.
    kept[key] = (banks ?? []).some((each) => each.id !== bank.id && has(each)) ? false : null;
  }
  return { state: { ...state, debts: state.debts.map(free) }, worth: { ...(worth ?? NOTHING), things: (worth ?? NOTHING).things.map(free) }, filled: { ...kept, off: kept.off.filter((id) => !ids.has(id)) } };
}

// Took one off the list: it stays off the next time the bank updates.
export const without = (filled, account) => (account ? { filled: { ...UNFILLED, ...filled, off: [...(filled?.off ?? []), account] } } : {});

export const rateWords = (debt) => (debt.noRate ? 'add its interest rate' : debt.guess ? `about ${debt.rate}%, a guess` : `${debt.rate}% interest`);
