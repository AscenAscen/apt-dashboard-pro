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

  /** 지도 칸 안의 안내 글 요소. 지도를 만들면 칸 안이 비워지므로 요소를 기억해 두었다가 다시 붙여 씀
      (2026.12.25 고침: 두 번째부터는 요소가 없어서 멈추고, 지도가 새 조건으로 안 바뀌던 것) */
  const NOTES = new Map();
  function note(id, box) {
    let e = document.getElementById(id) || NOTES.get(id); if (!e) { e = document.createElement('p'); e.id = id; e.className = 'empty'; e.hidden = true; }
    NOTES.set(id, e); if (!e.isConnected) { e.hidden = true; e.style.cssText = 'z-index:5;background:color-mix(in srgb,var(--panel2,#1b1b1f) 82%,transparent)'; box.appendChild(e); } return e;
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

  /* ═════════ 라벨을 한 판에 모아 올리기 (2026.12.25 속도) ═════════
     카카오 CustomOverlay 는 하나 올릴 때마다, 또 지도가 움직일 때마다 크기를 재서 자리를 다시 잡음 → 라벨 수백 개를 따로따로 올리면 지도가 버벅임.
     → 크기 0인 빈 판 하나만 지도에 올리고 라벨은 그 안에 직접 놓음. 지도를 끌면 판째로 따라오고, 확대·축소했을 때만 라벨마다 위치를 다시 적음(크기는 재지 않음).
     쓰는 법은 CustomOverlay 와 같음: const ov = KMap.label({ position, content, xAnchor, yAnchor, zIndex, clickable }); ov.setMap(map) · getMap · setZIndex · setPosition …
     · 판은 층(zIndex 1~5 · 6~19 · 20~)과 누를 수 있는지에 따라 나뉨 → 동 번호·경계선 같은 다른 겹과의 위아래 순서가 예전과 같음. sheet: '이름' 을 주면 그 이름의 판 하나에만 모음 (층 = sheetZ) */
  const SHEETS = new WeakMap(), bandOf = (z) => (z >= 20 ? 20 : z >= 6 ? 6 : 1);
  class Sheet {
    constructor(map, z, click) {
      this.map = map; this.items = new Set(); this.lv = map.getLevel();
      const el = this.el = document.createElement('div'); el.className = 'kl-sheet'; el.style.cssText = 'position:relative;width:0;height:0';
      this.c = map.getCenter(); this.ov = new kakao.maps.CustomOverlay({ position: this.c, content: el, xAnchor: 0, yAnchor: 0, zIndex: z, clickable: click }); this.ov.setMap(map);
    }
    /** 판을 지금 지도 가운데로 옮기고, 라벨마다 판에서 떨어진 거리를 다시 적음 */
    seat() {
      const map = this.map, pr = map.getProjection(); this.lv = map.getLevel(); this.c = map.getCenter(); this.ov.setPosition(this.c);
      const a = pr.containerPointFromCoords(this.c); for (const L of this.items) L._at(pr, a);
    }
    /** 확대 단계가 바뀌었거나 위치가 어긋났으면 다시 */
    check() {
      if (!this.items.size) return; if (this.map.getLevel() !== this.lv) return this.seat();
      const pr = this.map.getProjection(), a = pr.containerPointFromCoords(this.c), L = this.items.values().next().value, p = pr.containerPointFromCoords(L.p);
      if (Math.abs(Math.round(p.x - a.x) - L.x) > 1 || Math.abs(Math.round(p.y - a.y) - L.y) > 1) this.seat();
    }
    add(L) {
      if (this.map.getLevel() !== this.lv) this.seat();
      const pr = this.map.getProjection(); this.items.add(L); L._at(pr, pr.containerPointFromCoords(this.c)); this.el.appendChild(L.w);
    }
    cut(L) { this.items.delete(L); L.w.remove(); }
  }
  function sheetOf(map, key, z, click) {
    let m = SHEETS.get(map);
    if (!m) { SHEETS.set(map, m = new Map()); const again = () => m.forEach(s => s.check()); kakao.maps.event.addListener(map, 'zoom_changed', again); kakao.maps.event.addListener(map, 'idle', again); }
    const k = `${key}|${z}|${click ? 1 : 0}`; let s = m.get(k); if (!s) m.set(k, s = new Sheet(map, z, click)); return s;
  }
  const FX = { 0: 'flex-start', 0.5: 'center', 1: 'flex-end' };
  class Label {
    constructor(o) {
      this.p = o.position; this.z = o.zIndex || 0; this.click = !!o.clickable; this.key = o.sheet || ''; this.sz = o.sheetZ || 0; this.x = this.y = NaN; this.m = this.s = null;
      const w = this.w = document.createElement('div'); w.className = 'kl'; w.style.cssText = `position:absolute;left:0;top:0;width:0;height:0;display:flex;white-space:nowrap;justify-content:${FX[o.xAnchor ?? 0.5]};align-items:${FX[o.yAnchor ?? 0.5]};z-index:${this.z}`;
      this.setContent(o.content); if (o.map) this.setMap(o.map);
    }
    setContent(c) { this.ct = c; if (typeof c === 'string') this.w.innerHTML = c; else { this.w.textContent = ''; if (c) this.w.appendChild(c); } const e = this.w.firstElementChild; if (e) e.style.flex = 'none'; }
    getContent() { return this.ct; }
    _at(pr, a) { const q = pr.containerPointFromCoords(this.p), x = Math.round(q.x - a.x), y = Math.round(q.y - a.y); if (x !== this.x || y !== this.y) { this.x = x; this.y = y; this.w.style.transform = `translate(${x}px,${y}px)`; } }
    _sheet() { return sheetOf(this.m, this.key, this.key ? this.sz : bandOf(this.z), this.click); }
    setMap(m) { m = m || null; if (m === this.m) return; if (this.s) { this.s.cut(this); this.s = null; } this.m = m; if (m) { this.s = this._sheet(); this.s.add(this); } }
    getMap() { return this.m; }
    setZIndex(z) { if (z === this.z) return; this.z = z; this.w.style.zIndex = z; if (this.m) { const s = this._sheet(); if (s !== this.s) { this.s.cut(this); this.s = s; s.add(this); } } }
    getZIndex() { return this.z; }
    setPosition(p) { this.p = p; if (this.s) { const pr = this.m.getProjection(); this._at(pr, pr.containerPointFromCoords(this.s.c)); } }
    getPosition() { return this.p; }
    setVisible(v) { this.w.style.visibility = v ? '' : 'hidden'; }
  }
  const label = (o) => new Label(o);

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

  return { ready, needKeyHtml, load, geocode, km, create, dot, line, circle, fit, category, keyword, keywordCount, LL, tag, label, note };
})();
