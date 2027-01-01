/* ─────────────────────────────────────────────────────────
   m-map.js — 휴대폰 새 화면의 [지도] (2026.12 · M3-1)
   · 카카오 지도 한 개를 화면 가득. 하단 메뉴는 지도에서만 작게 접힘
   · 겹(위쪽 칩): 단지 · 내 호가 · 트래킹 · 공급(입주 예정) · 학교 · 마트
     - 단지 위치는 네이버 단지 목록(data/naver)의 좌표를 씀 → 카카오 주소 찾기 호출이 거의 없어 빠름
       (네이버 목록이 없는 지역의 트래킹 단지만 카카오로 위치를 찾음 · 좌표는 저장하지 않음 — 카카오 약관)
     - 내 호가: 시세트래킹·한판정리에 적은 가장 최근 매매 호가를 라벨 아래 금색으로
     - 겹치는 라벨은 작은 점으로 (트래킹 단지 · 세대수 큰 단지가 먼저)
   · 오른쪽 도구: 내 위치(실시간 · js/m-locate.js) · 필터(세대수·연식·종류) · 임장 모드(M3-2)
   · 라벨을 누르면 아래 요약 카드(2026.12.21 3차) → 위로 올리면 단지 상세 창 (실거래 그래프·전고점·내 호가 입력)
   · [가격] 칩: 확대했을 때 라벨에 최근 매매·전세 실거래 + 전고점 대비 % · 필터에 매매가(1억 단위) 범위
   · 임장 모드의 [단지 끄기] (2027.01.02): 단지 라벨·공급을 겹 설정과 상관없이 한 번에 모두 숨김 (임장 모드를 끝내면 다시 보임)
   · 임장 모드의 [가격 끄기] (2027.01.02): 라벨에서 실거래·호가만 숨기고 이름·연식·세대수는 남김 (어떤 단지가 보이는지는 그대로)
   저장: apt.m.map (지도 위치·겹·필터 — 이 기기)
   ───────────────────────────────────────────────────────── */
