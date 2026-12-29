// Zuerst Netz, sonst Zwischenspeicher: Updates kommen sofort an, offline läuft die App weiter.
const C = 'schlaf-17', F = ['./', 'index.html', 'style.css', 'core.js', 'sources.js', 'app.js', 'manifest.webmanifest', 'icon.svg', 'icon-512.png', 'fonts/gabarito-latin-wght-normal.woff2', 'fonts/figtree-latin-wght-normal.woff2'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(C).then(c => c.addAll(F.map(u => new Request(u, { cache: 'reload' }))))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('schlaf-') && x !== C).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;   // Google-Antworten nie speichern
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok && !new URL(e.request.url).search) { const k = r.clone(); caches.open(C).then(c => c.put(e.request, k)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
