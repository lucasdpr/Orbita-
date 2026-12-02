// Service worker do app da Órbita (PWA).
// - Páginas, JS e CSS: SEMPRE da internet primeiro (assim cada atualização do site aparece na hora);
//   o cache só é usado quando não há conexão.
// - Imagens e fontes: do cache primeiro (carregam rápido), atualizando por trás.
// - /api e outros sites: nunca passam pelo cache.
const VERSION = 'orbita-v2';   // mude ao trocar ícone/imagens: o app apaga o cache antigo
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
