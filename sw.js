const V = 'wird-v6';
const AUDIO = 'wird-audio-v1';
const ASSETS = [
  './', './index.html', './landing.html', './style.css?v=6', './app.js?v=6', './quran.json',
  './manifest.webmanifest', './icon-192.png', './icon-512.png', './icon-maskable-512.png', './shot-home.png', './shot-recite.png', './shot-progress.png', './shot-mushaf.png',
  './apple-touch-icon.png', './amiri.woff2', './cairo-400.woff2', './cairo-700.woff2'
];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(V);
    await Promise.all(ASSETS.map(u => c.add(new Request(u, { cache: 'reload' })).catch(() => {})));
    self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== V && k !== AUDIO).map(k => caches.delete(k)));
    self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // audio: cache first, then network, and keep a copy for offline
  if (url.hostname.endsWith('everyayah.com')) {
    e.respondWith((async () => {
      const c = await caches.open(AUDIO);
      const hit = await c.match(req);
      if (hit) return hit;
      try {
        const res = await fetch(req);
        if (res && (res.ok || res.type === 'opaque')) c.put(req, res.clone());
        return res;
      } catch (err) { return new Response('', { status: 504 }); }
    })());
    return;
  }

  if (url.origin !== location.origin) return;

  e.respondWith((async () => {
    const c = await caches.open(V);
    const hit = await c.match(req, { ignoreSearch: true });
    if (hit) {
      fetch(req).then(res => { if (res && res.ok) c.put(req, res.clone()); }).catch(() => {});
      return hit;
    }
    try {
      const res = await fetch(req);
      if (res && res.ok) c.put(req, res.clone());
      return res;
    } catch (err) {
      const fallback = await c.match('./index.html');
      return fallback || new Response('offline', { status: 503 });
    }
  })());
});
