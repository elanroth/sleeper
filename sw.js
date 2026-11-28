/* Sleeper's offline copy. Network first, so a new version shows up as soon as you are
   online; the cached copy is used only when the network is unavailable.
   This origin is shared with the rest of elanroth.github.io, so only ever touch
   caches named sleeper-*. */
const CACHE = 'sleeper-v1';
const SHELL = ['./', './manifest.webmanifest', './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((n) => n.startsWith('sleeper-') && n !== CACHE).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith((async () => {
    try {
      const res = await fetch(req);
      if (res.ok) { const cache = await caches.open(CACHE); await cache.put(req, res.clone()); }
      return res;
    } catch (err) {
      const cache = await caches.open(CACHE);
      return (await cache.match(req, { ignoreSearch: true })) || (req.mode === 'navigate' && (await cache.match('./'))) || Response.error();
    }
  })());
});
