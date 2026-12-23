/* ServicePro service worker: keeps the app open without a connection. Data is never cached here; the app syncs it. */
const SHELL = 'servicepro-shell-v1';
self.addEventListener('install', e => { e.waitUntil(caches.open(SHELL).then(c => c.addAll(['/', '/manifest.webmanifest', '/icons/icon-192.png']).catch(() => {})).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== SHELL).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.pathname.startsWith('/api/')) return;
  if (r.mode === 'navigate' || (u.origin === location.origin && (u.pathname === '/' || u.pathname === '/index.html'))) {
    e.respondWith(fetch(r).then(res => { const cp = res.clone(); caches.open(SHELL).then(c => c.put('/', cp)); return res; }).catch(() => caches.match('/').then(x => x || new Response('Offline', { status: 503 }))));
    return;
  }
  /* fonts and libraries from other sites: use the saved copy at once, refresh it in the background */
  e.respondWith(caches.open(SHELL).then(c => c.match(r).then(hit => { const net = fetch(r).then(res => { if (res && (res.ok || res.type === 'opaque')) c.put(r, res.clone()); return res; }).catch(() => hit); return hit || net; })));
});
