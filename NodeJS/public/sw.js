// Offline support: the app files are cached on first visit; pages try the network first and
// fall back to the last copy. Scores (/api) are never cached.
const CACHE = 'mazorium-v1';
const SHELL = ['/', '/help', '/style.css', '/maze.js', '/navigator.js', '/skins.js', '/game.js', '/fireworks.js', '/toolbar.js', '/pwa.js', '/looks', '/looks/new', '/looks-core.js', '/monsters.js', '/daily.js', '/looks.js', '/looks-viewer.js', '/look-editor.js', '/demo.js', '/manifest.webmanifest', '/icons/icon-192.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(SHELL.map((u) => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/') || url.pathname === '/daily' || url.pathname === '/healthz') return;
  // Network first (so updates arrive), cache as the fallback when offline.
  e.respondWith(
    fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req).then((hit) => hit || (req.mode === 'navigate' ? caches.match('/maze').then((m) => m || caches.match('/')) : Response.error())))
  );
});
