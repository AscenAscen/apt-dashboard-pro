/* ─────────────────────────────────────────────────────────
   m-imjang.js — 휴대폰 [지도] 위의 임장 모드 (2026.12 · M3-2)
   · 점 찍기: 화면 가운데 십자(+)를 원하는 곳에 맞추고 [여기 찍기]
       → 손가락이 가리는 곳이나 눌린 위치가 어긋나는 문제 없이 정확히 찍힘
       → 더보기에서 "지도를 눌러 찍기"를 켜면 PC 처럼 누른 곳에 바로 찍을 수도 있음
   · [내 위치 찍기]: 지금 서 있는 곳(GPS)을 점으로 추가 (자동 기록은 하지 않음)
   · 점을 누르면: 이 점 옮기기(십자에 맞추고 [여기로 옮기기]) · 이 점 지우기
   · 총거리(직선 거리의 합) 늘 위에 표시 · 거리 표시 0.5/1/2/5km 마다 번호 원 (처음 1km) · 구간 거리 켜고 끄기
   · 되돌리기·다시 실행 · 선 모두 지우기 · GPX 열기(불러오면 지금 선이 교체됨)·저장 · 지도 종류(일반·위성)
   저장: 그린 선은 PC 임장지도와 같은 자리(apt.imjangMap.v1 의 line) → PC·휴대폰이 같은 선을 쓰고, 구글 동기화로 오감
         휴대폰 화면 설정은 apt.m.imj (이 기기)
   좌표 원칙: 직접 그린 선만 저장 · GPX 에도 그린 선만 담음
   ───────────────────────────────────────────────────────── */
