// 오프라인: 설치 때 앱 파일 전부를 캐시. 요청은 네트워크 먼저 → 성공하면 캐시 갱신 → 실패하면 캐시.
// 파일 목록을 바꾸면 V 를 올린다(옛 캐시는 activate 때 지움).
const V = 'kids-coloring-v2';
// 기본 도안 수 20 은 index.html showPick 의 list 에도 있다 — 바꾸면 같이 바꾼다.
const FILES = ['./', 'index.html', 'paint.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png']
  .concat(Array.from({ length: 20 }, (_, i) => 'pages/' + String(i + 1).padStart(2, '0') + '.svg'));

self.addEventListener('install', e => e.waitUntil(
  caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));

self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())));

// shortcut: 네트워크 먼저라 신호가 약한데 끊기지 않은 곳에선 응답을 기다린다, 느리면 시간 제한을 넣는다.
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  e.respondWith(fetch(r).then(res => {
    if (res.ok) { const copy = res.clone(); e.waitUntil(caches.open(V).then(c => c.put(r, copy))); }
    return res;
  }).catch(() => caches.match(r, { ignoreSearch: true }).then(m => m || Response.error())));
});
