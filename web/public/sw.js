// Minimal service worker: makes TokApp installable and keeps the app shell
// available offline. API calls, uploads and sockets always go to the network.
const CACHE = 'tokapp-shell-v2';

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['/', '/manifest.webmanifest', '/icon-192.png'])).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))));
  self.clients.claim();
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (/^\/(api|uploads|socket\.io)\//.test(url.pathname)) return;
  // Pages: network first, fall back to the cached shell when offline.
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).then((r) => {
      const copy = r.clone(); caches.open(CACHE).then((c) => c.put('/', copy)); return r;
    }).catch(() => caches.match('/')));
    return;
  }
  // Built assets have hashed names, so cache-first is safe.
  if (url.pathname.startsWith('/assets/') || /\.(png|svg|webmanifest)$/.test(url.pathname)) {
    e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((r) => {
      const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return r;
    })));
  }
});

// ---------- Push notifications (work while the app is minimized or closed) ----------
const abs = (u) => (u ? new URL(u, self.location.origin).href : undefined);

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { title: 'TokApp', body: e.data?.text() }; }
  e.waitUntil((async () => {
    if (d.close) {
      const open = await self.registration.getNotifications({ tag: d.tag });
      open.forEach((n) => n.close());
      return;
    }
    // If TokApp is open on screen, the page shows it itself (except calls, which always ring).
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (d.kind !== 'call' && wins.some((w) => w.visibilityState === 'visible' && w.focused)) return;
    const isCall = d.kind === 'call';
    await self.registration.showNotification(d.title || 'TokApp', {
      body: d.body || '',
      icon: abs(d.icon) || abs('/icon-192.png'),
      badge: abs('/icon-192.png'),
      tag: d.tag,
      renotify: !!d.renotify,
      requireInteraction: !!d.requireInteraction,
      vibrate: isCall ? [600, 300, 600, 300, 600, 300, 600] : [200, 100, 200],
      data: { url: d.url || '/' },
      actions: isCall ? [{ action: 'answer', title: '📞 პასუხი' }, { action: 'open', title: 'გახსნა' }] : [],
    });
  })());
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = abs(e.notification.data?.url || '/');
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const win = wins.find((w) => new URL(w.url).origin === self.location.origin);
    if (win) {
      await win.focus();
      if ('navigate' in win) await win.navigate(url).catch(() => {});
      return;
    }
    await self.clients.openWindow(url);
  })());
});
