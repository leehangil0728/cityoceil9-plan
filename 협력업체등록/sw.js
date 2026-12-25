/* 휴대폰 앱 동작: 항상 새 파일을 먼저 받고, 인터넷이 끊겼을 때만 마지막에 받아 둔 화면 파일을 씀.
   작업계획 자료(Firebase)와 근로자 QR·TV 화면은 건드리지 않음 */
const CACHE = 'swp-1';
const SKIP = /\/(version\.json|rest\.html|health\.html|tv\.html|sosfill\.js|sw\.js)$/;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('swp-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));

/* 앱을 닫아 두었을 때 오는 알림 */
self.addEventListener('push', e => {
  let d = {}; try { d = e.data.json().data || {}; } catch (_) { /* 내용이 없으면 기본 문구 */ }
  e.waitUntil(self.registration.showNotification(d.title || 'Safety Work Plan 알림', {
    body: d.body || '앱을 열어 확인하세요.', tag: d.tag || 'swp', renotify: true, icon: 'icon-192.png', badge: 'badge.png',
    requireInteraction: d.urgent === '1', vibrate: [300, 120, 300], data: { url: d.url || 'index.html' } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const to = new URL((e.notification.data || {}).url || 'index.html', self.registration.scope).href;
  if (!to.startsWith(self.registration.scope)) return;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const w = list.find(c => /\/(admin|index)\.html|\/$/.test(new URL(c.url).pathname));
    if (!w) return self.clients.openWindow(to);
    w.postMessage({ go: to }); return w.focus();
  }));
});

self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || SKIP.test(u.pathname)) return;
  const key = u.origin + u.pathname;   // ?v=버전 을 떼고 한 벌만 보관
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok && r.status === 200 && !r.redirected) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(key, copy)).catch(() => {})); }
    return r;
  }).catch(() => caches.match(key).then(r => r || Response.error())));
});
