// Shows the project in a browser.
//   node serve.js         only this computer can open it
//   node serve.js phone   phones on your home Wi-Fi can open it too
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { createBank } from './bank-server/bank.js';
import { extname, join, resolve, sep } from 'node:path';

const root = resolve(import.meta.dirname);
const forPhone = process.argv.includes('phone');
const port = Number(process.env.PORT) || (forPhone ? 8080 : 5173);
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
};

// Plaid's keys live in .env, which Git and this server both leave alone. The bank part
// is off for phones: home Wi-Fi isn't private enough for it.
try { process.loadEnvFile(join(root, '.env')); } catch { /* no keys yet, so no banks */ }
const bank = forPhone ? null : createBank({ clientId: process.env.PLAID_CLIENT_ID, secret: process.env.PLAID_SECRET, file: join(root, '.bank-connections.json'), port });

// The only places a page may load from or talk to.
const safety = {
  'Content-Security-Policy': "default-src 'self'; script-src 'self' https://cdn.plaid.com/link/v2/stable/link-initialize.js; frame-src https://cdn.plaid.com; connect-src 'self' https://sandbox.plaid.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'",
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
};

const server = createServer(async (request, response) => {
  if (bank && request.url.startsWith('/bank/')) return bank(request, response);
  try {
    let path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    if (path.endsWith('/')) path += 'index.html';
    const file = resolve(join(root, path));
    const type = types[extname(file)];
    // Only app files inside this folder. Hidden files and data exports stay private.
    if (!file.startsWith(root + sep) || !type || path.split(/[\\/]/).some((part) => part.startsWith('.') || part === 'bank-server')) {
      throw new Error('Not allowed');
    }
    const body = await readFile(file);
    response.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store', ...safety }).end(body);
  } catch {
    response.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found');
  }
});

server.on('error', (error) => {
  console.error(error.code === 'EADDRINUSE' ? `Port ${port} is already in use. Is this running in another window?` : error.message);
  process.exit(1);
});

server.listen(port, forPhone ? '0.0.0.0' : '127.0.0.1', () => {
  console.log(`\nOn this computer:  http://localhost:${port}`);
  if (forPhone) {
    const addresses = Object.values(networkInterfaces()).flat()
      .filter((net) => net.family === 'IPv4' && !net.internal && !net.address.startsWith('169.254.'));
    for (const { address } of addresses) console.log(`On your phone:     http://${address}:${port}`);
    if (addresses.length > 1) console.log('More than one address? Try each. The one for your Wi-Fi works.');
  }
  console.log('\nPress Ctrl+C to stop.\n');
});
