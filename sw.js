/* 서비스 워커 — 휴대폰에 앱처럼 설치할 수 있게 해 주고, 인터넷이 끊겨도 화면 틀은 열리게 합니다.
   항상 최신 파일을 먼저 받고(네트워크 우선), 실패했을 때만 저장해 둔 것을 씁니다.
   그래서 GitHub 에 파일을 고쳐 올리면 새로고침만으로 바로 반영됩니다. */
const CACHE = 'apt-dashboard-v9';            // v9 (2026.12): 휴대폰 새 화면 m.html · js/m-*.js · css/m.css 추가
const DATA_CACHE = 'apt-data-v1';          // 자료 파일 (파일마다 한 칸, 내용 지문이 바뀌면 새로 받아 덮어씀)

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== DATA_CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())
));

/* 자료 파일(…/data/…?v=지문): 지문이 같으면 저장해 둔 것을 바로 씀 → 서버 요청 0번.
   지문이 다르면 새로 받아 그 칸을 덮어씀(예전 판은 자동으로 사라짐). 인터넷이 끊기면 예전 판이라도 보여 줌.
   자료가 다른 주소(자료 저장소 apt-data 사이트)에 있어도 똑같이 동작합니다. */
async function dataFirst(req, url) {
  const v = url.searchParams.get('v');
  const key = url.origin + url.pathname;
  let c = null, hit = null;
  try { c = await caches.open(DATA_CACHE); hit = await c.match(key); } catch (e) { /* 저장 공간을 못 쓰면 그냥 받기 */ }
  if (hit && hit.headers.get('x-ver') === v) return hit;
  try {
    const res = await fetch(req);
    if (res.ok && c) {
      const body = await res.clone().blob();
      const h = new Headers(res.headers); h.set('x-ver', v);
      c.put(key, new Response(body, { status: 200, headers: h })).catch(() => {});
    }
    return res;
  } catch (e) {
    if (hit) return hit;
    throw e;
  }
}

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  const p = url.pathname;
  if (p.includes('/data/') && url.searchParams.has('v') && (url.origin === location.origin || url.hostname.endsWith('.github.io'))) {
    e.respondWith(dataFirst(e.request, url));
    return;
  }
  if (url.origin !== location.origin) return;      // 외부(카카오 등)는 건드리지 않음
  if (p.includes('/data/')) return;                // 지문 없이 받는 자료(상태 파일 등): 브라우저 기본 동작
  /* 화면 묶음(js/bundle.js?v=…, js/lazy-○○.js?v=…, css/bundle.css?v=…, 휴대폰 js/m-○○.js?v=… · css/m.css?v=…)·라이브러리·아이콘: 저장해 둔 걸 바로 씀 → 접속할 때 서버 요청 0번
     (묶음은 주소의 ?v= 가 파일 내용이 바뀔 때마다 달라지므로, 새 버전이 올라가면 index.html 이 새 주소를 가리켜 저절로 새로 받음) */
  const fixed = /\/(js\/(bundle|lazy-[\w-]+|m-[\w-]+)\.js|css\/(bundle|m)\.css)$/.test(p) ? url.searchParams.has('v') : (p.includes('/lib/') || p.includes('/icons/'));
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
