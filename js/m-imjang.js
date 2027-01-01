/* ─────────────────────────────────────────────────────────
   m-imjang.js — 휴대폰 [지도] 위의 임장 모드 (2026.12 · M3-2 → 2026.12.21 하단 메뉴 개편)
   · 평소(browse) 하단: [🔍 검색] [🏢 주변] [⊙ 내 위치] [📈 비교] [⋯ 도구]
       - 검색: 단지 이름으로 찾아 그 단지로 이동 + 단지 창
       - 주변: 내 위치(30분 안에 누른 것) 또는 지도 가운데에서 가까운 단지 — 거리 · 최근 매매 실거래 · 내 호가 · 거리순/가격순
       - 비교: 단지 창에서 [비교 담기]로 모은 최대 4개 단지의 실거래 그래프 비교 (js/m-shell.js 의 M.openCompare)
       - 도구: GPX 그리기 · 거리 재기 · GPX 불러오기/내보내기 · 선 전체 보기 · 선 지우기 · 지도 종류 · 임장 모드 끝내기
   · 오른쪽 [단지 끄기] (2027.01.02): 지도 위 단지(트래킹·내 호가·공급 포함)를 한 번에 모두 숨기고, 다시 누르면 그대로 켜짐. 그리기·거리 재기 중에도 됨
       임장 모드를 켜 둔 동안만 기억 · 끝내면 단지가 다시 보임 (평소 지도에는 영향 없음)
   · 오른쪽 [가격 끄기] (2027.01.02): 라벨의 실거래·호가만 숨기고 이름·연식·세대수는 남김 (기억하는 방식은 [단지 끄기]와 같음)
   · GPX 그리기(draw): 예전 메뉴 그대로 — [되돌리기] [다시] [＋ 여기 찍기] [내 위치 찍기] [선 전체] + 위쪽 [✓ 완료]
       점 찍기: 화면 가운데 십자(+)를 원하는 곳에 맞추고 [여기 찍기] (설정에서 "지도를 눌러 찍기"를 켜면 누른 곳에 바로)
       점을 누르면: 이 점 옮기기 · 이 점 지우기 · 총거리 · 거리 번호 원 · 구간 거리
   · 거리 재기(measure): 가운데 + 로 두 점 → 직선거리 (저장하지 않음)
   저장: 그린 선은 PC 임장지도와 같은 자리(apt.imjangMap.v1 의 line) → PC·휴대폰이 같은 선을 쓰고, 구글 동기화로 오감
         휴대폰 화면 설정은 apt.m.imj (이 기기 · 주변 범위 nr · 정렬 ns 포함)
   좌표 원칙: 직접 그린 선만 저장 · GPX 에도 그린 선만 담음
   ───────────────────────────────────────────────────────── */
