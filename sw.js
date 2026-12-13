const CACHE = 'frenforge-v62';
const AUDIO_CACHE = 'frenforge-audio-v1';
const CORE = ['./', 'index.html', 'about.html', 'css/app.css', 'fonts/cairo-arabic.woff2', 'fonts/cairo-latin.woff2', 'js/app.js', 'manifest.webmanifest',
  'content/levels.json', 'content/starter.json', 'content/a1.json', 'content/a2.json', 'content/b1.json',
  'content/b2.json', 'content/c1.json', 'content/c2.json', 'content/placement.json', 'content/listening.json',
  'audio/listening-1.b64', 'audio/listening-2.b64', 'audio/listening-3.b64', 'audio/listening-4.b64', 'audio/listening-5.b64'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== AUDIO_CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// Audio index files, course content, and the app's own code must never be served stale: a stale
// manifest points at old paths, a stale lesson file would keep an old question set on a phone that
// never reloads, and a cache-first app.js kept a returning visitor on the old build until the cache
// name was bumped by hand.
function isFresh(pathname) { return /\/(audio\/index(\.json$|\/)|content\/|js\/|css\/)/.test(pathname); }
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  const pathname = new URL(req.url).pathname;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // Navigations go to the network first so a returning visitor gets a new build on the
    // first reload, not on the one after it. The cache answers when there is no network.
    if (req.mode === 'navigate') {
      try {
        const res = await fetch(req, { cache: 'no-store' });
        if (res && res.ok) { cache.put('index.html', res.clone()); return res; }
        return res;
      } catch (err) {
        const page = (await cache.match('index.html', { ignoreSearch: true })) || (await cache.match('./', { ignoreSearch: true }));
        return page || Response.error();
      }
    }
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
    // level audio downloaded from settings lives in its own cache; serve it before the network
    if (/\/(audio\/units\/|(starter|a1|a2|b1|b2|c1|c2)\/[^/]+\.mp3$)/.test(pathname)) {
      try {
        const ac = await caches.open(AUDIO_CACHE);
        const pack = await ac.match(req, { ignoreSearch: true });
        if (pack) return pack;
      } catch (err) {}
    }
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
