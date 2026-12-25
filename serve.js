// Shows the project in a browser.
//   node serve.js         only this computer can open it
//   node serve.js phone   phones on your home Wi-Fi can open it too
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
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

const server = createServer(async (request, response) => {
  try {
    let path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    if (path.endsWith('/')) path += 'index.html';
    const file = resolve(join(root, path));
    const type = types[extname(file)];
    // Only app files inside this folder. Hidden files and data exports stay private.
    if (!file.startsWith(root + sep) || !type || path.split(/[\\/]/).some((part) => part.startsWith('.'))) {
      throw new Error('Not allowed');
    }
    const body = await readFile(file);
    response.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' }).end(body);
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
