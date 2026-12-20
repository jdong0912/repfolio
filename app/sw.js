const CACHE = 'repfolio-library-__REV__';
const ASSETS = __ASSETS__;

// Keep one coherent asset set while old tabs are open. Activate on next cold start.
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(ASSETS.map((path) => new Request(path, { cache: 'reload' }))))
  );
});
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (
          key !== CACHE &&
          (key.startsWith('repfolio-library-') || key.startsWith('repfolio-install-smoke-'))
        ) {
          await caches.delete(key);
        }
      }
      await self.clients.claim();
    })()
  );
});
self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  const path = url.pathname === '/index.html' ? '/' : url.pathname;
  if (!ASSETS.includes(path)) return;
  event.respondWith(
    caches
      .open(CACHE)
      .then((cache) => cache.match(path))
      .then((hit) => hit || fetch(request))
  );
});
