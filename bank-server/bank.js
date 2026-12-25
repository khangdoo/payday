// The bank connection's server side. TEST VERSION: it only talks to Plaid's
// pretend banks, and only answers this computer.
//
// What it protects:
//   - Bank passwords are typed in Plaid's own window. They never come here.
//   - The Plaid keys stay in .env. They're never sent to the app.
//   - A connection's key is locked with a secret only the app holds. The saved file
//     has no way to open it, so the file alone is useless.
//   - Purchases and balances pass through. They're never saved or logged here.
import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes, randomUUID } from 'node:crypto';
import { readFile, rename, writeFile } from 'node:fs/promises';

const PLAID = 'https://sandbox.plaid.com'; // Never a setting: real banks need a security review first.
const DAYS = 180;
const MOST = 10_000; // bytes in one request

class Problem extends Error { constructor(status, code) { super(code); this.status = status; } }

// ---------- Locking a connection's key ----------

const owner = (secret) => createHash('sha256').update('owner').update(secret).digest('hex');
const keyFrom = (secret) => Buffer.from(hkdfSync('sha256', secret, 'next-dollar', 'bank connection', 32));
export function lock(text, secret, id) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', keyFrom(secret), iv).setAAD(Buffer.from(id));
  const body = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64');
}
export function unlock(locked, secret, id) {
  const all = Buffer.from(locked, 'base64');
  const cipher = createDecipheriv('aes-256-gcm', keyFrom(secret), all.subarray(0, 12), { authTagLength: 16 }).setAAD(Buffer.from(id)).setAuthTag(all.subarray(12, 28));
  return Buffer.concat([cipher.update(all.subarray(28)), cipher.final()]).toString('utf8');
}

// ---------- What the app gets back: only what it shows ----------

const cents = (dollars) => (Number.isFinite(dollars) ? Math.round(dollars * 100) : null);
export const purchase = (t) => ({ id: t.transaction_id, date: t.authorized_date ?? t.date, name: String(t.name || t.merchant_name || 'Purchase').slice(0, 120), cents: cents(t.amount), ...(t.personal_finance_category?.detailed === 'LOAN_PAYMENTS_CREDIT_CARD_PAYMENT' && { card: true }) });
// Plaid counts money out as positive. Pending ones can still change, so they wait.
const isPurchase = (t) => !t.pending && t.amount > 0;
export const account = ({ account_id: id, name, type, subtype, balances }) => ({
  id, name: String(name).slice(0, 60), kind: type === 'credit' ? 'card' : ['savings', 'money market'].includes(subtype) ? 'savings' : ['investment', 'brokerage'].includes(type) ? 'investing' : subtype === 'checking' ? 'checking' : type === 'loan' ? 'loan' : 'other', cents: cents(balances?.current),
});

// ---------- The server part ----------

