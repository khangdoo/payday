// Keeps the app working with no signal. It only stores the app's own files. A
// person's data is never in here: that stays in the browser's storage.
const CACHE = 'payday-app-12';
const FILES = [
  './', 'index.html', 'payday.css', 'manifest.webmanifest', 'fonts/archivo-latin.woff2',
  'app.js', 'store.js', 'money.js', 'words.js', 'parts.js', 'bills.js', 'slip.js', 'payday-flow.js',
  'payday-screen.js', 'home-screen.js', 'progress-screen.js', 'surprise-screen.js', 'setup-screen.js', 'tour-screen.js', 'plan-screen.js', 'reminder.js',
  'spending.js', 'bank-pdf.js', 'spending-screen.js', 'profile-screen.js', 'worth.js', 'worth-screen.js', 'bank-link.js', 'banks-screen.js', 'bank-fill.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable.png', 'icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((key) => key.startsWith('payday-app-') && key !== CACHE).map((key) => caches.delete(key))))
    .then(() => self.clients.claim()));
});

// The newest files when there's a connection, the kept copy when there isn't or
// when it's too slow to wait for.
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  const kept = () => caches.match(request, { ignoreSearch: request.mode === 'navigate' });
  // Always asks the site if there's a newer file, or the browser may reuse an old one.
  const fresh = fetch(request.url, { cache: 'no-cache' }).then(async (response) => {
    if (response.ok) await (await caches.open(CACHE)).put(request, response.clone());
    return response;
  });
  const slow = new Promise((resolve) => { setTimeout(resolve, 2500); }).then(kept).then((copy) => copy ?? fresh);
  event.respondWith(Promise.race([fresh, slow]).catch(async () => (await kept()) ?? Response.error()));
});
