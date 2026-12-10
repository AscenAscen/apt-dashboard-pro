/* ─────────────────────────────────────────────────────────
   sisemap2.js — [시세지도] 탭 (새 탭, 2026-12) : 네이버 단지 위에 내가 적은 호가를 보는 지도
   (예전 시세지도는 이름만 "트래킹지도"로 바뀌었고 js/pricemap.js 그대로입니다)

   0단계 (이 파일 지금 상태)
   · 탭 뼈대 · 카카오 지도 · 네이버 단지 목록(data/naver/<지역코드>.json) 표시
   · 지역: 고른 시군구를 불러오고, 지도를 옮기면 옆 시군구도 저절로 불러옴 (한 번에 최대 6곳)
   · 필터: 평형(전용㎡ 또는 평, 최소~최대) · 세대수(최소~최대, 모름 포함) · 연식(시작~끝 연도) · 종류(아파트·재건축·분양권)
   · 확대 단계별 모양: 멀리 = 세대수 크기 점 · 중간 = 단지명 · 가까이 = 단지명 + 연식·세대수
   · 라벨을 누르면 단지 정보 카드 (평형 목록 · 네이버 부동산 바로가기)
   다음 단계: 1 호가 입력·달별 저장·평형 칩 → 2 자동 정렬·라벨 옮기기 → 3 한판정리 호가 자동입력 → 4 단지 직접 추가·목록 표·엑셀 → 5 동기화·휴대폰

   원칙: 다른 탭과 완전히 독립. 네이버 단지 목록은 읽기만 하고, 저장은 이 탭 자기 공간만 씁니다.
   저장: apt.smapOpts.v1 (지역 · 필터 · 지도 위치 · 자동 불러오기)
   ───────────────────────────────────────────────────────── */
