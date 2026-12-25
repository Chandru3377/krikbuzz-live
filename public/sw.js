const SHELL = ['/', 'index.html', 'predict.html', 'stats.html', 'chat.html', 'app.css', 'app.js'];
self.addEventListener('install', e => e.waitUntil(caches.open('kb1').then(c => c.addAll(SHELL))));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api')) return;
  e.respondWith(fetch(e.request).then(r => { const copy = r.clone(); caches.open('kb1').then(c => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request)));
});
