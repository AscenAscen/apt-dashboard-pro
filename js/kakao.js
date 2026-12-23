/* ─────────────────────────────────────────────────────────
   kakao.js — 카카오맵 공통 도구 (지도 불러오기, 주소→좌표, 거리, 선·원·점 그리기, 주변 장소 찾기)
   js/config.js 의 KAKAO_JS_KEY 에 카카오 JavaScript 키를 넣어야 동작합니다.
   카카오 정책상 검색 결과(좌표 등)는 저장하지 않고, 화면을 여는 동안에만 기억합니다.
   ───────────────────────────────────────────────────────── */
const KMap = (() => {
  let loading = null;
  const geoMemo = new Map();          // 이번 접속 동안만 기억

  const ready = () => !!CONFIG.KAKAO_JS_KEY;
  const needKeyHtml = '카카오맵을 쓰려면 <b>js/config.js</b> 의 <b>KAKAO_JS_KEY</b> 에 카카오 JavaScript 키를 넣어 주세요. (README 의 "카카오맵 연결" 참고)';

  /** 카카오 지도 SDK 불러오기 (한 번만) */
  function load() {
    if (!ready()) return Promise.reject(new Error('카카오 JavaScript 키가 설정되지 않았습니다.'));
    if (!loading) {
      loading = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${encodeURIComponent(CONFIG.KAKAO_JS_KEY)}&libraries=services&autoload=false`;
        s.onload = () => { try { kakao.maps.load(() => resolve(kakao)); } catch (e) { reject(e); } };
        s.onerror = () => { loading = null; reject(new Error('카카오맵을 불러오지 못했습니다. 키와 등록한 사이트 주소(도메인)를 확인하세요.')); };
        document.head.appendChild(s);
      });
    }
    return loading;
  }

  const LL = (p) => new kakao.maps.LatLng(p.lat, p.lng);

  /** 단지 → 좌표 {lat, lng, exact}. 지번 주소 → 단지명 검색 → 동 주소 순으로 시도 */
  async function geocode(r) {
    const id = `${r.code}|${r.key}`;
    if (geoMemo.has(id)) return geoMemo.get(id);
    if (r.nlat && r.nlng) { const p = { lat: +r.nlat, lng: +r.nlng, exact: true }; geoMemo.set(id, p); return p; }   // 네이버 단지 좌표가 있으면 그대로
    await load();
    const S = kakao.maps.services;
    const addr = (q) => new Promise(res => new S.Geocoder().addressSearch(q, (list, st) => res(st === S.Status.OK && list.length ? { lat: +list[0].y, lng: +list[0].x } : null)));
    const word = (q) => new Promise(res => new S.Places().keywordSearch(q, (list, st) => res(st === S.Status.OK && list.length ? { lat: +list[0].y, lng: +list[0].x } : null)));
    let p = r.jibun ? await addr(`${r.sido} ${r.sgg} ${r.dong} ${r.jibun}`) : null, exact = true;
    const ea = r.addr || (typeof Data !== 'undefined' && Data.extraOf ? (Data.extraOf(r.code, r.key) || {}).addr : '');
    if (!p && ea) p = await addr(String(ea).replace(/번지.*$/, '').replace(/\s*(일원|일대|외\s*\d+필지).*$/, '').trim());   // 실거래 없는 단지: K-apt·청약홈 주소
    if (!p) p = await word(`${r.sgg} ${r.dong} ${r.name}`);
    if (!p) { p = await addr(`${r.sido} ${r.sgg} ${r.dong}`); exact = false; }
    if (p) { p.exact = exact; geoMemo.set(id, p); }
    return p;
  }

  /** 두 좌표 사이 직선거리(km) */
  function km(a, b) {
    const rad = Math.PI / 180;
    const h = Math.sin((b.lat - a.lat) * rad / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin((b.lng - a.lng) * rad / 2) ** 2;
    return 2 * 6371 * Math.asin(Math.sqrt(h));
  }

  /** 지도 만들기 */
  function create(el, center, level = 5) {
    const map = new kakao.maps.Map(el, { center: LL(center), level });
    map._el = el;                                      // 이름표 자리 잡기(tidy)에서 지도 칸 크기를 잼
    map._zc = new kakao.maps.ZoomControl();            // 캡처 모드에서 숨겼다가 다시 달 수 있게 기억해 둠
    map.addControl(map._zc, kakao.maps.ControlPosition.RIGHT);
    return map;
  }

  /** 점 + 이름표. color 기본 빨강. 돌려받은 값의 remove() 로 지움. opt = { cls: 추가 모양 이름, onClick: 눌렀을 때 할 일 } */
  function dot(map, p, label, color = '#ff3b30', opt = {}) {
    const el = document.createElement('div');
    el.className = 'kdot' + (opt.cls ? ' ' + opt.cls : '');
    if (opt.onClick) { el.classList.add('click'); el.onclick = opt.onClick; }    // 누를 수 있는 점 (랜드마크)
    el.innerHTML = `<i style="background:${color}"></i>${label ? `<span>${U.esc(label)}</span>` : ''}`;
    const ov = new kakao.maps.CustomOverlay({ position: LL(p), content: el, yAnchor: 0.5, xAnchor: 0, zIndex: 5 });
    ov.setMap(map);
    const off = label ? tag(map, { p, el, lab: el.lastElementChild, dot: el.firstElementChild }) : () => {};
    return { remove: () => { off(); ov.setMap(null); } };
  }

  /** 점선 + 가운데 거리 표시 */
  function line(map, a, b, color = '#ff3b30', text) {
    const pl = new kakao.maps.Polyline({ path: [LL(a), LL(b)], strokeWeight: 3, strokeColor: color, strokeOpacity: 0.9, strokeStyle: 'shortdash' });
    pl.setMap(map);
    const d = km(a, b);
    const el = document.createElement('div');
    el.className = 'klabel';
    el.textContent = text || `${d.toFixed(1)}km`;
    el.insertAdjacentHTML('afterbegin', `<i style="background:${color}"></i>`);          // 자리를 옮겨도 어느 선의 거리인지 보이게 선 색 점을 붙임
    const m = { lat: (a.lat + b.lat) / 2, lng: (a.lng + b.lng) / 2 };
    const ov = new kakao.maps.CustomOverlay({ position: LL(m), content: el, yAnchor: 0.5, zIndex: 4 });
    ov.setMap(map);
    const off = tag(map, { p: m, el });
    return { km: d, remove: () => { off(); pl.setMap(null); ov.setMap(null); } };
  }

  /* ═════════ 이름표·거리표가 서로 겹치지 않게 (2026.12.24) ═════════
     그래프 비교 · 한 단지 입지 · 비교표 지도: 겹칠 때만 빈자리로 옮기고, 점에서 멀어지면 가는 선으로 이음 (자리 계산은 js/labfree.js)
     t = { p: 좌표, el: 지도에 올린 요소, lab?: 옮길 이름표, dot?: 점 모양 요소(가리면 안 됨), push?: 1 이면 점끼리도 겹치지 않게 살짝 벌림 } → 지울 때 부를 함수를 돌려줌 */
  const TAGS = new WeakMap();
  function tag(map, t) {
    let g = TAGS.get(map);
    if (!g) { TAGS.set(map, g = { s: new Set(), t: 0 }); try { kakao.maps.event.addListener(map, 'idle', () => soon(map)); } catch (e) { /* 이벤트를 못 달면 처음 한 번만 정리 */ } }
    g.s.add(t); soon(map);
    return () => { if (g.s.delete(t)) soon(map); };
  }
  function soon(map) { const g = TAGS.get(map); if (!g) return; clearTimeout(g.t); g.t = setTimeout(() => { try { tidy(map, g); } catch (e) { console.warn('[지도 이름표]', e); } }, 30); }
  function tidy(map, g) {
    const box = map._el; if (!box || typeof LabFree === 'undefined') return;
    const B = box.getBoundingClientRect(), W = B.width, H = B.height; if (!W || !H) return;
    const pr = map.getProjection(), list = [...g.s].filter(t => t.el.isConnected), rel = (r) => ({ x0: r.left - B.left, y0: r.top - B.top, x1: r.right - B.left, y1: r.bottom - B.top });
    for (const t of list) { (t.lab || t.el).style.translate = ''; t.el.style.translate = ''; if (t.ln) { t.ln.remove(); t.ln = null; } }
    /* ① 점(번호)끼리 겹치면 살짝 벌림 */
    const ps = list.filter(t => t.push).map(t => { const r = rel(t.dot.getBoundingClientRect()); return { t, x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2, d: r.x1 - r.x0, a: 0, b: 0 }; });
    for (let k = 0; k < 12; k++) for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
      const A = ps[i], C = ps[j], dx = C.x + C.a - A.x - A.a, dy = C.y + C.b - A.y - A.b, d = Math.hypot(dx, dy), need = (A.d + C.d) / 2 + 1; if (d >= need) continue;
      const ux = d > .5 ? dx / d : 1, uy = d > .5 ? dy / d : 0, m = (need - d) / 2; A.a -= ux * m; A.b -= uy * m; C.a += ux * m; C.b += uy * m;
    }
    for (const q of ps) if (Math.abs(q.a) + Math.abs(q.b) > .5) q.t.el.style.translate = `${q.a.toFixed(1)}px ${q.b.toFixed(1)}px`;
    /* ② 이름표·거리표: 점·버튼 자리를 피해서 */
    const zones = list.filter(t => t.dot).map(t => rel(t.dot.getBoundingClientRect()));
    (box.closest('.lk-host') || box.parentElement || box).querySelectorAll('.lk-btn, .lk-legend').forEach(e => { if (e.offsetWidth) zones.push(rel(e.getBoundingClientRect())); });
    zones.push(...LabFree.zoomZones(map, W, H));
    const its = [];
    for (const t of list) {
      const lab = t.lab || (t.dot ? null : t.el); if (!lab) continue;
      const q = pr.containerPointFromCoords(LL(t.p)), r = rel(lab.getBoundingClientRect()), w = r.x1 - r.x0, h = r.y1 - r.y0;
      if (!w || q.x < 0 || q.y < 0 || q.x > W || q.y > H) continue;
      const c = t.dot ? rel(t.dot.getBoundingClientRect()) : null;
      its.push({ t, lab, r, x: c ? (c.x0 + c.x1) / 2 : q.x, y: c ? (c.y0 + c.y1) / 2 : q.y, rad: c ? (c.x1 - c.x0) / 2 : 0, mid: t.dot ? 0 : 1, f: [[w, h, 0]], at: [r.x0, r.y0, 0] });
    }
    its.sort((a, b) => a.mid - b.mid);                                   // 이름표 먼저, 거리표 나중
    const hit = (a, b) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 1 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 1;
    const bad = its.some((a, i) => a.r.x0 < 0 || a.r.y0 < 0 || a.r.x1 > W || a.r.y1 > H || zones.some(z => hit(a.r, z)) || its.some((b, j) => j > i && hit(a.r, b.r)));
    if (!bad) return;                                                    // 겹친 게 없으면 원래 자리 그대로
    const R = LabFree.arrange({ W, H, zones, items: its, ms: 40, up: 14 }); if (!R) return;
    its.forEach((it, i) => {
      const q = R.at[i], k = it.t.lab && it.lab.offsetWidth ? (it.r.x1 - it.r.x0) / it.lab.offsetWidth : 1;      // 🏷 라벨 크기 조절(scale)이 걸려 있으면 그만큼 나눔
      const dx = q.x0 - it.r.x0, dy = q.y0 - it.r.y0; if (Math.abs(dx) + Math.abs(dy) > .5) it.lab.style.translate = `${(dx / k).toFixed(1)}px ${(dy / k).toFixed(1)}px`;
      if (it.mid) return;
      const nx = Math.max(q.x0, Math.min(it.x, q.x1)), ny = Math.max(q.y0, Math.min(it.y, q.y1)), L = Math.hypot(nx - it.x, ny - it.y) - it.rad; if (L < 9) return;
      const E = rel(it.t.el.getBoundingClientRect()), ang = Math.atan2(ny - it.y, nx - it.x), ln = document.createElement('u'); ln.className = 'kdl';
      ln.style.cssText = `left:${((it.x + Math.cos(ang) * it.rad - E.x0) / k).toFixed(1)}px;top:${((it.y + Math.sin(ang) * it.rad - E.y0) / k).toFixed(1)}px;width:${(L / k).toFixed(1)}px;rotate:${(ang * 180 / Math.PI).toFixed(1)}deg`;
      it.t.el.appendChild(ln); it.t.ln = ln;
    });
  }

  /** 반경 원 (radius: m) */
  function circle(map, p, radius, color = '#4f9cff', fill = 0.08) {
    const c = new kakao.maps.Circle({ center: LL(p), radius, strokeWeight: 2, strokeColor: color, strokeOpacity: 0.9, strokeStyle: 'dashed', fillColor: color, fillOpacity: fill });
    c.setMap(map);
    return { remove: () => c.setMap(null) };
  }

  /** 여러 좌표가 한눈에 들어오게 지도 범위 맞추기 */
  function fit(map, points) {
    const b = new kakao.maps.LatLngBounds();
    points.forEach(p => b.extend(LL(p)));
    map.setBounds(b, 60, 60, 60, 60);
  }

  /** 반경 안 카테고리 장소 수와 가까운 순 목록(최대 15개) */
  function category(code, p, radius) {
    const S = kakao.maps.services;
    return new Promise(res => new S.Places().categorySearch(code, (list, st, page) => {
      if (st === S.Status.OK) res({ count: page.totalCount, list });
      else res({ count: 0, list: [] });
    }, { location: LL(p), radius, sort: S.SortBy.DISTANCE }));
  }

  /** 키워드로 가까운 장소 찾기 */
  function keyword(q, p, radius) {
    const S = kakao.maps.services;
    return new Promise(res => new S.Places().keywordSearch(q, (list, st) => res(st === S.Status.OK ? list : []), { location: LL(p), radius, sort: S.SortBy.DISTANCE }));
  }

  /** 키워드로 찾은 장소 수 (반경 안) */
  function keywordCount(q, p, radius) {
    const S = kakao.maps.services;
    return new Promise(res => new S.Places().keywordSearch(q, (list, st, page) => res(st === S.Status.OK ? page.totalCount : 0), { location: LL(p), radius }));
  }

  return { ready, needKeyHtml, load, geocode, km, create, dot, line, circle, fit, category, keyword, keywordCount, LL, tag };
})();
