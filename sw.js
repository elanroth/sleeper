/* Sleepier's offline copy.
   Online, the network answers and refreshes the saved copy. If the network fails, or has
   not answered within a couple of seconds, the saved copy is used instead, so a weak
   signal never leaves the app waiting on a blank screen.
   This origin is shared with the rest of elanroth.github.io, so only ever touch
   caches named sleepier-* (and sleeper-*, left over from the app's first name). */
const CACHE = 'sleepier-v1';
const SHELL = ['./', './manifest.webmanifest', './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png'];
const PATIENCE_MS = 2500;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((n) => (n.startsWith('sleepier-') && n !== CACHE) || n.startsWith('sleeper-')).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;

  const cachePromise = caches.open(CACHE);
  const fresh = fetch(req).then(async (res) => {
    if (res.ok) await (await cachePromise).put(req, res.clone());
    return res;
  });
  event.waitUntil(fresh.catch(() => {}));   // let the saved copy finish updating

  event.respondWith((async () => {
    const cache = await cachePromise;
    const saved = (await cache.match(req, { ignoreSearch: true })) || (req.mode === 'navigate' ? await cache.match('./') : undefined);
    if (!saved) return fresh;                // nothing saved yet: the network is the only source
    const patience = new Promise((resolve) => setTimeout(() => resolve(saved), PATIENCE_MS));
    return Promise.race([fresh.catch(() => saved), patience]);
  })());
});
