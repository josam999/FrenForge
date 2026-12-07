const CACHE = 'frenforge-v26';
const CORE = ['./', 'index.html', 'css/app.css', 'js/app.js', 'manifest.webmanifest', 'content/levels.json'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// Audio index files and course content must never be served stale: a stale manifest points at
// old paths, and a stale lesson file would keep an old question set on a phone that never reloads.
function isFresh(pathname) { return /\/(audio\/index(\.json$|\/)|content\/)/.test(pathname); }
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  const pathname = new URL(req.url).pathname;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (isFresh(pathname)) {
      try {
        const res = await fetch(req, { cache: 'no-store' });
        if (res && res.ok) { cache.put(req, res.clone()); return res; }
        return res;
      } catch (err) {
        const hit = await cache.match(req, { ignoreSearch: true });
        if (hit) return hit;
        throw err;
      }
    }
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    try {
      const res = await fetch(req);
      if (res && res.ok) cache.put(req, res.clone());
      return res;
    } catch (err) {
      const idx = await cache.match('index.html');
      if (req.mode === 'navigate' && idx) return idx;
      throw err;
    }
  })());
});