export function createBank({ clientId, secret: plaidSecret, file, port, now = Date.now }) {
  const ready = Boolean(clientId && plaidSecret);
  const hosts = [`localhost:${port}`, `127.0.0.1:${port}`];
  let line = Promise.resolve(); // one change to the file at a time
  let recent = [];

  async function plaid(path, body) {
    let response, data;
    try {
      response = await fetch(PLAID + path, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20_000),
        headers: { 'Content-Type': 'application/json', 'PLAID-CLIENT-ID': clientId, 'PLAID-SECRET': plaidSecret },
        body: JSON.stringify(body),
      });
      data = await response.json();
    } catch { throw new Problem(502, 'UNREACHABLE'); }
    if (!response.ok) throw new Problem(502, /^[A-Z_]{1,80}$/.test(data?.error_code) ? data.error_code : 'PLAID_ERROR');
    return data;
  }

  const all = async () => {
    try { return JSON.parse(await readFile(file, 'utf8')); } catch (error) { if (error.code === 'ENOENT') return {}; throw error; }
  };
  const mine = async (secret) => (await all())[owner(secret)] ?? [];
  // Written beside the old file, then swapped in, so a crash can't leave half of one.
  const edit = (secret, change) => (line = line.catch(() => {}).then(async () => {
    const saved = await all();
    const next = change(saved[owner(secret)] ?? []);
    if (next.length) saved[owner(secret)] = next; else delete saved[owner(secret)];
    await writeFile(`${file}.new`, JSON.stringify(saved), { mode: 0o600 });
    await rename(`${file}.new`, file);
  }));
  async function keyFor(secret, id) {
    const found = (await mine(secret)).find((each) => each.id === id);
    if (!found) throw new Problem(404, 'NOT_CONNECTED');
    return unlock(found.locked, secret, id);
  }
  async function drop(secret, id) {
    const token = await keyFor(secret, id);
    // Plaid ends its access first. If that fails, the key stays, so it can be tried again.
    try { await plaid('/item/remove', { access_token: token }); } catch (error) {
      if (!['ITEM_NOT_FOUND', 'INVALID_ACCESS_TOKEN'].includes(error.message)) throw error;
    }
    await edit(secret, (list) => list.filter((each) => each.id !== id));
  }

  const actions = {
    async start({ id }, secret) {
      const body = { client_name: 'Next Dollar', language: 'en', country_codes: ['US'], user: { client_user_id: owner(secret).slice(0, 32) } };
      // Signing in again to a bank that's already connected.
      if (id) body.access_token = await keyFor(secret, id);
      else Object.assign(body, { products: ['transactions'], transactions: { days_requested: DAYS } });
      return { token: (await plaid('/link/token/create', body)).link_token };
    },
    async finish({ token }, secret) {
      if (!/^public-sandbox-[\w-]{10,100}$/.test(token)) throw new Problem(400, 'BAD_REQUEST');
      if ((await mine(secret)).length >= 10) throw new Problem(400, 'TOO_MANY');
      const { access_token: key } = await plaid('/item/public_token/exchange', { public_token: token });
      const id = randomUUID();
      await edit(secret, (list) => [...list, { id, locked: lock(key, secret, id) }]);
      return { id };
    },
    async update({ id, cursor }, secret) {
      if (cursor !== null && !(typeof cursor === 'string' && cursor.length <= 2000)) throw new Problem(400, 'BAD_REQUEST');
      const token = await keyFor(secret, id);
      for (let attempt = 0; ; attempt++) {
        try {
          const added = new Map(), gone = new Set();
          let at = cursor, page, accounts = [];
          for (let pages = 0; pages < 60 && (!page || page.has_more); pages++) {
            page = await plaid('/transactions/sync', { access_token: token, count: 500, ...(at ? { cursor: at } : {}) });
            // A changed purchase is taken out and, if it still counts, put back.
            for (const t of [...page.added, ...page.modified]) { gone.add(t.transaction_id); added.delete(t.transaction_id); if (isPurchase(t)) added.set(t.transaction_id, purchase(t)); }
            for (const t of page.removed) { gone.add(t.transaction_id); added.delete(t.transaction_id); }
            if (page.accounts?.length) accounts = page.accounts;
            at = page.next_cursor;
          }
          if (!accounts.length) ({ accounts } = await plaid('/accounts/get', { access_token: token }));
          return { added: [...added.values()], gone: [...gone], cursor: at || null, accounts: accounts.map(account), complete: page.transactions_update_status === 'HISTORICAL_UPDATE_COMPLETE', waiting: page.transactions_update_status === 'NOT_READY' };
        } catch (error) {
          // The bank's list changed while it was being read: start again from the top.
          if (error.message !== 'TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION' || attempt >= 2) throw error;
        }
      }
    },
    async disconnect({ id }, secret) { await drop(secret, id); return {}; },
    async forget(_, secret) { for (const { id } of await mine(secret)) await drop(secret, id); return {}; },
  };

  async function read(request) {
    const parts = [];
    let size = 0;
    for await (const part of request) { size += part.length; if (size > MOST) throw new Problem(413, 'TOO_BIG'); parts.push(part); }
    try {
      const body = JSON.parse(Buffer.concat(parts).toString('utf8') || '{}');
      if (body && typeof body === 'object' && !Array.isArray(body)) return body;
    } catch { /* below */ }
    throw new Problem(400, 'BAD_REQUEST');
  }

  return async function handle(request, response) {
    const answer = (status, body) => response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }).end(JSON.stringify(body));
    try {
      // Only this app, on this computer. The host check stops another site from
      // pointing its own name at this address.
      const { host, origin } = request.headers;
      const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(request.socket.remoteAddress);
      if (!local || !hosts.includes(host) || origin !== `http://${host}`) throw new Problem(403, 'NOT_ALLOWED');
      if (request.method !== 'POST' || !/^application\/json\b/.test(request.headers['content-type'] ?? '')) throw new Problem(400, 'BAD_REQUEST');
      const action = new URL(request.url, 'http://localhost').pathname.slice('/bank/'.length);
      if (action === 'status') return answer(200, { ready });
      if (!Object.hasOwn(actions, action)) throw new Problem(404, 'NOT_FOUND');
      if (!ready) throw new Problem(503, 'NO_KEYS');
      recent = recent.filter((time) => time > now() - 60_000);
      if (recent.push(now()) > 60) throw new Problem(429, 'TOO_MANY_TRIES');
      const secret = /^Bearer ([0-9a-f]{64})$/.exec(request.headers.authorization ?? '')?.[1];
      if (!secret) throw new Problem(401, 'NOT_ALLOWED');
      answer(200, await actions[action](await read(request), secret));
    } catch (error) {
      // Only a short code goes out. Never a message, a key or a bank's reply.
      answer(error instanceof Problem ? error.status : 500, { error: error instanceof Problem ? error.message : 'SERVER_ERROR' });
    }
  };
}
