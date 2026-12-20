// Service Worker: cache-first, версионированный кэш.
// При выпуске новой версии поменяйте CACHE_VERSION (и APP_VERSION в js/version.js).
const CACHE_VERSION = 'v1.1.0';
const CACHE = 'uchet-syrya-' + CACHE_VERSION;

const FILES = [
  './', './index.html', './manifest.webmanifest',
  './css/styles.css',
  './js/app.js', './js/calc.js', './js/db.js', './js/store.js', './js/version.js',
  './js/ui/dom.js', './js/ui/dashboard.js', './js/ui/products.js', './js/ui/batches.js',
  './js/ui/purchases.js', './js/ui/more.js', './js/ui/ingredients.js', './js/ui/demo.js',
  './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png', './icons/favicon-32.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)));
  // skipWaiting НЕ вызываем: ждём, пока пользователь нажмёт «Обновить».
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('uchet-syrya-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => {
      if (hit) return hit;
      return fetch(req).catch(() => (req.mode === 'navigate' ? caches.match('./index.html') : Response.error()));
    })
  );
});
