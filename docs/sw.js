// Static files only. Portfolio, authentication and market requests bypass this cache.
const CACHE = 'financial-shell-v30';
const ASSETS = [
  './',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
  './js/theme.js',
  './css/base.css',
  './css/themes.css',
  './css/portfolios.css',
  './css/transfers.css',
  './valuation.js',
  './js/listings.js',
  './portfolio-io.js',
  './js/watchlists.js',
  './js/state.js',
  './js/metrics.js',
  './js/charts.js',
  './js/lists.js',
  './js/portfolios.js',
  './js/stock.js',
  './js/alerts.js',
  './js/editor.js',
  './js/order.js',
  './js/import-files.js',
  './js/excel-reader.js',
  './vendor/xlsx.full.min.js',
  './js/date-merge.js',
  './js/transfers.js',
  './js/settings.js',
  './js/app.js',
  './quotes.js',
  './js/install.js',
  './firebase.js',
  './firebase-config.js',
];
const scope = self.registration.scope;
const paths = new Set(ASSETS.map((file) => new URL(file, scope).pathname));
const home = new URL('./', scope);
self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await cache.addAll(ASSETS.map((file) => new Request(new URL(file, scope), { cache: 'no-cache' })));
      await self.skipWaiting();
    })(),
  );
});
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith('financial-shell-') && key !== CACHE) await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});

// Revalidate each file using the server's HTTP validators. Keep offline copies of
// unchanged files, without requiring a new SW or a version bump for ordinary edits.
async function serve(request, key) {
  const cache = await caches.open(CACHE);
  const prior = await cache.match(key);
  try {
    const response = await fetch(request, { cache: 'no-cache' });
    if (!response.ok) return prior || response;
    const etag = response.headers.get('etag');
    if (!prior || !etag || etag !== prior.headers.get('etag')) {
      await cache.put(key, response.clone()).catch(() => {});
    }
    return response;
  } catch (err) {
    if (prior) return prior;
    throw err;
  }
}
self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== home.origin) return;
  if (url.pathname === home.pathname + 'index.html') url.pathname = home.pathname;
  if (!paths.has(url.pathname)) return;
  url.search = '';
  event.respondWith(serve(request, url.href));
});
