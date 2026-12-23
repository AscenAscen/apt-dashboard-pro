/* ─────────────────────────────────────────────────────────
   locinfo.js — 입지 정리표 (위치 · 교통 · 학군 · 환경 · 호재)
   [단지 비교] 와 [입지 분석] 두 탭이 함께 씁니다. ([시세지도]·[임장] 에서도 요약으로 보입니다)
   · 자동: 카카오맵으로 가까운 중학교, 반경 1km 백화점·대형마트·종합병원(▸ 펼침 · 줄마다 ✎/📌) + 강남역까지 직선거리(좌표 계산)
   · 자동 값 옆 ✎ 를 누르면 값을 직접 고칠 수 있고, 고친 값은 📌 고정되어 새로 불러와도 덮어쓰지 않습니다. (📌 을 누르면 자동 값으로 복귀)
   · 교통: 강남역 대중교통 시간·환승 = 카카오 길찾기 자동 계산(js/transit.js, 수도권만) + 직접 입력 `강남역 [ ]분(환승 [ ]회) 🔗`
     (계산 결과는 저장하지 않고, 직접 적은 값만 저장 — tr_min_·tr_tf_ 로 단지별 apt.loc.v1 에 들어감)
   · 학군: 가까운 중학교 1곳 `대왕중학교(97.6%,1.8%)` = (학업성취도, 특목고 진학률) 2016년 기준 (js/schoolkit.js)
   · 직접 입력: 학군 메모, 경사(내부·외부), 환경 메모, 호재 — 단지별로 브라우저에 저장됩니다. (예전에 적은 값이 있는 옛 줄은 "(예전에 …)" 로 남음)
   · 항목 이름은 눌러서 바꿀 수 있습니다. (예: "강남역 대중교통" → "KTX역까지 소요 시간")
   줄을 추가하거나 빼려면 아래 SECTIONS 를 고치면 됩니다.
   ───────────────────────────────────────────────────────── */
/* 대중교통 계산 파일(js/transit.js)은 처음 쓸 때 받음 — 비교 탭(js/compare2.js)도 같이 씀 */
let _transitP = null;
function needTransit() {
  if (typeof Transit !== 'undefined') return Promise.resolve();
  if (!_transitP) _transitP = new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = 'js/transit.js' + (window.BUILD ? '?v=' + window.BUILD : '');
    s.onload = () => res(); s.onerror = () => { _transitP = null; rej(new Error('대중교통 계산 기능(js/transit.js)을 불러오지 못했습니다. 파일이 js 폴더에 올라갔는지 확인하세요.')); };
    document.head.appendChild(s);
  });
  return _transitP;
}