(() => {
  const { esc, I } = M;
  const $ = (s, r = document) => r.querySelector(s);
  const toast = (t) => U.toast(t);
  const SK = 'apt.imjangMap.v1', MK = 'apt.m.imj', MAX_PTS = 2000;
  const DEF = { open: 0, km: '1', seg: 0, tap: 0, mt: 'road', hc: 0, hp: 0 };
  let o = null, api = null, map = null, bar = null, cross = null, tapFn = null, moving = -1, mode = 'browse';
  let ln = { pl: null, dots: [], segs: [], kms: [] };
  const hist = { u: [], r: [] };

  const loadO = () => { o = Object.assign({}, DEF, Store.get(MK, null) || {}); };
  const saveO = () => Store.set(MK, o);
  const line = () => (Store.get(SK, {}) || {}).line || null;
  const pts = () => { const l = line(); return l && Array.isArray(l.pts) ? l.pts : []; };
  function setLine(l) { const v = Object.assign({}, Store.get(SK, {}) || {}); if (l && l.pts && l.pts.length) v.line = l; else delete v.line; Store.set(SK, v); }   // 지도 위치·필터 등 PC 설정은 건드리지 않음
  const snap = () => JSON.stringify(line());
  const pushHist = () => { hist.u.push(snap()); if (hist.u.length > 100) hist.u.shift(); hist.r = []; };
  const LL = (p) => new kakao.maps.LatLng(p[0], p[1]);
  const kmOf = (a, b) => KMap.km({ lat: a[0], lng: a[1] }, { lat: b[0], lng: b[1] });
  const fmtDist = (m) => (m < 1000 ? `${Math.round(m)}m` : `${(m / 1000).toFixed(2)}km`);
  const rnd = (v) => +(+v).toFixed(6);

  /* ── 거리 ── */
  function totalM() {
    const P = pts(); if (P.length < 2) return 0;
    const seg = (from) => { let s = 0; for (let i = Math.max(1, from); i < P.length; i++) s += kmOf(P[i - 1], P[i]) * 1000; return s; };
    const b = (line() || {}).base;
    return b && P.length >= b.n ? b.km * 1000 + seg(b.n) : seg(1);
  }
  function kmMarks() {
    const P = pts(), step = +o.km * 1000; if (!step || P.length < 2) return;
    const cum = [0]; for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + kmOf(P[i - 1], P[i]) * 1000);
    const raw = cum[cum.length - 1], tot = totalM(), sc = raw > 0 ? tot / raw : 1;
    const n = Math.min(400, Math.floor(tot / step + 1e-9)); let i = 1;
    for (let k = 1; k <= n; k++) {
      const t = (k * step) / sc;
      while (i < P.length - 1 && cum[i] < t) i++;
      const a = P[i - 1], b = P[i], f = Math.max(0, Math.min(1, (t - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1)));
      const el = document.createElement('div'); el.className = 'ij-km'; el.textContent = String(+((k * step) / 1000).toFixed(1));
      const ov = new kakao.maps.CustomOverlay({ position: LL([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]), content: el, yAnchor: 0.5, xAnchor: 0.5, zIndex: 11 });
      ov.setMap(map); ln.kms.push(ov);
    }
  }

  /* ── 선 그리기 ── */
  function clear() {
    if (ln.pl) ln.pl.setMap(null);
    [...ln.dots, ...ln.segs, ...ln.kms].forEach(x => x.setMap(null));
    ln = { pl: null, dots: [], segs: [], kms: [] };
  }
  function render() {
    if (!map) return;
    clear();
    const P = pts();
    if (P.length >= 2) {
      ln.pl = new kakao.maps.Polyline({ path: P.map(LL), strokeWeight: 5, strokeColor: '#ff3b30', strokeOpacity: 0.9, strokeStyle: 'solid', zIndex: 8 });
      ln.pl.setMap(map);
    }
    const many = P.length > 300;
    P.forEach((p, i) => {
      const first = i === 0, last = i === P.length - 1;
      if (many && !first && !last) return;                      // 점이 아주 많으면 시작·끝만
      const el = document.createElement('div');
      el.className = 'ij-vd' + (first ? ' s' : last ? ' e' : '') + (i === moving ? ' mv' : '');
      if (first || last) el.innerHTML = `<span>${first && last ? '시작' : first ? '시작' : '끝'}</span>`;
      if (!many) el.addEventListener('click', (e) => { if (mode !== 'draw') return; e.stopPropagation(); pointMenu(i); });   // 점 고치기는 GPX 그리기 중에만
      const ov = new kakao.maps.CustomOverlay({ position: LL(p), content: el, yAnchor: 0.5, xAnchor: 0.5, zIndex: 12, clickable: true });
      ov.setMap(map); ln.dots.push(ov);
    });
    if (o.seg && !many) for (let i = 1; i < P.length; i++) {
      const a = P[i - 1], b = P[i], el = document.createElement('div'); el.className = 'ij-sg'; el.textContent = fmtDist(kmOf(a, b) * 1000);
      const ov = new kakao.maps.CustomOverlay({ position: LL([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]), content: el, yAnchor: 0.5, xAnchor: 0.5, zIndex: 7 });
      ov.setMap(map); ln.segs.push(ov);
    }
    kmMarks();
    paintBar();
  }
  function paintBar() {
    if (!bar || mode !== 'draw' || !$('[data-tot]', bar)) return;
    const P = pts();
    $('[data-tot]', bar).innerHTML = P.length >= 2 ? `총 <b>${fmtDist(totalM())}</b><small>점 ${P.length.toLocaleString()}개</small>` : P.length ? '점 1개<small>하나 더 찍으면 거리가 나와요</small>' : '선 없음<small>가운데 + 를 맞추고 [여기 찍기]</small>';
    $('[data-undo]', bar).disabled = !hist.u.length;
    $('[data-redo]', bar).disabled = !hist.r.length;
    const add = $('[data-add]', bar);
    add.innerHTML = moving >= 0 ? `${I.pin}<span>여기로 옮기기</span>` : `<b>＋</b><span>여기 찍기</span>`;
    add.classList.toggle('mv', moving >= 0);
    $('[data-cancelmv]', bar).hidden = moving < 0;
  }

  /* ── 점 추가·옮기기·지우기 ── */
  function addAt(lat, lng) {
    const l = line() ? JSON.parse(snap()) : { pts: [], base: null };
    pushHist();
    if (moving >= 0 && l.pts[moving]) {
      l.pts[moving] = [rnd(lat), rnd(lng)];
      if (l.base && moving < l.base.n) l.base = null;          // 불러온 원본 점을 옮기면 원본 거리 기준은 버림
      moving = -1;
    } else l.pts.push([rnd(lat), rnd(lng)]);
    setLine(l); render();
    if (navigator.vibrate) try { navigator.vibrate(15); } catch (e) { /* 무시 */ }
  }
  function addCenter() { const c = map.getCenter(); addAt(c.getLat(), c.getLng()); }
  function addMe() {
    const lp = M.Loc && M.Loc.last();                                          // 실시간 위치를 받고 있으면 그 최신 위치를 바로 씀
    if (lp && Date.now() - lp.t < 15000) { moving = -1; addAt(lp.lat, lp.lng); toast(lp.acc > 50 ? `내 위치를 찍었어요. 다만 오차가 약 ${Math.round(lp.acc)}m 라 조금 어긋날 수 있어요.` : '내 위치를 찍었어요.'); return; }
    if (!navigator.geolocation) return toast('이 브라우저는 위치 찾기를 지원하지 않아요.');
    toast('📍 지금 위치를 찾는 중…');
    navigator.geolocation.getCurrentPosition((p) => {
      const { latitude: a, longitude: b, accuracy: acc } = p.coords;
      moving = -1; addAt(a, b); map.setCenter(new kakao.maps.LatLng(a, b));
      toast(acc > 50 ? `내 위치를 찍었어요. 다만 오차가 약 ${Math.round(acc)}m 라 조금 어긋날 수 있어요.` : '내 위치를 찍었어요.');
    }, () => toast('위치를 가져오지 못했어요. 휴대폰 설정에서 위치 허용을 확인해 주세요.'), { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 });
  }
  function pointMenu(i) {
    const P = pts(), n = P.length;
    const body = M.sheet(`<div class="cx-head"><div><div class="cx-name">${i === 0 ? '시작 점' : i === n - 1 ? '끝 점' : `${i + 1}번째 점`}</div><div class="m-sub">점 ${n}개 중 ${i + 1}번째</div></div><button class="m-icon" data-x aria-label="닫기">${I.close}</button></div>
      <div class="ij-menu">
        <button class="m-btn" data-mv>${I.pin} 이 점 옮기기</button>
        <button class="m-btn" data-del>🗑 이 점 지우기</button></div>
      <p class="m-note">옮기기: 지도를 움직여 가운데 + 를 새 위치에 맞춘 뒤 [여기로 옮기기]를 누르면 돼요.</p>`);
    body.addEventListener('click', (e) => {
      if (e.target.closest('[data-mv]')) { moving = i; M.close(); map.setCenter(LL(P[i])); render(); toast('지도를 움직여 + 를 새 자리에 맞추고 [여기로 옮기기]'); }
      else if (e.target.closest('[data-del]')) {
        const l = JSON.parse(snap()); pushHist(); l.pts.splice(i, 1);
        if (l.base && i < l.base.n) l.base = null;
        moving = -1; setLine(l); M.close(); render();
      }
    });
  }
  function undo() { if (!hist.u.length) return; hist.r.push(snap()); setLine(JSON.parse(hist.u.pop())); moving = -1; render(); }
  function redo() { if (!hist.r.length) return; hist.u.push(snap()); setLine(JSON.parse(hist.r.pop())); moving = -1; render(); }
  function clearAll() {
    if (!pts().length) return toast('지울 선이 없어요.');
    if (!confirm('그린 선을 모두 지울까요? (되돌리기로 다시 살릴 수 있어요)\n※ PC 임장지도의 선도 같은 선이라 함께 지워져요.')) return;
    Safety.point && Safety.point('휴대폰 임장 선 지우기 전');
    pushHist(); moving = -1; setLine(null); render();
  }

  /* ── GPX ── */
  function simplify(P) {
    if (P.length <= MAX_PTS) return P.slice();
    const kx = 111320 * Math.cos(P[0][0] * Math.PI / 180), ky = 110540, xy = P.map(p => [p[1] * kx, p[0] * ky]);
    let tol = 2, keep = null;
    for (let t = 0; t < 10; t++) { keep = dp(xy, tol); if (keep.length <= MAX_PTS) break; tol *= 2.5; }
    return keep.map(i => P[i]);
  }
  function dp(xy, tol) {
    const n = xy.length, flag = new Uint8Array(n); flag[0] = flag[n - 1] = 1;
    const stack = [[0, n - 1]];
    while (stack.length) {
      const [a, b] = stack.pop(), ax = xy[a][0], ay = xy[a][1], dx = xy[b][0] - ax, dy = xy[b][1] - ay, L = dx * dx + dy * dy;
      let dmax = 0, idx = -1;
      for (let i = a + 1; i < b; i++) {
        const px = xy[i][0], py = xy[i][1];
        const t = L ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L)) : 0;
        const d = Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
        if (d > dmax) { dmax = d; idx = i; }
      }
      if (dmax > tol && idx > 0) { flag[idx] = 1; stack.push([a, idx], [idx, b]); }
    }
    const out = []; for (let i = 0; i < n; i++) if (flag[i]) out.push(i);
    return out;
  }
  function parseGpx(text) {
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error('GPX 파일 형식이 올바르지 않아요.');
    const take = (tag) => [...doc.getElementsByTagNameNS('*', tag)].map(n => [parseFloat(n.getAttribute('lat')), parseFloat(n.getAttribute('lon'))])
      .filter(p => isFinite(p[0]) && isFinite(p[1]) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180);
    let P = take('trkpt'), kind = '트랙';
    if (P.length < 2) { P = take('rtept'); kind = '경로'; }
    if (P.length < 2) { P = take('wpt'); kind = '지점'; }
    P = P.filter((p, i) => !i || p[0] !== P[i - 1][0] || p[1] !== P[i - 1][1]);
    if (P.length < 2) throw new Error('GPX 파일에서 선(점 2개 이상)을 찾지 못했어요.');
    return { pts: P, kind };
  }
  function openGpx() {
    const inp = document.createElement('input'); inp.type = 'file';       // accept 를 두지 않음 — 아이폰 '파일' 앱에서 .gpx 가 회색으로 막히는 일을 피함
    inp.onchange = () => {
      const f = inp.files && inp.files[0]; if (!f) return;
      const fr = new FileReader();
      fr.onerror = () => toast('파일을 읽지 못했어요.');
      fr.onload = () => {
        try {
          const g = parseGpx(String(fr.result || ''));
          if (pts().length >= 2 && !confirm('지금 그린 선이 사라지고 불러온 선으로 바뀌어요. 계속할까요?')) return;
          let km = 0; for (let i = 1; i < g.pts.length; i++) km += kmOf(g.pts[i - 1], g.pts[i]);
          const s = simplify(g.pts).map(p => [rnd(p[0]), rnd(p[1])]);
          pushHist(); moving = -1; setLine({ pts: s, base: { n: s.length, km } }); render(); fitLine();
          toast(`${g.kind} ${g.pts.length.toLocaleString()}점${s.length < g.pts.length ? ` → ${s.length.toLocaleString()}점으로 줄여` : ''} 불러왔어요. 총 ${fmtDist(km * 1000)}`);
        } catch (e) { toast(e.message || String(e)); }
      };
      fr.readAsText(f);
    };
    inp.click();
  }
  async function saveGpx() {
    const P = pts();
    if (P.length < 2) return toast('저장할 선이 없어요. 먼저 점을 2개 이상 찍어 주세요.');
    const t = new Date(), d = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
    const xml = '<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="단지 아틀라스" xmlns="http://www.topografix.com/GPX/1/1">\n'
      + `<trk><name>임장동선 ${d}</name><trkseg>\n${P.map(p => `<trkpt lat="${p[0].toFixed(6)}" lon="${p[1].toFixed(6)}"/>`).join('\n')}\n</trkseg></trk>\n</gpx>\n`;
    const name = `임장동선_${U.stamp()}.gpx`, blob = new Blob([xml], { type: 'application/gpx+xml' });
    try {                                                                  // 휴대폰: 공유 창으로 (파일 앱 저장·카톡 보내기)
      const file = new File([blob], name, { type: 'application/gpx+xml' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: name }); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast(`선 ${P.length.toLocaleString()}점을 GPX 로 저장했어요.`);
  }
  function fitLine() { const P = pts(); if (P.length >= 2) KMap.fit(map, P.map(p => ({ lat: p[0], lng: p[1] }))); else if (P.length) map.setCenter(LL(P[0])); }

  /* ── 선 표시 설정 (그리기 중 ⚙) ── */
  function more() {
    const body = M.sheet('<div id="ijMore"></div>');
    const draw = () => {
      $('#ijMore', body).innerHTML = `<div class="cx-head"><div class="cx-name">선 표시 설정</div><button class="m-icon" data-x aria-label="닫기">${I.close}</button></div>
        <p class="m-label" style="margin-top:12px">거리 표시 (선 위 번호 원)</p>
        <div class="m-chips">${[['0', '끄기'], ['0.5', '0.5km'], ['1', '1km'], ['2', '2km'], ['5', '5km']].map(([v, t]) => `<button class="m-chip${o.km === v ? ' on' : ''}" data-km="${v}">${t}</button>`).join('')}</div>
        <div class="ij-opt"><span>구간마다 거리 보이기</span><button class="m-chip${o.seg ? ' on' : ''}" data-seg>${o.seg ? '켜짐' : '꺼짐'}</button></div>
        <div class="ij-opt"><span>지도를 눌러서 바로 찍기<small>꺼 두면 [여기 찍기]로만 찍혀 실수가 없어요 (그리기 중에만)</small></span><button class="m-chip${o.tap ? ' on' : ''}" data-tap>${o.tap ? '켜짐' : '꺼짐'}</button></div>
        <p class="m-note" style="margin-top:10px">그린 선은 PC [임장지도] 탭과 같은 선이에요. 구글 동기화가 켜져 있으면 PC 에서도 그대로 보여요.</p>`;
    };
    draw();
    body.addEventListener('click', (e) => {
      const t = e.target; let b;
      if ((b = t.closest('[data-km]'))) { o.km = b.dataset.km; saveO(); render(); draw(); }
      else if (t.closest('[data-seg]')) { o.seg = o.seg ? 0 : 1; saveO(); render(); draw(); }
      else if (t.closest('[data-tap]')) { o.tap = o.tap ? 0 : 1; saveO(); bindTap(); draw(); }
    });
  }
  function applyMt() { try { map.setMapTypeId(o.mt === 'sky' ? kakao.maps.MapTypeId.HYBRID : kakao.maps.MapTypeId.ROADMAP); } catch (e) { /* 무시 */ } }
  function bindTap() {
    if (tapFn) { try { kakao.maps.event.removeListener(map, 'click', tapFn); } catch (e) { /* 무시 */ } tapFn = null; }
    if (o.tap && map && mode === 'draw') { tapFn = (ev) => { if (ev && ev.latLng) addAt(ev.latLng.getLat(), ev.latLng.getLng()); }; kakao.maps.event.addListener(map, 'click', tapFn); }
    if (cross) cross.classList.toggle('tap', !!o.tap && mode === 'draw');
  }

  /* ── ⋯ 도구 창 (GPX 그리기 · 거리 재기 · GPX 파일 · 지도 종류 · 끝내기) ── */
  function tools() {
    const n = pts().length;
    const body = M.sheet(`<div class="cx-head"><div><div class="cx-name">도구</div><div class="m-sub">${n >= 2 ? `그린 선 ${fmtDist(totalM())} · 점 ${n.toLocaleString()}개` : n ? '그린 점 1개' : '그린 선 없음'}</div></div><button class="m-icon" data-x aria-label="닫기">${I.close}</button></div>
      <div class="mo-grp" style="margin-top:12px">
        <button class="mo-it" data-t="draw"><span class="mo-ic">✏️</span><span class="m-grow">GPX 그리기<small class="m-sub" style="display:block">${n ? '그린 선 이어 그리기 · 점 옮기기·지우기' : '가운데 + 를 맞추고 점을 찍어 선 그리기'}</small></span><span class="m-sub">›</span></button>
        <button class="mo-it" data-t="measure"><span class="mo-ic">📏</span><span class="m-grow">거리 재기<small class="m-sub" style="display:block">두 점 사이 직선거리 (저장 안 함)</small></span><span class="m-sub">›</span></button>
        <button class="mo-it" data-t="loc"><span class="mo-ic">📍</span><span class="m-grow">내 위치 표시 설정<small class="m-sub" style="display:block">모양·캐릭터·색 · 화면 켜 두기 · 절전 모드</small></span><span class="m-sub">›</span></button></div>
      <p class="mo-gt">GPX 파일</p>
      <div class="mo-grp">
        <button class="mo-it" data-t="gin"><span class="mo-ic">📂</span><span class="m-grow">GPX 불러오기<small class="m-sub" style="display:block">트랭글·램블러 등에서 기록한 길도 OK · 지금 선은 바뀜</small></span></button>
        <button class="mo-it" data-t="gout"><span class="mo-ic">💾</span><span class="m-grow">GPX 내보내기</span></button>
        <button class="mo-it" data-t="fit"${n ? '' : ' disabled'}><span class="mo-ic">🔲</span><span class="m-grow">선 전체 보기</span></button>
        <button class="mo-it ij-danger" data-t="clear"${n ? '' : ' disabled'}><span class="mo-ic">🗑</span><span class="m-grow">선 모두 지우기</span></button></div>
      <div class="ij-opt"><span>지도 종류</span><span class="seg" style="width:150px"><button class="${o.mt === 'road' ? 'on' : ''}" data-mt="road">일반</button><button class="${o.mt === 'sky' ? 'on' : ''}" data-mt="sky">위성</button></span></div>
      <button class="m-btn block" style="margin-top:16px" data-t="end">${I.back} 임장 모드 끝내기</button>`);
    body.addEventListener('click', (e) => {
      const t = e.target, mt = t.closest('[data-mt]');
      if (mt) { o.mt = mt.dataset.mt; saveO(); applyMt(); body.querySelectorAll('[data-mt]').forEach(b => b.classList.toggle('on', b === mt)); return; }
      const b = t.closest('[data-t]'); if (!b || b.disabled) return;
      const k = b.dataset.t;
      M.close();
      setTimeout(() => {
        if (k === 'draw') setMode('draw');
        else if (k === 'measure') setMode('measure');
        else if (k === 'loc') { if (M.Loc) M.Loc.openSettings(); }
        else if (k === 'gin') openGpx();
        else if (k === 'gout') saveGpx();
        else if (k === 'fit') fitLine();
        else if (k === 'clear') clearAll();
        else if (k === 'end') close();
      }, 30);
    });
  }

  /* ── 📏 거리 재기 (가운데 + 로 두 점 · 저장하지 않음) ── */
  let ms = { pts: [], ovs: [], fn: null };
  function msClear() { ms.ovs.forEach(x => x.setMap(null)); ms.ovs = []; }
  function msDraw() {
    if (!map) return;
    msClear();
    const P = ms.pts.slice();
    if (P.length === 1) { const c = map.getCenter(); P.push([c.getLat(), c.getLng()]); }
    if (P.length >= 2) { const pl = new kakao.maps.Polyline({ path: P.map(LL), strokeWeight: 4, strokeColor: '#F5B942', strokeOpacity: 0.95, strokeStyle: ms.pts.length >= 2 ? 'solid' : 'shortdash', zIndex: 13 }); pl.setMap(map); ms.ovs.push(pl); }
    ms.pts.forEach((p) => { const el = document.createElement('div'); el.className = 'ij-ms'; const ov = new kakao.maps.CustomOverlay({ position: LL(p), content: el, yAnchor: 0.5, xAnchor: 0.5, zIndex: 14 }); ov.setMap(map); ms.ovs.push(ov); });
    if (bar) { const t = $('[data-mst]', bar); if (t) t.innerHTML = !ms.pts.length ? '거리 재기<small>+ 를 시작점에 맞추고 [점 찍기]</small>' : ms.pts.length === 1 ? `지금 + 까지 <b>${fmtDist(kmOf(P[0], P[1]) * 1000)}</b><small>끝점에 + 를 맞추고 [점 찍기]</small>` : `직선거리 <b>${fmtDist(kmOf(P[0], P[1]) * 1000)}</b><small>[점 찍기]를 누르면 새로 재요</small>`; }
  }
  function msAdd() { const c = map.getCenter(), p = [c.getLat(), c.getLng()]; ms.pts = ms.pts.length >= 2 ? [p] : ms.pts.concat([p]); msDraw(); if (navigator.vibrate) try { navigator.vibrate(15); } catch (e) { /* 무시 */ } }

  /* ── 🏢 주변 단지 (내 위치 또는 지도 가운데 기준 · 거리순/가격순) ── */
  function nearby() {
    if (!api) return;
    const me = M.lastPos && Date.now() - M.lastPos.t < 30 * 60000 ? M.lastPos : null;
    const cc = map.getCenter(), c = me ? { lat: me.lat, lng: me.lng } : { lat: cc.getLat(), lng: cc.getLng() };
    const body = M.sheet('<div id="ijNb"><p class="m-empty">주변 단지를 찾는 중…</p></div>');
    const box = () => $('#ijNb', body);
    let rows = [], tok = 0;
    const R = () => +(o.nr || 1000), SORT = () => o.ns || 'dist', rLab = (v) => (v < 1000 ? `${v}m` : `${v / 1000}km`);
    async function build() {
      const my = ++tok;
      try { await Finder.load(); } catch (e) { box().innerHTML = '<p class="m-empty">단지 목록을 불러오지 못했어요. 인터넷 연결을 확인해 주세요.</p>'; return; }
      if (my !== tok || !body.isConnected) return;
      const r = R(), dLat = r / 111000, dLng = r / (111000 * Math.cos(c.lat * Math.PI / 180));
      const mine = api.mineMap ? api.mineMap() : new Map();
      let cand = Finder.all().filter(x => x.nlat && Math.abs(+x.nlat - c.lat) <= dLat && Math.abs(+x.nlng - c.lng) <= dLng)
        .map(x => ({ x, km: KMap.km(c, { lat: +x.nlat, lng: +x.nlng }), my: mine.get(`${x.code}|${x.key}`) || null }))
        .filter(v => v.km * 1000 <= r && (v.my || !api.filterOk || api.filterOk(v.x)));
      // 2026.12.21 3차: 실거래를 단지마다 하나씩이 아니라 지역별로 한 번에 (지도 라벨 가격과 같은 자료 · 한 번 받은 지역은 다시 안 받음)
      box().innerHTML = '<p class="m-empty">주변 단지 실거래를 불러오는 중…</p>';
      await Promise.all([...new Set(cand.map(v => v.x.code))].map(cd => M.regionPrices(cd).catch(() => null)));
      if (my !== tok || !body.isConnected) return;
      const rg = api.priceRange ? api.priceRange() : null;
      for (const v of cand) {
        const pr = M.priceNow(v.x.code, v.x.key), gm = v.my && v.my.g && pr && pr.gs[v.my.g] && pr.gs[v.my.g].sale;   // 내 호가가 있으면 그 평형의 최근 매매
        v.last = gm || (pr && pr.sale) || null; v.done = 1;
      }
      if (rg) cand = cand.filter(v => v.my || (v.last && v.last.price >= rg[0] && v.last.price <= rg[1]));   // 지도 필터의 매매가 범위
      rows = cand.sort((a, b) => a.km - b.km).slice(0, 40);
      paint();
    }
    const lastHtml = (v) => (!v.done ? '<span class="m-sub">…</span>' : v.last ? `<b>${M.won(v.last.price)}</b><small class="m-sub"> ${v.last.g}㎡ · ${U.date(v.last.d).slice(0, 5)}</small>` : '<span class="m-sub">최근 3년 매매 없음</span>');
    function paint() {
      const list = SORT() === 'price' ? rows.slice().sort((a, b) => ((b.last && b.last.price) || 0) - ((a.last && a.last.price) || 0)) : rows;
      box().innerHTML = `<div class="cx-head"><div><div class="cx-name">주변 단지</div><div class="m-sub">${me ? '📍 내 위치' : '✛ 지도 가운데'} 기준 · ${rLab(R())} 안 ${rows.length}곳${rows.length >= 40 ? '(가까운 40곳)' : ''}</div></div><button class="m-icon" data-x aria-label="닫기">${I.close}</button></div>
        <div class="m-row" style="margin:10px 0 4px;gap:8px;flex-wrap:wrap"><div class="m-chips">${[500, 1000, 2000].map(v => `<button class="m-chip${R() === v ? ' on' : ''}" data-nr="${v}">${rLab(v)}</button>`).join('')}</div>
          <span class="seg" style="margin-left:auto"><button class="${SORT() === 'dist' ? 'on' : ''}" data-ns="dist">거리순</button><button class="${SORT() === 'price' ? 'on' : ''}" data-ns="price">가격순</button></span></div>
        ${list.length ? list.map(v => `<button class="nb-it" data-nb="${rows.indexOf(v)}"><div class="m-grow" style="min-width:0"><b>${esc(v.x.nvName || v.x.name)}</b>${v.x.kind === 'B01' ? '<span class="sr-tag">분양권</span>' : v.x.kind === 'A04' ? '<span class="sr-tag">재건축</span>' : ''}
            <div class="m-sub">${[v.x.yr ? `'${String(v.x.yr).slice(2)}` : '', v.x.hh ? `${(+v.x.hh).toLocaleString()}세대` : '', fmtDist(v.km * 1000)].filter(Boolean).join(' · ')}</div></div>
            <div class="nb-r"><div data-nbl="${rows.indexOf(v)}">${lastHtml(v)}</div>${v.my ? `<div class="m-gold" style="font-size:12px">호가 ${eokS(v.my.s)} <small class="m-sub">${v.my.src} ${v.my.ym % 100}월</small></div>` : ''}</div></button>`).join('')
          : `<p class="m-empty">${rLab(R())} 안에 필터에 맞는 단지가 없어요. 범위를 넓히거나 오른쪽 필터를 바꿔 보세요.</p>`}
        <p class="m-note" style="margin-top:8px">${me ? '' : '내 위치를 기준으로 보려면 아래 [⊙ 내 위치]를 먼저 누르세요. '}지도 필터(세대수·연식·종류)를 따르고, 트래킹·내 호가 단지는 늘 보여요.</p>`;
    }
    body.addEventListener('click', (e) => {
      const t = e.target; let b;
      if ((b = t.closest('[data-nr]'))) { o.nr = +b.dataset.nr; saveO(); return build(); }
      if ((b = t.closest('[data-ns]'))) { o.ns = b.dataset.ns; saveO(); return paint(); }
      if ((b = t.closest('[data-nb]'))) { const v = rows[+b.dataset.nb]; if (!v) return; try { map.panTo(new kakao.maps.LatLng(+v.x.nlat, +v.x.nlng)); } catch (err) { /* 무시 */ } M.openComplex(Object.assign({}, v.x, { g: v.last ? v.last.g : (v.my && v.my.g) || null })); }
    });
    build();
  }
  const eokS = (v) => (v == null ? '' : `${+(v / 10000).toFixed(2)}억`);

  /* ── 모드 바꾸기 · 하단 메뉴 ──
     browse  : [🔍 검색] [🏢 주변] [⊙ 내 위치] [📈 비교] [⋯ 도구]      (평소 · 십자 없음)
     draw    : [되돌리기] [다시] [＋ 여기 찍기] [내 위치 찍기] [선 전체] + 위 [✓ 완료] (GPX 그리기)
     measure : [처음부터] [＋ 점 찍기] [닫기]                            (거리 재기) */
  const SV = (d) => `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const IC = {
    undo: SV('<path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 010 10h-3"/>'), redo: SV('<path d="M15 14l5-5-5-5"/><path d="M20 9H9a5 5 0 000 10h3"/>'),
    gps: SV('<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>'), fit: SV('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
    search: SV('<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>'), near: SV('<rect x="4" y="9" width="6" height="12" rx="1"/><rect x="13" y="4" width="7" height="17" rx="1"/><path d="M6.5 13h1M6.5 17h1M15.5 8h2M15.5 12h2M15.5 16h2"/>'),
    cmp: SV('<path d="M3 20h18"/><path d="M4 16l5-6 4 3 7-8"/><path d="M4 12l5-2 4 1 7-4" stroke-dasharray="2 3"/>'), dots: SV('<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>'),
    me: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/></svg>',
    check: SV('<path d="M5 12.5l4.5 4.5L19 7"/>'), x: SV('<path d="M6 6l12 12M18 6L6 18"/>'), gear: SV('<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>'),
  };
  function barHtml() {
    if (mode === 'draw') return `<div class="ij-top"><button class="ij-done" data-done>${IC.check}<span>완료</span></button>
        <div class="ij-tot" data-tot></div><button class="m-icon" data-more aria-label="선 표시 설정">${IC.gear}</button></div>
      <div class="ij-bot"><button class="ij-cancel" data-cancelmv hidden>옮기기 취소</button>
        <div class="ij-row"><button class="ij-b" data-undo aria-label="되돌리기">${IC.undo}<span>되돌리기</span></button>
          <button class="ij-b" data-redo aria-label="다시 실행">${IC.redo}<span>다시</span></button>
          <button class="ij-add" data-add></button>
          <button class="ij-b" data-gps aria-label="내 위치 찍기">${IC.gps}<span>내 위치<br>찍기</span></button>
          <button class="ij-b" data-fit aria-label="선 전체 보기">${IC.fit}<span>선 전체</span></button></div></div>`;
    if (mode === 'measure') return `<div class="ij-top"><button class="m-icon" data-msend aria-label="거리 재기 끝내기">${IC.x}</button>
        <div class="ij-tot" data-mst></div><span style="width:44px"></span></div>
      <div class="ij-bot"><div class="ij-row"><button class="ij-b" data-msreset>${IC.undo}<span>처음부터</span></button>
          <button class="ij-add" data-msadd><b>＋</b><span>점 찍기</span></button>
          <button class="ij-b" data-msend>${IC.x}<span>닫기</span></button></div></div>`;
    const n = M.cmpList ? M.cmpList().length : 0, P = pts();
    return `<div class="ij-top slim"><button class="m-icon" data-end aria-label="임장 모드 끝내기">${I.back}</button>
        <div class="ij-tot">임장 모드${P.length >= 2 ? `<small>그린 선 ${fmtDist(totalM())} · 고치려면 ⋯ 도구 › GPX 그리기</small>` : '<small>단지 라벨을 누르면 실거래·호가가 보여요</small>'}</div><span style="width:44px"></span></div>
      <div class="ij-bot"><div class="ij-row">
          <button class="ij-b" data-find aria-label="단지 검색">${IC.search}<span>검색</span></button>
          <button class="ij-b" data-near aria-label="주변 단지">${IC.near}<span>주변</span></button>
          <button class="ij-add ij-me" data-me aria-label="내 위치">${IC.me}<span>내 위치</span></button>
          <button class="ij-b" data-cmp aria-label="단지 그래프 비교">${IC.cmp}<span>비교</span><em class="ij-badge" data-cmpn${n ? '' : ' hidden'}>${n}</em></button>
          <button class="ij-b" data-tools aria-label="도구">${IC.dots}<span>도구</span></button></div></div>`;
  }
  function setMode(m) {
    if (!bar) return;
    if (mode === 'measure' && m !== 'measure') { msClear(); ms.pts = []; if (ms.fn) { try { kakao.maps.event.removeListener(map, 'center_changed', ms.fn); } catch (e) { /* 무시 */ } ms.fn = null; } }
    if (m !== 'draw') moving = -1;
    mode = m;
    bar.innerHTML = barHtml();
    if (M.Loc) M.Loc.paint();                                                   // ⊙ 버튼 색 (따라가기·표시만·끔)
    cross.hidden = m === 'browse';
    api.root.classList.toggle('imj-browse', m === 'browse');
    api.root.classList.toggle('imj-draw', m === 'draw');
    bindTap(); render();
    if (m === 'measure') { ms.fn = () => { if (ms.pts.length === 1) msDraw(); }; kakao.maps.event.addListener(map, 'center_changed', ms.fn); msDraw(); }
    if (m === 'draw' && !pts().length) toast('지도를 움직여 가운데 + 를 맞추고 [여기 찍기]를 누르세요.');
    if (api.relabel) api.relabel();                                             // 막대 모양이 바뀌었으니 라벨이 막대에 가리지 않게 다시 놓기
  }
  const onCmp = (e) => { const b = bar && $('[data-cmpn]', bar); if (!b) return; const n = (e && e.detail) ?? (M.cmpList ? M.cmpList().length : 0); b.textContent = n; b.hidden = !n; };

  /* ── 단지 모두 끄기·켜기 (오른쪽 버튼) ── */
  const EYE = '<path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>';
  const WON = '<circle cx="12" cy="12" r="9.5"/><path d="M7 9l2.3 6.5L12 9l2.7 6.5L17 9M6.5 12h11"/>';
  let hideBtn = null, priceBtn = null;
  function paintHide() {
    if (!hideBtn) return;
    hideBtn.classList.toggle('off', !!o.hc);
    hideBtn.setAttribute('aria-label', o.hc ? '단지 모두 켜기' : '단지 모두 끄기');
    hideBtn.innerHTML = `${SV(EYE + (o.hc ? '<path d="M4 4l16 16"/>' : ''))}<span>${o.hc ? '단지<br>켜기' : '단지<br>끄기'}</span>`;
    priceBtn.disabled = !!o.hc;                                               // 단지를 다 꺼 두면 가릴 가격도 없음
    priceBtn.classList.toggle('off', !!o.hp);
    priceBtn.setAttribute('aria-label', o.hp ? '라벨 가격 켜기' : '라벨 가격 끄기');
    priceBtn.innerHTML = `${SV(WON + (o.hp ? '<path d="M3 3l18 18"/>' : ''))}<span>${o.hp ? '가격<br>켜기' : '가격<br>끄기'}</span>`;
  }
  function setHide(v) {
    if (!api) return;
    o.hc = v ? 1 : 0; saveO(); paintHide(); api.setHideCx(v);
    toast(v ? '단지를 모두 껐어요. 다시 누르면 켜져요.' : '단지를 다시 켰어요.');
  }

  function setPrice(v) {
    if (!api) return;
    o.hp = v ? 1 : 0; saveO(); paintHide(); api.setHidePr(v);
    toast(v ? '라벨에서 가격을 가렸어요. 다시 누르면 보여요.' : '가격을 다시 켰어요.');
  }

  /* ── 켜기·끄기 ── */
  function open(fromReady) {
    api = M.mapApi(); if (!api) return;
    loadO(); map = api.map;
    if (bar) return;
    o.open = 1; saveO();
    const root = api.root;
    root.classList.add('imj-on'); document.body.classList.add('m-imj');
    cross = document.createElement('div'); cross.className = 'ij-cross'; cross.innerHTML = '<i></i><b></b>';
    bar = document.createElement('div'); bar.className = 'ij-ui';
    root.querySelector('.map-wrap').append(cross, bar);
    hideBtn = document.createElement('button'); hideBtn.className = 'map-tool ij-hide';
    hideBtn.addEventListener('click', () => setHide(!o.hc));
    root.querySelector('.map-tools').append(hideBtn);
    priceBtn = document.createElement('button'); priceBtn.className = 'map-tool ij-hide';
    priceBtn.addEventListener('click', () => setPrice(!o.hp));
    root.querySelector('.map-tools').append(priceBtn);
    paintHide(); api.setHidePr(o.hp); api.setHideCx(o.hc);                                         // 꺼 둔 채로 다른 화면에 다녀왔으면 그대로 꺼 둠
    bar.addEventListener('click', (e) => {
      const t = e.target;
      if (t.closest('[data-end]')) return close();
      // 평소 (browse)
      if (t.closest('[data-find]')) return api.openFind();
      if (t.closest('[data-near]')) return nearby();
      if (t.closest('[data-me]')) return api.myLocation();
      if (t.closest('[data-cmp]')) return M.openCompare();
      if (t.closest('[data-tools]')) return tools();
      // 그리기 (draw)
      if (t.closest('[data-done]')) return setMode('browse');
      if (t.closest('[data-more]')) return more();
      if (t.closest('[data-add]')) return addCenter();
      if (t.closest('[data-cancelmv]')) { moving = -1; return render(); }
      if (t.closest('[data-undo]')) return undo();
      if (t.closest('[data-redo]')) return redo();
      if (t.closest('[data-gps]')) return addMe();
      if (t.closest('[data-fit]')) return fitLine();
      // 거리 재기 (measure)
      if (t.closest('[data-msadd]')) return msAdd();
      if (t.closest('[data-msreset]')) { ms.pts = []; return msDraw(); }
      if (t.closest('[data-msend]')) return setMode('browse');
    });
    document.addEventListener('atlas:cmp', onCmp);
    applyMt();
    setMode('browse');
    // 선이 지금 화면 밖에 있으면 선으로 이동 (PC 에서 그린 선을 처음 볼 때)
    const P = pts();
    if (P.length && !fromReady) {
      const b = map.getBounds(), sw = b.getSouthWest(), ne = b.getNorthEast();
      if (!P.some(p => p[0] >= sw.getLat() && p[0] <= ne.getLat() && p[1] >= sw.getLng() && p[1] <= ne.getLng())) fitLine();
    }
  }
  function teardown() {
    if (tapFn && map) { try { kakao.maps.event.removeListener(map, 'click', tapFn); } catch (e) { /* 무시 */ } }
    if (ms.fn && map) { try { kakao.maps.event.removeListener(map, 'center_changed', ms.fn); } catch (e) { /* 무시 */ } }
    ms.fn = null; msClear(); ms.pts = [];
    document.removeEventListener('atlas:cmp', onCmp);
    tapFn = null; clear();
    if (bar) bar.remove(); if (cross) cross.remove(); if (hideBtn) hideBtn.remove(); if (priceBtn) priceBtn.remove(); bar = cross = hideBtn = priceBtn = null;
    if (api && api.root) api.root.classList.remove('imj-on', 'imj-browse', 'imj-draw');
    document.body.classList.remove('m-imj');
    try { if (map && o.mt !== 'road') map.setMapTypeId(kakao.maps.MapTypeId.ROADMAP); } catch (e) { /* 무시 */ }
    moving = -1; mode = 'browse'; map = null; api = null;
  }
  function close() { const a = api; teardown(); loadO(); o.open = 0; o.hc = o.hp = 0; saveO(); if (a) { a.setHidePr(false); a.setHideCx(false); } if (a && a.relabel) a.relabel(); }

  M.openImjang = () => open(false);
  M.imjMapReady = () => { loadO(); if (o.open) open(true); };                  // 지도 화면에 다시 들어오면 켜져 있던 임장 모드를 이어서
  M.imjShowCx = () => setHide(false);                                          // 단지를 꺼 둔 채 위쪽 단지 칩을 눌렀을 때 (js/m-map.js)
  M.imjShowPr = () => setPrice(false);
  M.imjLeave = () => teardown();                                               // 다른 화면으로 갈 때 (켜짐 상태는 기억)
  M.imjRefresh = () => { if (bar) render(); };
  window.ImjangMap = { reload: () => { if (bar) render(); } };              // 구글 동기화로 선이 바뀌었을 때 (autosync.js 가 부름)
})();
