/* 서비스 워커 — 휴대폰에 앱처럼 설치할 수 있게 해 주고, 인터넷이 끊겨도 화면 틀은 열리게 합니다.
   항상 최신 파일을 먼저 받고(네트워크 우선), 실패했을 때만 저장해 둔 것을 씁니다.
   그래서 GitHub 에 파일을 고쳐 올리면 새로고침만으로 바로 반영됩니다. */
const CACHE = 'apt-dashboard-v7';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())
));

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;      // 외부(카카오 등)는 건드리지 않음
  const p = url.pathname;
  if (p.includes('/data/')) return;                       // 실거래 자료: 브라우저 기본 저장소가 맡음 (주소 뒤 ?v=수집시각 이 바뀌면 새로 받음)
  /* 화면 묶음(js/bundle.js?v=…, css/bundle.css?v=…)·라이브러리·아이콘: 저장해 둔 걸 바로 씀 → 접속할 때 서버 요청 0번
     (묶음은 주소의 ?v= 가 파일 내용이 바뀔 때마다 달라지므로, 새 버전이 올라가면 index.html 이 새 주소를 가리켜 저절로 새로 받음) */
  const fixed = /\/(js|css)\/bundle\.(js|css)$/.test(p) ? url.searchParams.has('v') : (p.includes('/lib/') || p.includes('/icons/'));
  if (fixed) {
    e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
      return res;
    })));
    return;
  }
  /* 그 밖(index.html, 낱개 js/css …): 항상 최신을 먼저 받고, 안 될 때만 저장본 */
  e.respondWith(
    fetch(e.request).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
      return res;
    }).catch(() => caches.match(e.request).then(hit => hit || Response.error()))
  );
});