const Loc = (() => {
  const KEY = 'apt.loc.v1';
  const memo = new Map();               // 이번 접속 동안만 기억 (카카오 검색 결과는 저장하지 않음)
  const meters = (m) => (m >= 1000 ? (m / 1000).toFixed(1) + 'km' : Math.round(m) + 'm');
  const walk = (m) => Math.max(1, Math.round(m * 1.3 / 67));      // 직선거리 → 도보 분 (추정: 직선거리 × 1.3 ÷ 분당 67m)
  const idOf = (r) => `${r.code}|${r.key}`;
  const notes = () => Store.get(KEY, {});
  const rowKey = (row) => row.key || row.input || row.select;
  const near = (p) => (p ? `<b>${U.esc(p.name)}</b> ${meters(p.m)} <small>도보 약 ${walk(p.m)}분</small>` : null);

  /* ── 교통 줄: 강남역 자동 계산 + 직접 입력 ── */
  const GN = { lat: 37.49794, lng: 127.02762 };                       // 강남역 (2호선)
  const trOpen = new Set();                                          // ✎ 로 직접 입력 줄을 연 단지 (이번 화면에서만)
  const tbls = new Set();                                            // 이 모듈이 그린 표들 (자동 계산·학교 자료가 도착하면 다시 그림)
  const isMetro = (r) => /^(11|41|28)/.test(String(r.code || ''));
  const hasTyped = (mine, sid) => ['tr_min_', 'tr_tf_'].some(f => mine[f + sid] != null && mine[f + sid] !== '');
  const fmtTr = (sm) => `${sm.min}분(환승 ${sm.tr == null ? '?' : sm.tr}회)`;
  const needT = () => (typeof needTransit === 'function' ? needTransit() : Promise.reject(new Error('대중교통 계산 기능(js/transit.js)을 불러오지 못했습니다.')));
  let trListening = false;
  const listenTr = () => { if (trListening || typeof Transit === 'undefined') return; trListening = true; Transit.listen(refreshAll); };
  /** 표 안에 입력 칸이 있는 줄이 포커스 중이 아니면 다시 그림 */
  function refreshAll() {
    tbls.forEach(t => {
      if (!t.isConnected) { tbls.delete(t); return; }
      const f = document.activeElement;
      if (!t._ctx || (f && t.contains(f) && f.dataset && f.dataset.loc)) return;
      t.innerHTML = html(t._ctx.cols, t._ctx.on, t._ctx.opts);
    });
  }
  /** 직접 입력 한 줄:  역이름 [  ]분(환승 [ ]회) 🔗 */
  function manLine(col, sid, nm, to, mine) {
    const id = idOf(col.r), pos = col.auto && col.auto.pos;
    const url = pos && to && to.lat != null ? `https://map.kakao.com/link/from/${encodeURIComponent(col.r.name)},${pos.lat},${pos.lng}/to/${encodeURIComponent(nm)},${to.lat},${to.lng}` : '';
    const inp = (f, w, ph) => `<input class="locin" inputmode="numeric" maxlength="3" style="width:${w};min-width:0;text-align:center;padding:2px 3px" data-loc="${U.esc(id)}" data-f="${f}_${U.esc(sid)}" value="${U.esc(mine[f + '_' + sid] || '')}" placeholder="${ph}">`;
    return `<div class="trl" style="display:flex;align-items:center;gap:4px;flex-wrap:wrap;margin:3px 0"><b style="min-width:3.4em">${U.esc(nm)}</b>${inp('tr_min', '3em', '00')}<span>분(환승</span>${inp('tr_tf', '2.2em', '0')}<span>회)</span>` +
      (url ? `<a class="btn mini" target="_blank" rel="noopener" href="${url}" title="카카오맵 길찾기 (새 창)">🔗 길찾기</a>` : `<small>${to && to.id === 'anchor' && to.lat == null ? '(기준점을 먼저 적으면 길찾기가 연결됩니다)' : '(위치 확인 중)'}</small>`) + '</div>';
  }
  /** 단지 하나의 교통 칸.  col = { r, auto },  opts.stations = [{ name, lat, lng }] 직접 입력만 되는 다른 역 */
  function trCell(col, opts) {
    const id = idOf(col.r), mine = notes()[id] || {}, T = typeof Transit !== 'undefined' ? Transit : null, res = T ? T.get(col.r) : null;
    const sup = isMetro(col.r), typed = hasTyped(mine, 'gangnam'), k = U.esc(id), nm = '<b style="min-width:3.4em;display:inline-block">강남역</b>';
    const redo = `<button class="mini" data-trcalc="${k}" title="다시 계산">🔄</button>`, line = (h) => `<div class="trl" style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin:3px 0">${h}</div>`;
    const out = []; let man = typed || trOpen.has(id);
    if (opts && opts.dest) {                                          // 강남역이 아닌 도착지(지방 도심 기준점 등): 자동 계산 없이 직접 입력 줄만
      out.push(manLine(col, opts.dest.id || 'dest', opts.dest.name || '기준점', opts.dest, mine));
      return out.join('');
    }
    if (!sup) { out.push(line('<small>수도권(서울·경기·인천) 밖은 자동 계산이 없어 직접 입력합니다.</small>')); man = true; }
    else if (!res) out.push(line(`${nm}<button class="mini" data-trcalc="${k}" title="카카오 대중교통 길찾기로 계산합니다">🔄 계산</button>`));
    else if (res.st === 'loading') out.push(line(`${nm}<span>계산 중…</span>`));
    else if (res.st === 'ok') out.push(line(`${nm}${typed ? '<small>(자동)</small>' : ''}<span>${U.esc(fmtTr(res.best))}</span>${redo}${man ? '' : `<button class="mini" data-trman="${k}" title="값을 직접 적습니다">✎ 직접 입력</button>`}`));
    else if (res.st === 'none') { out.push(line(`${nm}<small>경로를 찾지 못했습니다.</small>${redo}`)); man = true; }
    else { out.push(line(`${nm}<small class="red">${U.esc(res.msg || '계산하지 못했습니다.')}</small>${redo}`)); man = true; }
    if (man) out.push(manLine(col, 'gangnam', '강남역', GN, mine));
    ((opts && opts.stations) || []).forEach(st => out.push(manLine(col, 'st_' + st.name, st.name, st, mine)));
    return out.join('');
  }
  /** 🔄 · ✎ 단추 처리. col = 그 단지의 { r, auto } */
  async function trAct(t, col) {
    if (t.dataset.trman) { trOpen.add(t.dataset.trman); refreshAll(); return; }
    if (!col) return;
    try { await needT(); } catch (e) { return U.toast(e.message); }
    listenTr();
    const pos = col.auto && col.auto.pos;
    if (!pos) return U.toast('단지 위치를 아직 찾지 못했습니다. 카카오맵이 연결된 뒤 다시 눌러 주세요.');
    await Transit.calc(col.r, pos, GN, { force: true });
  }
  /** 자동 계산: 값을 직접 적지 않았고 아직 계산 안 한 수도권 단지만 (같은 접속 중 같은 단지는 다시 부르지 않음) */
  async function trAuto(cols) {
    const todo = cols.filter(c => c.auto && c.auto.pos && isMetro(c.r) && !hasTyped(notes()[idOf(c.r)] || {}, 'gangnam'));
    if (!todo.length) return;
    try { await needT(); } catch (e) { return; }
    listenTr();
    for (const c of todo) { if (Transit.get(c.r)) continue; try { await Transit.calc(c.r, c.auto.pos, GN); } catch (e) { /* 계산 실패는 표에 표시됨 */ } }      // 결과가 이미 있으면(실패 포함) 다시 부르지 않음 — 🔄 로만 다시 계산
  }
  /** 다른 탭(비교 평가)에서: 계산이 끝나거나 바뀔 때 부를 함수 등록 + 자동 계산 시작 */
  const outer = new Set();
  async function trStart(cols, fn) {
    try { await needT(); } catch (e) { return; }
    if (fn && !outer.has(fn)) { outer.add(fn); Transit.listen(fn); }
    listenTr();
    await trAuto(cols);
  }
  SchoolKit.onLoad(() => { try { refreshAll(); } catch (e) { console.error(e); } });

  /* ── 교통에 더할 다른 역 (비교 평가 · 입지 분석 탭 공용: 체크한 역만 직접 입력 줄 + 길찾기 링크, 카카오 계산 호출 없음) ──
     좌표가 없는 역은 카카오 검색으로 한 번만 찾음 (이번 접속 동안만 기억, 저장 안 함) */
  const EXTRA_ST = [
    { name: '시청역', lat: 37.565715, lng: 126.977088 }, { name: '여의도역', lat: 37.521624, lng: 126.924191 },
    { name: '가디역', q: '가산디지털단지역' }, { name: '구디역', q: '구로디지털단지역' },
    { name: 'DMC역', lat: 37.577475, lng: 126.900187 }, { name: '판교역', lat: 37.394761, lng: 127.111217 },
    { name: '마곡나루역', q: '마곡나루역' },
  ];
  const stMemo = new Map();
  async function stPoint(st) {
    if (st.lat != null) return { lat: st.lat, lng: st.lng };
    if (stMemo.has(st.q)) return stMemo.get(st.q);
    if (!KMap.ready()) return null;
    try {
      await KMap.load();
      const S = kakao.maps.services;
      const p = await new Promise(res => new S.Places().keywordSearch(st.q, (r, t) => res(t === S.Status.OK && r.length ? { lat: +r[0].y, lng: +r[0].x } : null)));
      if (p) stMemo.set(st.q, p);
      return p;
    } catch (e) { return null; }
  }
  /** 체크한 역 이름들 → trCell 의 opts.stations 로 넘길 [{ name, lat, lng }] */
  async function stations(names) {
    const on = new Set(names || []);
    return Promise.all(EXTRA_ST.filter(st => on.has(st.name)).map(async st => ({ name: st.name, ...(await stPoint(st) || {}) })));
  }
  /** 역 체크 줄 HTML (체크 상태는 부르는 쪽이 기억) */
  const stBoxHtml = (sel) => `<b>🚇 교통에 더할 역</b> <span class="hint" style="margin:0">체크한 역만 줄이 생깁니다. 분·환승은 직접 적고 🔗로 카카오맵 길찾기를 엽니다.</span><div class="chks">` +
    EXTRA_ST.map(st => `<label class="chk"><input type="checkbox" data-st="${U.esc(st.name)}" ${sel.has(st.name) ? 'checked' : ''}> ${U.esc(st.name)}</label>`).join('') + '</div>';

  /* ── 환경(반경 1km): 백화점 · 대형마트 · 종합병원 (단지 비교 탭과 같은 표시) ──
     종류마다 한 줄 (개수) + ▸ 로 이름·거리 전부 펼침 · 0개는 회색 · 줄마다 ✎ 로 고치면 📌 (저장 이름 = ov_env_dept|mart|hosp, 비교 평가 탭과 같음) */
  const ENV_KINDS = [['dept', '백화점'], ['mart', '대형마트'], ['hosp', '종합병원']];
  const envOpen = new Set();                                          // 펼친 줄 (이번 화면에서만, 저장 안 함)
  const envBlock = (nm, g) => {
    const n = g.list.length;
    if (!n) return `${nm}(0개) 1km 안에 없음`;
    return `${nm}(${n}개)\n${g.list.map(o => `· ${o.name} ${meters(o.m)}`).join('\n')}${g.capped ? '\n(카카오가 보여주는 최대 45곳까지)' : ''}`;
  };
  function envCell(c, mine) {
    const id = idOf(c.r), e = c.auto && c.auto.env1;
    if (!c.auto) return `<small>${c.why || '카카오맵 연결 후 표시'}</small>`;
    if (!e) return '<small>환경 자료를 불러오지 못했습니다</small>';
    return ENV_KINDS.map(([k, nm]) => {
      const g = e[k], f = 'ov_env_' + k, pin = mine[f], cnt = g.list.length, tk = `${id}|${k}`, open = envOpen.has(tk), ie = U.esc(id);
      if (pin) return `<div class="ev-env"><textarea class="locin" rows="${Math.min(8, Math.max(2, String(pin).split('\n').length))}" data-loc="${ie}" data-f="${f}">${U.esc(pin)}</textarea><button class="pin" data-unpin="env_${k}" data-loc="${ie}" title="📌 직접 고친 값입니다. 누르면 자동 값으로 되돌립니다">📌</button></div>`;
      const edit = `<button class="pin off" data-edit="env_${k}" data-loc="${ie}" data-auto="${U.esc(envBlock(nm, g))}" title="이 줄을 직접 고치고 📌 고정합니다">✎</button>`;
      if (!cnt) return `<div class="ev-env-h zero"><span>${U.esc(nm)}(0개) 1km 안에 없음</span>${edit}</div>`;
      return `<div class="ev-env-h"><span class="tg" data-envtog="${U.esc(tk)}" title="눌러서 이름·거리 ${open ? '접기' : '보기'}">${U.esc(nm)}(${cnt}개) ${open ? '▾' : '▸'}</span>${edit}</div>` +
        (open ? `<div class="ev-env-l">${g.list.map(o => `· ${U.esc(o.name)} ${U.esc(meters(o.m))}`).join('<br>')}${g.capped ? '<br><small>(카카오가 보여주는 최대 45곳까지)</small>' : ''}</div>` : '');
    }).join('');
  }

  /* 표에 나오는 줄 정의.  key = 저장·이름 바꾸기용 이름,  auto(a) = 자동 값(HTML),  input = 직접 적는 칸 이름,  select = 고르는 칸,  links = 바로가기 버튼 */
  const SECTIONS = [
    { id: 'place', name: '📍 위치', rows: [
      { key: 'gnkm', label: '강남역까지 직선거리', auto: (a) => (a.pos ? `<b>${KMap.km(a.pos, GN).toFixed(1)}km</b>` : '-') },
    ] },
    { id: 'traffic', name: '🚇 교통', rows: [
      { key: 'tr', label: '대중교통 (강남역)', trn: true },
      { input: 'transit', label: '강남역 대중교통 (예전에 적은 글)', ph: '예: 35분, 환승 1회', legacy: true },
      { input: 'trafficMemo', label: '교통 메모 (예전에 적은 글)', ph: '버스, 도로, 신설 노선 등', legacy: true },
      { input: 'ov_subway', label: '가까운 지하철역 (예전에 고친 값)', legacy: true },
      { input: 'ov_hubs', label: '역 직선거리 (예전에 고친 값)', legacy: true },
    ] },
    { id: 'school', name: '🏫 학군', rows: [
      { key: 'mid2', label: '학군 · 중학교', sub: '(학업성취도, 특목고 진학률)', auto: (a) => SchoolKit.text(a.mid), mid2: true },
      { input: 'schoolMemo', label: '학군 메모', ph: '학원가 등' },
      { input: 'achv', label: '중학교 학업성취도 (%) (예전에 적은 값)', ph: '예: 95', legacy: true },
      { input: 'school', label: '배정 학교 (예전에 적은 글)', ph: '배정 초·중학교', legacy: true },
      { input: 'ov_academy', label: '학원 (예전에 고친 값)', legacy: true },
    ] },
    { id: 'env', name: '🌳 환경', rows: [
      { key: 'env', label: '환경 (반경 1km)', env: true },
      { select: 'slopeIn', label: '경사 (내부)', options: ['', '평지', '완만', '가파름'] },
      { select: 'slopeOut', label: '경사 (외부)', options: ['', '평지', '완만', '가파름'] },
      { input: 'envMemo', label: '환경 메모', ph: '상권, 소음, 주차, 혐오시설 등' },
      { select: 'slope', label: '경사 (예전 값)', options: ['', '평지', '완만', '가파름'], legacy: true },
      { input: 'ov_fac', label: '주변 시설 (예전에 고친 값)', legacy: true },
      { input: 'ov_mart', label: '가까운 대형마트 (예전에 고친 값)', legacy: true },
      { input: 'ov_dept', label: '가까운 백화점 (예전에 고친 값)', legacy: true },
      { input: 'ov_hosp', label: '가까운 종합병원 (예전에 고친 값)', legacy: true },
      { input: 'ov_star', label: '가까운 스타벅스 (예전에 고친 값)', legacy: true },
    ] },
    { id: 'hoje', name: '📌 호재', rows: [
      { input: 'hoje', label: '호재', ph: '교통 신설, 재건축, 개발 계획 등' },
    ] },
  ];

  /** 한 단지의 자동 값 구하기 (카카오맵). 실패하면 예외 */
  async function auto(r) {
    const id = idOf(r);
    if (memo.has(id)) return memo.get(id);
    await KMap.load();
    const pos = await KMap.geocode(r);
    if (!pos) throw new Error('단지 위치를 찾지 못했습니다.');
    const [sw, ac, mt, hp, park, el, mi, mart, dept, star, gen, hubs] = await Promise.all([
      KMap.category('SW8', pos, 1500), KMap.category('AC5', pos, 1000), KMap.category('MT1', pos, 1000), KMap.category('HP8', pos, 1000),
      KMap.keywordCount('공원', pos, 1000), KMap.keyword('초등학교', pos, 2000), KMap.keyword('중학교', pos, 2000),
      KMap.category('MT1', pos, 3000), KMap.keyword('백화점', pos, 5000), KMap.keyword('스타벅스', pos, 2000), KMap.keyword('종합병원', pos, 5000),
      Settings.hubs(),
    ]);
    const dist = (p) => +p.distance || KMap.km(pos, { lat: +p.y, lng: +p.x }) * 1000;
    const pick = (list, ok) => { const p = list.find(x => ok(x)); return p ? { name: p.place_name, m: dist(p), lat: +p.y, lng: +p.x, addr: p.address_name || '' } : null; };
    const isDept = (p) => /백화점/.test(p.category_name || '') && !/주차|입구|정류장|셔틀|택시/.test(p.place_name);
    const isHosp = (p) => /종합병원/.test(p.category_name || '') || (/(병원|의료원)$/.test(p.place_name) && !/의원|치과|한의원|요양|동물|정신/.test(p.place_name));
    /** 카카오 검색 한 쪽 (page: 1~3, 쪽마다 최대 15곳) */
    const pageSearch = (kind, q, radius, page) => new Promise(res => {
      const S = kakao.maps.services;
      const cb = (list, st, pg) => res(st === S.Status.OK ? { list, next: !!(pg && pg.hasNextPage) } : { list: [], next: false });
      const opt = { location: KMap.LL(pos), radius, sort: S.SortBy.DISTANCE, page };
      if (kind === 'cat') new S.Places().categorySearch(q, cb, opt); else new S.Places().keywordSearch(q, cb, opt);
    });
    /** 첫 쪽이 꽉 찼고 마지막 장소가 아직 1km 안이면 다음 쪽도 받음 (카카오는 최대 3쪽 = 45곳까지) */
    async function more(kind, q, first, radius) {
      let all = first.slice(), page = 1, capped = false;
      while (all.length && all.length >= 15 * page && dist(all[all.length - 1]) <= 1000) {
        if (page >= 3) { capped = true; break; }
        page++;
        const r = await pageSearch(kind, q, radius, page);
        if (!r.list.length) break;
        all = all.concat(r.list);
        if (!r.next) break;
      }
      return { list: all, capped };
    }
    /** 반경 1km 안 목록 (가까운 순): 이름·거리·좌표 — 이름은 줄이지 않고 모두 보관.  count = 목록 길이 */
    const within = (src, ok, total) => {
      const seen = new Set(), items = [];
      for (const p of src.list) {
        if (!ok(p)) continue;
        const m = dist(p), k = p.id || p.place_name;
        if (m > 1000 || seen.has(k)) continue;
        seen.add(k); items.push({ name: p.place_name, m, lat: +p.y, lng: +p.x });
      }
      items.sort((a, b) => a.m - b.m);
      return { count: items.length, list: items, capped: !!src.capped || (total != null && total > items.length) };
    };
    const [mtAll, deptAll, genAll] = await Promise.all([more('cat', 'MT1', mt.list, 1000), more('kw', '백화점', dept, 5000), more('kw', '종합병원', gen, 5000)]);
    const out = {
      pos,
      env1: { dept: within(deptAll, isDept), mart: within(mtAll, () => true, mt.count), hosp: within(genAll, isHosp) },     // 환경(1km 안): 백화점 · 대형마트 · 종합병원
      subway: sw.list.map(p => ({ name: p.place_name, m: +p.distance, lat: +p.y, lng: +p.x })),
      elem: pick(el, p => /초등학교$/.test(p.place_name)), mid: pick(mi, p => /중학교$/.test(p.place_name)),
      mart: pick(mart.list, () => true),
      dept: pick(dept, p => /백화점/.test(p.category_name || '') && !/주차|입구|정류장|셔틀|택시/.test(p.place_name)),
      star: pick(star, p => /^스타벅스/.test(p.place_name) && !/주차/.test(p.place_name)),
      hosp: pick(gen, p => /종합병원/.test(p.category_name || '') || (/(병원|의료원)$/.test(p.place_name) && !/의원|치과|한의원|요양|동물|정신/.test(p.place_name))),
      counts: { AC5: ac.count, MT1: mt.count, HP8: hp.count, park },
      hubs: hubs.map(h => ({ ...h, km: KMap.km(pos, h) })),
    };
    memo.set(id, out);
    return out;
  }

  const plain = (h) => { const d = document.createElement('div'); d.innerHTML = h; return d.textContent.replace(/\s+/g, ' ').trim(); };

  /** 입지 정리표 HTML.  cols = [{ r, title, cls, auto(없으면 자동 칸은 안내문) }],  on = 보여 줄 구역 id 목록 */
  function html(cols, on, opts) {
    const saved = notes(), labels = saved._labels || {};
    const head = `<thead><tr><th class="l">항목</th>${cols.map(c => `<th class="${c.cls || ''}">${U.esc(c.title)}</th>`).join('')}</tr></thead>`;
    let body = '', hasMid2 = false;
    for (const sec of SECTIONS) {
      if (on && !on.includes(sec.id)) continue;
      body += `<tr class="group"><td class="l" colspan="${cols.length + 1}">${sec.name}</td></tr>`;
      for (const row of sec.rows) {
        const k = rowKey(row);
        if (row.legacy && !cols.some(c => ((saved[idOf(c.r)] || {})[k] || '') !== '')) continue;          // 예전에 적어 둔 값이 있을 때만 보임
        if (row.mid2) hasMid2 = true;
        body += `<tr><td class="l"><span class="rowlab" data-lab="${k}" title="눌러서 항목 이름 바꾸기">${U.esc(labels[k] || row.label)}</span>${row.sub ? `<br><small>${U.esc(row.sub)}</small>` : ''}${row.auto || row.links || row.trn || row.env ? '' : ' <small>직접 입력</small>'}</td>` + cols.map(c => {
          const id = idOf(c.r), mine = saved[id] || {};
          if (row.trn) return `<td>${trCell(c, opts)}</td>`;
          if (row.env) return `<td class="ovc">${envCell(c, mine)}</td>`;
          if (row.links) return `<td class="linkrow">${row.links.map(l => `<a class="btn mini" target="_blank" rel="noopener" href="${l.u}">${l.t}</a>`).join('')}</td>`;
          if (row.auto) {
            const autoH = c.auto ? row.auto(c.auto) : `<small>${c.why || '카카오맵 연결 후 표시'}</small>`, ov = mine['ov_' + k];
            if (ov != null && ov !== '') return `<td class="ovc"><div class="ovbox"><input class="locin" data-loc="${U.esc(id)}" data-f="ov_${k}" value="${U.esc(ov)}">` +
              `<button class="pin" data-unpin="${k}" data-loc="${U.esc(id)}" title="📌 직접 고친 값입니다. 누르면 자동 값으로 되돌립니다">📌</button></div><small class="autoval">자동: ${autoH}</small></td>`;
            return `<td class="ovc">${autoH} <button class="pin off" data-edit="${k}" data-loc="${U.esc(id)}" title="값을 직접 고치고 📌 고정합니다">✎</button></td>`;
          }
          const v = mine[row.input || row.select] || '';
          if (row.select) return `<td><select data-loc="${U.esc(id)}" data-f="${row.select}">${row.options.map(o => `<option ${o === v ? 'selected' : ''} value="${o}">${o || '선택'}</option>`).join('')}</select></td>`;
          return `<td><input class="locin" data-loc="${U.esc(id)}" data-f="${row.input}" value="${U.esc(v)}" placeholder="${row.ph || ''}"></td>`;
        }).join('') + '</tr>';
      }
    }
    const foot = hasMid2 ? `<tfoot><tr><td class="l" colspan="${cols.length + 1}"><small>${U.esc(SchoolKit.NOTE)}</small></td></tr></tfoot>` : '';
    return head + `<tbody>${body}</tbody>${foot}`;
  }

  /** 표 안의 입력·버튼을 저장하도록 연결 */
  function bind(table) {
    const redraw = () => { const x = table._ctx; if (x) { table.innerHTML = html(x.cols, x.on, x.opts); } };
    table.onchange = (e) => {
      const t = e.target;
      if (!t.dataset.loc) return;
      const all = notes(), mine = (all[t.dataset.loc] = all[t.dataset.loc] || {});
      if (t.dataset.f.startsWith('ov_') && !t.value.trim()) { delete mine[t.dataset.f]; Store.set(KEY, all); redraw(); return; }     // 비우면 📌 해제
      mine[t.dataset.f] = t.dataset.f.startsWith('tr_') ? t.value.replace(/\D/g, '') : t.value.trim();
      if (t.dataset.f.startsWith('tr_')) t.value = mine[t.dataset.f];
      Store.set(KEY, all);
    };
    table.onclick = (e) => {
      const t = e.target.closest('[data-edit],[data-unpin],[data-lab],[data-trcalc],[data-trman],[data-envtog]');
      if (!t) return;
      if (t.dataset.envtog) { const k0 = t.dataset.envtog; if (envOpen.has(k0)) envOpen.delete(k0); else envOpen.add(k0); redraw(); bind(table); return; }
      if (t.dataset.trcalc || t.dataset.trman) { const id0 = t.dataset.trcalc || t.dataset.trman; return trAct(t, (table._ctx?.cols || []).find(c => idOf(c.r) === id0)); }
      const all = notes();
      if (t.dataset.lab) {                                               // 항목 이름 바꾸기
        const k = t.dataset.lab, row = SECTIONS.flatMap(s => s.rows).find(r => rowKey(r) === k);
        const cur = (all._labels || {})[k] || row.label;
        const v = prompt(`항목 이름을 바꿉니다. (비우면 "${row.label}" 로 되돌아갑니다)`, cur);
        if (v == null) return;
        const lb = (all._labels = all._labels || {});
        if (v.trim() && v.trim() !== row.label) lb[k] = v.trim(); else delete lb[k];
        Store.set(KEY, all); redraw(); bind(table); return;
      }
      const id = t.dataset.loc, mine = (all[id] = all[id] || {});
      if (t.dataset.unpin) { delete mine['ov_' + t.dataset.unpin]; Store.set(KEY, all); redraw(); bind(table); U.toast('자동 값으로 되돌렸습니다.'); return; }
      const k = t.dataset.edit, col = (table._ctx?.cols || []).find(c => idOf(c.r) === id), row = SECTIONS.flatMap(s => s.rows).find(r => rowKey(r) === k);
      const text = t.dataset.auto != null ? t.dataset.auto : (col && col.auto && row && row.auto ? plain(row.auto(col.auto)) : '');
      mine['ov_' + k] = text || '-';
      Store.set(KEY, all); redraw(); bind(table);
      const inp = table.querySelector(`input[data-loc="${CSS.escape(id)}"][data-f="ov_${k}"], textarea[data-loc="${CSS.escape(id)}"][data-f="ov_${k}"]`); if (inp) { inp.focus(); inp.select(); }
    };
  }

  /** 표 그리기: 먼저 직접 입력 칸을 보여 주고, 자동 값은 구해지는 대로 채움 */
  async function fill(table, cols, on, opts) {
    const seq = (table._seq = (table._seq || 0) + 1);
    const usable = KMap.ready();
    cols.forEach(c => { c.auto = null; c.why = usable ? '불러오는 중…' : '카카오 키를 넣으면 표시'; });
    table._ctx = { cols, on, opts }; tbls.add(table);
    table.innerHTML = html(cols, on, opts); bind(table);
    if (!usable) return cols;
    await Promise.all(cols.map(async c => { try { c.auto = await auto(c.r); } catch (e) { c.why = U.esc(e.message || '불러오지 못했습니다'); } }));
    if (table._seq !== seq) return cols;
    trAuto(cols);                                          // 수도권 단지 강남역 대중교통 자동 계산 (끝나면 표가 다시 그려짐)
    SchoolKit.load();
    const focus = document.activeElement;                 // 입력 중이면 그 칸만은 건드리지 않도록 값 보존
    const typing = table.contains(focus) && focus.dataset.loc ? [focus.dataset.loc, focus.dataset.f, focus.value] : null;
    table.innerHTML = html(cols, on, opts); bind(table);
    if (typing) { const el = table.querySelector(`[data-loc="${CSS.escape(typing[0])}"][data-f="${typing[1]}"]`); if (el) { el.value = typing[2]; el.focus(); } }
    return cols;
  }

  /** 한 단지의 입지 메모 요약 (직접 입력 + 직접 고친 값). r = { code, key }.  [시세지도]·[임장] 에서 읽기용으로 보여 줌 */
  function summary(r) {
    const all = notes(), n = all[idOf(r)] || {}, L = all._labels || {};
    const defs = SECTIONS.flatMap(s => s.rows).filter(x => !x.links);
    const parts = [];
    for (const row of defs) {
      const k = rowKey(row);
      if (row.env) { ENV_KINDS.forEach(([ek, nm]) => { const v = n['ov_env_' + ek]; if (v && v !== '-') parts.push(`<b>${nm}</b> ${U.esc(String(v).split('\n')[0])}`); }); continue; }
      if (row.trn) { const m = n.tr_min_gangnam, f = n.tr_tf_gangnam; if ((m != null && m !== '') || (f != null && f !== '')) parts.push(`<b>강남역</b> ${m ? m + '분' : ''}${f != null && f !== '' ? (m ? `(환승 ${f}회)` : `환승 ${f}회`) : ''}`); continue; }
      const v = row.auto ? n['ov_' + k] : n[k];
      if (v && v !== '-') parts.push(`<b>${U.esc(L[k] || row.label)}</b> ${U.esc(v)}${k === 'achv' && !/%/.test(v) ? '%' : ''}`);
    }
    return parts.length ? `<div class="locsum"><b style="color:var(--text)">입지 메모</b> &nbsp;${parts.join(' &nbsp;·&nbsp; ')}</div>`
      : '<div class="locsum"><small>입지 메모가 없습니다. [단지 비교]·[입지 분석] 탭의 "입지 비교" 표에 적으면 여기에도 보입니다.</small></div>';
  }

  return { SECTIONS, auto, fill, meters, walk, summary, trCell, trAct, trStart, trRefresh: refreshAll, hasTyped, GN, EXTRA_ST, stations, stBoxHtml };
})();
