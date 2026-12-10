/* ─────────────────────────────────────────────────────────
   sisemap2.js — [시세지도] 탭 (새 탭, 2026-12) : 네이버 단지 위에 내가 적은 호가를 보는 지도
   (예전 시세지도는 이름만 "트래킹지도"로 바뀌었고 js/pricemap.js 그대로입니다)

   0단계 · 탭 뼈대 · 카카오 지도 · 네이버 단지 목록(data/naver/<지역코드>.json) 표시
         · 지역: 고른 시군구 + 지도를 옮기면 옆 시군구 자동 (한 번에 최대 6곳)
         · 필터: 평형(전용㎡/평) · 세대수 · 연식 · 종류(아파트·재건축·분양권)
   1단계 · 호가 입력 창: 단지의 네이버 평형이 줄로 미리 채워짐 · 매매/전세/투자금/메모 (억 단위) · 엑셀 붙여넣기
         · 달별 기록 (위쪽 "기준 달" — 최신 기록 또는 고른 달, 그 달 기록이 없으면 그 전 기록을 흐리게)
         · 투자금: 비우면 매매−전세 자동(흐린 글씨), 직접 적으면 그 값 우선(✎)
         · 라벨 아래 평형 칩 "84 7.5/4.2" — 칩 색 = 매매 억대 (🏷 표시에서 시작 억·간격 조절)
         · 🏷 표시: 평형 표기(전용㎡ / 평 / 둘 다) · 점 색(매매 억대 / 연식) · 칩에 투자금 · 오래된 호가 흐리게
         · 필터 추가: 도시형·생활형 숨기기(기본 켜짐) · 시세 있는 단지만 · 매매·투자금 범위
   묶음①  · 라벨 디자인 39가지 (js/smapstyles.js) · 🎨 디자인 고르기 창 · ☆ 즐겨찾기(기기 간 동기화) · 기본 = S1 다크 글래스
         · 공통 옵션: 숫자 모양(8.3 / 8.30 / 8억3천) · 보일 값(전세·투자금·전세가율) · 대표 평형 · 크기 · 글꼴 · 긴 이름 줄이기
         · 가격 색: 기준(매매/전세/투자금/전세가율) · 구간(시작·간격 또는 경계 직접) · 프리셋 5가지(기본 노랑→빨강) · 칸 색 직접 · 칠할 곳 · 끄기 (기기 간 동기화)
         · 자동 정렬(겹치지 않게 · 지도 가장자리와 버튼 자리 피함 · 가는 선으로 이음) · 라벨 바로 끌어 옮기기(두 번 누르면 원위치) · ☐ 위치 기억하기
         · ⛶ 크게 보기 · 📷 캡처 모드 · 휴대폰: 필터 접기
   다음: 묶음② 한판정리 호가 자동입력 · 단지 직접 추가·목록 표·엑셀

   원칙: 다른 탭과 완전히 독립. 네이버 단지 목록은 읽기만 하고, 저장은 이 탭 자기 공간만 씁니다.
   저장: apt.smap.v1     = { 네이버번호: { nm, code, h: { 평형(전용㎡ 정수): { YYYYMM: { s, r, inv, memo, at } } } } }   (금액 = 만원)
                           → 기기 간 자동 동기화 · 백업 파일 · 안전 보관에 들어감
         apt.smapStyle.v1 = { fav: [디자인…], col: 가격 색 설정 }   → 기기 간 동기화 · 백업
         apt.smapPos.v1  = { 단지id: [dx, dy] } 옮긴 라벨 위치(화면 px) — "위치 기억하기"를 켰을 때만 → 기기 간 동기화 · 백업
         apt.smapOpts.v1 = 지역 · 필터 · 기준 달 · 표시 설정(디자인·숫자·크기 등) · 지도 위치 (이 기기 화면 설정)
   ───────────────────────────────────────────────────────── */