(() => {
  const { esc, I } = M;
  const $ = (s, r = document) => r.querySelector(s);
  const toast = (t) => U.toast(t);
  const SK = 'apt.m.map';
  const DEF = { view: null, ly: { cx: 1, pr: 1, my: 1, trk: 1, sup: 0, sch: 0, mart: 0 }, f: { hh: 300, age: 0, kinds: ['A01', 'A04', 'B01'], pmin: 0, pmax: 0 } };
  const LAYERS = [['cx', '단지'], ['pr', '가격'], ['my', '내 호가'], ['trk', '트래킹'], ['sup', '공급'], ['sch', '학교'], ['mart', '마트']];
  const KIND = { A04: '재건축', B01: '분양권' };
  /* 새 라벨 (js/cxlabels.js · 2026.12.23) — 🏷 라벨에서 디자인을 고른 동안만 켜짐. 기존 라벨이면 아래 코드는 예전 그대로 */
  const CL = typeof CxLabels !== 'undefined' ? CxLabels : null;
  const clOn = () => !!CL && CL.active('m');
  const clAll = (x) => CL.quotes(x, (g) => { const pr = M.priceNow(x.code, x.key); return (pr && pr.gs[g] && pr.gs[g].rent) || null; });
  const clRows = (x) => CL.filter(clAll(x), CL.cfg('m'));
  const NOW_Y = new Date().getFullYear(), NOW_YM = NOW_Y * 100 + new Date().getMonth() + 1;
  const CX_LV = 6, POI_LV = 4, SUP_LV = 8, MAX_LABELS = 260, PR_LV = 4;   // PR_LV: 이만큼 확대했을 때만 라벨에 가격 (2026.12.21)
  let st = null, root = null, map = null, geocoder = null, places = null, idleT = null, seq = 0;
  const ovs = new Map();          // id → { ov, el, x }
  const geoPos = new Map();       // 네이버 좌표 없는 트래킹 단지의 위치 (이번 접속 동안만)
  const lyOvs = { sup: new Map(), sch: new Map(), mart: new Map() };
  let hideCx = false;                                                   // 임장 모드 [단지 끄기] — 겹 설정(st.ly)은 그대로 두고 잠시 숨기기만 함
  let hidePr = false; const PR_LY = ['pr', 'my'];                       // 임장 모드 [가격 끄기] — 라벨에서 가격만 숨김
  const CX_LY = ['cx', 'pr', 'my', 'trk', 'sup'];                       // [단지 끄기]에 함께 숨는 겹 (학교·마트는 남음)
  let supItems = null; const supPos = new Map(); const prDone = new Set();   // 가격을 받아 둔 지역

  const load = () => { const v = Store.get(SK, null) || {}; st = { view: v.view || null, ly: Object.assign({}, DEF.ly, v.ly || {}), f: Object.assign({}, DEF.f, v.f || {}) }; };
  const save = () => Store.set(SK, st);
  const eok = (v) => (v == null ? '' : `${+(v / 10000).toFixed(2)}억`);
  const eokS = (v) => (v == null ? '' : `${+(v / 10000).toFixed(1)}억`);              // 라벨용 짧게 (9.2억)
  const pRange = () => (st.f.pmin || st.f.pmax ? [(st.f.pmin || 0) * 10000, st.f.pmax ? st.f.pmax * 10000 : Infinity] : null);   // 가격대 필터 (만원)

  /* ── 내 기록 (트래킹 · 한판정리) → 단지별 가장 최근 매매 호가 ── */
  let mine = new Map(), trkSet = new Set(), mineKey = null, trkPos = null;
  function refreshMine() {
    const k = [Store.raw('apt.tracking.v1'), Store.raw('apt.onepan.v1'), Tracking.all().length];
    if (mineKey && k.every((x, i) => x === mineKey[i])) return;                 // 기록이 그대로면 다시 훑지 않음 (지도를 움직일 때마다 하던 일)
    mineKey = k; mine = new Map(); trkSet = new Set(); trkPos = null;
    const put = (id, s, ym, g, src) => { if (s == null) return; const o = mine.get(id); if (!o || ym > o.ym) mine.set(id, { s, ym, g, src }); };
    try {
      for (const it of Tracking.all()) {
        const id = `${it.code}|${it.key}`; trkSet.add(id);
        const ym = Object.keys(it.quotes || {}).map(Number).filter(y => it.quotes[y] && it.quotes[y].s != null).sort((a, b) => b - a)[0];
        if (ym) put(id, it.quotes[ym].s, ym, it.g, '트래킹');
      }
    } catch (e) { /* 무시 */ }
    try {
      const items = Store.view('apt.onepan.v1', {}) || {};
      for (const it of Object.values(items)) {
        if (!it || !it.code || !it.key) continue;
        for (const g of Object.keys(it.h || {})) { const H = it.h[g], ym = Object.keys(H || {}).map(Number).filter(y => H[y] && H[y].s != null).sort((a, b) => b - a)[0]; if (ym) put(`${it.code}|${it.key}`, H[ym].s, ym, +g, '한판'); }
      }
    } catch (e) { /* 무시 */ }
  }

  /* ── 지도 만들기 ── */
  async function makeMap(el) {
    await KMap.load();
    const v = st.view || (() => { const t = Tracking.all().find(x => x.code); return null; })() || { lat: 37.3943, lng: 126.9568, level: 5 };     // 처음: 평촌
    map = new kakao.maps.Map(el, { center: new kakao.maps.LatLng(v.lat, v.lng), level: v.level || 5 });
    geocoder = new kakao.maps.services.Geocoder();
    places = new kakao.maps.services.Places(map);
    kakao.maps.event.addListener(map, 'idle', onIdle);
    kakao.maps.event.addListener(map, 'click', () => { if (M.closePeek) M.closePeek(); });   // 지도 빈 곳을 누르면 요약 카드 닫기
    kakao.maps.event.addListener(map, 'zoom_changed', () => { if (root) root.dataset.lv = map.getLevel(); declutterSoon(40); });      // 확대·축소하면 있던 라벨부터 바로 다시 놓음 (새 라벨은 잠시 뒤 drawCx)
    root.dataset.lv = map.getLevel();
    onIdle();
    if (M.Loc) M.Loc.attach(map);                           // 내 위치 실시간 표시 (js/m-locate.js)
    if (M.imjMapReady) M.imjMapReady();
    if (M.pendingFocus) { const f = M.pendingFocus; M.pendingFocus = null; setTimeout(() => focus(f), 50); }   // 검색에서 [지도]로 왔을 때                     // 임장 모드가 켜져 있던 채로 왔으면 다시 켬
  }
  function onIdle() {
    if (!map) return;
    const c = map.getCenter(); st.view = { lat: c.getLat(), lng: c.getLng(), level: map.getLevel() }; save();
    clearTimeout(idleT); idleT = setTimeout(() => { drawCx(); drawLayers(); }, 250);
  }
  const bounds = () => { const b = map.getBounds(), sw = b.getSouthWest(), ne = b.getNorthEast(); return { s: sw.getLat(), w: sw.getLng(), n: ne.getLat(), e: ne.getLng() }; };
  const inB = (b, lat, lng, pad = 0) => lat >= b.s - pad && lat <= b.n + pad && lng >= b.w - pad && lng <= b.e + pad;

  /* ── 단지 라벨 ── */
  function passes(x, id) {
    if (trkSet.has(id) && st.ly.trk) return true;                       // 트래킹 단지는 필터와 상관없이
    const f = st.f;
    if (f.kinds.length && !f.kinds.includes(x.kind || 'A01')) return false;
    if (f.hh && (!x.hh || x.hh < f.hh)) return false;
    if (f.age && (!x.yr || NOW_Y - x.yr > f.age)) return false;
    return true;
  }
  function labelHtml(x, id) {
    if (clOn()) return clLabel(x, id);
    const my = st.ly.my && !hidePr ? mine.get(id) : null, trk = st.ly.trk && trkSet.has(id);
    const yy = x.yr ? `'${String(x.yr).slice(2)}` : '', hh = x.hh ? (+x.hh).toLocaleString() : '';
    const pr = st.ly.pr && !hidePr && map && map.getLevel() <= PR_LV ? M.priceNow(x.code, x.key) : null;
    const pl = pr && (pr.sale || pr.rent) ? `<em class="mk-p">${pr.sale ? `<b class="s">매 ${eokS(pr.sale.price)}</b>` : ''}${pr.rent ? `<b class="r">전 ${eokS(pr.rent.price)}</b>` : ''}</em>${pr.drop != null && pr.sale ? `<em class="mk-d ${pr.drop >= 0.05 ? 'up' : pr.drop <= -0.05 ? 'dn' : ''}">전고 ${pr.drop > 0 ? '+' : ''}${pr.drop.toFixed(0)}%</em>` : ''}` : '';
    return `<div class="mk${trk ? ' trk' : ''}${my ? ' my' : ''}${pl ? ' hasp' : ''}"><b>${trk ? '★ ' : ''}${esc(x.nvName || x.name)}</b><span>${[yy, hh].filter(Boolean).join(' · ')}${KIND[x.kind] ? ` · ${KIND[x.kind]}` : ''}</span>${pl}${my ? `<i>${eok(my.s)}<small> ${my.ym % 100}월 호가</small></i>` : ''}</div>`;
  }
  const freeOn = () => !!CL && typeof LabFree !== 'undefined' && !!CL.cfg('m').fr;       // 라벨을 숨기지 않고 빈자리로 펼치기 (js/labfree.js)
  let free = null, allC = [];
  function clLabel(x, id) {
    const o = CL.cfg('m'), trk = st.ly.trk && trkSet.has(id), q = CL.pack({ nm: x.nvName || x.name, star: trk, yr: x.yr, hh: x.hh, kt: KIND[x.kind] }, hidePr ? [] : clRows(x), o.max);
    const near = freeOn() || (map && map.getLevel() <= PR_LV);          // 멀리서는 이름만, 확대하면 평형별 호가까지 (모두 펼치기일 땐 자리에 맞춰 js/labfree.js 가 고름)
    if (freeOn()) return `<div class="clw${trk ? ' trk' : ''}" style="--clc:${CL.tone(q, o.ds)};--clz:${o.sz}"><div class="cl-fu">${CL.render(o.ds, q, o)}</div><div class="cl-on">${CL.short(o.ds, q, o)}</div><div class="cl-nm">${CL.nameOnly(o.ds, q)}</div></div>`;
    return `<div class="clw${trk ? ' trk' : ''}" style="--clc:${CL.tone(q, o.ds)};--clz:${o.sz}">${near ? CL.render(o.ds, q, o) : CL.nameOnly(o.ds, q)}</div>`;
  }
  /** 내용이 그대로면 다시 그리지 않음 (라벨 크기도 전에 잰 값을 씀 — js/labfree.js measure) */
  const putHtml = (el, h) => { if (el._lfH === h) return; el.innerHTML = h; el._lfH = h; el._lfS = null; };
  async function drawCx() {
    const my = ++seq, lv = map.getLevel(), b = bounds();
    if (hideCx) { for (const o of ovs.values()) o.ov.setMap(null); ovs.clear(); allC = []; if (free) { free.clear(); free = null; } hint(''); return; }
    refreshMine();
    const cl = clOn(), clc = cl ? CL.cfg('m') : null, clF = cl && CL.filtering(clc); if (cl) CL.fresh();
    const want = new Map();
    let list = [];
    try { list = Finder.all(); } catch (e) { list = []; }
    if (!list.length) { hint('단지 목록을 불러오는 중…'); try { await Finder.load(); } catch (e) { /* 무시 */ } if (my !== seq) return; list = Finder.all(); }
    const rg0 = !cl && pRange(), showAll = st.ly.cx && (lv <= CX_LV || (freeOn() && !rg0));       // 모두 펼치기: 멀리서도 단지를 세어 동별로 묶어 보임
    const pad = (b.n - b.s) * 0.1;
    for (const x of list) {
      if (!x.nlat || !x.nlng || !inB(b, +x.nlat, +x.nlng, pad)) continue;             // 화면 밖부터 먼저 거름 (전국 4만여 곳)
      const id = `${x.code}|${x.key}`, special = (st.ly.trk && trkSet.has(id)) || (!cl && st.ly.my && mine.has(id));
      if (!showAll && !special && !(cl && st.ly.cx)) continue;
      if (cl && !special) {                                              // 새 라벨: 매매 호가가 있는 단지는 세대수·연식 필터와 상관없이 보임 · 없으면 "전체 단지"일 때만
        if (clRows(x).length) { want.set(id, { x, lat: +x.nlat, lng: +x.nlng }); continue; }
        if (clc.only || clF || !showAll) continue;
      }
      if (!passes(x, id) && !special) continue;
      want.set(id, { x, lat: +x.nlat, lng: +x.nlng });
    }
    // 네이버 좌표가 없는 트래킹 단지: 카카오로 위치 찾기 (이번 접속 동안만 기억)
    if (st.ly.trk) {
      if (!trkPos || trkPos.list !== list) { trkPos = new Set(); trkPos.list = list; for (const x of list) if (x.nlat) { const id = `${x.code}|${x.key}`; if (trkSet.has(id)) trkPos.add(id); } }      // 네이버 좌표를 아는 트래킹 단지 (한 번만 찾아 둠)
      const missing = Tracking.all().filter(it => { const id = `${it.code}|${it.key}`; return !want.has(id) && !trkPos.has(id); });
      for (const it of missing.slice(0, 20)) {
        const id = `${it.code}|${it.key}`;
        let p = geoPos.get(id);
        if (p === undefined) { p = await KMap.geocode({ code: it.code, sido: it.sido, sgg: it.sgg, dong: it.dong, jibun: it.jibun, name: it.name }).catch(() => null); geoPos.set(id, p || null); if (my !== seq) return; }
        if (p && inB(b, p.lat, p.lng, pad)) want.set(id, { x: { code: it.code, key: it.key, name: it.name, sido: it.sido, sgg: it.sgg, dong: it.dong, jibun: it.jibun, yr: +it.buildYear || null, hh: +it.households || null }, lat: p.lat, lng: p.lng });
      }
    }
    // 가격대 필터 (최근 매매 실거래 · 트래킹·내 호가 단지는 늘 보임) — 이 화면의 지역 실거래를 한 번에 받아 거름
    const rg = cl ? null : pRange();
    if (rg && want.size) {
      const codes = [...new Set([...want.values()].map(w => w.x.code))];
      try { await Promise.all(codes.map(c => M.regionPrices(c))); } catch (e) { /* 무시 */ }
      if (my !== seq) return;
      for (const [id, w] of want) {
        if ((st.ly.trk && trkSet.has(id)) || (st.ly.my && mine.has(id))) continue;
        const pr = M.priceNow(w.x.code, w.x.key), v = pr && pr.sale ? pr.sale.price : null;
        if (v == null || v < rg[0] || v > rg[1]) want.delete(id);
      }
    }
    // 네이버 단지 하나가 실거래 단지 둘 이상에 이어지면 똑같은 라벨이 여러 개 생김 → 하나만 (트래킹·내 호가 단지 먼저)
    const byNv = new Map();
    for (const [id, w] of want) { const k = w.x.nv && `${w.x.nv}`; if (!k) continue; const o = byNv.get(k); if (!o) { byNv.set(k, id); continue; } const keepNew = prio(w.x, id) > prio(want.get(o).x, o); want.delete(keepNew ? o : id); if (keepNew) byNv.set(k, id); }
    // 너무 많으면 세대수 큰 순으로 자름 (특별 단지는 늘 포함)
    let ids = [...want.keys()];
    allC = freeOn() ? ids.map(id => { const w = want.get(id); return { lat: w.lat, lng: w.lng, dong: w.x.dong, sgg: w.x.sgg, sido: w.x.sido }; }) : [];
    if (ids.length > MAX_LABELS) ids = ids.sort((a, b2) => prio(want.get(b2).x, b2) - prio(want.get(a).x, a)).slice(0, MAX_LABELS);
    const keep = new Set(ids);
    for (const [id, o] of ovs) if (!keep.has(id)) { o.ov.setMap(null); ovs.delete(id); }
    for (const id of ids) {
      const w = want.get(id); let o = ovs.get(id);
      if (!o) {
        const el = document.createElement('div'); el.className = freeOn() ? 'mkw lf-new' : 'mkw';       // 자리를 정한 뒤에 보여 줌
        el.addEventListener('click', (e) => { e.stopPropagation(); openCx(w.x); });
        const ov = KMap.label({ position: new kakao.maps.LatLng(w.lat, w.lng), content: el, yAnchor: 1, xAnchor: 0.5, clickable: true, zIndex: 3 });      // 라벨을 한 판에 모음 (js/kakao.js)
        ov.setMap(map); o = { ov, el, x: w.x, p: { lat: w.lat, lng: w.lng } }; ovs.set(id, o);
      }
      putHtml(o.el, labelHtml(w.x, id));
    }
    if (!hidePr && (cl ? clc.rent || clc.inv : st.ly.pr) && lv <= (cl && freeOn() ? 5 : PR_LV) && ids.length) {                       // 라벨 가격: 이 화면의 지역 실거래를 한 번에 받아 라벨을 다시 그림
      const src = cl ? ids.filter(id => ovs.get(id) && clRows(ovs.get(id).x).some(r => r.need)) : ids;   // 새 라벨은 전세 호가가 없는 평형이 있을 때만 실거래를 받음
      const codes = [...new Set(src.map(id => ovs.get(id) && ovs.get(id).x.code).filter(Boolean))].filter(c => !prDone.has(c));
      if (codes.length) Promise.all(codes.map(c => M.regionPrices(c).then(() => prDone.add(c)).catch(() => {}))).then(() => {
        if (my !== seq || !map) return;
        for (const [id, o] of ovs) putHtml(o.el, labelHtml(o.x, id));
        declutter();
      });
    }
    if (cl && st.ly.cx && (clc.only || clF)) hint(ids.length ? '' : !CL.hasOp() ? '한판정리에 넣은 호가가 없어요. 🏷 라벨에서 [전체 단지]를 눌러 보세요' : '이 근처에는 조건에 맞는 매매 호가가 없어요');
    else hint(!st.ly.cx ? '' : lv > CX_LV && !showAll ? (ids.length ? '확대하면 모든 단지 라벨이 보여요' : '지도를 확대하면 단지가 보여요') : !ids.length ? '이 근처는 네이버 단지 목록이 없거나 필터에 맞는 단지가 없어요' : '');
    declutter();
  }
  const prio = (x, id) => (trkSet.has(id) ? 1e7 : 0) + (mine.has(id) ? 5e6 : 0) + (+x.hh || 0);      // (새 라벨도 같은 순서: 트래킹 → 호가 있는 단지 → 세대수)
  function declutterSoon(ms) { clearTimeout(declutterSoon.t); declutterSoon.t = setTimeout(() => { if (map && freeOn() && ovs.size) declutter(); }, typeof ms === 'number' ? ms : 120); }
  function declutter() {
    const box = $('#mMap') && $('#mMap').getBoundingClientRect(); if (!box) return;
    const items = [...ovs.entries()].map(([id, o]) => ({ id, o })).sort((a, b) => prio(b.o.x, b.id) - prio(a.o.x, a.id));
    if (freeOn()) {
      if (!free) free = LabFree.create({ map: () => map, box: () => $('#mMap'), groupLv: 6, redo: declutterSoon, z: () => (root && root.classList.contains('imj-on') ? 10 : LabFree.LAB_Z),      // 임장 모드에서는 그린 점·선이 라벨 위로
        zones: () => [...document.querySelectorAll('.map-top .m-search, .map-top .m-chips, .map-tools, #mNav, #mMapHint, .ij-ui > *')] });
      const cl = clOn();
      free.run(items.map(({ id, o }) => { o.el.classList.remove('mini'); return { id, el: o.el, ov: o.ov, lat: o.p.lat, lng: o.p.lng, pri: prio(o.x, id), modes: cl ? [0, 1, 2] : o.el.querySelector('.mk-p') ? [0, 1, 2] : [0, 2], color: cl ? o.el.firstElementChild.style.getPropertyValue('--clc') : trkSet.has(id) ? '#2FBF7A' : '#334155', dong: o.x.dong, sgg: o.x.sgg, sido: o.x.sido }; }), allC.length > items.length ? allC : null);
      return;
    }
    if (free) { free.clear(); free = null; for (const o of ovs.values()) LabFree.reset(o.el); }
    const placed = [];
    for (const { id, o } of items) {
      o.el.classList.remove('mini');
      const r = o.el.getBoundingClientRect();
      if (r.right < box.left || r.left > box.right || r.bottom < box.top || r.top > box.bottom) continue;
      const hit = placed.some(q => !(r.right < q.left - 1 || r.left > q.right + 1 || r.bottom < q.top - 1 || r.top > q.bottom + 1));
      if (hit) o.el.classList.add('mini'); else placed.push(r);
      o.ov.setZIndex(hit ? 1 : trkSet.has(id) ? 6 : mine.has(id) ? 5 : 3);
    }
  }
  /** 라벨 누르기 → 아래 요약 카드 (2026.12.21 3차 · 위로 올리면 전체 창) */
  function openCx(x) {
    if (M.peekComplex) return M.peekComplex({ code: x.code, key: x.key, name: x.name, nvName: x.nvName, sido: x.sido, sgg: x.sgg, dong: x.dong, jibun: x.jibun, yr: x.yr, hh: x.hh, nv: x.nv, kind: x.kind, nlat: x.nlat, nlng: x.nlng, g: (mine.get(`${x.code}|${x.key}`) || {}).g });
    M.openComplex({ code: x.code, key: x.key, name: x.name, nvName: x.nvName, sido: x.sido, sgg: x.sgg, dong: x.dong, jibun: x.jibun, yr: x.yr, hh: x.hh, nv: x.nv, kind: x.kind, g: (mine.get(`${x.code}|${x.key}`) || {}).g });
  }

  /* ── 겹: 공급(입주 예정) · 학교 · 마트 ── */
  function poi(p, cls, title, sub) {
    const el = document.createElement('div'); el.className = 'poi ' + cls;
    el.innerHTML = `<span class="poi-ic">${cls === 'p-sup' ? '🏗' : cls === 'p-mart' ? '🛒' : /초등/.test(title) ? '초' : /중학/.test(title) ? '중' : /고등/.test(title) ? '고' : '학'}</span><span class="poi-tx"><b>${esc(title)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span>`;
    el.addEventListener('click', (e) => { e.stopPropagation(); el.classList.toggle('open'); });
    const ov = new kakao.maps.CustomOverlay({ position: new kakao.maps.LatLng(p.lat, p.lng), content: el, yAnchor: 0.5, xAnchor: 0.5, clickable: true, zIndex: 2 });
    ov.setMap(map); return ov;
  }
  function lySync(k, list) {
    const M2 = lyOvs[k], want = new Set(list.map(x => x.id));
    for (const [id, ov] of M2) if (!want.has(id)) { ov.setMap(null); M2.delete(id); }
    for (const x of list) if (!M2.has(x.id)) M2.set(x.id, x.make());
  }
  const lyClear = (k) => lySync(k, []);
  function catAll(code) {
    return new Promise((res) => {
      const out = [];
      places.categorySearch(code, (data, status, pg) => {
        if (status === kakao.maps.services.Status.OK) out.push(...data);
        if (status === kakao.maps.services.Status.OK && pg && pg.hasNextPage && pg.current < 3) pg.nextPage(); else res(out);
      }, { useMapBounds: true });
    });
  }
  function regionCode(lat, lng) {
    return new Promise((res) => geocoder.coord2RegionCode(lng, lat, (rs, s) => { if (s !== kakao.maps.services.Status.OK) return res(null); const b = rs.find(x => x.region_type === 'B') || rs[0]; res(b ? String(b.code || '').slice(0, 5) : null); }));
  }
  async function drawLayers() {
    const my = seq, lv = map.getLevel();
    try {
      if (st.ly.sch && lv <= POI_LV) { const r = await catAll('SC4'); if (my !== seq) return; lySync('sch', r.filter(x => /초등|중학/.test(x.place_name)).map(x => ({ id: x.id, make: () => poi({ lat: +x.y, lng: +x.x }, 'p-sch', x.place_name, '') }))); } else lyClear('sch');
      if (st.ly.mart && lv <= POI_LV) { const r = await catAll('MT1'); if (my !== seq) return; lySync('mart', r.filter(x => /대형마트|이마트|홈플러스|롯데마트|코스트코|트레이더스/.test((x.category_name || '') + x.place_name)).map(x => ({ id: x.id, make: () => poi({ lat: +x.y, lng: +x.x }, 'p-mart', x.place_name, '') }))); } else lyClear('mart');
      if (st.ly.sup && !hideCx && lv <= SUP_LV) await supLayer(my); else lyClear('sup');
    } catch (e) { console.error(e); }
  }
  async function supLayer(my) {
    if (!supItems) { const d = await Data.json('supply.json', null); supItems = ((d && d.items) || []).filter(it => it.mv && it.mv >= NOW_YM && it.ad); }
    const c = map.getCenter(), code = await regionCode(c.getLat(), c.getLng()); if (my !== seq || !code) return;
    const b = bounds(), out = [];
    for (const it of supItems.filter(x => x.c === code).slice(0, 60)) {
      let p = supPos.get(it.id);
      if (p === undefined) { p = await new Promise(res => geocoder.addressSearch(it.ad, (r, s) => res(s === kakao.maps.services.Status.OK && r.length ? { lat: +r[0].y, lng: +r[0].x } : null))); supPos.set(it.id, p); if (my !== seq) return; }
      if (p && inB(b, p.lat, p.lng)) out.push({ id: it.id, make: () => poi(p, 'p-sup', it.nm, `${String(it.mv).slice(2, 4)}.${String(it.mv).slice(4)} 입주${it.hh ? ' · ' + it.hh.toLocaleString() + '세대' : ''}`) });
    }
    lySync('sup', out);
  }

  /* ── 내 위치 · 찾기 · 필터 ── */
  /** ⊙ 내 위치 — 2026.12.21 실시간 표시로 바뀜 (js/m-locate.js): 누르면 따라가기 · 지도를 끌면 표시만 · 길게 누르면 끄기 */
  function myLocation() {
    if (M.Loc) return M.Loc.press();
    toast('내 위치 파일(js/m-locate.js)이 없어요. 파일이 모두 올라갔는지 확인해 주세요.');
  }
  /** 검색 (2026.12.21 3차: 하단 검색과 같은 창 — js/m-shell.js 의 M.openSearch) */
  function openFind() { M.openSearch(); }
  /** 단지로 이동 + 요약 카드 (검색의 [지도]) */
  async function focus(x) {
    if (!map) return;
    let p = x.nlat ? { lat: +x.nlat, lng: +x.nlng } : null;
    if (!p) { try { await Finder.learn([`${x.code}|${x.key}`]); const f = Finder.naver(x.code, x.key); if (f && f.y) p = { lat: +f.y, lng: +f.x }; } catch (e) { /* 무시 */ } }
    if (!p) p = await KMap.geocode(x).catch(() => null);
    if (!p) return toast('이 단지의 위치를 찾지 못했어요.');
    if (M.Loc && M.Loc.unfollow) M.Loc.unfollow();                   // 내 위치 따라가기 중이면 멈춤 (안 그러면 다시 내 위치로 돌아감)
    map.setLevel(Math.min(map.getLevel(), 3)); map.setCenter(new kakao.maps.LatLng(p.lat, p.lng));
    setTimeout(() => openCx(Object.assign({}, x, { nlat: p.lat, nlng: p.lng })), 300);
  }
  /** 🏷 라벨: 지도를 보면서 바꾸도록 아래 반쪽만 덮는 창 */
  function openLabels() {
    if (!CL) return toast('라벨 파일(js/cxlabels.js)이 없어요. 파일이 모두 올라갔는지 확인해 주세요.');
    if (M.closePeek) M.closePeek();
    let best = null;                                                      // 미리보기: 지금 화면에서 평형이 가장 많은 단지
    for (const o of ovs.values()) { const r = CL.filter(clAll(o.x), {}); if (r.length && (!best || r.length > best.r.length)) best = { x: o.x, r }; }
    const body = M.sheet('<div></div>', { onClose: () => CL.unmountUi() });
    const sh = body.closest('.m-sheet'); if (sh) sh.classList.add('cl-live');
    CL.mountUi(body, 'm', { close: () => M.close(), sample: best ? CL.pack({ nm: best.x.nvName || best.x.name, yr: best.x.yr, hh: best.x.hh }, best.r, 3) : null });
  }
  if (CL) CL.onChange(() => { if (map) { drawCx(); paintTop(); } });
  function openFilter() {
    const body = M.sheet('<div id="mfF"></div>');
    const drawF = () => {
      const f = st.f;
      $('#mfF', body).innerHTML = `<div class="cx-head"><div class="cx-name">지도 필터</div><button class="m-icon" data-x aria-label="닫기">${I.close}</button></div>
        <p class="m-label" style="margin-top:12px">세대수</p><div class="m-chips">${[0, 200, 300, 500, 1000].map(v => `<button class="m-chip${f.hh === v ? ' on' : ''}" data-hh="${v}">${v ? v + '세대+' : '전체'}</button>`).join('')}</div>
        <p class="m-label" style="margin-top:12px">연식</p><div class="m-chips">${[[0, '전체'], [5, '5년 이내'], [10, '10년 이내'], [20, '20년 이내'], [30, '30년 이내']].map(([v, t]) => `<button class="m-chip${f.age === v ? ' on' : ''}" data-age="${v}">${t}</button>`).join('')}</div>
        ${clOn() ? `<p class="m-label" style="margin-top:12px">전용면적 <span class="m-sub">매매 호가가 있는 평형</span></p><div class="m-chips">${CL.PCS.map(([k, t]) => `<button class="m-chip${CL.cfg('m').pcs.includes(k) ? ' on' : ''}" data-clpc="${k}">${t}</button>`).join('')}</div>
        <p class="m-label" style="margin-top:12px">매매 호가 <span class="m-sub">한판정리 · 1억 단위</span></p>
        <div class="m-row"><select class="m-input" data-clmin aria-label="최저">${PSTEPS.map(v => `<option value="${v}"${+CL.cfg('m').pmin === v ? ' selected' : ''}>${v ? v + '억부터' : '처음부터'}</option>`).join('')}</select><span class="m-sub">~</span>
          <select class="m-input" data-clmax aria-label="최고">${PSTEPS.map(v => `<option value="${v}"${+CL.cfg('m').pmax === v ? ' selected' : ''}>${v ? v + '억까지' : '끝까지'}</option>`).join('')}</select></div>` : `<p class="m-label" style="margin-top:12px">매매가 <span class="m-sub">최근 매매 실거래 · 1억 단위</span></p>
        <div class="m-row"><select class="m-input" data-pmin aria-label="최저">${PSTEPS.map(v => `<option value="${v}"${(f.pmin || 0) === v ? ' selected' : ''}>${v ? v + '억부터' : '처음부터'}</option>`).join('')}</select><span class="m-sub">~</span>
          <select class="m-input" data-pmax aria-label="최고">${PSTEPS.map(v => `<option value="${v}"${(f.pmax || 0) === v ? ' selected' : ''}>${v ? v + '억까지' : '끝까지'}</option>`).join('')}</select></div>
        ${f.pmin || f.pmax ? '<p class="m-note" style="margin:4px 0 0">켜 두면 실거래가 없는 단지(분양권·신축)는 숨겨져요. <button class="m-chip" data-pclear style="min-height:28px">가격대 끄기</button></p>' : ''}`}
        <p class="m-label" style="margin-top:12px">종류</p><div class="m-chips">${[['A01', '아파트'], ['A04', '재건축'], ['B01', '분양권']].map(([k, t]) => `<button class="m-chip${f.kinds.includes(k) ? ' on' : ''}" data-kind="${k}">${t}</button>`).join('')}</div>
        <p class="m-note" style="margin-top:12px">트래킹 단지와 내 호가가 있는 단지는 필터와 상관없이 늘 보여요.</p>`;
    };
    drawF();
    body.addEventListener('change', (e) => {
      const c = e.target.closest('[data-clmin],[data-clmax]');
      if (c) { const o = CL.cfg('m'), p = { pmin: o.pmin, pmax: o.pmax }; p[c.dataset.clmin != null ? 'pmin' : 'pmax'] = +c.value; if (p.pmin && p.pmax && p.pmax < p.pmin) [p.pmin, p.pmax] = [p.pmax, p.pmin]; CL.set('m', p); return drawF(); }
      const a = e.target.closest('[data-pmin],[data-pmax]'); if (!a) return;
      st.f[a.dataset.pmin != null ? 'pmin' : 'pmax'] = +a.value;
      if (st.f.pmin && st.f.pmax && st.f.pmax < st.f.pmin) [st.f.pmin, st.f.pmax] = [st.f.pmax, st.f.pmin];
      save(); drawF(); drawCx(); paintTop();
    });
    body.addEventListener('click', (e) => {
      const t = e.target; let b;
      if ((b = t.closest('[data-clpc]'))) { const a = CL.cfg('m').pcs, k = b.dataset.clpc; CL.set('m', { pcs: a.includes(k) ? a.filter(v => v !== k) : [...a, k] }); return drawF(); }
      if ((b = t.closest('[data-hh]'))) st.f.hh = +b.dataset.hh;
      else if ((b = t.closest('[data-age]'))) st.f.age = +b.dataset.age;
      else if ((b = t.closest('[data-kind]'))) { const k = b.dataset.kind, s = new Set(st.f.kinds); if (s.has(k)) s.delete(k); else s.add(k); st.f.kinds = [...s]; }
      else if (t.closest('[data-pclear]')) { st.f.pmin = 0; st.f.pmax = 0; }
      else return;
      save(); drawF(); drawCx(); paintTop();
    });
  }
  const PSTEPS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 17, 20, 25, 30, 40, 50];
  function hint(t) { const h = $('#mMapHint'); if (!h) return; h.textContent = t || ''; h.hidden = !t; }
  function paintTop() {
    const c = $('#mMapLy'); if (!c) return;
    const cl = clOn();                                                    // 새 라벨: [가격]·[내 호가] 칩 대신 [한판 호가만]
    c.innerHTML = (cl ? `<button class="m-chip${CL.cfg('m').only && !hideCx ? ' on' : ''}" data-clonly>한판 호가만</button>` : '') + LAYERS.filter(([k]) => !cl || (k !== 'pr' && k !== 'my')).map(([k, n]) => `<button class="m-chip${st.ly[k] && !(hideCx && CX_LY.includes(k)) && !(hidePr && PR_LY.includes(k)) ? ' on' : ''}" data-ly="${k}">${n}</button>`).join('');
    const f = st.f, n = (f.hh ? 1 : 0) + (f.age ? 1 : 0) + (f.kinds.length < 3 ? 1 : 0) + (cl ? (CL.cfg('m').pcs.length ? 1 : 0) + (CL.cfg('m').pmin || CL.cfg('m').pmax ? 1 : 0) : f.pmin || f.pmax ? 1 : 0), fb = $('#mMapFilt');
    if (fb) { fb.classList.toggle('on', !!n); fb.dataset.n = n || ''; }
  }

  /** 임장 모드 [단지 끄기]·[단지 켜기] (js/m-imjang.js 가 부름) */
  function setHideCx(v) {
    v = !!v; if (hideCx === v) return;
    hideCx = v; paintTop();
    if (v && M.closePeek) M.closePeek();
    if (map) { drawCx(); drawLayers(); }
  }
  /** 임장 모드 [가격 끄기]·[가격 켜기] */
  function setHidePr(v) {
    v = !!v; if (hidePr === v) return;
    hidePr = v; paintTop();
    if (map && !hideCx) drawCx();
  }

  M.register('map', {
    mount(el) {
      load(); root = el;
      el.innerHTML = `<div class="map-wrap"><div id="mMap" class="map-el"><p class="m-empty" style="padding-top:40vh">지도를 불러오는 중…</p></div>
        <div class="map-top"><button class="m-search" data-find>${I.search}<span>지도에서 단지 찾기</span></button><div class="m-chips" id="mMapLy" style="margin-top:8px"></div></div>
        <div class="map-tools">
          <button class="map-tool" data-me aria-label="내 위치"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/></svg></button>
          <button class="map-tool" id="mMapFilt" data-filt aria-label="필터"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 5h16l-6 8v6l-4-2v-4z"/></svg></button>
          <button class="map-tool" data-label aria-label="라벨 디자인"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M4 4h8l8 8-8 8-8-8z"/><circle cx="8.5" cy="8.5" r="1.3"/></svg><span style="font-size:10px">라벨</span></button>
          <button class="map-tool imj" data-imjang aria-label="임장 모드"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M5 19l5-12 4 8 5-10"/><circle cx="5" cy="19" r="1.5"/><circle cx="19" cy="5" r="1.5"/></svg><span>임장</span></button></div>
        <div class="map-hint" id="mMapHint" hidden></div></div>`;
      paintTop();
      el.addEventListener('click', (e) => {
        const t = e.target; let b;
        if (t.closest('[data-find]')) return openFind();
        if (hideCx && (b = t.closest('[data-ly],[data-clonly]')) && (!b.dataset.ly || CX_LY.includes(b.dataset.ly))) { if (M.imjShowCx) M.imjShowCx(); return; }      // 단지를 꺼 둔 동안 단지 쪽 칩을 누르면: 설정은 그대로 두고 다시 켜기
        if (hidePr && (b = t.closest('[data-ly]')) && PR_LY.includes(b.dataset.ly)) { if (M.imjShowPr) M.imjShowPr(); return; }      // 가격을 꺼 둔 동안 [가격]·[내 호가] 칩: 다시 켜기
        if ((b = t.closest('[data-ly]'))) { const k = b.dataset.ly; st.ly[k] = st.ly[k] ? 0 : 1; save(); paintTop(); if (map) { drawCx(); drawLayers(); if ((k === 'sch' || k === 'mart') && st.ly[k] && map.getLevel() > POI_LV) toast('학교·마트는 더 확대하면 보여요'); if (k === 'pr' && st.ly.pr && map.getLevel() > PR_LV) toast('가격은 지도를 조금 더 확대하면 라벨에 보여요'); } return; }
        if (t.closest('[data-me]')) return map ? myLocation() : null;
        if (t.closest('[data-filt]')) return openFilter();
        if (t.closest('[data-label]')) return openLabels();
        if (t.closest('[data-clonly]')) return CL.set('m', { only: CL.cfg('m').only ? 0 : 1 });
        if (t.closest('[data-imjang]')) return map && M.openImjang ? M.openImjang() : toast('지도를 불러온 뒤에 눌러 주세요.');
      });
      if (!KMap.ready()) { $('#mMap', el).innerHTML = '<p class="m-empty" style="padding-top:40vh">카카오 지도 키가 없어요. (js/config.js)</p>'; return; }
      makeMap($('#mMap', el)).catch((e) => { const m2 = $('#mMap', el); if (m2) m2.innerHTML = `<p class="m-empty" style="padding-top:40vh">${esc(e.message || '지도를 불러오지 못했어요.')}</p>`; });
      window.addEventListener('resize', onResize);
    },
    refresh() { if (map) { drawCx(); drawLayers(); } if (M.imjRefresh) M.imjRefresh(); },      // 동기화가 끝났을 때: 지도는 그대로 두고 라벨·선만 다시
    leave() {
      if (M.imjLeave) M.imjLeave();
      window.removeEventListener('resize', onResize);
      if (free) { free.clear(); free = null; }
      for (const o of ovs.values()) o.ov.setMap(null); ovs.clear();
      Object.keys(lyOvs).forEach(k => lyClear(k));
      if (M.Loc) M.Loc.detach();
      if (M.closePeek) M.closePeek();
      map = null; root = null; hideCx = hidePr = false; seq++;
    },
  });
  function onResize() { if (map) { map.relayout(); declutter(); } }
  M.mapApi = () => (map ? { map, root, myLocation, openCx, hint, openFind, openFilter, focus, setHideCx, setHidePr, priceRange: pRange,
    relabel: () => declutterSoon(60),                                                // 임장 모드 막대가 생기거나 없어지면 라벨을 막대 밖으로 다시 놓기
    filterOk: (x) => passes(x, `${x.code}|${x.key}`),                              // 지도 필터(세대수·연식·종류)에 맞는지 — 주변 단지 목록이 씀
    mineMap: () => { refreshMine(); return mine; },                                  // 단지별 내 호가(트래킹·한판 최근 매매 호가) — "코드|키" → { s, ym, g, src }
  } : null);       // 임장 모드(M3-2)가 같은 지도를 씀
})();
