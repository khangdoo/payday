// The app's side of a bank connection. TEST VERSION: it only works with pretend
// banks, on the computer that runs serve.js. The live app has no server, so
// nothing here runs there.
import { addRows } from './spending.js';

// The secret that opens this app's connections. It's kept apart from everything
// else, so it's never in a saved copy or an undo.
const KEY = 'payday-bank';
function secret(make) {
  let text = localStorage.getItem(KEY);
  if (!/^[0-9a-f]{64}$/.test(text ?? '')) {
    if (!make) return null;
    text = [...crypto.getRandomValues(new Uint8Array(32))].map((byte) => byte.toString(16).padStart(2, '0')).join('');
    localStorage.setItem(KEY, text);
  }
  return text;
}

const WORDS = {
  ITEM_LOGIN_REQUIRED: 'Your bank wants you to sign in again.',
  UNREACHABLE: 'Plaid didn’t answer. Check your connection and try again.',
  INVALID_API_KEYS: 'Plaid didn’t accept the keys in the .env file. Check that they’re the Sandbox ones.',
  NOT_CONNECTED: 'That bank isn’t connected anymore. Disconnect it, then connect it again.',
  TOO_MANY: 'You’ve reached 10 banks. Disconnect one first.',
  TOO_MANY_TRIES: 'That was a lot of tries. Wait a minute, then try again.',
};

async function ask(action, body = {}, options = {}) {
  let response, data;
  try {
    response = await fetch(`bank/${action}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${secret(true)}` }, body: JSON.stringify(body), ...options });
    data = await response.json();
  } catch { throw new Error('The bank server isn’t running on this computer.'); }
  if (!response.ok) throw Object.assign(new Error(WORDS[data.error] ?? 'That didn’t work. Try again in a minute.'), { code: data.error });
  return data;
}

// Never asked anywhere but this computer, so the live app sends nothing.
export const onThisComputer = () => ['localhost', '127.0.0.1'].includes(location.hostname);
let ready;
export const canConnect = () => (ready ??= onThisComputer()
  ? fetch('bank/status', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).then((r) => r.json()).then((data) => data.ready === true, () => false)
  : Promise.resolve(false));

// Plaid's own window, where the bank password is typed. The app can't see into it.
let script;
const plaidWindow = () => (script ??= new Promise((resolve, reject) => {
  const tag = Object.assign(document.createElement('script'), { src: 'https://cdn.plaid.com/link/v2/stable/link-initialize.js', onload: resolve });
  tag.onerror = () => { script = undefined; tag.remove(); reject(new Error(WORDS.UNREACHABLE)); };
  document.head.append(tag);
}));

// Resolves with { id, name }, or null if they closed the window.
export async function connect(id) {
  const [{ token }] = await Promise.all([ask('start', id ? { id } : {}), plaidWindow()]);
  const signedIn = await new Promise((resolve) => {
    const link = window.Plaid.create({
      token,
      onSuccess: (key, about) => { resolve({ key, name: about?.institution?.name }); link.destroy(); },
      onExit: () => { resolve(null); link.destroy(); },
    });
    link.open();
  });
  if (!signedIn) return null;
  if (id) return { id };
  const saved = await ask('finish', { token: signedIn.key });
  return { id: saved.id, name: String(signedIn.name || 'Your bank').slice(0, 60) };
}

export const update = (id, cursor) => ask('update', { id, cursor });
export const disconnect = (id) => ask('disconnect', { id });

// Everything on this phone is being deleted. The secret goes too, so even if the
// server can't be reached, what it holds can never be opened again.
export function forget() {
  if (!secret()) return;
  if (onThisComputer()) ask('forget', {}, { keepalive: true }).catch(() => {});
  localStorage.removeItem(KEY);
}

// Puts an update into the purchases. `gone` are ones the bank changed or took back.
// With the card itself connected, paying it isn't spending: its purchases are.
export function merge(rows, { added, gone }, hasCard, from) {
  const taken = new Set([...gone, ...added.map((each) => each.id)]);
  // The card may be connected after the checking account that pays it.
  const paid = (row) => (row.card && hasCard ? { ...row, name: 'Paid to my card' } : row);
  const kept = rows.filter((row) => !taken.has(row.bank)).map(paid);
  const had = rows.length - kept.length;
  const fresh = added.map(({ id, date, name, cents, card }) => paid({ date, name, cents, bank: id, from, ...(card && { card }) }));
  if (!kept.length && !fresh.length) return { rows: [], added: 0 };
  const next = addRows(kept, fresh);
  return { rows: next.rows, added: Math.max(0, next.added - had) };
}

// Disconnected: the purchases stay, but as if they came from a file.
export const loosen = (rows, id) => rows.map((row) => { if (row.from !== id) return row; const { bank, from, ...rest } = row; return rest; });
