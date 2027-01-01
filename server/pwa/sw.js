/* ServicePro service worker: keeps the app open without a connection. Data is never cached here; the app syncs it. */
const SHELL = 'servicepro-shell-v4';
self.addEventListener('install', e => { e.waitUntil(caches.open(SHELL).then(c => c.addAll(['/', '/manifest.webmanifest', '/icons/icon-192.png', '/fonts/inter-latin.woff2']).catch(() => {})).then(() => self.skipWaiting())); });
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

/* phone alerts: the server sends a short message and the phone shows it, even when the app is closed */
const ackTo = (t, ev) => t ? fetch('/api/push/ack', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ t, ev }), keepalive: true }).catch(() => {}) : Promise.resolve();
self.addEventListener('push', e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch (x) { d = { body: e.data && e.data.text() }; }
  const job = d.kind && d.kind !== 'test' && d.kind !== 'escalation' && d.tag && d.tag.indexOf('job-') === 0;
  const work = [
    self.registration.showNotification(d.title || 'ServicePro', { body: d.body || '', tag: d.tag || 'servicepro', renotify: true, requireInteraction: true, silent: false, vibrate: [400, 150, 400, 150, 800], icon: '/icons/icon-192.png', badge: '/icons/icon-192.png', timestamp: Date.now(), data: { url: d.url || '/', ack: d.ack || '', nid: d.nid || '', kind: d.kind || '' } }),
    ackTo(d.ack, 'delivered'),
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => cs.forEach(c => c.postMessage({ type: 'job-alert', kind: d.kind || '', tag: d.tag || '', title: d.title || '', body: d.body || '', url: d.url || '/', nid: d.nid || '' })))
  ];
  if (typeof d.unread === 'number' && self.navigator && self.navigator.setAppBadge) work.push((d.unread > 0 ? self.navigator.setAppBadge(d.unread) : self.navigator.clearAppBadge()).catch(() => {}));
  e.waitUntil(Promise.all(work));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const data = e.notification.data || {}, url = data.url || '/';
  e.waitUntil(Promise.all([ackTo(data.ack, 'seen'), self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    for (const c of cs) { if ('focus' in c) { c.postMessage({ type: 'open-url', url }); return c.focus(); } }
    return self.clients.openWindow(url);
  })]));
});
