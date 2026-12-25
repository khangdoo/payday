// Plaid is played by a stand-in here. Nothing leaves this computer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer, request as httpRequest } from 'node:http';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createBank, lock, unlock } from './bank.js';

const A = 'a'.repeat(64), B = 'b'.repeat(64), TOKEN = 'public-sandbox-1234567890abc', KEY = 'access-sandbox-very-secret';
const t = (id, amount, more) => ({ transaction_id: id, amount, date: '2026-12-02', authorized_date: '2026-12-01', name: 'Shell', pending: false, ...more });

async function start(options = {}) {
  const file = join(await mkdtemp(join(tmpdir(), 'bank-')), 'keys.json');
  const calls = [];
  const replies = {
    '/link/token/create': () => ({ link_token: 'link-1' }),
    '/item/public_token/exchange': () => ({ access_token: KEY, item_id: 'i' }),
    '/transactions/sync': () => ({ added: [t('1', 40.25), t('2', -1400), t('3', 9, { pending: true })], modified: [], removed: [], has_more: false, next_cursor: 'c1', transactions_update_status: 'HISTORICAL_UPDATE_COMPLETE', accounts: [{ account_id: 'x', name: 'Checking', mask: '0000', type: 'depository', subtype: 'checking', balances: { current: 110.1 } }] }),
    '/item/remove': () => ({}),
    ...options.replies,
  };
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push({ url, body });
    const reply = replies[new URL(url).pathname](body, calls);
    return { ok: !reply.error_code, json: async () => reply };
  };
  let handle;
  const server = createServer((q, r) => handle(q, r));
  await new Promise((done) => { server.listen(0, '127.0.0.1', done); });
  const { port } = server.address();
  handle = createBank({ clientId: 'id', secret: 'plaid-secret', file, port, ...options.set });
  const send = (action, body = {}, { secret = A, headers = {}, method = 'POST' } = {}) => new Promise((done, fail) => {
    const q = httpRequest({ port, host: '127.0.0.1', path: `/bank/${action}`, method, headers: { Host: `localhost:${port}`, Origin: `http://localhost:${port}`, 'Content-Type': 'application/json', Authorization: `Bearer ${secret}`, ...headers } }, async (r) => {
      let text = ''; for await (const part of r) text += part;
      done({ status: r.statusCode, body: JSON.parse(text), text });
    });
    q.on('error', fail); q.end(typeof body === 'string' ? body : JSON.stringify(body));
  });
  return { send, calls, file, stop: () => { globalThis.fetch = real; server.close(); } };
}

test('a key opens only with its own secret and connection', () => {
  const locked = lock(KEY, A, 'one');
  assert.equal(unlock(locked, A, 'one'), KEY);
  assert.throws(() => unlock(locked, B, 'one'));
  assert.throws(() => unlock(locked, A, 'two'));
  assert.notEqual(locked, lock(KEY, A, 'one'));
});
test('connects, reads and disconnects, and keeps nothing but a locked key', async () => {
  const { send, calls, file, stop } = await start();
  try {
    assert.equal((await send('start')).body.token, 'link-1');
    const { id } = (await send('finish', { token: TOKEN })).body;
    const news = await send('update', { id, cursor: null });
    assert.deepEqual(news.body.added, [{ id: '1', date: '2026-12-01', name: 'Shell', cents: 4025 }]);
    assert.deepEqual(news.body.accounts, [{ id: 'x', name: 'Checking', kind: 'checking', cents: 11010 }]);
    const saved = await readFile(file, 'utf8');
    for (const secret of [KEY, A, 'Shell', '110.1', 'plaid-secret']) assert.ok(!saved.includes(secret));
    assert.ok(![news.text].join().match(/access-|plaid-secret|0000/));
    assert.ok(calls.every(({ url }) => url.startsWith('https://sandbox.plaid.com/')));
    // Someone else's secret can't see or remove it.
    assert.equal((await send('update', { id, cursor: null }, { secret: B })).status, 404);
    assert.equal((await send('disconnect', { id }, { secret: B })).status, 404);
    assert.equal((await send('disconnect', { id })).status, 200);
    assert.deepEqual(calls.at(-1), { url: 'https://sandbox.plaid.com/item/remove', body: { access_token: KEY } });
    assert.equal(await readFile(file, 'utf8'), '{}');
  } finally { stop(); }
});
test('turns away everything that isn’t this app', async () => {
  const { send, calls, stop } = await start();
  try {
    const status = async (...args) => (await send(...args)).status;
    assert.equal(await status('start', {}, { headers: { Origin: 'https://evil.example' } }), 403);
    assert.equal(await status('start', {}, { headers: { Host: 'evil.example' } }), 403);
    assert.equal(await status('start', {}, { headers: { 'Content-Type': 'text/plain' } }), 400);
    assert.equal(await status('start', {}, { headers: { Authorization: '' } }), 401);
    assert.equal(await status('constructor'), 404);
    assert.equal(await status('start', 'x'.repeat(20_000)), 413);
    assert.equal(await status('start', '[1]'), 400);
    assert.equal(await status('finish', { token: 'access-production-1234567890' }), 400);
    assert.equal(await status('update', { id: '__proto__', cursor: null }), 404);
    assert.equal(calls.length, 0);
    for (let i = 0; i < 60; i++) await send('update', { id: 'x', cursor: null });
    assert.equal(await status('start'), 429);
  } finally { stop(); }
});
test('reads every page, starts over if the list changes, and passes on only a code', async () => {
  let failed = false;
  const { send, calls, stop } = await start({ replies: {
    '/transactions/sync': ({ cursor }) => {
      if (!cursor) return { added: [t('1', 5), t('2', 6)], modified: [], removed: [], has_more: true, next_cursor: 'p2', accounts: [{ account_id: 'x', name: 'Card', type: 'credit', balances: { current: 5 } }] };
      if (!failed) { failed = true; return { error_code: 'TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION' }; }
      if (cursor === 'bad') return { error_code: 'ITEM_LOGIN_REQUIRED', error_message: 'secret detail' };
      return { added: [], modified: [t('1', 7)], removed: [{ transaction_id: '2' }], has_more: false, next_cursor: 'end' };
    },
    '/item/remove': () => ({ error_code: 'INTERNAL_SERVER_ERROR' }),
  } });
  try {
    const { id } = (await send('finish', { token: TOKEN })).body;
    const { body } = await send('update', { id, cursor: null });
    assert.deepEqual([body.added.map((each) => [each.id, each.cents]), body.cursor, body.accounts[0].kind], [[['1', 700]], 'end', 'card']);
    assert.equal((await send('update', { id, cursor: 'bad' })).text, '{"error":"ITEM_LOGIN_REQUIRED"}');
    // Plaid couldn't end it, so the key is still here to try again.
    assert.equal((await send('disconnect', { id })).status, 502);
    assert.equal((await send('update', { id, cursor: null })).status, 200);
    assert.ok(calls.length > 5);
  } finally { stop(); }
});
test('does nothing without keys', async () => {
  const { send, calls, stop } = await start({ set: { clientId: '' } });
  try {
    assert.equal((await send('status')).body.ready, false);
    assert.equal((await send('start')).status, 503);
    assert.equal(calls.length, 0);
  } finally { stop(); }
});
