/* 휴대폰 앱 동작: 항상 새 파일을 먼저 받고, 인터넷이 끊겼을 때만 마지막에 받아 둔 화면 파일을 씀.
   작업계획 자료(Firebase)와 근로자 QR·TV 화면은 건드리지 않음 */
const CACHE = 'swp-1';
const SKIP = /\/(version\.json|rest\.html|health\.html|tv\.html|sosfill\.js|sw\.js)$/;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('swp-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));

self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || SKIP.test(u.pathname)) return;
  const key = u.origin + u.pathname;   // ?v=버전 을 떼고 한 벌만 보관
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok && r.status === 200 && !r.redirected) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(key, copy)).catch(() => {})); }
    return r;
  }).catch(() => caches.match(key).then(r => r || Response.error())));
});