const SiseMap2 = (() => {
  const root = document.getElementById('tab-smap');
  if (!root) return {};
  const $ = (id) => document.getElementById(id);
  const esc = (s) => U.esc(s);
  const DKEY = 'apt.smap.v1', OKEY = 'apt.smapOpts.v1', SKEY = 'apt.smapStyle.v1', PKEY = 'apt.smapPos.v1';
  const MAX_REG = 6;                                              // 한 번에 불러 두는 시군구 수 (넘으면 오래된 것부터 내림)
  const KIND = { A01: '아파트', A04: '재건축', B01: '분양권' };
  const DOSI = /도시형|생활형|도시생활/;                           // 도시형 생활주택 (이름에 붙어 있음)
  const NOW = new Date(), NOW_Y = NOW.getFullYear(), NOW_YM = NOW_Y * 100 + NOW.getMonth() + 1;
  const LV_DOT = 7, LV_NAME = 5;                                  // 카카오 지도 단계: 7 이상 = 점, 5~6 = 이름 + 대표 평형, 4 이하 = 전체 라벨
  const MAX_FULL = 450;                                           // 화면 안 단지가 이보다 많으면 이름만으로 줄임 (느려지지 않게)
  const OLD_M = 2;                                                // 이보다 오래된 호가(개월)는 흐리게
  const SS = typeof SmapStyles !== 'undefined' ? SmapStyles : null;            // 라벨 디자인·색 프리셋 (js/smapstyles.js)
  const DEF_F = { kinds: ['A01', 'A04', 'B01'], dosi: true, unit: 'm2', gMin: '', gMax: '', hhMin: 200, hhMax: '', hhNa: true, yFrom: '', yTo: '', priced: false, sMin: '', sMax: '', iMin: '', iMax: '' };
  const DEF_SH = { design: 'S1', py: 'm2', dot: 'price', old: true, num: '1', showR: true, inv: false, ratio: false, rep: 'auto', sc: 1, font: 'pretendard', cut: 10, auto: true, keep: false, legend: true };
  const DEF_COL = { by: 's', pre: 'yr', mode: 'step', lo: 3, w: 1, cuts: '', pal: null, tgt: { chip: true, name: false, bd: false }, off: false, one: '#2563eb' };
  const DEF = { v: 1, codes: [], auto: true, view: null, vm: 0, fold: null, f: { ...DEF_F }, sh: { ...DEF_SH } };

  let st = null, data = {}, stl = null, inited = false, map = null, geocoder = null;
  let nvIdx = null, nvIdxP = null;                                // { 지역코드: { label, n, … } }
  const regFiles = new Map();                                     // 지역코드 → Promise<[단지…]>
  const loaded = new Map();                                       // 지역코드 → [단지…]
  const ovs = new Map();                                          // 단지 id → { ov, el, mode, sig, cx }
  const memPos = new Map();                                       // 옮긴 라벨 위치 (이번 화면 동안) 단지id → [dx, dy]
  let cur = null, ed = null, myDot = null, idleT = null, autoBusy = false, layT = null;

  /* ── 저장값 ── */
  function loadOpts() {
    const o = Store.get(OKEY, null) || {};
    st = { ...DEF, ...o, f: { ...DEF_F, ...(o.f || {}) }, sh: { ...DEF_SH, ...(o.sh || {}) } };
    if (!Array.isArray(st.codes)) st.codes = [];
    if (!Array.isArray(st.f.kinds)) st.f.kinds = DEF_F.kinds.slice();
    if (!SS || !SS.LIST.some(d => d.id === st.sh.design)) st.sh.design = 'S1';
    loadStyle(o.sh);
  }
  /** 디자인 즐겨찾기 · 가격 색 (기기 간 동기화). 예전(1단계) 억대 시작·간격이 있으면 이어받음 */
  function loadStyle(oldSh) {
    const v = Store.get(SKEY, null) || {};
    const c = { ...DEF_COL, ...(v.col || {}), tgt: { ...DEF_COL.tgt, ...((v.col || {}).tgt || {}) } };
    if (!v.col && oldSh && oldSh.lo != null) { c.lo = +oldSh.lo || 3; c.w = +oldSh.w || 1; }
    if (!Array.isArray(c.pal) || !c.pal.length) c.pal = presetPal(c.pre);
    stl = { fav: Array.isArray(v.fav) ? v.fav.filter(id => SS && SS.LIST.some(d => d.id === id)) : (SS ? SS.FAV0.slice() : []), col: c };
  }
  const saveStyle = () => Store.set(SKEY, stl);
  const presetPal = (k) => (SS && SS.PRESETS[k] ? SS.PRESETS[k][1].slice() : SS ? SS.PRESETS.yr[1].slice() : ['#2563eb']);
  function loadPos() { memPos.clear(); if (!st.sh.keep) return; const v = Store.get(PKEY, null) || {}; Object.keys(v).forEach(k => { if (Array.isArray(v[k])) memPos.set(k, v[k]); }); }
  function savePos() { if (!st.sh.keep) return; const o = {}; memPos.forEach((v, k) => { o[k] = [Math.round(v[0]), Math.round(v[1])]; }); Store.set(PKEY, o); }
  const save = () => Store.set(OKEY, st);
  function loadData() { const v = Store.get(DKEY, null); data = v && typeof v === 'object' && !Array.isArray(v) ? v : {}; }
  function saveData() {
    for (const k of Object.keys(data)) {                          // 빈 기록 정리
      const H = (data[k] && data[k].h) || {};
      for (const g of Object.keys(H)) { for (const y of Object.keys(H[g])) if (!H[g][y]) delete H[g][y]; if (!Object.keys(H[g]).length) delete H[g]; }
      if (!Object.keys(H).length) delete data[k];
    }
    Store.set(DKEY, data);
  }

  /* ── 금액 ── */
  const eok = (v) => (v == null ? '' : String(+(v / 10000).toFixed(2)));               // 만원 → "7.5"
  const toMan = (t) => { const s = String(t || '').replace(/[,\s억]/g, ''); if (!s) return null; const n = +s; return isFinite(n) ? Math.round(n * 10000) : NaN; };
  const ymText = (ym) => `${String(Math.floor(ym / 100)).slice(2)}.${String(ym % 100).padStart(2, '0')}`;
  const ymAdd = (ym, k) => { let y = Math.floor(ym / 100), m = (ym % 100) + k; while (m < 1) { m += 12; y--; } while (m > 12) { m -= 12; y++; } return y * 100 + m; };
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const has = (q) => !!q && (q.s != null || q.r != null || q.inv != null);
  const invOf = (q) => (q && q.inv != null ? { v: q.inv, man: true } : q && q.s != null && q.r != null ? { v: q.s - q.r, man: false } : null);
  /** 숫자 모양: 1 = 8.3 · 2 = 8.30 · 3 = 8억3천 (만원 → 글자) */
  function fmt(v) {
    if (v == null || isNaN(v)) return '-';
    const n = st.sh.num, x = v / 10000;
    if (n === '2') return x.toFixed(2);
    if (n === '3') { const sg = v < 0 ? '-' : '', a = Math.abs(v); let e = Math.floor(a / 10000), ch = Math.round((a - e * 10000) / 1000); if (ch === 10) { e++; ch = 0; } return sg + (e ? `${e}억${ch ? ch + '천' : ''}` : `${ch}천`); }
    return String(+x.toFixed(2));
  }

  /* ── 가격 색 (기준 · 구간 · 프리셋 · 칸 색 · 칠할 곳) ── */
  const COL_BY = { s: ['매매', '억'], r: ['전세', '억'], inv: ['투자금', '억'], ratio: ['전세가율', '%'] };
  const COL_DEF_RANGE = { s: [3, 1], r: [2, 1], inv: [1, 1], ratio: [40, 10] };
  function colVal(q) {
    const by = stl.col.by;
    if (!q) return null;
    if (by === 'r') return q.r == null ? null : q.r / 10000;
    if (by === 'inv') { const iv = invOf(q); return iv ? iv.v / 10000 : null; }
    if (by === 'ratio') return q.s && q.r != null ? q.r / q.s * 100 : null;
    return q.s == null ? null : q.s / 10000;
  }
  /** 구간 경계 목록 (경계 n개 → 칸 n+1개) */
  function edges() {
    const c = stl.col;
    if (c.mode === 'cuts') { const e = String(c.cuts || '').split(/[,\s]+/).map(Number).filter(x => isFinite(x) && String(x) !== '').sort((a, b) => a - b); if (e.length) return [...new Set(e)]; }
    const lo = +c.lo || 0, w = +c.w > 0 ? +c.w : 1, n = Math.max(2, c.pal.length);
    return Array.from({ length: n - 1 }, (_, i) => +(lo + i * w).toFixed(3));
  }
  const nBands = () => edges().length + 1;
  function bandOf(v) { if (v == null) return -1; const e = edges(); let i = 0; while (i < e.length && v >= e[i]) i++; return i; }
  function palAt(i) { const p = stl.col.pal; return p[Math.min(i, p.length - 1)] || '#94a3b8'; }
  const colorOfV = (v) => (stl.col.off ? stl.col.one : v == null ? '#9ca3af' : palAt(bandOf(v)));
  const colorOfQ = (q) => colorOfV(colVal(q));
  function bandText(i) {
    const e = edges(), u = COL_BY[stl.col.by][1], f = (x) => +(+x).toFixed(2);
    if (i === 0) return `${f(e[0])}${u}↓`;
    if (i >= e.length) return `${f(e[e.length - 1])}${u}↑`;
    const a = e[i - 1], b = e[i];
    return u === '억' && b - a === 1 && Number.isInteger(a) ? `${a}억대` : `${f(a)}~${f(b)}`;
  }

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
      yr, ym: yr ? ua.slice(2, 4) + '.' + (ua.slice(4, 6) || '01') : '', lat: +it.y, lng: +it.x, ps: pyeongs(it), rd: it.rd || '', j: it.j || '',
      dosi: DOSI.test(it.nm || '') };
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

  /* ── 평형 ── */
  const pOf = (cx, g) => (cx.ps || []).find(p => p.g === +g) || null;
  const pyOf = (cx, g) => { const p = pOf(cx, g); return p ? p.py : CONFIG.toPyeong(+g); };
  /** 평형 표기 (🏷 표시 설정): 전용84 / 34평 / 전용84·34평 */
  function gText(cx, g, mode = st.sh.py) { return mode === 'py' ? `${pyOf(cx, g)}평` : mode === 'both' ? `전용${g}·${pyOf(cx, g)}평` : `전용${g}`; }
  const unitVal = (cx, g) => (st.f.unit === 'py' ? pyOf(cx, g) : +g);

  /* ── 기록 → 화면에 보일 줄 ── */
  const H = (cx) => (data[String(cx.n)] && data[String(cx.n)].h) || {};
  const ymsOf = (map) => Object.keys(map || {}).map(Number).filter(y => y && has(map[y])).sort((a, b) => b - a);
  /** 단지의 평형별 표시 값 [{ g, q, ym, dim }] — 기준 달이면 그 달(없으면 그 전 기록을 흐리게), 최신이면 가장 최근 기록 */
  function rowsOf(cx) {
    const out = [], h = H(cx);
    for (const g of Object.keys(h)) {
      const ys = ymsOf(h[g]); if (!ys.length) continue;
      let y = 0, dim = false;
      if (st.vm) { y = ys.find(x => x <= st.vm) || 0; dim = !!y && y !== st.vm; }
      else { y = ys[0]; dim = !!st.sh.old && y < ymAdd(NOW_YM, -OLD_M); }
      if (!y) continue;
      out.push({ g: +g, q: h[g][y], ym: y, dim });
    }
    return out.sort((a, b) => a.g - b.g);
  }
  /** 평형 필터(최소~최대)에 맞는 줄만 */
  function inGRange(cx, g) { const a = num(st.f.gMin), b = num(st.f.gMax), v = unitVal(cx, g); return (a == null || v >= a) && (b == null || v <= b); }
  function shownRows(cx) { return rowsOf(cx).filter(r => inGRange(cx, r.g) && passPrice(r)); }
  /** 대표 평형: 84㎡에 가장 가까운 줄 */
  function repOf(rows) {                                          // 대표 평형 (🏷 표시 → 대표 평형): 자동 = 84㎡에 가장 가까운 평형
    if (!rows.length) return null;
    const k = st.sh.rep;
    if (k === 'max') return rows.reduce((a, b) => (b.g > a.g ? b : a));
    if (k === 'min') return rows.reduce((a, b) => (b.g < a.g ? b : a));
    const t = +k || 84;
    return rows.slice().sort((a, b) => Math.abs(a.g - t) - Math.abs(b.g - t) || b.g - a.g)[0];
  }

  /* ── 필터 ── */
  const num = (v) => (v === '' || v == null || isNaN(+v) ? null : +v);
  function passPrice(r) {
    const f = st.f, s1 = num(f.sMin), s2 = num(f.sMax), i1 = num(f.iMin), i2 = num(f.iMax);
    if (s1 != null || s2 != null) { const s = r.q.s; if (s == null || (s1 != null && s < s1 * 10000) || (s2 != null && s > s2 * 10000)) return false; }
    if (i1 != null || i2 != null) { const iv = invOf(r.q); if (!iv || (i1 != null && iv.v < i1 * 10000) || (i2 != null && iv.v > i2 * 10000)) return false; }
    return true;
  }
  const priceFilterOn = () => ['sMin', 'sMax', 'iMin', 'iMax'].some(k => num(st.f[k]) != null);
  function passCx(cx) {
    const f = st.f;
    if (f.dosi && cx.dosi) return false;
    if (!f.kinds.includes(KIND[cx.kind] ? cx.kind : 'A01')) return false;
    const hMin = num(f.hhMin), hMax = num(f.hhMax);
    if (cx.hh == null) { if (!f.hhNa && (hMin != null || hMax != null)) return false; }
    else if ((hMin != null && cx.hh < hMin) || (hMax != null && cx.hh > hMax)) return false;
    const yF = num(f.yFrom), yT = num(f.yTo);
    if (cx.yr != null && ((yF != null && cx.yr < yF) || (yT != null && cx.yr > yT))) return false;
    if (cx.yr == null && cx.kind !== 'B01' && (yF != null || yT != null)) return false;      // 연식을 모르는 기존 단지는 연식 필터를 걸면 뺌 (분양권은 '분양권' 체크로 고름)
    const gMin = num(f.gMin), gMax = num(f.gMax);
    if (gMin != null || gMax != null) {
      const gs = new Set([...(cx.ps || []).map(p => p.g), ...Object.keys(H(cx)).map(Number)]);
      if (gs.size && ![...gs].some(g => inGRange(cx, g))) return false;
    }
    if (f.priced || priceFilterOn()) { if (!shownRows(cx).length) return false; }
    return true;
  }
  const filterOn = () => { const f = st.f; return ['gMin', 'gMax', 'hhMax', 'yFrom', 'yTo', 'sMin', 'sMax', 'iMin', 'iMax'].some(k => num(f[k]) != null) || num(f.hhMin) !== 200 || f.kinds.length !== 3 || !f.hhNa || !f.dosi || f.priced; };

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
#tab-smap .sm2filt .grp{display:inline-flex;flex-wrap:wrap;gap:4px;align-items:center;padding-right:10px;margin-right:4px;border-right:1px solid var(--line)}
#tab-smap .sm2filt .grp:last-of-type{border-right:0}
#tab-smap .sm2filt b{font-size:12.5px;color:var(--sub);font-weight:600}
#tab-smap .sm2filt.on{border-color:var(--accent)}
#tab-smap .sm2msg{font-size:12.5px;color:var(--sub);min-height:18px}
#tab-smap .sm2box{position:relative;border:1px solid var(--line);border-radius:12px;overflow:hidden;isolation:isolate}
#tab-smap .sm2map{position:relative;z-index:0;width:100%;height:calc(100vh - 330px);min-height:440px;background:#e9edf2}
#tab-smap .sm2float{position:absolute;z-index:20;display:flex;flex-direction:column;gap:6px;left:10px;top:10px}
#tab-smap .sm2float button{width:36px;height:36px;padding:0;border-radius:10px;border:1px solid #cfd5dd;background:#fff;color:#222;font-size:17px;box-shadow:0 1px 4px rgba(0,0,0,.18);cursor:pointer}
#tab-smap .sm2lv{position:absolute;z-index:20;left:10px;bottom:10px;max-width:calc(100% - 20px);background:rgba(255,255,255,.95);color:#333;border:1px solid #d5dae1;border-radius:8px;padding:4px 8px;font-size:11.5px;line-height:1.7;box-shadow:0 1px 4px rgba(0,0,0,.15)}
#tab-smap .sm2lv i{display:inline-block;width:10px;height:10px;border-radius:3px;margin:0 2px 0 6px;vertical-align:-1px}
#tab-smap .sm2pop{position:absolute;z-index:30;top:10px;left:56px;width:430px;max-width:calc(100% - 66px);max-height:calc(100% - 20px);overflow:auto;background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:10px 12px;box-shadow:0 8px 24px rgba(0,0,0,.35);font-size:13px}
#tab-smap .sm2pop[hidden]{display:none}
#tab-smap .sm2pop .hd{display:flex;gap:6px;align-items:flex-start}
#tab-smap .sm2pop .hd b{font-size:15px;line-height:1.3}
#tab-smap .sm2pop .hd small{display:block;color:var(--sub);font-size:12px}
#tab-smap .sm2pop table{width:100%;border-collapse:collapse;margin:6px 0;font-size:12.5px}
#tab-smap .sm2pop th,#tab-smap .sm2pop td{border-bottom:1px solid var(--line);padding:3px 3px;text-align:center}
#tab-smap .sm2pop th{color:var(--sub);font-weight:500;white-space:nowrap}
#tab-smap .sm2pop td.g{text-align:left;white-space:nowrap;font-weight:700}
#tab-smap .sm2pop td.g small{display:block;font-weight:400;color:var(--sub);font-size:11px}
#tab-smap .sm2pop tr.out{opacity:.5}
#tab-smap .sm2pop input.e{width:62px;padding:3px 4px;text-align:right}
#tab-smap .sm2pop input.e.m{width:84px;text-align:left}
#tab-smap .sm2pop input.e.bad{border-color:#ef4444;background:rgba(239,68,68,.12)}
#tab-smap .sm2pop input.e.auto::placeholder{color:var(--sub);opacity:.9}
#tab-smap .sm2pop .ok{color:#16a34a;font-size:12px;margin-left:6px}
#tab-smap .sm2pop .nx{font-size:12px;color:var(--sub);margin:6px 0 0;line-height:1.5}
#tab-smap .sm2pop .hist td,#tab-smap .sm2pop .hist th{font-size:11.5px;padding:2px 3px}
#tab-smap .sm2regpop,#tab-smap .sm2shpop{position:absolute;z-index:40;background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:10px;box-shadow:0 8px 24px rgba(0,0,0,.35);width:min(560px,calc(100vw - 30px));max-height:60vh;overflow:auto}
#tab-smap .sm2shpop{width:min(460px,calc(100vw - 30px));max-height:78vh}
#tab-smap .sm2shpop .row{display:flex;flex-wrap:wrap;gap:6px 12px;align-items:center;margin:6px 0;font-size:13px}
#tab-smap .sm2shpop .row>b{min-width:78px;color:var(--sub);font-weight:600;font-size:12.5px}
#tab-smap .sm2shpop input[type=number]{width:60px}
#tab-smap .sm2shpop .pal i{display:inline-block;width:14px;height:14px;border-radius:3px;margin-right:2px;vertical-align:-2px}
#tab-smap .sm2regpop .gus{display:flex;flex-wrap:wrap;gap:4px 12px;margin-top:8px}
#tab-smap .sm2regpop .gus label{font-size:13px;white-space:nowrap}
#tab-smap .sm2regpop .gus small{color:var(--sub)}
/* 지도 위 라벨 — 모양은 js/smapstyles.js 의 디자인이 정함 (여기는 공통 틀) */
#sm2Map{--sf:'Pretendard',system-ui,sans-serif}
.sm2w{position:relative;cursor:pointer;font-family:var(--sf);user-select:none;-webkit-user-select:none;width:max-content;font-variant-numeric:tabular-nums}
.sm2w .pt{position:absolute;left:50%;bottom:0;width:8px;height:8px;margin-left:-4px;border-radius:50%;background:#1f2a37;border:2px solid #fff;transform:translateY(50%);box-shadow:0 1px 2px rgba(0,0,0,.4);z-index:2}
.sm2w .bx{margin-bottom:9px;display:flex;flex-direction:column;align-items:center;transform:translate(var(--dx,0px),var(--dy,0px)) scale(var(--sc,1));transform-origin:50% 100%;touch-action:none;position:relative;z-index:1}
.sm2w .ln{position:absolute;left:50%;bottom:0;height:1.5px;background:rgba(15,23,42,.6);transform-origin:0 50%;display:none;pointer-events:none;box-shadow:0 0 0 .5px rgba(255,255,255,.7)}
.sm2w.drag .bx{cursor:grabbing;filter:drop-shadow(0 4px 8px rgba(0,0,0,.35))}
.sm2w.pn .nmx{background:var(--pc)!important;color:var(--pf)!important}
.sm2w.pb .bdx{border-color:var(--pc)!important;box-shadow:0 0 0 2px var(--pc),0 2px 6px rgba(0,0,0,.25)!important}
.sm2w.m-dot .bx,.sm2w.m-dot .ln{display:none}
.sm2w.m-dot .pt{width:var(--d,8px);height:var(--d,8px);margin-left:calc(var(--d,8px) / -2);background:var(--c,#1f2a37);opacity:.9}
.sm2w.m-dot.has .pt{border-color:#111;border-width:2px;opacity:1}
.sm2w.sel .bdx{outline:3px solid #ff3b30;outline-offset:1px}
.sm2w.sel .pt{background:#ff3b30}
.sm2me{width:14px;height:14px;border-radius:50%;background:#1a73e8;border:3px solid #fff;box-shadow:0 0 0 6px rgba(26,115,232,.25)}
/* 크게 보기 · 캡처 모드 */
#tab-smap .sm2box.fs{position:fixed;inset:0;z-index:400;border-radius:0;border:0}
#tab-smap .sm2box.fs .sm2map{height:100vh!important;min-height:0}
#tab-smap .sm2box.cap .sm2float,#tab-smap .sm2box.cap .sm2pop{display:none!important}
#tab-smap .sm2capx{position:absolute;z-index:30;top:8px;right:8px;opacity:.28;border-radius:8px;font-size:12px;padding:3px 8px;background:#fff;color:#222;border:1px solid #ccc}
#tab-smap .sm2capx:hover{opacity:1}
/* 디자인 고르기 창 */
#tab-smap .sm2gal{position:fixed;inset:0;z-index:500;background:rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center;padding:16px}
#tab-smap .sm2gal[hidden]{display:none}
#tab-smap .sm2gal .in{background:var(--panel);border:1px solid var(--line);border-radius:14px;width:min(1100px,100%);max-height:92vh;display:flex;flex-direction:column;box-shadow:0 10px 40px rgba(0,0,0,.5)}
#tab-smap .sm2gal .hd{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;padding:10px 14px;border-bottom:1px solid var(--line)}
#tab-smap .sm2gal .hd button.on{background:var(--accent);color:var(--on-accent,#fff);border-color:var(--accent)}
#tab-smap .sm2gal .gr{overflow:auto;padding:12px 14px;display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));grid-auto-rows:max-content;gap:10px;min-height:0}
#tab-smap .sm2gal .cardd{border:1px solid var(--line);border-radius:10px;overflow:hidden;cursor:pointer;background:var(--panel2);display:flex;flex-direction:column}
#tab-smap .sm2gal .cardd.on{border:2px solid var(--accent)}
#tab-smap .sm2gal .pv{background:#e9edf2;min-height:118px;display:flex;align-items:center;justify-content:center;padding:12px 6px;overflow:hidden;flex:none}
#tab-smap .sm2gal .pv .sm2w{cursor:pointer}
#tab-smap .sm2gal .pv .sm2w .pt,#tab-smap .sm2gal .pv .sm2w .ln{display:none}
#tab-smap .sm2gal .ft{display:flex;align-items:center;gap:6px;padding:6px 8px;font-size:12.5px;flex:none}
#tab-smap .sm2gal .ft b{font-weight:700}
#tab-smap .sm2gal .ft .star{border:0;background:none;font-size:17px;padding:0 2px;cursor:pointer;color:#f5b301}
#tab-smap .sm2gal .ft small{color:var(--sub)}
/* 가격 색 편집 */
#tab-smap .sm2col .bands{display:flex;flex-wrap:wrap;gap:4px 8px;margin:6px 0}
#tab-smap .sm2col .bands label{display:inline-flex;align-items:center;gap:3px;font-size:12px;white-space:nowrap}
#tab-smap .sm2col .bands input[type=color]{width:26px;height:22px;padding:0;border:1px solid var(--line);border-radius:4px;background:none}
#tab-smap .sm2col .prs{display:flex;flex-wrap:wrap;gap:6px}
#tab-smap .sm2col .prs button{display:inline-flex;align-items:center;gap:4px;font-size:12px}
#tab-smap .sm2col .prs i{display:inline-block;width:6px;height:12px}
#tab-smap .sm2shpop details{border-top:1px solid var(--line);margin-top:6px;padding-top:4px}
#tab-smap .sm2shpop summary{cursor:pointer;font-weight:600;font-size:13px;padding:4px 0}
#tab-smap .sm2foldb{display:none}
@media (max-width:700px){#tab-smap .sm2map{height:calc(100vh - 300px);min-height:380px}
  #tab-smap .sm2foldb{display:inline-flex}
  #tab-smap .sm2filt.fold{display:none}
  #tab-smap .sm2pop{position:fixed;left:0;right:0;bottom:0;top:auto;width:auto;max-width:none;max-height:72vh;border-radius:14px 14px 0 0;z-index:200}
  #tab-smap .sm2pop input.e{width:54px}#tab-smap .sm2pop input.e.m{width:64px}
  #tab-smap .sm2gal{padding:0}#tab-smap .sm2gal .in{max-height:100vh;height:100vh;border-radius:0}#tab-smap .sm2gal .gr{grid-template-columns:repeat(2,minmax(0,1fr))}}`;
    document.head.appendChild(s);
  }
  function html() {
    const f = st.f, ck = (k) => (f.kinds.includes(k) ? 'checked' : '');
    root.innerHTML = `
<section class="panel">
  <div class="sm2top"><h2>시세지도</h2><span class="hint" style="margin:0">네이버 단지 위에 내가 적은 호가를 보는 지도 · 라벨을 누르면 호가를 적고, 끌면 옮겨요</span></div>
  <div class="sm2bar">
    <span id="sm2Chips"></span>
    <button id="sm2RegBtn" class="mini">＋ 지역</button>
    <label title="지도를 옮기면 화면 가운데·가장자리의 시군구를 저절로 불러와요 (최대 ${MAX_REG}곳)"><input type="checkbox" id="sm2Auto" ${st.auto ? 'checked' : ''}> 옆 지역 자동</label>
    <span class="grow"></span>
    <label title="최신 기록 = 평형마다 가장 최근에 적은 호가 · 달을 고르면 그 달 호가 (그 달 기록이 없으면 그 전 기록을 흐리게)">기준 달 <select id="sm2Vm"></select></label>
    <label title="라벨 디자인 (☆ 즐겨찾기한 것만 · 전체는 🎨 디자인 고르기)">디자인 <select id="sm2Ds"></select></label>
    <button id="sm2GalBtn" class="mini" title="39가지 디자인을 미리 보고 고르기">🎨 디자인 고르기</button>
    <button id="sm2ShBtn" class="mini" title="평형 표기 · 숫자 모양 · 보일 값 · 크기 · 글꼴 · 가격 색 · 라벨 위치">🏷 표시</button>
    <button id="sm2FoldBtn" class="mini sm2foldb" title="필터 펴기·접기">필터 ▾</button>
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
      <label><input type="checkbox" data-kind="B01" ${ck('B01')}> 분양권</label>
      <label title="이름에 '도시형'·'생활형'이 붙은 도시형 생활주택을 지도에서 뺍니다"><input type="checkbox" id="sm2Dosi" ${f.dosi ? 'checked' : ''}> 도시형·생활형 숨기기</label></span>
    <span class="grp"><b>시세</b>
      <label title="호가를 적어 둔 단지만 보여 줘요" style="margin-right:8px"><input type="checkbox" id="sm2Priced" ${f.priced ? 'checked' : ''}> 시세 있는 단지만</label>
      <span>매매</span> <input type="number" id="sm2SMin" min="0" step="0.5" placeholder="억" value="${esc(f.sMin)}"> ~ <input type="number" id="sm2SMax" min="0" step="0.5" placeholder="억" value="${esc(f.sMax)}">
      <span style="margin-left:6px">투자금</span> <input type="number" id="sm2IMin" step="0.5" placeholder="억" value="${esc(f.iMin)}"> ~ <input type="number" id="sm2IMax" step="0.5" placeholder="억" value="${esc(f.iMax)}"></span>
    <button id="sm2FReset" class="mini">필터 초기화</button>
  </div>
  <div class="sm2msg" id="sm2Msg"></div>
  <div class="sm2box">
    <div class="sm2map" id="sm2Map"></div>
    <div class="sm2float"><button id="sm2Me" title="내 위치로">📍</button><button id="sm2Fit" title="불러온 지역 전체 보기">⤢</button><button id="sm2Fs" title="지도 크게 보기 (Esc = 돌아가기)">⛶</button><button id="sm2Cap" title="📷 캡처 모드 — 버튼을 숨기고 지도·라벨·범례만 (Esc = 끝내기)">📷</button><button id="sm2Rst" title="옮긴 라벨을 모두 원위치(자동 정렬)로">↺</button></div>
    <button class="sm2capx" id="sm2CapX" hidden>캡처 끝내기 ✕</button>
    <div class="sm2lv" id="sm2Lv"></div>
    <div class="sm2pop" id="sm2Pop" hidden></div>
  </div>
  <div class="sm2regpop" id="sm2RegPop" hidden></div>
  <div class="sm2shpop" id="sm2ShPop" hidden></div>
  <div class="sm2gal" id="sm2Gal" hidden></div>
</section>`;
    $('sm2Unit').value = f.unit === 'py' ? 'py' : 'm2';
  }
  /** 기준 달 목록: 최신 기록 + 기록이 있는 달 + 이번 달 */
  function fillVm() {
    const ys = new Set([NOW_YM]);
    for (const k of Object.keys(data)) for (const g of Object.keys((data[k] && data[k].h) || {})) Object.keys(data[k].h[g]).forEach(y => ys.add(+y));
    if (st.vm) ys.add(st.vm);
    const list = [...ys].filter(Boolean).sort((a, b) => b - a);
    $('sm2Vm').innerHTML = '<option value="0">최신 기록</option>' + list.map(y => `<option value="${y}">${Math.floor(y / 100)}년 ${y % 100}월</option>`).join('');
    $('sm2Vm').value = String(st.vm || 0);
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
    if (cur && cur.code === code) closePop(true);
  }
  function removeRegion(code) { st.codes = st.codes.filter(c => c !== code); save(); dropRegion(code); chips(); redraw(); }
  function fitTo(codes) {
    const pts = codes.flatMap(c => (loaded.get(c) || []).filter(passCx)).map(cx => ({ lat: cx.lat, lng: cx.lng }));
    if (pts.length > 1) KMap.fit(map, pts); else if (pts.length) { map.setCenter(KMap.LL(pts[0])); map.setLevel(4); }
  }
  function placePop(p, btn) {
    const b = btn.getBoundingClientRect(), host = root.querySelector('.panel').getBoundingClientRect();
    const w = p.offsetWidth || 400;
    p.style.left = Math.max(0, Math.min(b.left - host.left, host.width - w)) + 'px'; p.style.top = (b.bottom - host.top + 6) + 'px';
  }
  function regPop() {
    const p = $('sm2RegPop'), list = Object.entries(nvIdx || {}).map(([code, v]) => ({ code, label: v.label || code, n: v.n || 0 }));
    const sidoOf = (l) => l.split(/\s+/)[0];
    const sidos = [...new Set(list.map(x => sidoOf(x.label)))], cs = p.dataset.sido || sidos[0] || '';
    p.innerHTML = `<div class="sm2bar" style="margin:0"><b>지역 고르기</b><select id="sm2Sido">${sidos.map(s => `<option${s === cs ? ' selected' : ''}>${esc(s)}</option>`).join('')}</select>
      <span class="hint" style="margin:0">네이버 단지 목록이 올라간 지역만 나와요 · 최대 ${MAX_REG}곳</span><span class="grow"></span><button class="mini" data-close="1">닫기 ✕</button></div>
      <div class="gus">${list.filter(x => sidoOf(x.label) === cs).map(x => `<label><input type="checkbox" data-code="${x.code}" ${st.codes.includes(x.code) ? 'checked' : ''}> ${esc(x.label.replace(/^\S+\s/, ''))} <small>${x.n}</small></label>`).join('')}</div>`;
    placePop(p, $('sm2RegBtn'));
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
      for (const code of codes) if (!st.codes.includes(code)) await addRegion(code);
      if (!codes[0] && map.getLevel() <= 6) say('지도 가운데 지역은 네이버 단지 목록이 아직 없어요. (가이드·설정의 수집 버튼으로 "단지 목록"을 올리면 나와요)');
    } finally { autoBusy = false; }
  }

  /* ── 지도 그리기 ── */
  function say(t) { const m = $('sm2Msg'); if (m) m.textContent = t || ''; }
  const modeOf = (lv) => (lv >= LV_DOT ? 'dot' : lv >= LV_NAME ? 'name' : 'full');
  const AGE = [['#16a34a', '5년↓'], ['#2563eb', '10년↓'], ['#1e3a8a', '20년↓'], ['#64748b', '30년↓'], ['#8b5e3c', '30년↑'], ['#7c3aed', '분양권']];
  function ageColor(cx) {                       // 연식 색 (분양권 보라 · 5년 이내 초록 · 10년 파랑 · 20년 남색 · 30년 회색 · 그 이상 갈색)
    if (cx.kind === 'B01' || cx.yr == null) return AGE[5][0];
    const a = NOW_Y - cx.yr;
    return a <= 5 ? AGE[0][0] : a <= 10 ? AGE[1][0] : a <= 20 ? AGE[2][0] : a <= 30 ? AGE[3][0] : AGE[4][0];
  }
  function dotSize(cx) { const h = cx.hh || 0; return h >= 2000 ? 18 : h >= 1000 ? 15 : h >= 500 ? 12 : h >= 300 ? 10 : 8; }
  /** 짧은 평형 글자: 49 / 21평 / 49·21평 */
  const gShort = (cx, g) => (st.sh.py === 'py' ? `${pyOf(cx, g)}평` : st.sh.py === 'both' ? `${g}·${pyOf(cx, g)}평` : `${g}`);
  /** 긴 이름 줄이기 (N글자 넘으면 …) */
  function shortName(nm) { const n = +st.sh.cut || 0, t = String(nm || '').replace(/\s*아파트$/, ''); return n && t.length > n ? t.slice(0, n - 1) + '…' : t; }
  /** 한 평형 줄 → 디자인에 넘길 값 */
  function rowCtx(cx, r) {
    const q = r.q, iv = invOf(q), ratio = q.s && q.r != null ? q.r / q.s * 100 : null;
    const paint = stl.col.tgt.chip !== false, c = paint ? colorOfQ(q) : '#64748b';
    const h = H(cx)[r.g] || {}, ys = ymsOf(h).sort((a, b) => a - b), prev = ys.filter(y => y < r.ym);
    const pS = prev.slice().reverse().map(y => h[y]).find(x => x.s != null), pR = prev.slice().reverse().map(y => h[y]).find(x => x.r != null);
    const pz = SS ? SS.pastel(c) : { bg: '#f1f5f9', fg: '#111' };
    return { g: r.g, gt: gText(cx, r.g), gs: gShort(cx, r.g), sT: fmt(q.s), rT: fmt(q.r), iT: iv ? fmt(iv.v) + (iv.man ? '✎' : '') : '',
      sN: q.s == null ? null : q.s / 10000, rN: q.r == null ? null : q.r / 10000, iN: iv ? iv.v / 10000 : null, ratio, ratioT: ratio == null ? '' : Math.round(ratio) + '%',
      col: c, fg: SS ? SS.fgOf(c) : '#fff', lite: SS ? SS.liteOf(c) : c, pbg: pz.bg, pfg: pz.fg, dim: r.dim,
      dS: q.s != null && pS ? (q.s - pS.s) / 10000 : null, dR: q.r != null && pR ? (q.r - pR.r) / 10000 : null,
      spark: ys.filter(y => y <= r.ym).slice(-6).map(y => (h[y].s == null ? null : h[y].s / 10000)) };
  }
  /** 단지 하나 → 디자인에 넘길 값 (mode 'name' 이면 대표 평형 한 줄만) */
  function ctxOf(cx, mode, rows) {
    const rep = repOf(rows), use = mode === 'name' ? (rep ? [rep] : []) : rows, rc = use.map(r => rowCtx(cx, r));
    const yy = cx.yr ? `'${String(cx.yr).slice(2)}` : '', hh = cx.hh ? cx.hh.toLocaleString() + '세대' : '';
    const sub = mode === 'full' ? (cx.kind === 'B01' && !cx.yr ? '입주 예정' : [cx.ym ? "'" + cx.ym : '', hh].filter(Boolean).join(' · ')) : '';
    return { nm: shortName(cx.nm), full: cx.nm, yy: mode === 'full' ? yy : '', ym: cx.ym ? "'" + cx.ym : '', hh: mode === 'full' ? hh : '', sub, age: ageColor(cx),
      kt: cx.kind === 'A04' ? '재건축' : cx.kind === 'B01' ? '분양권' : '', mode, show: { r: !!st.sh.showR, inv: !!st.sh.inv, ratio: !!st.sh.ratio },
      rows: rc, rep: rep ? rc[use.indexOf(rep)] || rowCtx(cx, rep) : null };
  }
  function fill(o, cx) {
    const rows = shownRows(cx), mode = o.mode || 'full';
    const sig = JSON.stringify([rows.map(r => [r.g, r.q, r.ym, r.dim]), mode, st.sh, stl.col, st.f.unit]);
    if (o.sig === sig) return;
    o.sig = sig;
    const el = o.el, c = ctxOf(cx, mode, rows), rep = repOf(rows);
    const html = SS ? (rows.length ? SS.render(st.sh.design, c) : SS.bare(st.sh.design, c)) : esc(cx.nm);
    o.bx.innerHTML = html;
    el.classList.toggle('has', !!rows.length);
    const pc = rep ? colorOfQ(rep.q) : '#cbd5e1';
    el.style.setProperty('--pc', pc); el.style.setProperty('--pf', SS ? SS.fgOf(pc) : '#fff');
    el.classList.toggle('pn', !!rep && !!stl.col.tgt.name); el.classList.toggle('pb', !!rep && !!stl.col.tgt.bd);
    el.style.setProperty('--d', dotSize(cx) + 'px');
    el.style.setProperty('--c', st.sh.dot === 'age' ? ageColor(cx) : rep ? pc : '#cbd5e1');
    el.title = `${cx.nm}${cx.dn ? ' · ' + cx.dn : ''}${rows.length ? '' : ' — 누르면 호가를 적어요'} (끌면 옮기기 · 두 번 누르면 원위치)`;
    o.size = null;
  }
  function build(cx) {
    const el = document.createElement('div');
    el.className = `sm2w k-${cx.kind}`;
    el.innerHTML = '<div class="bx"></div><i class="ln"></i><i class="pt"></i>';
    const o = { ov: null, el, bx: el.firstChild, ln: el.children[1], mode: '', sig: '', cx, off: [0, 0], size: null };
    wireDrag(o);
    o.ov = new kakao.maps.CustomOverlay({ position: KMap.LL(cx), content: el, xAnchor: 0.5, yAnchor: 1, zIndex: 3, clickable: true });
    return o;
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
    let priced = 0;
    for (const cx of vis) {
      let o = ovs.get(cx.id), fresh = false;
      if (!o) { o = build(cx); ovs.set(cx.id, o); fresh = true; }
      if (o.mode !== mode) { o.el.classList.remove('m-dot', 'm-name', 'm-full'); o.el.classList.add('m-' + mode); o.mode = mode; }
      fill(o, cx);
      if (fresh) o.ov.setMap(map);
      o.el.classList.toggle('sel', !!cur && cur.id === cx.id);
      const hp = o.el.classList.contains('has'); if (hp) priced++;
      o.ov.setZIndex((cur && cur.id === cx.id) ? 9 : memPos.has(cx.id) ? 8 : hp ? 6 : mode === 'dot' ? 2 : (cx.hh || 0) >= 1000 ? 4 : 3);     // 시세 있는 단지가 위로
    }
    legend(mode, lv, vis.length);
    $('sm2Filt').classList.toggle('on', filterOn());
    foldTxt();
    const hid = all.length - pass.length;
    if (!st.codes.length) say('지역을 골라 주세요. 📍 내 위치를 누르거나 ＋ 지역에서 고르면 그 지역 네이버 단지가 나와요.');
    else if (st.codes.some(c => !loaded.has(c))) say('단지 불러오는 중…');
    else say(`불러온 단지 ${all.length.toLocaleString()}개 · 필터 통과 ${pass.length.toLocaleString()}개${hid ? ` (필터로 ${hid.toLocaleString()}개 숨김)` : ''} · 화면 안 ${vis.length.toLocaleString()}개 (시세 있음 ${priced}개)`);
    queueLayout();
  }
  function legend(mode, lv, n) {
    const box = $('sm2Lv'); if (!box) return;
    box.hidden = st.sh.legend === false;
    const head = { dot: '멀리: 점 (크기 = 세대수)', name: '중간: 대표 평형', full: '가까이: 평형별 호가' }[mode] + (mode === 'name' && modeOf(lv) === 'full' ? ` (화면 안 ${n}개라 줄임)` : '');
    const age = AGE.map(([c, t]) => `<i style="background:${c};border-radius:50%"></i>${t}`).join('');
    const nb = nBands(), used = new Set();
    for (const o of ovs.values()) { const rows = shownRows(o.cx); rows.forEach(r => { const v = colVal(r.q); if (v != null) used.add(bandOf(v)); }); }
    const idx = used.size ? [...used].sort((a, b) => a - b) : Array.from({ length: Math.min(nb, 8) }, (_, i) => i);
    const band = stl.col.off ? `<i style="background:${stl.col.one}"></i>한 가지 색` : idx.map(i => `<i style="background:${palAt(i)}"></i>${bandText(i)}`).join('');
    const showAge = mode !== 'dot' || st.sh.dot === 'age', showBand = mode !== 'dot' || st.sh.dot !== 'age';
    box.innerHTML = `<b>${esc(head)}</b>` + (showBand ? `<br>${COL_BY[stl.col.by][0]} ${band}` : '') + (showAge ? `<br>연식 ${age}` : '') +
      `<br><span style="color:#666">흐린 값 = ${st.vm ? '기준 달보다 전 기록' : `${OLD_M}개월 넘은 기록`} · 라벨은 끌어서 옮겨요</span>`;
  }

  /* ── 자동 정렬: 라벨끼리·점·버튼 자리와 겹치지 않게 놓고, 멀어지면 가는 선으로 이음 ── */
  function queueLayout() { clearTimeout(layT); layT = setTimeout(layout, 60); }
  const ovl = (a, b) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
  function zones(W, Hh) {                                         // 지도 위 버튼·범례 자리 (라벨이 피함)
    const host = $('sm2Map').getBoundingClientRect(), out = [];
    ['.sm2float', '#sm2Lv', '.sm2pop:not([hidden])'].forEach(sel => { const e = root.querySelector(sel); if (e && !e.hidden && e.offsetParent) { const r = e.getBoundingClientRect(); out.push({ x0: r.left - host.left - 4, y0: r.top - host.top - 4, x1: r.right - host.left + 4, y1: r.bottom - host.top + 4 }); } });
    if (!root.querySelector('.sm2box.cap')) out.push({ x0: W - 46, y0: Hh / 2 - 90, x1: W, y1: Hh / 2 + 90 });     // 카카오 확대·축소 버튼 (오른쪽 가운데)
    return out;
  }
  function layout() {
    if (!map || !map.getProjection) return;
    const proj = map.getProjection(), mapEl = $('sm2Map'), W = mapEl.clientWidth, Hh = mapEl.clientHeight;
    const sc = +st.sh.sc || 1, items = [];
    for (const o of ovs.values()) {
      if (o.mode === 'dot') { setOff(o, [0, 0]); continue; }
      const p = proj.containerPointFromCoords(KMap.LL(o.cx));
      if (p.x < -200 || p.y < -200 || p.x > W + 200 || p.y > Hh + 200) continue;
      const w = o.bx.offsetWidth * sc, h = o.bx.offsetHeight * sc;
      const man = memPos.get(o.cx.id);
      items.push({ o, p, w, h, man, pri: (cur && cur.id === o.cx.id ? 1e7 : 0) + (man ? 5e6 : 0) + (o.el.classList.contains('has') ? 1e6 : 0) + (o.cx.hh || 0) });
    }
    items.sort((a, b) => b.pri - a.pri);
    const placed = [], obst = zones(W, Hh);
    const pts = items.map(it => ({ x0: it.p.x - 5, y0: it.p.y - 5, x1: it.p.x + 5, y1: it.p.y + 5, it }));
    const rectAt = (it, d) => { const x0 = it.p.x - it.w / 2 + d[0], y1 = it.p.y - 9 + d[1]; return { x0, x1: x0 + it.w, y0: y1 - it.h, y1 }; };
    const many = items.length > 220;
    for (const it of items) {
      let best = null, bestC = Infinity;
      if (it.man) best = it.man;
      else if (!st.sh.auto) best = [0, 0];
      else {
        const w = it.w, h = it.h, cands = [[0, 0], [w / 2 + 12, 9 + h / 2], [-(w / 2 + 12), 9 + h / 2], [0, h + 18], [w / 2 + 8, 0], [-(w / 2 + 8), 0], [w / 2 + 8, h + 18], [-(w / 2 + 8), h + 18]];
        if (!many) for (let k = 1; k <= 3; k++) for (const [a, b] of [[0, -1], [1, -1], [-1, -1], [1, 0], [-1, 0], [1, 1], [-1, 1], [0, 1]]) cands.push([a * (w * 0.55 + 10) * k, b * (h + 8) * k]);
        for (const d of cands) {
          const r = rectAt(it, d);
          let c = 0;
          const oob = Math.max(0, 4 - r.x0) * it.h + Math.max(0, r.x1 - (W - 4)) * it.h + Math.max(0, 4 - r.y0) * it.w + Math.max(0, r.y1 - (Hh - 4)) * it.w;
          c += oob * 3;
          for (const z of obst) c += ovl(r, z) * 4;
          for (const q of placed) { c += ovl(r, q) * 2; if (c >= bestC) break; }
          if (c < bestC) for (const q of pts) if (q.it !== it) { c += ovl(r, q) * 6; if (c >= bestC) break; }
          c += Math.hypot(d[0], d[1]) * 0.02;
          if (c < bestC) { bestC = c; best = d; }
          if (c < 1) break;
        }
      }
      placed.push(rectAt(it, best));
      setOff(it.o, best);
    }
  }
  /** 라벨을 점에서 (dx, dy)만큼 옮겨 그리고, 멀어지면 점과 라벨을 가는 선으로 이음 */
  function setOff(o, d) {
    o.off = d;
    o.el.style.setProperty('--dx', d[0] + 'px'); o.el.style.setProperty('--dy', d[1] + 'px');
    const sc = +st.sh.sc || 1, w = o.bx.offsetWidth * sc, h = o.bx.offsetHeight * sc;
    const x0 = d[0] - w / 2, x1 = d[0] + w / 2, y1 = -9 + d[1], y0 = y1 - h;                     // 점 기준 라벨 상자
    const tx = Math.max(x0, Math.min(0, x1)), ty = Math.max(y0, Math.min(0, y1)), L = Math.hypot(tx, ty);
    if (o.mode === 'dot' || L < 12) { o.ln.style.display = 'none'; return; }
    o.ln.style.display = 'block'; o.ln.style.width = L + 'px'; o.ln.style.transform = `rotate(${Math.atan2(ty, tx)}rad)`;
  }
  /* ── 라벨 끌어 옮기기 (바로 끌기 · 두 번 누르면 원위치 · 위치 기억하기) ── */
  function wireDrag(o) {
    let st0 = null, moved = false, lastTap = 0;
    const stop = (e) => e.stopPropagation();
    ['mousedown', 'dblclick'].forEach(t => o.bx.addEventListener(t, stop));
    o.bx.addEventListener('touchstart', stop, { passive: true });                  // 라벨 위에서 끌면 지도 대신 라벨이 움직임
    o.bx.addEventListener('pointerdown', (e) => {
      if (o.mode === 'dot' || (e.button != null && e.button !== 0)) return;
      e.stopPropagation();
      st0 = { x: e.clientX, y: e.clientY, d: o.off.slice(), id: e.pointerId }; moved = false;
      try { o.bx.setPointerCapture(e.pointerId); } catch (er) { /* 무시 */ }
    });
    o.bx.addEventListener('pointermove', (e) => {
      if (!st0) return;
      const dx = e.clientX - st0.x, dy = e.clientY - st0.y;
      if (!moved && Math.hypot(dx, dy) < 5) return;
      if (!moved) { moved = true; if (map) map.setDraggable(false); o.el.classList.add('drag'); o.ov.setZIndex(10); }
      setOff(o, [st0.d[0] + dx, st0.d[1] + dy]);
    });
    const up = (e) => {
      if (!st0) return;
      const was = moved; st0 = null; moved = false;
      if (map) map.setDraggable(true);
      o.el.classList.remove('drag');
      if (was) { memPos.set(o.cx.id, o.off.slice()); savePos(); queueLayout(); return; }
      const now = Date.now();
      if (now - lastTap < 320 && memPos.has(o.cx.id)) { memPos.delete(o.cx.id); savePos(); queueLayout(); lastTap = 0; U.toast('라벨을 원위치로 돌렸어요.'); return; }
      lastTap = now;
      if (e.type === 'pointerup') openPop(o.cx);
    };
    o.bx.addEventListener('pointerup', up);
    o.bx.addEventListener('pointercancel', () => { st0 = null; moved = false; if (map) map.setDraggable(true); o.el.classList.remove('drag'); });
    o.el.querySelector('.pt').addEventListener('click', (e) => { e.stopPropagation(); openPop(o.cx); });
  }
  function resetPos() { memPos.clear(); Store.set(PKEY, {}); queueLayout(); U.toast('모든 라벨을 원위치(자동 정렬)로 돌렸어요.'); }

  /* ── 호가 입력 창 ── */
  function edRows(cx) {
    const gs = new Set([...(cx.ps || []).map(p => p.g), ...Object.keys(H(cx)).map(Number)]);
    (ed && ed.extra || []).forEach(g => gs.add(g));
    return [...gs].filter(g => g > 0).sort((a, b) => a - b);
  }
  function openPop(cx, ym) {
    if (cur && ed && cur.id === cx.id && !ym) return;                   // 이미 열려 있는 단지를 또 누르면 그대로 (적던 값 지킴)
    if (ed && ed.dirty && !(cur && cur.id === cx.id) && !confirm('적고 저장하지 않은 호가가 있어요. 저장하지 않고 다른 단지를 열까요?')) return;
    const keepExtra = ed && cur && cur.id === cx.id ? ed.extra : [];
    cur = cx; ed = { ym: ym || (ed && cur && ed.cx === cx.id ? ed.ym : 0) || st.vm || NOW_YM, dirty: false, extra: keepExtra, cx: cx.id, hist: ed && ed.cx === cx.id ? ed.hist : false };
    redraw(); drawEd();
  }
  function drawEd() {
    const cx = cur; if (!cx || !ed) return;
    const h = H(cx), ym = ed.ym, rows = edRows(cx);
    const yOpts = (() => { const s = new Set([NOW_YM, ym, ymAdd(NOW_YM, -1), ymAdd(NOW_YM, -2)]); Object.values(h).forEach(m => Object.keys(m).forEach(y => s.add(+y))); return [...s].sort((a, b) => b - a); })();
    const fRange = num(st.f.gMin) != null || num(st.f.gMax) != null;
    const tr = rows.map(g => {
      const q = (h[g] || {})[ym] || {}, p = pOf(cx, g), iv = invOf(q);
      const auto = q.inv == null && q.s != null && q.r != null ? eok(q.s - q.r) : '';
      return `<tr data-g="${g}"${fRange && !inGRange(cx, g) ? ' class="out"' : ''}><td class="g">${esc(gText(cx, g, 'both'))}<small>${p ? `${p.hh ? p.hh.toLocaleString() + '세대' : ''}${p.types.length ? ' · ' + esc(p.types.slice(0, 3).join(',')) : ''}` : '직접 추가'}</small></td>` +
        `<td><input class="e" data-k="s" inputmode="decimal" value="${eok(q.s)}" placeholder="억"></td><td><input class="e" data-k="r" inputmode="decimal" value="${eok(q.r)}" placeholder="억"></td>` +
        `<td><input class="e${q.inv == null ? ' auto' : ''}" data-k="inv" inputmode="decimal" value="${q.inv != null ? eok(q.inv) : ''}" placeholder="${auto || '자동'}" title="비우면 매매−전세 자동 · 적으면 그 값이 우선"></td>` +
        `<td><input class="e m" data-k="memo" value="${esc(q.memo || '')}" placeholder="메모"></td></tr>`;
    }).join('');
    const hist = ed.hist ? histHtml(cx) : '';
    $('sm2Pop').innerHTML = `<div class="hd"><div style="flex:1"><b>${esc(cx.nm)}</b><small>${esc(regLabel(cx.code))} ${esc(cx.dn)}${cx.j ? ' ' + esc(cx.j) : ''} · ${KIND[cx.kind] || cx.kind} · ${cx.yr ? `${cx.yr}년 (${NOW_Y - cx.yr}년차)` : cx.kind === 'B01' ? '입주 예정' : '연식 모름'} · ${cx.hh ? cx.hh.toLocaleString() + '세대' : '세대수 모름'}</small></div>
        <a class="btn mini" href="https://fin.land.naver.com/complexes/${encodeURIComponent(cx.n)}" target="_blank" rel="noopener" title="네이버페이 부동산">네이버</a><button class="mini" data-pp="close" title="닫기 (Esc)">✕</button></div>
      <div class="sm2bar" style="margin:6px 0 0"><label>기록할 달 <select id="sm2EdYm">${yOpts.map(y => `<option value="${y}"${y === ym ? ' selected' : ''}>${Math.floor(y / 100)}년 ${y % 100}월${y === NOW_YM ? ' (이번 달)' : ''}</option>`).join('')}</select></label>
        <label title="목록에 없는 달 고르기">다른 달 <input type="month" id="sm2EdYm2" style="width:140px"></label></div>
      ${rows.length ? `<table><tr><th style="text-align:left">평형</th><th>매매</th><th>전세</th><th>투자금</th><th>메모</th></tr>${tr}</table>` : '<p class="hint">평형 정보가 없어요. ＋ 평형 추가로 넣어 주세요.</p>'}
      <div class="bar" style="margin:4px 0 0;flex-wrap:wrap;gap:6px"><button class="primary" data-pp="save">저장</button><button data-pp="addg">＋ 평형 추가</button><button data-pp="clr" title="이 달에 적은 이 단지 호가를 모두 지움">이 달 지우기</button>
        <button data-pp="hist">${ed.hist ? '지난 기록 닫기' : '지난 기록'}</button><span id="sm2EdOk" class="ok"></span></div>
      ${hist}
      <p class="nx">억 단위로 적어요 (예: 7.5). 투자금은 비우면 매매−전세로 자동 계산되고, 적으면 그 값을 써요(✎). 엑셀에서 <b>매매·전세·투자금·메모</b> 순서로 여러 줄을 복사해 칸에 붙여넣으면 아래로 채워져요. Enter = 아래 칸 · Ctrl+Enter = 저장</p>`;
    $('sm2Pop').hidden = false;
    markBad();
  }
  function histHtml(cx) {
    const h = H(cx), gs = Object.keys(h).map(Number).sort((a, b) => a - b), ys = [...new Set(gs.flatMap(g => ymsOf(h[g])))].sort((a, b) => b - a);
    if (!ys.length) return '<p class="hint">아직 기록이 없어요.</p>';
    return `<table class="hist"><tr><th>달</th>${gs.map(g => `<th>${esc(gText(cx, g))}</th>`).join('')}</tr>${ys.map(y => `<tr><td>${ymText(y)}</td>${gs.map(g => { const q = h[g][y]; return `<td>${has(q) ? `${q.s != null ? eok(q.s) : '-'}/${q.r != null ? eok(q.r) : '-'}` : ''}</td>`; }).join('')}</tr>`).join('')}</table>`;
  }
  function markBad() {
    let bad = 0;
    $('sm2Pop').querySelectorAll('input.e:not(.m)').forEach(i => { const v = toMan(i.value); const b = i.value.trim() !== '' && (v == null || isNaN(v)); i.classList.toggle('bad', b); if (b) bad++; });
    $('sm2Pop').querySelectorAll('tr[data-g]').forEach(tr => {          // 투자금 자동 값 미리 보기
      const s = toMan(tr.querySelector('[data-k="s"]').value), r = toMan(tr.querySelector('[data-k="r"]').value), iv = tr.querySelector('[data-k="inv"]');
      iv.placeholder = s != null && r != null && !isNaN(s) && !isNaN(r) ? eok(s - r) : '자동';
      iv.classList.toggle('auto', !iv.value.trim());
    });
    return bad;
  }
  function saveEd(silent) {
    const cx = cur; if (!cx || !ed) return false;
    if (markBad()) { U.toast('숫자가 아닌 칸이 있어요 (빨간 칸). 억 단위 숫자로 적어 주세요. 예: 7.5'); return false; }
    const k = String(cx.n), ym = ed.ym, at = today();
    const rec = data[k] || { nm: cx.nm, code: cx.code, h: {} };
    rec.nm = cx.nm; rec.code = cx.code; rec.h = rec.h || {};
    let n = 0;
    $('sm2Pop').querySelectorAll('tr[data-g]').forEach(tr => {
      const g = tr.dataset.g, get = (key) => tr.querySelector(`[data-k="${key}"]`).value.trim();
      const s = toMan(get('s')), r = toMan(get('r')), inv = toMan(get('inv')), memo = get('memo');
      const old = (rec.h[g] || {})[ym];
      if (s == null && r == null && inv == null && !memo) { if (old) { delete rec.h[g][ym]; n++; } return; }
      const q = { s, r }; if (inv != null) q.inv = inv; if (memo) q.memo = memo;
      if (old && old.s === q.s && old.r === q.r && (old.inv ?? null) === (q.inv ?? null) && (old.memo || '') === (q.memo || '')) return;   // 그대로면 날짜도 그대로
      q.at = at;
      (rec.h[g] || (rec.h[g] = {}))[ym] = q; n++;
    });
    data[k] = rec; saveData();
    ed.dirty = false;
    if (!silent) { const ok = $('sm2EdOk'); if (ok) ok.textContent = n ? `✓ ${ymText(ym)} 저장했어요` : '바뀐 칸이 없어요'; }
    fillVm(); redraw();
    return true;
  }
  /** 엑셀에서 붙여넣기: 탭·줄바꿈으로 나뉜 값을 지금 칸부터 오른쪽·아래로 */
  function pasteGrid(e) {
    const t = e.target; if (!t.matches || !t.matches('#sm2Pop input.e')) return;
    const txt = (e.clipboardData || window.clipboardData).getData('text') || '';
    if (!/[\t\n]/.test(txt.trim())) return;
    e.preventDefault();
    const KS = ['s', 'r', 'inv', 'memo'], trs = [...$('sm2Pop').querySelectorAll('tr[data-g]')];
    const r0 = trs.indexOf(t.closest('tr')), c0 = KS.indexOf(t.dataset.k);
    txt.replace(/\r/g, '').replace(/\n+$/, '').split('\n').forEach((line, i) => {
      const tr = trs[r0 + i]; if (!tr) return;
      line.split('\t').forEach((v, j) => { const k = KS[c0 + j]; if (!k) return; const inp = tr.querySelector(`[data-k="${k}"]`); if (inp) inp.value = v.trim(); });
    });
    ed.dirty = true; markBad();
  }
  function closePop(force) {
    if (!force && ed && ed.dirty && !confirm('적고 저장하지 않은 호가가 있어요. 저장하지 않고 닫을까요?')) return;
    cur = null; ed = null; const p = $('sm2Pop'); if (p) { p.hidden = true; p.innerHTML = ''; } if (map) redraw();
  }
  function popAct(e) {
    const b = e.target.closest('[data-pp]'); if (!b) return;
    const a = b.dataset.pp;
    if (a === 'close') return closePop();
    if (a === 'save') return saveEd();
    if (a === 'hist') { ed.hist = !ed.hist; const d = ed.dirty; keepInputs(() => drawEd()); ed.dirty = d; return; }
    if (a === 'addg') {
      const t = prompt(`넣을 평형의 전용면적(㎡)을 적어 주세요. 예: 84\n(평으로 적으려면 숫자 뒤에 "평" — 예: 34평)`); if (!t) return;
      const m = String(t).trim().match(/^([\d.]+)\s*(평)?$/); if (!m) return U.toast('숫자로 적어 주세요. 예: 84 또는 34평');
      const g = m[2] ? Math.round(+m[1] * 3.3058 / 1.33) : Math.floor(+m[1]);
      if (!(g > 0 && g < 400)) return U.toast('평형이 너무 크거나 작아요.');
      if (edRows(cur).includes(g)) return U.toast(`${g}㎡ 줄은 이미 있어요.`);
      ed.extra = [...(ed.extra || []), g]; const d = ed.dirty; keepInputs(() => drawEd()); ed.dirty = d;
      U.toast(`${g}㎡ 줄을 넣었어요. 호가를 적고 저장하면 남아요.`); return;
    }
    if (a === 'clr') {
      const k = String(cur.n), h = (data[k] && data[k].h) || {}, ym = ed.ym;
      const n = Object.keys(h).filter(g => h[g][ym]).length;
      if (!n) { $('sm2Pop').querySelectorAll('input.e').forEach(i => { i.value = ''; }); ed.dirty = false; markBad(); return; }
      if (!confirm(`${cur.nm}의 ${Math.floor(ym / 100)}년 ${ym % 100}월 호가 ${n}줄을 지울까요? (다른 달 기록은 그대로)`)) return;
      Object.keys(h).forEach(g => { delete h[g][ym]; }); saveData(); ed.dirty = false; fillVm(); drawEd(); redraw(); U.toast('이 달 기록을 지웠어요.');
    }
  }
  /** 화면을 다시 그리는 동안 적던 값을 지킴 */
  function keepInputs(fn) {
    const v = {}; $('sm2Pop').querySelectorAll('tr[data-g]').forEach(tr => { v[tr.dataset.g] = {}; tr.querySelectorAll('input.e').forEach(i => { v[tr.dataset.g][i.dataset.k] = i.value; }); });
    fn();
    $('sm2Pop').querySelectorAll('tr[data-g]').forEach(tr => { const o = v[tr.dataset.g]; if (o) tr.querySelectorAll('input.e').forEach(i => { if (o[i.dataset.k] != null) i.value = o[i.dataset.k]; }); });
    markBad();
  }
  function changeYm(y) {
    if (!y || y === ed.ym) return;
    if (ed.dirty && !confirm('적고 저장하지 않은 호가가 있어요. 저장하지 않고 다른 달로 바꿀까요?')) { $('sm2EdYm').value = String(ed.ym); return; }
    ed.ym = y; ed.dirty = false; drawEd();
  }

  /* ── 🏷 표시 설정 ── */
  const FONTS = () => (typeof LabelKit !== 'undefined' && LabelKit.FONTS ? LabelKit.FONTS : [{ k: 'pretendard', name: '프리텐다드', fam: "'Pretendard', system-ui, sans-serif" }]);
  function applyFont() {
    const k = st.sh.font || 'pretendard', fam = typeof LabelKit !== 'undefined' && LabelKit.font ? LabelKit.font(k) : (FONTS().find(f => f.k === k) || FONTS()[0]).fam;
    const m = $('sm2Map'); if (m) m.style.setProperty('--sf', fam);
    root.style.setProperty('--sc', st.sh.sc || 1);
  }
  const dName = (id) => { const d = SS && SS.LIST.find(x => x.id === id); return d ? `${id} ${d.name}` : id; };
  function fillDs() {
    const sel = $('sm2Ds'); if (!sel) return;
    const ids = [...new Set([...(stl.fav || []), st.sh.design])].filter(id => SS && SS.LIST.some(d => d.id === id));
    sel.innerHTML = ids.map(id => `<option value="${id}">${esc(dName(id))}${stl.fav.includes(id) ? '' : ' (즐겨찾기 아님)'}</option>`).join('') + '<option value="__more">🎨 전체 디자인 보기…</option>';
    sel.value = st.sh.design;
  }
  function setDesign(id) { if (!SS || !SS.LIST.some(d => d.id === id)) return; st.sh.design = id; save(); fillDs(); refreshAll(); }
  function shPop() {
    const p = $('sm2ShPop'), s = st.sh, r = (name, v, t) => `<label><input type="radio" name="sm2_${name}" data-r="${name}" value="${v}" ${String(s[name]) === String(v) ? 'checked' : ''}> ${t}</label>`;
    const ck = (k, t, tip = '') => `<label${tip ? ` title="${esc(tip)}"` : ''}><input type="checkbox" data-sh="${k}" ${s[k] ? 'checked' : ''}> ${t}</label>`;
    const ids = [...new Set([...(stl.fav || []), s.design])];
    p.innerHTML = `<div class="sm2bar" style="margin:0"><b>🏷 표시</b><span class="grow"></span><button class="mini" data-close="1">닫기 ✕</button></div>
      <div class="row"><b>디자인</b><select data-sel="design">${ids.map(id => `<option value="${id}" ${id === s.design ? 'selected' : ''}>${esc(dName(id))}</option>`).join('')}</select><button class="mini" data-act="gal">🎨 전체 보기</button></div>
      <div class="row"><b>평형 표기</b>${r('py', 'm2', '전용 (전용84)')}${r('py', 'py', '평 (34평)')}${r('py', 'both', '둘 다')}</div>
      <div class="row"><b>숫자 모양</b>${r('num', '1', '8.3')}${r('num', '2', '8.30')}${r('num', '3', '8억3천')}</div>
      <div class="row"><b>보일 값</b><label><input type="checkbox" checked disabled> 매매</label>${ck('showR', '전세')}${ck('inv', '투자금', '✎ = 직접 적은 투자금')}${ck('ratio', '전세가율')}</div>
      <div class="row"><b>대표 평형</b><select data-sel="rep">${[['auto', '자동 (84에 가까운 평형)'], ['59', '59 근처'], ['74', '74 근처'], ['84', '84 근처'], ['max', '가장 큰 평형'], ['min', '가장 작은 평형']].map(([v, t]) => `<option value="${v}" ${s.rep === v ? 'selected' : ''}>${t}</option>`).join('')}</select><small class="hint" style="margin:0">중간 확대·한 평형 디자인에 써요</small></div>
      <div class="row"><b>크기</b><input type="range" data-sh="sc" min="0.7" max="1.5" step="0.05" value="${s.sc}" style="width:140px"> <span id="sm2ScV">${(+s.sc).toFixed(2)}배</span></div>
      <div class="row"><b>글꼴</b><select data-sel="font">${FONTS().map(f => `<option value="${f.k}" ${s.font === f.k ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</select></div>
      <div class="row"><b>긴 이름</b><select data-sel="cut">${[[0, '줄이지 않음'], [8, '8글자 넘으면 …'], [10, '10글자 넘으면 …'], [12, '12글자 넘으면 …']].map(([v, t]) => `<option value="${v}" ${+s.cut === v ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
      <div class="row"><b>멀리 볼 때 점</b>${r('dot', 'price', '가격 색')}${r('dot', 'age', '연식 색')}</div>
      <div class="row"><b>기타</b>${ck('old', `${OLD_M}개월 넘은 호가 흐리게`)}${ck('legend', '범례 보이기')}</div>
      <div class="row"><b>라벨 위치</b>${ck('auto', '자동 정렬', '라벨끼리·점·버튼 자리와 겹치지 않게 놓아요')}${ck('keep', '위치 기억하기', '끌어 옮긴 위치를 저장해 새로고침·다른 기기에서도 그대로')}<button class="mini" data-act="rst">↺ 모두 원위치</button></div>
      <details id="sm2ColD" ${p.dataset.col ? 'open' : ''}><summary>🎨 가격 색</summary><div class="sm2col">${colHtml()}</div></details>`;
    placePop(p, $('sm2ShBtn'));
  }
  function colHtml() {
    const c = stl.col, nb = nBands(), sel = (v, t, cur) => `<option value="${v}" ${String(cur) === String(v) ? 'selected' : ''}>${t}</option>`;
    while (c.pal.length < nb) c.pal.push(c.pal[c.pal.length - 1] || '#94a3b8');
    return `<div class="row"><b>색 기준</b><select data-col="by">${Object.entries(COL_BY).map(([k, v]) => sel(k, v[0], c.by)).join('')}</select>
        <label title="가격 색 없이 한 가지 색으로"><input type="checkbox" data-col="off" ${c.off ? 'checked' : ''}> 끄기</label>${c.off ? `<input type="color" data-col="one" value="${c.one}">` : ''}</div>
      <div class="row"><b>프리셋</b><span class="prs">${Object.entries(SS ? SS.PRESETS : {}).map(([k, v]) => `<button class="mini${c.pre === k ? ' on' : ''}" data-pre="${k}">${v[1].slice(0, 6).map(x => `<i style="background:${x}"></i>`).join('')} ${v[0]}</button>`).join('')}</span></div>
      <div class="row"><b>구간</b><label><input type="radio" name="sm2_cm" data-col="mode" value="step" ${c.mode !== 'cuts' ? 'checked' : ''}> 시작·간격</label><label><input type="radio" name="sm2_cm" data-col="mode" value="cuts" ${c.mode === 'cuts' ? 'checked' : ''}> 경계 직접</label></div>
      ${c.mode === 'cuts' ? `<div class="row"><b></b><input data-col="cuts" value="${esc(c.cuts)}" placeholder="예: 3, 5, 7, 10, 15" style="width:200px"> <small class="hint" style="margin:0">${COL_BY[c.by][1]} · 쉼표로</small></div>`
        : `<div class="row"><b></b>시작 <input type="number" data-col="lo" step="0.5" value="${esc(c.lo)}">${COL_BY[c.by][1]} · 간격 <input type="number" data-col="w" step="0.5" min="0.5" value="${esc(c.w)}">${COL_BY[c.by][1]} · 칸 <button class="mini" data-act="band-">−</button> ${nb} <button class="mini" data-act="band+">＋</button></div>`}
      <div class="bands">${Array.from({ length: nb }, (_, i) => `<label><input type="color" data-band="${i}" value="${palAt(i)}"> ${esc(bandText(i))}</label>`).join('')}</div>
      <div class="row"><b>칠할 곳</b><label><input type="checkbox" data-tgt="chip" ${c.tgt.chip !== false ? 'checked' : ''}> 칩·숫자</label><label><input type="checkbox" data-tgt="name" ${c.tgt.name ? 'checked' : ''}> 이름 칸</label><label><input type="checkbox" data-tgt="bd" ${c.tgt.bd ? 'checked' : ''}> 테두리</label>
        <small class="hint" style="margin:0">점은 위 "멀리 볼 때 점"</small></div>
      <div class="row"><button class="mini" data-act="colreset">가격 색 기본값</button><small class="hint" style="margin:0">색 설정·즐겨찾기는 PC·휴대폰이 같이 써요</small></div>`;
  }
  function shChange(e) {
    const t = e.target, s = st.sh, c = stl.col;
    let redrawPop = t.type !== 'range' && t.type !== 'color' && t.type !== 'number' && !(t.dataset.col === 'cuts');
    if (t.dataset.r) s[t.dataset.r] = t.value;
    else if (t.dataset.sel) { s[t.dataset.sel] = t.dataset.sel === 'cut' ? +t.value : t.value; if (t.dataset.sel === 'font') applyFont(); if (t.dataset.sel === 'design') fillDs(); }
    else if (t.dataset.sh === 'sc') { s.sc = +t.value; const v = $('sm2ScV'); if (v) v.textContent = s.sc.toFixed(2) + '배'; applyFont(); }
    else if (t.dataset.sh) { s[t.dataset.sh] = t.checked; if (t.dataset.sh === 'keep') { if (s.keep) savePos(); else Store.set(PKEY, {}); } }
    else if (t.dataset.col) {
      const k = t.dataset.col;
      if (k === 'by') { c.by = t.value; const d = COL_DEF_RANGE[c.by]; c.lo = d[0]; c.w = d[1]; c.mode = 'step'; }
      else if (k === 'off') c.off = t.checked;
      else if (k === 'one') c.one = t.value;
      else if (k === 'mode') c.mode = t.value;
      else if (k === 'cuts') c.cuts = t.value;
      else if (k === 'lo' || k === 'w') { const v = +t.value; if (t.value === '' || isNaN(v) || (k === 'w' && v <= 0)) return; c[k] = v; }
      saveStyle();
      if (k === 'lo' || k === 'w' || k === 'cuts') { const b = $('sm2ShPop').querySelector('.bands'); if (b) b.innerHTML = Array.from({ length: nBands() }, (_, i) => `<label><input type="color" data-band="${i}" value="${palAt(i)}"> ${esc(bandText(i))}</label>`).join(''); }
    }
    else if (t.dataset.band != null) { c.pal[+t.dataset.band] = t.value; c.pre = ''; saveStyle(); }
    else if (t.dataset.tgt) { c.tgt[t.dataset.tgt] = t.checked; saveStyle(); }
    else return;
    save(); refreshAll(); if (t.dataset.sel === 'design') fillDs();
    if (redrawPop) shPop();
  }
  function shClick(e) {
    const p = $('sm2ShPop');
    if (e.target.closest('[data-close]')) { p.hidden = true; return; }
    const pre = e.target.closest('[data-pre]');
    if (pre) { const c = stl.col; c.pre = pre.dataset.pre; c.pal = presetPal(c.pre); if (c.mode !== 'cuts') { /* 칸 수 = 프리셋 색 수 */ } saveStyle(); refreshAll(); shPop(); return; }
    const a = e.target.closest('[data-act]'); if (!a) return;
    const k = a.dataset.act, c = stl.col;
    if (k === 'gal') { p.hidden = true; openGal(); }
    else if (k === 'rst') resetPos();
    else if (k === 'band+') { c.pal.push(c.pal[c.pal.length - 1]); saveStyle(); refreshAll(); shPop(); }
    else if (k === 'band-') { if (c.pal.length > 2) { c.pal.pop(); saveStyle(); refreshAll(); shPop(); } }
    else if (k === 'colreset') { stl.col = { ...DEF_COL, tgt: { ...DEF_COL.tgt }, pal: presetPal(DEF_COL.pre) }; saveStyle(); refreshAll(); shPop(); }
  }
  /** 표시 설정·기록이 바뀌면 라벨을 모두 다시 채움 */
  function refreshAll() { for (const o of ovs.values()) o.sig = ''; redraw(); if (cur && ed) { const d = ed.dirty; keepInputs(() => drawEd()); ed.dirty = d; } if (!$('sm2Gal').hidden) drawGal(); }

  /* ── 🎨 디자인 고르기 창 ── */
  let galG = 'all';
  /** 미리보기에 쓸 단지: 지금 연 단지 → 화면 안 시세가 가장 많은 단지 → 예시 단지 */
  function sampleCx() {
    if (cur && rowsOf(cur).length) return cur;
    let best = null, n = 0;
    for (const o of ovs.values()) { const k = shownRows(o.cx).length; if (k > n) { n = k; best = o.cx; } }
    if (best) return best;
    return null;
  }
  function sampleCtx() {
    const cx = sampleCx();
    if (cx) return ctxOf(cx, 'full', shownRows(cx).length ? shownRows(cx) : rowsOf(cx));
    const fake = { n: 0, nm: '예시 아파트', kind: 'A01', yr: 2009, ym: '09.04', hh: 1200, ps: [{ g: 59, py: 25 }, { g: 84, py: 34 }] };
    const mk = (g, s, r, ym) => ({ g, q: { s, r }, ym, dim: false });
    const rows = [mk(59, 62000, 38000, NOW_YM), mk(84, 83000, 48000, NOW_YM)];
    const save0 = data[0]; data[0] = { h: { 59: { [ymAdd(NOW_YM, -2)]: { s: 60000, r: 38000 }, [ymAdd(NOW_YM, -1)]: { s: 61000, r: 37000 }, [NOW_YM]: { s: 62000, r: 38000 } }, 84: { [ymAdd(NOW_YM, -2)]: { s: 80000, r: 47000 }, [ymAdd(NOW_YM, -1)]: { s: 81500, r: 49000 }, [NOW_YM]: { s: 83000, r: 48000 } } } };
    const c = ctxOf(fake, 'full', rows);
    if (save0) data[0] = save0; else delete data[0];
    return c;
  }
  function openGal() { $('sm2Gal').hidden = false; drawGal(); }
  function drawGal() {
    if (!SS) return;
    const c = sampleCtx(), cx = sampleCx(), list = SS.LIST.filter(d => galG === 'all' || d.g === galG);
    const pc = c.rep ? c.rep.col : '#cbd5e1';
    const wcls = `sm2w m-full has${stl.col.tgt.name ? ' pn' : ''}${stl.col.tgt.bd ? ' pb' : ''}`;
    $('sm2Gal').innerHTML = `<div class="in"><div class="hd"><b style="font-size:15px">🎨 디자인 고르기</b>${SS.GROUPS.map(([k, t]) => `<button class="mini${galG === k ? ' on' : ''}" data-gg="${k}">${t}</button>`).join('')}
        <span class="grow"></span><small class="hint" style="margin:0">미리보기: ${esc(cx ? cx.nm : '예시 단지')} · 누르면 적용 · ☆ = 빠른 선택 목록에 넣기</small><button class="mini" data-galx="1">닫기 ✕</button></div>
      <div class="gr" style="--sf:${esc(getComputedStyle($('sm2Map')).getPropertyValue('--sf') || 'Pretendard')}">${list.map(d => `<div class="cardd${st.sh.design === d.id ? ' on' : ''}" data-ds="${d.id}">
        <div class="pv"><div class="${wcls}" style="--pc:${pc};--pf:${SS.fgOf(pc)};--sc:1;font-family:var(--sf)"><div class="bx" style="margin:0">${SS.render(d.id, c)}</div></div></div>
        <div class="ft"><button class="star" data-fav="${d.id}" title="빠른 선택 목록에 넣기·빼기">${stl.fav.includes(d.id) ? '★' : '☆'}</button><b>${d.id}</b> ${esc(d.name)}${d.one ? ' <small>(대표 평형)</small>' : ''}${st.sh.design === d.id ? ' <small>· 사용 중</small>' : ''}</div></div>`).join('')}</div></div>`;
  }
  function galClick(e) {
    if (e.target === $('sm2Gal') || e.target.closest('[data-galx]')) { $('sm2Gal').hidden = true; return; }
    const g = e.target.closest('[data-gg]'); if (g) { galG = g.dataset.gg; drawGal(); return; }
    const f = e.target.closest('[data-fav]');
    if (f) { const id = f.dataset.fav, i = stl.fav.indexOf(id); if (i >= 0) stl.fav.splice(i, 1); else stl.fav.push(id); saveStyle(); fillDs(); drawGal(); return; }
    const d = e.target.closest('[data-ds]'); if (d) { setDesign(d.dataset.ds); drawGal(); U.toast(`${dName(d.dataset.ds)} 디자인으로 바꿨어요.`); }
  }

  /* ── ⛶ 크게 보기 · 📷 캡처 모드 · 휴대폰 필터 접기 ── */
  function setFs(on) {
    const b = root.querySelector('.sm2box'); b.classList.toggle('fs', on);
    $('sm2Fs').textContent = on ? '🗗' : '⛶'; $('sm2Fs').title = on ? '원래 크기로 (Esc)' : '지도 크게 보기 (Esc = 돌아가기)';
    setTimeout(() => { if (map) { map.relayout(); redraw(); } }, 60);
  }
  function setCap(on) {
    const b = root.querySelector('.sm2box'); b.classList.toggle('cap', on); $('sm2CapX').hidden = !on;
    if (on) { if (!b.classList.contains('fs')) { b.dataset.capfs = '1'; setFs(true); } if (map && map._zc) map.removeControl(map._zc); if (cur) closePop(true); U.toast('캡처 모드: 화면 캡처(Win+Shift+S 등)로 찍으세요. 끝내기 = Esc 또는 오른쪽 위 ✕'); }
    else { if (map && map._zc) map.addControl(map._zc, kakao.maps.ControlPosition.RIGHT); if (b.dataset.capfs) { delete b.dataset.capfs; setFs(false); } }
    queueLayout();
  }
  const isNarrow = () => window.matchMedia && window.matchMedia('(max-width:700px)').matches;
  function foldTxt() {
    const b = $('sm2FoldBtn'); if (!b) return;
    const folded = $('sm2Filt').classList.contains('fold'), f = st.f;
    const n = ['gMin', 'gMax', 'hhMax', 'yFrom', 'yTo', 'sMin', 'sMax', 'iMin', 'iMax'].filter(k => num(f[k]) != null).length + (num(f.hhMin) ? 1 : 0) + (f.priced ? 1 : 0);
    b.textContent = `필터${n ? ` ${n}` : ''} ${folded ? '▾' : '▴'}`;
  }
  function setFold(on, keep) { $('sm2Filt').classList.toggle('fold', on); if (keep) { st.fold = on; save(); } foldTxt(); }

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
    const f = st.f, set = (id, v) => { $(id).value = v ?? ''; };
    $('sm2Unit').value = f.unit === 'py' ? 'py' : 'm2';
    set('sm2GMin', f.gMin); set('sm2GMax', f.gMax); set('sm2HMin', f.hhMin); set('sm2HMax', f.hhMax); set('sm2YF', f.yFrom); set('sm2YT', f.yTo);
    set('sm2SMin', f.sMin); set('sm2SMax', f.sMax); set('sm2IMin', f.iMin); set('sm2IMax', f.iMax);
    $('sm2HNa').checked = !!f.hhNa; $('sm2Dosi').checked = !!f.dosi; $('sm2Priced').checked = !!f.priced;
    root.querySelectorAll('[data-kind]').forEach(x => { x.checked = f.kinds.includes(x.dataset.kind); });
  }
  function readFilter() {
    const f = st.f, v = (id) => $(id).value.trim();
    f.unit = $('sm2Unit').value; f.gMin = v('sm2GMin'); f.gMax = v('sm2GMax'); f.hhMin = v('sm2HMin'); f.hhMax = v('sm2HMax'); f.hhNa = $('sm2HNa').checked;
    f.yFrom = v('sm2YF'); f.yTo = v('sm2YT'); f.dosi = $('sm2Dosi').checked; f.priced = $('sm2Priced').checked;
    f.sMin = v('sm2SMin'); f.sMax = v('sm2SMax'); f.iMin = v('sm2IMin'); f.iMax = v('sm2IMax');
    f.kinds = [...root.querySelectorAll('[data-kind]')].filter(x => x.checked).map(x => x.dataset.kind);
    save(); refreshAll();
  }
  function wire() {
    let ft = null;
    $('sm2Filt').addEventListener('input', () => { clearTimeout(ft); ft = setTimeout(readFilter, 250); });
    $('sm2Filt').addEventListener('change', () => { clearTimeout(ft); readFilter(); });
    $('sm2Unit').addEventListener('change', () => { $('sm2GMin').value = ''; $('sm2GMax').value = ''; readFilter(); });     // 단위를 바꾸면 숫자 뜻이 달라지므로 비움
    $('sm2FReset').onclick = () => { st.f = { ...DEF_F, kinds: DEF_F.kinds.slice() }; fillFilter(); readFilter(); };   // 지도는 그대로 두고 필터 칸만 되돌림
    $('sm2Auto').onchange = () => { st.auto = $('sm2Auto').checked; save(); if (st.auto) autoRegions(); };
    $('sm2Vm').onchange = () => { st.vm = +$('sm2Vm').value || 0; save(); refreshAll(); };
    $('sm2Chips').onclick = (e) => { const b = e.target.closest('[data-rm]'); if (b) removeRegion(b.dataset.rm); };
    $('sm2RegBtn').onclick = async () => { const p = $('sm2RegPop'); if (!p.hidden) { p.hidden = true; return; } $('sm2ShPop').hidden = true; await index(); openRegPop(); };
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
    $('sm2ShBtn').onclick = () => { const p = $('sm2ShPop'); if (!p.hidden) { p.hidden = true; return; } $('sm2RegPop').hidden = true; p.hidden = false; shPop(); };
    $('sm2ShPop').onclick = shClick;
    $('sm2ShPop').addEventListener('change', (e) => { if (e.target.type !== 'range' && e.target.type !== 'color') shChange(e); });
    $('sm2ShPop').addEventListener('input', (e) => { if (['number', 'range', 'color'].includes(e.target.type) || e.target.dataset.col === 'cuts') shChange(e); });
    $('sm2ShPop').addEventListener('toggle', (e) => { if (e.target.id === 'sm2ColD') $('sm2ShPop').dataset.col = e.target.open ? '1' : ''; }, true);
    $('sm2Ds').onchange = () => { const v = $('sm2Ds').value; if (v === '__more') { $('sm2Ds').value = st.sh.design; openGal(); } else setDesign(v); };
    $('sm2GalBtn').onclick = openGal;
    $('sm2Gal').onclick = galClick;
    $('sm2Fs').onclick = () => setFs(!root.querySelector('.sm2box').classList.contains('fs'));
    $('sm2Cap').onclick = () => setCap(true);
    $('sm2CapX').onclick = () => setCap(false);
    $('sm2Rst').onclick = resetPos;
    $('sm2FoldBtn').onclick = () => setFold(!$('sm2Filt').classList.contains('fold'), true);
    let rzT = null; window.addEventListener('resize', () => { if (root.hidden) return; clearTimeout(rzT); rzT = setTimeout(() => { if (map) { map.relayout(); queueLayout(); } }, 200); });
    $('sm2Me').onclick = () => myLocation(false);
    $('sm2Fit').onclick = () => { if (st.codes.length) fitTo(st.codes); };
    const pop = $('sm2Pop');
    pop.onclick = popAct;
    pop.addEventListener('input', (e) => { if (e.target.matches('input.e')) { ed.dirty = true; markBad(); const ok = $('sm2EdOk'); if (ok) ok.textContent = ''; } });
    pop.addEventListener('change', (e) => {
      if (e.target.id === 'sm2EdYm') changeYm(+e.target.value);
      if (e.target.id === 'sm2EdYm2' && e.target.value) { const [y, m] = e.target.value.split('-').map(Number); changeYm(y * 100 + m); }
    });
    pop.addEventListener('paste', pasteGrid);
    pop.addEventListener('keydown', (e) => {
      if (!e.target.matches('input.e')) return;
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); saveEd(); return; }
      if (e.key === 'Enter') {                                           // 아래 칸으로
        e.preventDefault();
        const tr = e.target.closest('tr').nextElementSibling, nx = tr && tr.querySelector(`[data-k="${e.target.dataset.k}"]`);
        if (nx) { nx.focus(); nx.select(); }
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || root.hidden) return;
      const box = root.querySelector('.sm2box');
      if (!$('sm2Gal').hidden) $('sm2Gal').hidden = true;
      else if (!$('sm2RegPop').hidden) $('sm2RegPop').hidden = true; else if (!$('sm2ShPop').hidden) $('sm2ShPop').hidden = true; else if (cur) closePop();
      else if (box.classList.contains('cap')) setCap(false); else if (box.classList.contains('fs')) setFs(false);
    });
    document.addEventListener('click', (e) => {
      const p = $('sm2RegPop'); if (p && !p.hidden && !p.contains(e.target) && e.target.id !== 'sm2RegBtn') p.hidden = true;
      const q = $('sm2ShPop'); if (q && !q.hidden && !q.contains(e.target) && e.target.id !== 'sm2ShBtn' && document.body.contains(e.target)) q.hidden = true;
    });
  }

  async function init() {
    if (inited) return;
    inited = true;
    loadOpts(); loadData(); loadPos(); css(); html(); wire(); chips(); fillVm(); fillDs(); applyFont();
    setFold(st.fold == null ? isNarrow() : !!st.fold && isNarrow(), false);          // 휴대폰은 처음에 필터를 접어 둠
    if (!KMap.ready()) { $('sm2Map').innerHTML = `<p class="empty" style="padding:20px">${KMap.needKeyHtml}</p>`; return; }
    try { await KMap.load(); } catch (e) { $('sm2Map').innerHTML = `<p class="empty" style="padding:20px">${esc(e.message || e)}</p>`; return; }
    await index();
    const v = st.view && st.view.lat ? st.view : { lat: 37.3943, lng: 126.9568, lv: 5 };
    map = KMap.create($('sm2Map'), v, v.lv || 5);
    applyFont();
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
  /** 다른 기기에서 바뀐 호가가 들어왔을 때 (js/autosync.js 가 부름) */
  function reload() {
    loadData();
    if (!inited) return;
    loadStyle(); loadPos(); fillDs(); fillVm(); refreshAll();
    if (!$('sm2ShPop').hidden) shPop();
  }
  return { open, reload, _st: () => st, _data: () => data, _loaded: () => loaded, _map: () => map };
})();
