// Service worker do app da Órbita (PWA).
// - Páginas, JS e CSS: SEMPRE da internet primeiro (assim cada atualização do site aparece na hora);
//   o cache só é usado quando não há conexão.
// - Imagens e fontes: do cache primeiro (carregam rápido), atualizando por trás.
// - /api e outros sites: nunca passam pelo cache.
const VERSION = 'orbita-v3';   // mude ao trocar ícone/imagens: o app apaga o cache antigo
const OFFLINE = ['/', '/membro', '/style.css', '/data.js', '/assets/icon-192.png?v=2'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(OFFLINE)).catch(() => {}).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/') || url.pathname.startsWith('/_vercel/')) return;
  const isAsset = /\.(png|jpe?g|webp|gif|svg|ico|woff2?|mp3|m4a)$/i.test(url.pathname);
  if (isAsset) {
    e.respondWith(caches.open(VERSION).then(async c => {
      const hit = await c.match(req);
      const net = fetch(req).then(r => { if (r.ok) c.put(req, r.clone()); return r; }).catch(() => hit);
      return hit || net;
    }));
    return;
  }
  // páginas, JS, CSS: internet primeiro; sem conexão, o que estiver guardado (ou a Área do Membro)
  e.respondWith(fetch(req).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }
    return r;
  }).catch(async () => (await caches.match(req)) || (req.mode === 'navigate' ? (await caches.match('/membro')) || caches.match('/') : Response.error())));
});

// ---------- notificações (Web Push) ----------
self.addEventListener('push', e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch (x) { d = { title: 'Órbita', body: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Órbita', { body: d.body || '', icon: '/assets/icon-192.png?v=2', badge: '/assets/icon-192.png?v=2', data: { url: d.url || '/membro' }, tag: d.tag || undefined }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || '/membro';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const c of list) if ('focus' in c) { c.navigate(url).catch(() => {}); return c.focus(); }
    return self.clients.openWindow(url);
  }));
});