(() => {
  const { esc, I } = M;
  const $ = (s, r = document) => r.querySelector(s);
  const toast = (t) => U.toast(t);
  const SK = 'apt.imjangMap.v1', MK = 'apt.m.imj', MAX_PTS = 2000;
  const DEF = { open: 0, km: '1', seg: 0, tap: 0, mt: 'road' };
  let o = null, api = null, map = null, bar = null, cross = null, tapFn = null, moving = -1;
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
      if (!many) el.addEventListener('click', (e) => { e.stopPropagation(); pointMenu(i); });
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
    if (!bar) return;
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

  /* ── 더보기 창 ── */
  function more() {
    const body = M.sheet('<div id="ijMore"></div>');
    const draw = () => {
      $('#ijMore', body).innerHTML = `<div class="cx-head"><div class="cx-name">임장 모드 설정</div><button class="m-icon" data-x aria-label="닫기">${I.close}</button></div>
        <p class="m-label" style="margin-top:12px">거리 표시 (선 위 번호 원)</p>
        <div class="m-chips">${[['0', '끄기'], ['0.5', '0.5km'], ['1', '1km'], ['2', '2km'], ['5', '5km']].map(([v, t]) => `<button class="m-chip${o.km === v ? ' on' : ''}" data-km="${v}">${t}</button>`).join('')}</div>
        <div class="ij-opt"><span>구간마다 거리 보이기</span><button class="m-chip${o.seg ? ' on' : ''}" data-seg>${o.seg ? '켜짐' : '꺼짐'}</button></div>
        <div class="ij-opt"><span>지도를 눌러서 바로 찍기<small>꺼 두면 [여기 찍기]로만 찍혀 실수가 없어요</small></span><button class="m-chip${o.tap ? ' on' : ''}" data-tap>${o.tap ? '켜짐' : '꺼짐'}</button></div>
        <div class="ij-opt"><span>지도 종류</span><span class="seg"><button class="${o.mt === 'road' ? 'on' : ''}" data-mt="road">일반</button><button class="${o.mt === 'sky' ? 'on' : ''}" data-mt="sky">위성</button></span></div>
        <p class="m-label" style="margin-top:14px">GPX 파일</p>
        <div class="m-row"><button class="m-btn" data-gin>📂 GPX 열기</button><button class="m-btn" data-gout>💾 GPX 저장</button></div>
        <div class="m-row" style="margin-top:8px"><button class="m-btn" data-fit>선 전체 보기</button><button class="m-btn ij-danger" data-clear>🗑 선 모두 지우기</button></div>
        <p class="m-note" style="margin-top:10px">그린 선은 PC [임장지도] 탭과 같은 선이에요. 구글 동기화가 켜져 있으면 PC 에서도 그대로 보여요.</p>`;
    };
    draw();
    body.addEventListener('click', (e) => {
      const t = e.target; let b;
      if ((b = t.closest('[data-km]'))) { o.km = b.dataset.km; saveO(); render(); draw(); }
      else if (t.closest('[data-seg]')) { o.seg = o.seg ? 0 : 1; saveO(); render(); draw(); }
      else if (t.closest('[data-tap]')) { o.tap = o.tap ? 0 : 1; saveO(); bindTap(); draw(); }
      else if ((b = t.closest('[data-mt]'))) { o.mt = b.dataset.mt; saveO(); applyMt(); draw(); }
      else if (t.closest('[data-gin]')) { M.close(); openGpx(); }
      else if (t.closest('[data-gout]')) saveGpx();
      else if (t.closest('[data-fit]')) { M.close(); fitLine(); }
      else if (t.closest('[data-clear]')) { M.close(); clearAll(); }
    });
  }
  function applyMt() { try { map.setMapTypeId(o.mt === 'sky' ? kakao.maps.MapTypeId.HYBRID : kakao.maps.MapTypeId.ROADMAP); } catch (e) { /* 무시 */ } }
  function bindTap() {
    if (tapFn) { try { kakao.maps.event.removeListener(map, 'click', tapFn); } catch (e) { /* 무시 */ } tapFn = null; }
    if (o.tap && map) { tapFn = (ev) => { if (ev && ev.latLng) addAt(ev.latLng.getLat(), ev.latLng.getLng()); }; kakao.maps.event.addListener(map, 'click', tapFn); }
    if (cross) cross.classList.toggle('tap', !!o.tap);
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
    bar.innerHTML = `<div class="ij-top"><button class="m-icon" data-end aria-label="임장 모드 끝내기">${I.back}</button>
        <div class="ij-tot" data-tot></div><button class="m-icon" data-more aria-label="임장 설정">${I.menu}</button></div>
      <div class="ij-bot"><button class="ij-cancel" data-cancelmv hidden>옮기기 취소</button>
        <div class="ij-row"><button class="ij-b" data-undo aria-label="되돌리기"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 010 10h-3"/></svg><span>되돌리기</span></button>
          <button class="ij-b" data-redo aria-label="다시 실행"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M15 14l5-5-5-5"/><path d="M20 9H9a5 5 0 000 10h3"/></svg><span>다시</span></button>
          <button class="ij-add" data-add></button>
          <button class="ij-b" data-gps aria-label="내 위치 찍기"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/></svg><span>내 위치<br>찍기</span></button>
          <button class="ij-b" data-fit aria-label="선 전체 보기"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg><span>선 전체</span></button></div></div>`;
    root.querySelector('.map-wrap').append(cross, bar);
    bar.addEventListener('click', (e) => {
      const t = e.target;
      if (t.closest('[data-end]')) close();
      else if (t.closest('[data-more]')) more();
      else if (t.closest('[data-add]')) addCenter();
      else if (t.closest('[data-cancelmv]')) { moving = -1; render(); }
      else if (t.closest('[data-undo]')) undo();
      else if (t.closest('[data-redo]')) redo();
      else if (t.closest("[data-gps]")) addMe();
      else if (t.closest('[data-fit]')) fitLine();
    });
    applyMt(); bindTap(); render();
    // 선이 지금 화면 밖에 있으면 선으로 이동 (PC 에서 그린 선을 처음 볼 때)
    const P = pts();
    if (P.length) {
      const b = map.getBounds(), sw = b.getSouthWest(), ne = b.getNorthEast();
      if (!P.some(p => p[0] >= sw.getLat() && p[0] <= ne.getLat() && p[1] >= sw.getLng() && p[1] <= ne.getLng())) fitLine();
    }
    if (!fromReady && !P.length) toast('지도를 움직여 가운데 + 를 맞추고 [여기 찍기]를 누르세요.');
  }
  function teardown() {
    if (tapFn && map) { try { kakao.maps.event.removeListener(map, 'click', tapFn); } catch (e) { /* 무시 */ } }
    tapFn = null; clear();
    if (bar) bar.remove(); if (cross) cross.remove(); bar = cross = null;
    if (api && api.root) api.root.classList.remove('imj-on');
    document.body.classList.remove('m-imj');
    try { if (map && o.mt !== 'road') map.setMapTypeId(kakao.maps.MapTypeId.ROADMAP); } catch (e) { /* 무시 */ }
    moving = -1; map = null; api = null;
  }
  function close() { teardown(); loadO(); o.open = 0; saveO(); }

  M.openImjang = () => open(false);
  M.imjMapReady = () => { loadO(); if (o.open) open(true); };                  // 지도 화면에 다시 들어오면 켜져 있던 임장 모드를 이어서
  M.imjLeave = () => teardown();                                               // 다른 화면으로 갈 때 (켜짐 상태는 기억)
  M.imjRefresh = () => { if (bar) render(); };
  window.ImjangMap = { reload: () => { if (bar) render(); } };              // 구글 동기화로 선이 바뀌었을 때 (autosync.js 가 부름)
})();