const SiseMap2 = (() => {
  const root = document.getElementById('tab-smap');
  if (!root) return {};
  const $ = (id) => document.getElementById(id);
  const esc = (s) => U.esc(s);
  const OKEY = 'apt.smapOpts.v1';
  const MAX_REG = 6;                                              // 한 번에 불러 두는 시군구 수 (넘으면 오래된 것부터 내림)
  const KIND = { A01: '아파트', A04: '재건축', B01: '분양권' };
  const NOW_Y = new Date().getFullYear();
  const LV_DOT = 7, LV_NAME = 5;                                  // 카카오 지도 단계: 7 이상 = 점, 5~6 = 이름만, 4 이하 = 전체 라벨
  const MAX_FULL = 450;                                           // 화면 안 단지가 이보다 많으면 이름만으로 줄임 (느려지지 않게)
  const DEF_F = { kinds: ['A01', 'A04', 'B01'], unit: 'm2', gMin: '', gMax: '', hhMin: 200, hhMax: '', hhNa: true, yFrom: '', yTo: '' };
  const DEF = { v: 1, codes: [], auto: true, view: null, f: { ...DEF_F } };

  let st = null, inited = false, map = null, geocoder = null;
  let nvIdx = null, nvIdxP = null;                                // { 지역코드: { label, n, … } }
  const regFiles = new Map();                                     // 지역코드 → Promise<[단지…]>
  const loaded = new Map();                                       // 지역코드 → [단지…]
  const ovs = new Map();                                          // 단지 id → { ov, el, mode }
  let cur = null, myDot = null, idleT = null, autoBusy = false;

  /* ── 저장값 ── */
  function loadOpts() {
    const o = Store.get(OKEY, null) || {};
    st = { ...DEF, ...o, f: { ...DEF_F, ...(o.f || {}) } };
    if (!Array.isArray(st.codes)) st.codes = [];
    if (!Array.isArray(st.f.kinds)) st.f.kinds = DEF_F.kinds.slice();
  }
  const save = () => Store.set(OKEY, st);

  /* ── 네이버 단지 목록 읽기 (10분마다 새로 확인) ── */
  const bust = () => Math.floor(Date.now() / 600000);
  const getJson = (f) => fetch(`${CONFIG.DATA_URL}/naver/${f}?t=${bust()}`).then(r => (r.ok ? r.json() : null)).catch(() => null);
  function index() {
    if (nvIdx) return Promise.resolve(nvIdx);
    return nvIdxP || (nvIdxP = getJson('index.json').then(d => { nvIdx = (d && d.r) || {}; return nvIdx; }));
  }
  /** 네이버 평형 [평형번호, 전용, 공급, 타입, 세대수, …] → 전용㎡ 정수로 묶은 목록 (한판정리와 같은 묶음) */
  function pyeongs(it) {
    const m = new Map();
    (it.p || []).forEach(p => {
      const exc = +p[1]; const g = Math.floor(exc); if (!(g > 0)) return;
      const o = m.get(g) || { g, exc, sup: +p[2] || null, hh: 0, types: [] };
      o.hh += +p[4] || 0; if (p[3]) o.types.push(String(p[3])); if (!o.sup && +p[2]) o.sup = +p[2];
      m.set(g, o);
    });
    return [...m.values()].sort((a, b) => a.g - b.g).map(o => ({ ...o, py: o.sup ? Math.round(o.sup / 3.3058) : CONFIG.toPyeong(o.g) }));
  }
  function toCx(code, it) {
    const ua = String(it.ua || ''), yr = +ua.slice(0, 4) || null;
    return { id: 'n:' + it.n, n: it.n, code, nm: it.nm || String(it.n), dn: it.dn || '', gu: it.gu || '', kind: it.t || 'A01', hh: +it.hh || null,
      yr, ym: yr ? ua.slice(2, 4) + '.' + (ua.slice(4, 6) || '01') : '', lat: +it.y, lng: +it.x, ps: pyeongs(it), rd: it.rd || '', j: it.j || '' };
  }
  function regionFile(code) {
    if (!regFiles.has(code)) {
      regFiles.set(code, getJson(`${code}.json`).then(d => {
        const list = ((d && d.items) || []).filter(it => it && it.x && it.y).map(it => toCx(code, it));
        loaded.set(code, list); return list;
      }).catch(() => { regFiles.delete(code); return []; }));
    }
    return regFiles.get(code);
  }
  const regLabel = (code) => ((nvIdx && nvIdx[code] && nvIdx[code].label) || code).replace(/^(\S+?)(특별자치시|특별자치도|특별시|광역시|도)\s/, '');

  /* ── 필터 ── */
  const num = (v) => (v === '' || v == null || isNaN(+v) ? null : +v);
  function passCx(cx) {
    const f = st.f;
    if (!f.kinds.includes(KIND[cx.kind] ? cx.kind : 'A01')) return false;
    const hMin = num(f.hhMin), hMax = num(f.hhMax);
    if (cx.hh == null) { if (!f.hhNa && (hMin != null || hMax != null)) return false; }
    else if ((hMin != null && cx.hh < hMin) || (hMax != null && cx.hh > hMax)) return false;
    const yF = num(f.yFrom), yT = num(f.yTo);
    if (cx.yr != null && ((yF != null && cx.yr < yF) || (yT != null && cx.yr > yT))) return false;
    if (cx.yr == null && cx.kind !== 'B01' && (yF != null || yT != null)) return false;      // 연식을 모르는 기존 단지는 연식 필터를 걸면 뺌 (분양권은 '분양권' 체크로 고름)
    const gMin = num(f.gMin), gMax = num(f.gMax);
    if ((gMin != null || gMax != null) && cx.ps.length) {
      const ok = cx.ps.some(p => { const v = f.unit === 'py' ? p.py : p.exc; return (gMin == null || v >= gMin) && (gMax == null || v <= gMax); });
      if (!ok) return false;
    }
    return true;
  }
  const filterOn = () => { const f = st.f; return ['gMin', 'gMax', 'hhMax', 'yFrom', 'yTo'].some(k => num(f[k]) != null) || num(f.hhMin) !== 200 || f.kinds.length !== 3 || !f.hhNa; };

  /* ── 화면 ── */
  function css() {
    if ($('sm2Css')) return;
    const s = document.createElement('style'); s.id = 'sm2Css';
    s.textContent = `
#tab-smap > .panel{position:relative}
#tab-smap .sm2top{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;margin-bottom:8px}
#tab-smap .sm2top h2{margin:0;font-size:18px}
#tab-smap .sm2bar{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;margin:6px 0}
#tab-smap .sm2bar label{font-size:13px;display:inline-flex;gap:4px;align-items:center;white-space:nowrap}
#tab-smap .sm2bar input[type=number]{width:64px}
#tab-smap .sm2chip{display:inline-flex;align-items:center;gap:4px;padding:2px 4px 2px 10px;border:1px solid var(--line);border-radius:999px;background:var(--panel2);font-size:12.5px}
#tab-smap .sm2chip button{border:0;background:none;color:var(--sub);padding:0 4px;cursor:pointer;font-size:12px}
#tab-smap .sm2chip.ld{opacity:.6}
#tab-smap .sm2filt{border:1px solid var(--line);border-radius:10px;padding:8px 10px;background:var(--panel)}
#tab-smap .sm2filt .grp{display:inline-flex;gap:4px;align-items:center;padding-right:10px;margin-right:4px;border-right:1px solid var(--line)}
#tab-smap .sm2filt .grp:last-of-type{border-right:0}
#tab-smap .sm2filt b{font-size:12.5px;color:var(--sub);font-weight:600}
#tab-smap .sm2filt.on{border-color:var(--accent)}
#tab-smap .sm2msg{font-size:12.5px;color:var(--sub);min-height:18px}
#tab-smap .sm2box{position:relative;border:1px solid var(--line);border-radius:12px;overflow:hidden}
#tab-smap .sm2map{width:100%;height:calc(100vh - 290px);min-height:420px;background:#e9edf2}
#tab-smap .sm2float{position:absolute;z-index:5;display:flex;flex-direction:column;gap:6px;left:10px;top:10px}
#tab-smap .sm2float button{width:36px;height:36px;padding:0;border-radius:10px;border:1px solid #cfd5dd;background:#fff;color:#222;font-size:17px;box-shadow:0 1px 4px rgba(0,0,0,.18);cursor:pointer}
#tab-smap .sm2lv{position:absolute;z-index:5;left:10px;bottom:10px;background:rgba(255,255,255,.92);color:#333;border:1px solid #d5dae1;border-radius:8px;padding:3px 8px;font-size:11.5px}
#tab-smap .sm2pop{position:absolute;z-index:30;top:52px;left:10px;width:300px;max-width:calc(100% - 20px);max-height:calc(100% - 64px);overflow:auto;background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:10px 12px;box-shadow:0 8px 24px rgba(0,0,0,.35);font-size:13px}
#tab-smap .sm2pop[hidden]{display:none}
#tab-smap .sm2pop .hd{display:flex;gap:6px;align-items:flex-start}
#tab-smap .sm2pop .hd b{font-size:15px;line-height:1.3}
#tab-smap .sm2pop .hd small{display:block;color:var(--sub);font-size:12px}
#tab-smap .sm2pop table{width:100%;border-collapse:collapse;margin:8px 0;font-size:12.5px}
#tab-smap .sm2pop th,#tab-smap .sm2pop td{border-bottom:1px solid var(--line);padding:3px 4px;text-align:right}
#tab-smap .sm2pop th{color:var(--sub);font-weight:500}
#tab-smap .sm2pop .nx{font-size:12px;color:var(--sub);margin:6px 0 0}
#tab-smap .sm2regpop{position:absolute;z-index:40;background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:10px;box-shadow:0 8px 24px rgba(0,0,0,.35);width:min(560px,calc(100vw - 30px));max-height:60vh;overflow:auto}
#tab-smap .sm2regpop .gus{display:flex;flex-wrap:wrap;gap:4px 12px;margin-top:8px}
#tab-smap .sm2regpop .gus label{font-size:13px;white-space:nowrap}
#tab-smap .sm2regpop .gus small{color:var(--sub)}
/* 지도 위 라벨 (테마와 상관없이 밝은 카드) */
.sm2w{position:relative;cursor:pointer;font-family:'Pretendard',system-ui,sans-serif;user-select:none}
.sm2w .pt{position:absolute;left:50%;bottom:0;width:8px;height:8px;margin-left:-4px;border-radius:50%;background:#1f2a37;border:2px solid #fff;transform:translateY(50%);box-shadow:0 1px 2px rgba(0,0,0,.4)}
.sm2w .cd{margin-bottom:9px;background:#fff;color:#111;border:1px solid #c9d1db;border-radius:7px;box-shadow:0 2px 6px rgba(0,0,0,.22);overflow:hidden;text-align:center;min-width:64px}
.sm2w .cd .nm{display:block;font-size:12px;font-weight:700;padding:2px 7px;max-width:120px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sm2w .cd .sb{display:block;font-size:10.5px;font-weight:600;padding:1px 6px 2px;color:#fff;white-space:nowrap}
.sm2w.k-A04 .cd{border-color:#b45309}.sm2w.k-B01 .cd{border-color:#7c3aed;border-style:dashed}
.sm2w .kt{font-size:9.5px;font-weight:700;margin-left:3px;padding:0 3px;border-radius:3px;color:#fff;vertical-align:1px}
.sm2w.k-A04 .kt{background:#b45309}.sm2w.k-B01 .kt{background:#7c3aed}
.sm2w.m-name .cd .sb{display:none}
.sm2w.m-name .cd .nm{font-size:11px;padding:1px 6px}
.sm2w.m-dot .cd{display:none}
.sm2w.m-dot .pt{width:var(--d,8px);height:var(--d,8px);margin-left:calc(var(--d,8px) / -2);background:var(--c,#1f2a37);opacity:.88}
.sm2w.sel .cd{outline:3px solid #ff3b30;outline-offset:0}
.sm2w.sel .pt{background:#ff3b30}
.sm2me{width:14px;height:14px;border-radius:50%;background:#1a73e8;border:3px solid #fff;box-shadow:0 0 0 6px rgba(26,115,232,.25)}
@media (max-width:700px){#tab-smap .sm2map{height:calc(100vh - 330px);min-height:360px}#tab-smap .sm2pop{width:auto;right:10px}}`;
    document.head.appendChild(s);
  }
  function html() {
    const f = st.f, ck = (k) => (f.kinds.includes(k) ? 'checked' : '');
    root.innerHTML = `
<section class="panel">
  <div class="sm2top"><h2>시세지도</h2><span class="hint" style="margin:0">네이버 단지 위에 내가 적은 호가를 보는 지도 · 지금은 0단계(단지 표시·필터)예요</span></div>
  <div class="sm2bar">
    <span id="sm2Chips"></span>
    <button id="sm2RegBtn" class="mini">＋ 지역</button>
    <label title="지도를 옮기면 화면 가운데·가장자리의 시군구를 저절로 불러와요 (최대 ${MAX_REG}곳)"><input type="checkbox" id="sm2Auto" ${st.auto ? 'checked' : ''}> 옆 지역 자동</label>
  </div>
  <div class="sm2filt sm2bar" id="sm2Filt">
    <span class="grp"><b>평형</b>
      <select id="sm2Unit" title="평형을 전용면적(㎡) 또는 평(공급 기준)으로"><option value="m2">전용㎡</option><option value="py">평</option></select>
      <input type="number" id="sm2GMin" min="0" placeholder="최소" value="${esc(f.gMin)}"> ~ <input type="number" id="sm2GMax" min="0" placeholder="최대" value="${esc(f.gMax)}"></span>
    <span class="grp"><b>세대수</b>
      <input type="number" id="sm2HMin" min="0" step="50" placeholder="최소" value="${esc(f.hhMin)}"> ~ <input type="number" id="sm2HMax" min="0" step="50" placeholder="최대" value="${esc(f.hhMax)}">
      <label title="세대수 자료가 없는 단지도 보여 줘요"><input type="checkbox" id="sm2HNa" ${f.hhNa ? 'checked' : ''}> 모름 포함</label></span>
    <span class="grp"><b>연식</b>
      <input type="number" id="sm2YF" min="1950" max="2100" placeholder="시작" value="${esc(f.yFrom)}"> ~ <input type="number" id="sm2YT" min="1950" max="2100" placeholder="끝" value="${esc(f.yTo)}"> <small class="hint" style="margin:0">년</small></span>
    <span class="grp"><b>종류</b>
      <label><input type="checkbox" data-kind="A01" ${ck('A01')}> 아파트</label>
      <label><input type="checkbox" data-kind="A04" ${ck('A04')}> 재건축</label>
      <label><input type="checkbox" data-kind="B01" ${ck('B01')}> 분양권</label></span>
    <button id="sm2FReset" class="mini">필터 초기화</button>
  </div>
  <div class="sm2msg" id="sm2Msg"></div>
  <div class="sm2box">
    <div class="sm2map" id="sm2Map"></div>
    <div class="sm2float"><button id="sm2Me" title="내 위치로">📍</button><button id="sm2Fit" title="불러온 지역 전체 보기">⤢</button></div>
    <div class="sm2lv" id="sm2Lv"></div>
    <div class="sm2pop" id="sm2Pop" hidden></div>
  </div>
  <div class="sm2regpop" id="sm2RegPop" hidden></div>
</section>`;
    $('sm2Unit').value = f.unit === 'py' ? 'py' : 'm2';
  }

  /* ── 지역 ── */
  function chips() {
    $('sm2Chips').innerHTML = st.codes.map(c => `<span class="sm2chip${loaded.has(c) ? '' : ' ld'}">${esc(regLabel(c))}${loaded.has(c) ? ` <small>${loaded.get(c).length}</small>` : ' …'}<button data-rm="${c}" title="이 지역 빼기">✕</button></span>`).join(' ')
      || '<span class="hint" style="margin:0">지역이 없어요 — 📍 내 위치 또는 ＋ 지역</span>';
  }
  async function addRegion(code, opt = {}) {
    await index();
    if (!nvIdx[code]) { U.toast(`${code} 지역은 네이버 단지 목록이 아직 없어요.`); return false; }
    if (!st.codes.includes(code)) {
      st.codes.push(code);
      while (st.codes.length > MAX_REG) { const old = st.codes.shift(); dropRegion(old); }
      save();
    }
    chips();
    say(`${regLabel(code)} 단지 불러오는 중…`);
    await regionFile(code);
    chips(); redraw();
    if (opt.fit) fitTo([code]);
    return true;
  }
  function dropRegion(code) {
    for (const cx of loaded.get(code) || []) { const o = ovs.get(cx.id); if (o) { o.ov.setMap(null); ovs.delete(cx.id); } }
    if (cur && cur.code === code) closePop();
  }
  function removeRegion(code) { st.codes = st.codes.filter(c => c !== code); save(); dropRegion(code); chips(); redraw(); }
  function fitTo(codes) {
    const pts = codes.flatMap(c => (loaded.get(c) || []).filter(passCx)).map(cx => ({ lat: cx.lat, lng: cx.lng }));
    if (pts.length > 1) KMap.fit(map, pts); else if (pts.length) { map.setCenter(KMap.LL(pts[0])); map.setLevel(4); }
  }
  function regPop() {
    const p = $('sm2RegPop'), list = Object.entries(nvIdx || {}).map(([code, v]) => ({ code, label: v.label || code, n: v.n || 0 }));
    const sidoOf = (l) => l.split(/\s+/)[0];
    const sidos = [...new Set(list.map(x => sidoOf(x.label)))], cs = p.dataset.sido || sidos[0] || '';
    p.innerHTML = `<div class="sm2bar" style="margin:0"><b>지역 고르기</b><select id="sm2Sido">${sidos.map(s => `<option${s === cs ? ' selected' : ''}>${esc(s)}</option>`).join('')}</select>
      <span class="hint" style="margin:0">네이버 단지 목록이 올라간 지역만 나와요 · 최대 ${MAX_REG}곳</span><span class="grow"></span><button class="mini" data-close="1">닫기 ✕</button></div>
      <div class="gus">${list.filter(x => sidoOf(x.label) === cs).map(x => `<label><input type="checkbox" data-code="${x.code}" ${st.codes.includes(x.code) ? 'checked' : ''}> ${esc(x.label.replace(/^\S+\s/, ''))} <small>${x.n}</small></label>`).join('')}</div>`;
    const b = $('sm2RegBtn').getBoundingClientRect(), host = root.querySelector('.panel').getBoundingClientRect();
    p.style.left = Math.max(0, b.left - host.left) + 'px'; p.style.top = (b.bottom - host.top + 6) + 'px';
  }
  /** 좌표 → 지역코드 (카카오 행정구역 → 네이버 목록 코드, 코드가 다르면 이름으로) */
  const ptMemo = new Map();
  function regionAt(lat, lng) {
    const k = lat.toFixed(3) + ',' + lng.toFixed(3);
    if (ptMemo.has(k)) return Promise.resolve(ptMemo.get(k));
    return new Promise(res => {
      if (!geocoder) return res(null);
      geocoder.coord2RegionCode(lng, lat, (rs, s) => {
        let code = null;
        if (s === kakao.maps.services.Status.OK) {
          const b = rs.find(x => x.region_type === 'B') || rs[0];
          if (b) {
            code = String(b.code || '').slice(0, 5);
            if (!nvIdx[code]) {                              // 코드가 다르면 (예: 새로 바뀐 구) 이름으로 맞춤
              const want = (String(b.region_1depth_name || '').slice(0, 2) + ' ' + String(b.region_2depth_name || '')).replace(/\s+/g, '');
              const hit = Object.entries(nvIdx).find(([, v]) => { const l = String(v.label || ''); return (l.slice(0, 2) + ' ' + l.replace(/^\S+\s/, '')).replace(/\s+/g, '') === want; });
              code = hit ? hit[0] : null;
            }
          }
        }
        ptMemo.set(k, code); res(code);
      });
    });
  }
  /** 지도를 옮기면: 가운데 + 네 변 가운데의 시군구를 불러옴 */
  async function autoRegions() {
    if (!st.auto || !map || autoBusy || map.getLevel() > 6) return;
    autoBusy = true;
    try {
      await index();
      const b = map.getBounds(), sw = b.getSouthWest(), ne = b.getNorthEast(), c = map.getCenter();
      const my = (sw.getLat() + ne.getLat()) / 2, mx = (sw.getLng() + ne.getLng()) / 2;
      const pts = [[c.getLat(), c.getLng()], [ne.getLat(), mx], [sw.getLat(), mx], [my, sw.getLng()], [my, ne.getLng()]];
      const codes = [];
      for (const [la, ln] of pts) { const code = await regionAt(la, ln); if (code && !codes.includes(code)) codes.push(code); }
      const center = codes[0];
      for (const code of codes) if (!st.codes.includes(code)) await addRegion(code);
      if (!center && map.getLevel() <= 6) {
        const any = await regionAt(c.getLat(), c.getLng());
        if (!any) say('지도 가운데 지역은 네이버 단지 목록이 아직 없어요. (가이드·설정의 수집 버튼으로 "단지 목록"을 올리면 나와요)');
      }
    } finally { autoBusy = false; }
  }

  /* ── 지도 그리기 ── */
  function say(t) { const m = $('sm2Msg'); if (m) m.textContent = t || ''; }
  const modeOf = (lv) => (lv >= LV_DOT ? 'dot' : lv >= LV_NAME ? 'name' : 'full');
  function ageColor(cx) {                       // 아래 칸 색: 연식 (분양권 보라 · 5년 이내 초록 · 10년 파랑 · 20년 남색 · 30년 회색 · 그 이상 갈색)
    if (cx.kind === 'B01' || cx.yr == null) return '#7c3aed';
    const a = NOW_Y - cx.yr;
    return a <= 5 ? '#16a34a' : a <= 10 ? '#2563eb' : a <= 20 ? '#1e3a8a' : a <= 30 ? '#64748b' : '#8b5e3c';
  }
  function dotSize(cx) { const h = cx.hh || 0; return h >= 2000 ? 18 : h >= 1000 ? 15 : h >= 500 ? 12 : h >= 300 ? 10 : 8; }
  function build(cx) {
    const el = document.createElement('div');
    el.className = `sm2w k-${cx.kind}`;
    el.title = `${cx.nm}${cx.dn ? ' · ' + cx.dn : ''}`;
    const kt = cx.kind === 'A04' || cx.kind === 'B01' ? `<span class="kt">${KIND[cx.kind]}</span>` : '';
    const sub = cx.kind === 'B01' && !cx.yr ? '입주 예정' : `${cx.ym ? "'" + cx.ym : '연식 ?'}${cx.hh ? ' · ' + cx.hh.toLocaleString() + '세대' : ''}`;
    el.innerHTML = `<div class="cd"><span class="nm">${esc(cx.nm)}${kt}</span><span class="sb" style="background:${ageColor(cx)}">${esc(sub)}</span></div><i class="pt"></i>`;
    el.style.setProperty('--d', dotSize(cx) + 'px'); el.style.setProperty('--c', ageColor(cx));
    el.addEventListener('click', (e) => { e.stopPropagation(); openPop(cx); });
    const ov = new kakao.maps.CustomOverlay({ position: KMap.LL(cx), content: el, xAnchor: 0.5, yAnchor: 1, zIndex: 3, clickable: true });
    return { ov, el, mode: '' };
  }
  function redraw() {
    if (!map) return;
    const lv = map.getLevel(), b = map.getBounds(), sw = b.getSouthWest(), ne = b.getNorthEast();
    const dy = (ne.getLat() - sw.getLat()) * 0.15, dx = (ne.getLng() - sw.getLng()) * 0.15;
    const inB = (cx) => cx.lat >= sw.getLat() - dy && cx.lat <= ne.getLat() + dy && cx.lng >= sw.getLng() - dx && cx.lng <= ne.getLng() + dx;
    const all = st.codes.flatMap(c => loaded.get(c) || []);
    const pass = all.filter(passCx), vis = pass.filter(inB);
    let mode = modeOf(lv);
    if (mode === 'full' && vis.length > MAX_FULL) mode = 'name';
    const want = new Set(vis.map(cx => cx.id));
    for (const [id, o] of ovs) if (!want.has(id)) { o.ov.setMap(null); ovs.delete(id); }
    for (const cx of vis) {
      let o = ovs.get(cx.id);
      if (!o) { o = build(cx); ovs.set(cx.id, o); o.ov.setMap(map); }
      if (o.mode !== mode) { o.el.classList.remove('m-dot', 'm-name', 'm-full'); o.el.classList.add('m-' + mode); o.mode = mode; }
      o.el.classList.toggle('sel', !!cur && cur.id === cx.id);
      o.ov.setZIndex(mode === 'dot' ? 2 : (cx.hh || 0) >= 1000 ? 5 : 3);
    }
    const hid = all.length - pass.length;
    const lg = [['#16a34a', '5년↓'], ['#2563eb', '10년↓'], ['#1e3a8a', '20년↓'], ['#64748b', '30년↓'], ['#8b5e3c', '30년↑'], ['#7c3aed', '분양권']].map(([c, t]) => `<i style="display:inline-block;width:9px;height:9px;border-radius:50%;background:${c};margin:0 2px 0 6px;vertical-align:-1px"></i>${t}`).join('');
    $('sm2Lv').innerHTML = esc({ dot: '멀리: 점 (크기 = 세대수)', name: '중간: 단지명', full: '가까이: 단지명 · 연식 · 세대수' }[mode] + (mode === 'name' && modeOf(lv) === 'full' ? ` (화면 안 ${vis.length}개라 줄임)` : '')) + (mode === 'name' ? '' : ` · 연식 ${lg}`);
    $('sm2Filt').classList.toggle('on', filterOn());
    if (!st.codes.length) say('지역을 골라 주세요. 📍 내 위치를 누르거나 ＋ 지역에서 고르면 그 지역 네이버 단지가 나와요.');
    else if (st.codes.some(c => !loaded.has(c))) say('단지 불러오는 중…');
    else say(`불러온 단지 ${all.length.toLocaleString()}개 · 필터 통과 ${pass.length.toLocaleString()}개${hid ? ` (필터로 ${hid.toLocaleString()}개 숨김)` : ''} · 화면 안 ${vis.length.toLocaleString()}개`);
  }

  /* ── 단지 정보 카드 (1단계에서 호가 입력 창으로 바뀜) ── */
  function openPop(cx) {
    cur = cx; redraw();
    const f = st.f, gMin = num(f.gMin), gMax = num(f.gMax);
    const inR = (p) => { const v = f.unit === 'py' ? p.py : p.exc; return (gMin == null || v >= gMin) && (gMax == null || v <= gMax); };
    const rows = cx.ps.map(p => `<tr${(gMin != null || gMax != null) && !inR(p) ? ' style="opacity:.45"' : ''}><td style="text-align:left">${p.g}㎡</td><td>${p.py}평</td><td>${p.sup ? p.sup.toFixed(1) + '㎡' : '-'}</td><td>${p.hh ? p.hh.toLocaleString() : '-'}</td></tr>`).join('');
    $('sm2Pop').innerHTML = `<div class="hd"><div style="flex:1"><b>${esc(cx.nm)}</b><small>${esc(regLabel(cx.code))} ${esc(cx.dn)}${cx.j ? ' ' + esc(cx.j) : ''} · ${KIND[cx.kind] || cx.kind}</small>
        <small>${cx.yr ? `사용승인 ${cx.yr}년 (${NOW_Y - cx.yr}년차)` : cx.kind === 'B01' ? '입주 예정' : '연식 모름'} · ${cx.hh ? cx.hh.toLocaleString() + '세대' : '세대수 모름'}</small></div>
        <button class="mini" data-pp="close">✕</button></div>
      ${cx.ps.length ? `<table><tr><th style="text-align:left">전용</th><th>평</th><th>공급</th><th>세대</th></tr>${rows}</table>` : '<p class="hint">평형 정보가 없어요.</p>'}
      <div class="bar" style="margin:0"><a class="btn mini" href="https://fin.land.naver.com/complexes/${encodeURIComponent(cx.n)}" target="_blank" rel="noopener">네이버 부동산</a></div>
      <p class="nx">다음 단계(1단계)에서 여기서 평형별 매매·전세 호가를 적게 됩니다.</p>`;
    $('sm2Pop').hidden = false;
  }
  function closePop() { cur = null; const p = $('sm2Pop'); if (p) { p.hidden = true; p.innerHTML = ''; } if (map) redraw(); }

  /* ── 내 위치 ── */
  function myLocation(first) {
    if (!navigator.geolocation) { if (first) startFallback(); else U.toast('이 브라우저는 위치 찾기를 지원하지 않아요.'); return; }
    say('📍 내 위치 찾는 중… (브라우저가 위치 허용을 물으면 "허용")');
    navigator.geolocation.getCurrentPosition(async (p) => {
      const ll = { lat: p.coords.latitude, lng: p.coords.longitude };
      map.setLevel(4); map.setCenter(KMap.LL(ll));
      if (myDot) myDot.setMap(null);
      const el = document.createElement('div'); el.className = 'sm2me'; el.title = '내 위치';
      myDot = new kakao.maps.CustomOverlay({ position: KMap.LL(ll), content: el, zIndex: 9 }); myDot.setMap(map);
      await index();
      const code = await regionAt(ll.lat, ll.lng);
      if (code) await addRegion(code); else say('내 위치 지역은 네이버 단지 목록이 아직 없어요. ＋ 지역에서 골라 주세요.');
    }, () => { if (first) startFallback(); else U.toast('위치를 가져오지 못했어요. 브라우저의 위치 허용을 확인하세요.'); }, { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 });
  }
  function startFallback() {
    if (st.codes.length) { Promise.all(st.codes.map(regionFile)).then(() => { chips(); fitTo(st.codes); redraw(); }); }
    else { say('＋ 지역에서 지역을 골라 주세요.'); openRegPop(); }
  }
  function openRegPop() { const p = $('sm2RegPop'); p.hidden = false; regPop(); }

  /* ── 이벤트 ── */
  /** 저장된 필터 값 → 입력칸 */
  function fillFilter() {
    const f = st.f;
    $('sm2Unit').value = f.unit === 'py' ? 'py' : 'm2';
    $('sm2GMin').value = f.gMin ?? ''; $('sm2GMax').value = f.gMax ?? ''; $('sm2HMin').value = f.hhMin ?? ''; $('sm2HMax').value = f.hhMax ?? '';
    $('sm2HNa').checked = !!f.hhNa; $('sm2YF').value = f.yFrom ?? ''; $('sm2YT').value = f.yTo ?? '';
    root.querySelectorAll('[data-kind]').forEach(x => { x.checked = f.kinds.includes(x.dataset.kind); });
  }
  function readFilter() {
    const f = st.f, v = (id) => $(id).value.trim();
    f.unit = $('sm2Unit').value; f.gMin = v('sm2GMin'); f.gMax = v('sm2GMax'); f.hhMin = v('sm2HMin'); f.hhMax = v('sm2HMax'); f.hhNa = $('sm2HNa').checked;
    f.yFrom = v('sm2YF'); f.yTo = v('sm2YT');
    f.kinds = [...root.querySelectorAll('[data-kind]')].filter(x => x.checked).map(x => x.dataset.kind);
    save(); redraw();
    if (cur) openPop(cur);
  }
  function wire() {
    let ft = null;
    $('sm2Filt').addEventListener('input', () => { clearTimeout(ft); ft = setTimeout(readFilter, 250); });
    $('sm2Filt').addEventListener('change', () => { clearTimeout(ft); readFilter(); });
    $('sm2Unit').addEventListener('change', () => { $('sm2GMin').value = ''; $('sm2GMax').value = ''; readFilter(); });     // 단위를 바꾸면 숫자 뜻이 달라지므로 비움
    $('sm2FReset').onclick = () => { st.f = { ...DEF_F, kinds: DEF_F.kinds.slice() }; fillFilter(); readFilter(); };   // 지도는 그대로 두고 필터 칸만 되돌림
    $('sm2Auto').onchange = () => { st.auto = $('sm2Auto').checked; save(); if (st.auto) autoRegions(); };
    $('sm2Chips').onclick = (e) => { const b = e.target.closest('[data-rm]'); if (b) removeRegion(b.dataset.rm); };
    $('sm2RegBtn').onclick = async () => { const p = $('sm2RegPop'); if (!p.hidden) { p.hidden = true; return; } await index(); openRegPop(); };
    $('sm2RegPop').onclick = (e) => { if (e.target.closest('[data-close]')) $('sm2RegPop').hidden = true; };
    $('sm2RegPop').onchange = async (e) => {
      const t = e.target;
      if (t.id === 'sm2Sido') { $('sm2RegPop').dataset.sido = t.value; return regPop(); }
      if (t.dataset.code) {
        if (t.checked) { if (st.codes.length >= MAX_REG) U.toast(`최대 ${MAX_REG}곳까지 불러와요. 가장 먼저 넣은 지역이 빠져요.`); await addRegion(t.dataset.code, { fit: true }); }
        else removeRegion(t.dataset.code);
        regPop();
      }
    };
    $('sm2Me').onclick = () => myLocation(false);
    $('sm2Fit').onclick = () => { if (st.codes.length) fitTo(st.codes); };
    $('sm2Pop').onclick = (e) => { if (e.target.closest('[data-pp="close"]')) closePop(); };
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !root.hidden) { if (!$('sm2RegPop').hidden) $('sm2RegPop').hidden = true; else if (cur) closePop(); } });
    document.addEventListener('click', (e) => { const p = $('sm2RegPop'); if (p && !p.hidden && !p.contains(e.target) && e.target.id !== 'sm2RegBtn') p.hidden = true; });
  }

  async function init() {
    if (inited) return;
    inited = true;
    loadOpts(); css(); html(); wire(); chips();
    if (!KMap.ready()) { $('sm2Map').innerHTML = `<p class="empty" style="padding:20px">${KMap.needKeyHtml}</p>`; return; }
    try { await KMap.load(); } catch (e) { $('sm2Map').innerHTML = `<p class="empty" style="padding:20px">${esc(e.message || e)}</p>`; return; }
    await index();
    const v = st.view && st.view.lat ? st.view : { lat: 37.3943, lng: 126.9568, lv: 5 };
    map = KMap.create($('sm2Map'), v, v.lv || 5);
    geocoder = new kakao.maps.services.Geocoder();
    kakao.maps.event.addListener(map, 'click', () => { if (cur) closePop(); });
    kakao.maps.event.addListener(map, 'idle', () => {
      const c = map.getCenter(); st.view = { lat: +c.getLat().toFixed(5), lng: +c.getLng().toFixed(5), lv: map.getLevel() }; save();
      redraw();
      clearTimeout(idleT); idleT = setTimeout(autoRegions, 500);
    });
    if (st.codes.length) {
      say('단지 불러오는 중…');
      await Promise.all(st.codes.map(regionFile));
      chips();
      if (!st.view) fitTo(st.codes);
      redraw();
      autoRegions();
    } else myLocation(true);
  }
  /** 탭을 열 때 (app.js 가 부름) */
  async function open() {
    if (!inited) await init();
    else if (map) { map.relayout(); redraw(); }
  }
  return { open, _st: () => st, _loaded: () => loaded, _map: () => map };
})();
