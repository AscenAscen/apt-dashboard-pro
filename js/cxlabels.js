/* ─────────────────────────────────────────────────────────
   cxlabels.js — 새 단지 라벨 86가지 + 내 디자인 (2026.12.23 · 45~86번 12.24)
   · 1~44번 모양은 이 파일, 45~86번 모양은 js/cxlabels2.js (이 파일보다 먼저 읽힘)
   · PC 홈 지도(js/start.js) · 휴대폰 지도(js/m-map.js) · 시세지도(js/sisemap2.js)가 이 파일 하나를 함께 씀 → 디자인을 고치면 세 곳이 같이 바뀜
   · 라벨 내용: 단지명 · 연식 · 전체 세대수 + "평형 하나에 한 줄" (59㎡ 9.2억 전4 투5.2)
   · 홈·휴대폰의 값은 한판정리(apt.onepan.v1)에서 바로 읽음 (읽기만 하고 고치지 않음)
       매매 = 가장 최근 달 매매 호가 (없으면 그 평형은 표시 안 함)
       전세 = 그 달 전세 호가 → 3개월 안의 지난 전세 호가 → 최근 6개월 전세 실거래("실") · 투자금 = 매매 − 전세
     시세지도의 값은 시세지도에 저장된 달별 호가 그대로 (fromSmap)
   · 저장: apt.cxLabels.v1 = { maps: { pc, m }, my: { 내 디자인 }, fav: [번호], band: [6, 9, 12] } → 기기 간 동기화 (js/autosync.js)
       maps.*.ds 가 비어 있으면 "기존 라벨" (처음 상태 — 고르기 전에는 아무것도 바뀌지 않음)
   ───────────────────────────────────────────────────────── */
const CxLabels = (() => {
  const KEY = 'apt.cxLabels.v1', OP = 'apt.onepan.v1';
  const E = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const F = (n) => String(+(+n).toFixed(2));

  /* ═════════ 가격 색 (어두운 글자 · 밝은 글자 · 옅은 바탕) ═════════ */
  const CK = ['#0F6E56', '#185FA5', '#854F0B', '#A32D2D'], CL = ['#5DCAA5', '#85B7EB', '#FAC775', '#F7A9A9'], CB = ['#E1F5EE', '#E6F1FB', '#FAEEDA', '#FCEBEB'];
  const BAND0 = [6, 9, 12];
  const bandIx = (eok) => { const b = band(); let i = 0; while (i < b.length && eok >= b[i]) i++; return i; };
  const lum = (h) => { const m = String(h || '').replace('#', ''); const v = [0, 2, 4].map(i => (parseInt(m.slice(i, i + 2), 16) || 0) / 255).map(x => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  const mix = (h, k, t) => { const p = (c) => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) || 0), a = p(h), b = p(k); return '#' + a.map((v, i) => Math.round(v + (b[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
  const dark = (h) => { let c = h, n = 0; while (lum(c) > 0.16 && n++ < 8) c = mix(c, '#000000', 0.2); return c; };          // 흰 바탕에서 읽히게
  /** 어두운 바탕에서 읽히게 밝힘 — 색기운은 남김 (흰색만 섞으면 10억 넘는 진한 빨강이 잿빛이 됐음) */
  const lite = (h) => {
    if (lum(h) >= 0.35) return h;
    const [r, g, b] = [1, 3, 5].map(i => (parseInt(h.slice(i, i + 2), 16) || 0) / 255), a = Math.max(r, g, b), z = Math.min(r, g, b), d = a - z;
    const H = !d ? 0 : a === r ? ((g - b) / d + 6) % 6 : a === g ? (b - r) / d + 2 : (r - g) / d + 4, S = d && d / (1 - Math.abs(a + z - 1)) > 0.15 ? Math.max(0.85, d / (1 - Math.abs(a + z - 1))) : 0;
    let c = h; for (let L = Math.max(0.5, (a + z) / 2); L < 0.95; L += 0.03) { const f = (n) => { const k = (n + H * 2) % 12; return Math.round((L - S * Math.min(L, 1 - L) * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255).toString(16).padStart(2, '0'); }; c = '#' + f(0) + f(8) + f(4); if (lum(c) >= 0.4) break; }
    return c;
  };

  /* ═════════ 디자인 1~44번 ═════════
     box 바깥 상자 · hs 이름 칸 · n 이름 색 · one 이름·연식·세대수를 한 줄로 · k 특별한 틀 · dk 어두운 바탕
     t: 평형 줄 { tr 줄, a 면적, s 매매, r 전세, i 투자금 } — 값은 글자(그대로) 또는 (x) => 글자.  x.k 어두운 가격색 · x.l 밝은 가격색 · x.b 옅은 바탕 */
  const W = 'background:#fff;color:#4b5563;border:1px solid #c3cad3;', Z = 'background:#101a16;color:#a9b8b0;border:1px solid #35463d;', PB = 'padding-bottom:3px;';
  const c = (v) => 'color:' + v, K = (x) => c(x.k), L = (x) => c(x.l), bgK = (x) => `background:${x.k};color:#fff`, bgB = (x) => `background:${x.b};color:${x.k}`;
  const N1 = '#111827', RT = c('#185FA5'), IV = c('#0F6E56'), RD = c('#85B7EB'), ID = c('#5DCAA5'), WH = c('#fff'), GR = c('#374151');
  const wt = { s: K, r: RT, i: IV }, dt = { s: L, r: RD, i: ID }, on = { tr: bgK, s: WH, r: WH, i: WH };
  const bar = (p, col) => `background:linear-gradient(90deg,${col} ${p.toFixed(1)}%,transparent ${p.toFixed(1)}%)`;
  const paper = (bg, bd, t, n, s) => ({ box: `background:${bg};color:${t};border:1px solid ${bd};${PB}`, n, t: { tr: `border-top:1px solid ${bd}`, s: c(s) } });
  const D = [
    ['다크 카드', 'dark', { box: Z + PB, n: '#fff', dk: 1, t: dt }],
    ['가격 머리띠', 'light', { box: W, n: N1, k: 'below', t: on }],
    ['가격 바닥띠', 'light', { box: W, n: N1, t: { tr: bgB, s: K, r: GR, i: GR } }],
    ['연식 머리', 'info', { box: W + PB, n: N1, k: 'year', t: { ...wt, tr: 'border-top:1px solid #e5e9ee' } }],
    ['표', 'info', { box: W, hs: 'background:#1f2937;color:#d1d5db', n: '#fff', t: { ...wt, tr: 'border-top:1px solid #dfe4ea' } }],
    ['가격 칩 줄', 'dark', { box: Z + 'padding:0 5px 5px;', n: '#fff', dk: 1, t: { tr: (x) => bgB(x) + ';border-top:2px solid #101a16', s: K, r: GR, i: GR } }],
    ['가격 크게', 'info', { box: W + PB, n: N1, one: 1, t: { ...wt, z: 1.36 } }],
    ['위아래 두 쪽', 'dark', { box: W + 'border-radius:12px;', n: N1, t: { ...dt, tr: 'background:#1f2937;color:#cbd5e1' } }],
    ['왼쪽 색띠', 'light', { box: (m) => W + PB + `border-left:5px solid ${m.k};border-radius:0;`, n: N1, one: 1, t: wt }],
    ['영수증', 'light', { box: W + PB + 'border-radius:2px;', n: N1, t: { ...wt, tr: 'border-top:1px dashed #c3cad3' } }],
    ['다크 골드', 'dark', { box: 'background:#1f2937;color:#cbd5e1;border:1px solid #b08d3c;' + PB, n: '#f3d58a', dk: 1, t: { tr: 'border-top:1px solid #4b4430', s: WH, r: c('#cbd5e1'), i: c('#f3d58a') } }],
    ['꼬리표 쌓기', 'dark', { box: Z, n: '#fff', dk: 1, one: 1, k: 'split', t: on }],
    ['색 테두리', 'light', { box: (m) => `background:#fff;color:#4b5563;border:2px solid ${m.k};border-radius:12px;padding-bottom:4px;`, n: N1, t: wt }],
    ['네이비 아이보리', 'color', { box: 'background:#fbf6e9;color:#5b4a2c;border:1px solid #1e3a5f;', hs: 'background:#1e3a5f;color:#c9d6e6', n: '#fbf3df', t: { s: K, r: c('#1e3a5f'), i: IV } }],
    ['줄무늬', 'light', { box: W, n: N1, one: 1, t: { ...wt, tr: (x) => `background:${x.b};border-top:1px solid #fff` } }],
    ['반투명 글자', 'light', { box: 'background:rgba(255,255,255,.8);color:#1f2937;border-radius:4px;padding-bottom:2px;', n: '#000', one: 1, t: wt }],
    ['티켓', 'color', { box: 'background:#FAEEDA;color:#633806;border:1px solid #BA7517;', hs: 'background:#fff;color:#4b5563;border-bottom:2px dashed #EF9F27', n: N1, t: { s: c('#633806'), r: c('#0C447C'), i: c('#085041') } }],
    ['깃발', 'dark', { box: 'background:#1f2937;color:#d1d5db;border-radius:0 6px 6px 0;', n: '#fff', dk: 1, one: 1, k: 'flag', t: on }],
    ['작은 라벨', 'dark', { box: Z + 'padding-bottom:2px;line-height:1.25;', n: '#fff', dk: 1, one: 1, k: 'small', t: { ...dt, z: 1 } }],
    ['민트 문패', 'color', { box: 'background:#085041;color:#9FE1CB;border:1px solid #1D9E75;border-radius:10px;' + PB, hs: 'background:#E1F5EE;color:#0F6E56', n: '#04342C', dk: 1, t: { s: WH, r: c('#B5D4F4'), i: c('#9FE1CB') } }],
    ['가격 막대', 'info', { box: W + PB, n: N1, t: { ...wt, tr: (x) => bar(x.p, x.b) } }],
    ['전세 비율 막대', 'info', { box: W + PB, n: N1, t: { s: K, r: c('#0C447C'), i: IV, tr: (x) => bar(x.q, '#B5D4F4') } }],
    ['열 제목 표', 'info', { box: W, hs: 'background:#374151;color:#d1d5db', n: '#fff', t: { ...wt, tr: 'border-top:1px solid #dfe4ea', hd: 'background:#eef1f4;color:#4b5563' } }],
    ['매매·전세 색 칸', 'info', { box: W, n: N1, t: { tr: 'border-top:1px solid #fff', a: 'background:#eef1f4', s: 'background:#FAEEDA;color:#633806', r: 'background:#E6F1FB;color:#0C447C', i: 'background:#E1F5EE;color:#085041' } }],
    ['면적 블록', 'info', { box: W, n: N1, t: { ...wt, tr: 'border-top:1px solid #e5e9ee', a: bgK } }],
    ['가격 블록', 'info', { box: W, n: N1, t: { ...wt, tr: 'border-top:1px solid #fff', s: bgK } }],
    ['신호등 점', 'dark', { box: Z + PB, n: '#fff', dk: 1, t: { s: WH, r: RD, i: ID, pre: (x) => `<i class="cl-dot" style="background:${x.l}"></i>` } }],
    ['면적 동그라미', 'info', { box: W + PB, n: N1, one: 1, t: { ...wt, ar: (x) => `<i class="cl-ar" style="background:${x.k}">${E(String(x.gt).replace(/㎡|전용/g, ''))}</i>` } }],
    ['폴더 탭', 'light', { box: W + PB + 'border-radius:0 8px 8px 8px;border-top:2px solid #1f2937;', n: N1, k: 'tab', t: wt }],
    ['세대수 배지', 'light', { box: W + PB, n: N1, k: 'badge', t: { ...wt, tr: 'border-top:1px solid #eef1f4' } }],
    ['지하철 노선', 'color', { box: W + PB, n: N1, k: 'line', t: { ...wt, pre: '<i class="cl-st"></i>' } }],
    ['이름 아래쪽', 'dark', { box: Z + 'padding-top:3px;', hs: 'background:#24352d;color:#cfe0d7;margin-top:3px', n: '#fff', dk: 1, one: 1, k: 'below', t: dt }],
    ['겹 테두리', 'light', { box: 'background:#fff;color:#4b5563;border:4px double #1e3a5f;border-radius:4px;padding-bottom:2px;', n: '#1e3a5f', t: wt }],
    ['위쪽 색띠', 'light', { box: (m) => W + PB + `border-top:5px solid ${m.k};border-radius:0;`, n: N1, t: wt }],
    ['점선 메모', 'light', { box: 'background:#fff;color:#4b5563;border:1.5px dashed #64748b;' + PB, n: N1, t: wt }],
    ['밑줄 미니멀', 'light', { box: 'background:#fff;color:#4b5563;border-radius:3px;' + PB, hs: 'border-bottom:2px solid #111827;margin:0 8px 2px;padding:3px 0 1px', n: N1, one: 1, t: { s: c(N1) } }],
    ['형광펜', 'color', { box: W + PB, n: N1, t: { ...wt, s: c('#412402'), hi: '#FFE873' } }],
    ['포스트잇', 'color', paper('#FFF3A8', '#E3CF62', '#5c4a08', '#2f2600', '#8a1f1f')],
    ['신문 명조', 'color', { box: `background:#fffdf7;color:#5b5140;border:1px solid #b9ad93;border-radius:0;font-family:Georgia,'Noto Serif KR',serif;${PB}`, n: '#1c1710', t: { tr: 'border-top:1px solid #ddd3bd', s: c('#7a1f1f') } }],
    ['전광판', 'color', { box: `background:#000;color:#7CFC9A;border:1px solid #333;border-radius:3px;font-family:ui-monospace,Menlo,Consolas,'Noto Sans KR',monospace;${PB}`, n: '#fff', dk: 1, t: { s: c('#FFD23F'), r: c('#7CFC9A'), i: c('#8fd3ff'), z: 1 } }],
    ['도로 표지판', 'color', { box: 'background:#0B6B46;color:#d8f3e6;border:2px solid #fff;' + PB, n: '#fff', dk: 1, t: { s: WH, r: c('#d8f3e6'), i: c('#FFE68A') } }],
    ['라벤더', 'color', paper('#EEEDFE', '#CECBF6', '#534AB7', '#26215C', '#3C3489')],
    ['코랄', 'color', paper('#FAECE7', '#F5C4B3', '#993C1D', '#4A1B0C', '#712B13')],
    ['딥 퍼플', 'color', { box: 'background:#26215C;color:#CECBF6;border:1px solid #7F77DD;' + PB, n: '#fff', dk: 1, t: { s: c('#FAC775'), r: c('#B5D4F4'), i: c('#9FE1CB') } }],
  ].map(([name, g, spec], i) => ({ id: 'N' + (i + 1), no: i + 1, name, g, spec }));
  /* 45~86번 (js/cxlabels2.js): spec 대신 그리는 함수 f(q, 줄, o) 를 가짐 */
  const NX = typeof CxLabels2 !== 'undefined' ? CxLabels2 : null;
  if (NX) D.push(...NX.D);
  const BY = new Map(D.map(d => [d.id, d]));
  const BASES = D.filter(d => d.spec), baseOk = (id) => BY.has(id) && !!BY.get(id).spec;      // 내 디자인의 바탕으로 쓸 수 있는 모양 (1~44번)
  const KINDS = [['info', '정보형'], ['dark', '어두운'], ['light', '밝은'], ['color', '색깔'], ...(NX ? NX.GROUPS : [])];      // [묶음, 이름, 설명]
  const GROUPS = [['fav', '★ 즐겨찾기'], ...(NX ? [['new', '새 시안 45~86']] : []), ['all', '전체'], ...KINDS, ['my', '내 디자인']];

  /* ═════════ 저장값 ═════════ */
  const DEF_MAP = { ds: '', fr: 1, only: 1, rent: 1, inv: 0, max: 3, sz: 1, pmin: 0, pmax: 0, pcs: [] };       // ds '' = 기존 라벨
  const MY0 = { name: '내 디자인', base: 'N1', bg: '#ffffff', ink: '#4b5563', nm: '#111827', pr: '', bd: '#c3cad3', bw: 1, rad: 8, fs: 1 };
  let S = null;
  function load() {
    const v = Store.get(KEY, null) || {};
    S = { v: 1, maps: v.maps && typeof v.maps === 'object' ? v.maps : {}, my: v.my && typeof v.my === 'object' ? v.my : {}, fav: Array.isArray(v.fav) ? v.fav : ['N1', 'N19', 'N22', 'N24', 'N25', 'N27', 'N36'], band: Array.isArray(v.band) && v.band.length === 3 ? v.band : BAND0.slice() };
  }
  const st = () => { if (!S) load(); return S; };
  const save = () => { Store.set(KEY, st()); };
  const band = () => st().band;
  const cfg = (m) => { const o = { ...DEF_MAP, ...(st().maps[m] || {}) }; if (!Array.isArray(o.pcs)) o.pcs = []; if (o.ds && !has(o.ds)) o.ds = ''; return o; };
  const subs = [];
  const onChange = (fn) => { subs.push(fn); };
  const fire = () => { subs.slice().forEach(fn => { try { fn(); } catch (e) { console.error(e); } }); };
  function set(m, patch) { st().maps[m] = { ...(st().maps[m] || {}), ...patch }; save(); fire(); }
  /** 다른 기기에서 받은 값으로 바뀌었을 때 */
  function reload() { load(); opRaw = undefined; fire(); if (ui) paint(); }
  const has = (id) => BY.has(id) || !!(st().my && st().my[id]);
  const active = (m) => !!cfg(m).ds;
  const myList = () => Object.entries(st().my).filter(([, v]) => v && baseOk(v.base)).map(([id, v]) => ({ id, no: 0, name: v.name || '내 디자인', g: 'my', my: v }));
  const all = () => [...D, ...myList()];
  const nameOf = (id) => { const d = BY.get(id) || myList().find(x => x.id === id); return d ? (d.no ? `${d.no} ${d.name}` : d.name) : '기존 라벨'; };

  /** 내 디자인 = 바탕이 되는 디자인 + 바꾼 색·테두리·모서리·글자 크기 */
  function specOf(id, my) {
    const o = my || st().my[id];
    if (!o) { const d = BY.get(id) || D[0]; return d.spec || { dk: d.dk }; }
    const b = (baseOk(o.base) ? BY.get(o.base) : D[0]).spec, dk = lum(o.bg) < 0.3;
    const box = (m) => (typeof b.box === 'function' ? b.box(m) : b.box) + `;background:${o.bg};color:${o.ink};border:${+o.bw}px solid ${o.bd};border-radius:${+o.rad}px;font-size:${+o.fs}em;`;
    const paint = (x) => o.pr || (dk ? x.l : x.k), filled = (x) => /background/.test(val(b.t.tr, x));                 // 줄에 바탕색이 있는 디자인은 그 줄의 글자색을 그대로 둠
    const t = { ...b.t };
    t.a = (x) => (filled(x) || /background/.test(val(b.t.a, x)) ? val(b.t.a, x) : c(o.ink));
    t.s = (x) => (/background/.test(val(b.t.s, x)) || (filled(x) && !o.pr) ? val(b.t.s, x) : c(paint(x)));
    ['r', 'i'].forEach(q => { t[q] = (x) => (filled(x) || /background/.test(val(b.t[q], x)) ? val(b.t[q], x) : c(o.ink)); });
    if (b.t.hi) t.s = (x) => c(o.pr || '#412402');
    return { ...b, box, hs: (b.hs || '').replace(/background:[^;]+;?/g, '').replace(/(^|;)color:[^;]+/g, '') + `;color:${o.ink}`, n: o.nm, dk, t };
  }
  const val = (v, x) => (typeof v === 'function' ? v(x) : v || '');

  /* ═════════ 그리기 ═════════
     q = { nm 이름, star, yy "'92", hh 1068, kt 종류, mo "9월", more 숨은 평형 수, rep 대표 평형, rows: [{ gt "59㎡", sT "9.2억", rT "4", iT "5.2", sup "실", sk, eok, ratio, col?, dim? }] }
     o = { rent, inv, name(이름만) } */
  function render(id, q, o = {}, my) {
    const nx = !my && BY.get(id) && BY.get(id).f ? BY.get(id) : null, sp = specOf(id, my), mx = Math.max(...q.rows.map(r => r.eok || 0), 0.01);
    const rows = q.rows.map(r => {
      const i = bandIx(r.eok || 0), col = r.col;                                    // col 이 있으면(시세지도) 그 지도의 가격 색을 씀
      return { ...r, ix: i, k: col ? dark(col) : CK[i], l: col ? lite(col) : CL[i], b: col ? mix(col, '#ffffff', 0.84) : CB[i], p: Math.max(4, (r.eok || 0) / mx * 100), q: Math.max(0, Math.min(100, r.ratio || 0)) };
    });
    if (nx) return rows.length ? nx.f(q, rows, { rent: o.rent, inv: o.inv, mx: heat() }) : NX.plain(nx, q, '#64748b');
    const top = rows[rows.length - 1] || { k: '#64748b', l: '#94a3b8', b: '#f1f5f9' }, k = sp.k;
    const box = typeof sp.box === 'function' ? sp.box(top) : sp.box;
    const nm = `<b class="cl-n" style="color:${sp.n}">${q.star ? '<i class="cl-s">★</i>' : ''}${E(q.nm)}</b>${q.mo ? `<small class="cl-m">${E(q.mo)}</small>` : ''}${q.more ? `<small class="cl-m">+${q.more}</small>` : ''}`;
    const hh = q.hh ? (+q.hh).toLocaleString() : '', kt = q.kt ? E(q.kt) : '';
    const sub = [q.yy, hh && (k === 'small' || k === 'badge' ? hh : hh + '세대'), kt].filter(Boolean).join(' · ');
    const t = rows.length ? table(sp.t, rows, o) : '';
    if (!rows.length) return `<div class="cl"><div class="cl-b bdx" style="${box};padding-bottom:3px"><div class="cl-h nmx" style="${val(sp.hs)}">${nm}${sub ? `<br>${sub}` : ''}</div></div></div>`;
    const head = (one) => `<div class="cl-h nmx" style="${val(sp.hs)}">${nm}${sub ? (one ? ' ' : '<br>') + sub : ''}</div>`;
    let h;
    if (k === 'below') h = `<div class="cl-b bdx" style="${box}">${t}${head(sp.one)}</div>`;
    else if (k === 'split') h = `<div class="cl-sp"><div class="cl-b bdx" style="${box}">${head(1)}</div><div class="cl-b">${t}</div></div>`;
    else if (k === 'flag') h = `<div class="cl-fl"><div class="cl-b bdx" style="${box}">${head(1)}${t}</div></div>`;
    else if (k === 'tab') h = `<div class="cl-tb"><div class="cl-b nmx" style="background:#1f2937;border-radius:8px 8px 0 0;padding:1px 9px">${nm.replace(/color:#[0-9a-f]+/i, my || st().my[id] ? '$&;background:none;color:#fff' : 'color:#fff')}</div><div class="cl-b bdx" style="${box}">${sub ? `<div class="cl-h">${sub}</div>` : ''}${t}</div></div>`;
    else if (k === 'year') h = `<div class="cl-b bdx" style="${box}"><div class="cl-y">${q.yy ? `<span>${E(q.yy)}</span>` : ''}<div class="cl-h nmx">${nm} ${[hh && hh + '세대', kt].filter(Boolean).join(' · ')}</div></div>${t}</div>`;
    else if (k === 'badge') h = `<div class="cl-b bdx" style="${box}"><div class="cl-h nmx cl-bg">${nm}${sub ? `<span>${sub}</span>` : ''}</div>${t}</div>`;
    else if (k === 'line') h = `<div class="cl-b bdx" style="${box}">${head()}<div class="cl-ln">${t}</div></div>`;
    else h = `<div class="cl-b bdx" style="${box}">${head(sp.one)}${t}</div>`;
    return `<div class="cl">${h}</div>`;
  }
  /** 평형 줄 — 평형 하나에 반드시 한 줄, 숫자는 세로로 맞춤 */
  function table(t, rows, o) {
    const cell = (s, h) => `<span style="${s}">${h}</span>`;
    const hd = t.hd ? `<div style="${t.hd}">${cell('', '면적')}${cell('', '매매')}${o.rent ? cell('', '전세') : ''}${o.inv ? cell('', '투자') : ''}</div>` : '';
    return `<div class="cl-t">${hd}${rows.map(x => `<div class="cl-r" style="${val(t.tr, x)}${x.dim ? ';opacity:.55' : ''}">${cell(val(t.a, x), `${val(t.pre, x)}${t.ar ? t.ar(x) : E(x.gt)}`)}${cell(`font-size:${t.z || 1.09}em;${val(t.s, x)}`, `${t.hi ? `<i style="background:${t.hi};padding:0 3px">${E(x.sT)}</i>` : E(x.sT)}${x.sk ? '<small>세</small>' : ''}${x.ss ? `<small>${E(x.ss)}</small>` : ''}`)}` +
      `${o.rent ? cell(val(t.r, x), `${t.hd ? '' : '전'}${E(x.rT || '-')}${x.sup ? `<small>${E(x.sup)}</small>` : ''}`) : ''}${o.inv ? cell(val(t.i, x), `${t.hd ? '' : '투'}${E(x.iT || '-')}`) : ''}</div>`).join('')}</div>`;
  }
  /** 이름만 (지도를 멀리 볼 때) */
  function nameOnly(id, q) {
    const d = BY.get(id); if (d && d.f) return NX.nameOnly(d, q, tone(q, id));
    const sp = specOf(id), box = typeof sp.box === 'function' ? sp.box({ k: '#64748b' }) : sp.box;
    return `<div class="cl"><div class="cl-b" style="${box};padding:0"><div class="cl-h" style="${val(sp.hs)}"><b class="cl-n" style="color:${sp.n}">${q.star ? '<i class="cl-s">★</i>' : ''}${E(q.nm)}</b></div></div></div>`;
  }
  /** 자리가 좁을 때: 단지명 + 대표 평형 한 줄 (js/labfree.js 의 1단계) */
  const short = (id, q, o) => (q.rep ? render(id, { nm: q.nm, star: q.star, rep: q.rep, rows: [q.rep] }, o) : nameOnly(id, q));
  /** 이 라벨의 꼬리·점 색 (가장 큰 평형의 가격 색, 호가가 없으면 회색). 색약 배려·흑백 인쇄용은 자기 색을 씀 */
  const tones = (id) => (BY.get(id) || {}).tones || CK;
  const tone = (q, id) => (q.rows.length ? tones(id)[bandIx(q.rows[q.rows.length - 1].eok)] : '#64748b');
  /** 가격 온도계가 가득 차는 값(억) = 가격 색 기준의 마지막 값 × 4/3 (12억 → 16억) */
  const heat = () => band()[2] * 4 / 3;
  /** 지도 범례에 적을 것: items = 가격대 네 칸 [색, 글자, 모양(있을 때)] · note = 그림이 뜻하는 것 */
  function legendOf(id) {
    const d = BY.get(id) || {}, b = band(), c = tones(id), t = [`${b[0]}억 미만`, `${b[0]}~${b[1]}억`, `${b[1]}~${b[2]}억`, `${b[2]}억 이상`];
    return { items: t.map((x, i) => [c[i], x, d.marks ? d.marks[i] : '']), marks: !!d.marks, note: typeof d.note === 'function' ? d.note({ mx: heat() }) : d.note || '' };
  }

  /* ═════════ 한판정리 호가 읽기 ═════════ */
  const NOW = () => { const d = new Date(); return d.getFullYear() * 100 + d.getMonth() + 1; };
  const ymAdd = (ym, k) => { const t = Math.floor(ym / 100) * 12 + (ym % 100) - 1 + k; return Math.floor(t / 12) * 100 + (t % 12) + 1; };
  const cut6 = () => { const t = new Date(), f = new Date(t.getFullYear(), t.getMonth() - 6, t.getDate()); return f.getFullYear() * 10000 + (f.getMonth() + 1) * 100 + f.getDate(); };
  let opRaw, byN = new Map(), byId = new Map();
  function opIndex() {
    const raw = Store.raw(OP); if (raw === opRaw) return;                            // 한판정리 기록이 그대로면 다시 읽지 않음 (2026.12.25: 예전엔 3초마다 전체를 다시 풀었음)
    opRaw = raw; byN = new Map(); byId = new Map();
    const op = Store.view(OP, null);
    if (op && typeof op === 'object' && !Array.isArray(op)) for (const [n, it] of Object.entries(op)) {
      if (!it || !it.h) continue;
      byN.set(String(it.n || n), it);
      if (it.code && it.key) { const id = `${it.code}|${it.key}`; if (!byId.has(id)) byId.set(id, []); byId.get(id).push(it); }
    }
  }
  const fresh = () => {};                                                              // (예전 이름 — 이제 기록이 바뀌면 저절로 다시 읽음)
  const hasOp = () => { opIndex(); return byN.size > 0; };
  /** 단지의 평형별 값 (필터 전). x = { code, key, nv? }, rentOf(g) = 가장 최근 전세 실거래 { d, price } 또는 null */
  function quotes(x, rentOf) {
    opIndex();
    const list = x.nv && byN.has(String(x.nv)) ? [byN.get(String(x.nv))] : byId.get(`${x.code}|${x.key}`) || [];
    const by = new Map(), cut = cut6();
    for (const it of list) {
      const gs = Array.isArray(it.sel) ? it.sel : Object.keys(it.h || {});
      for (const g0 of gs) {
        const g = +g0, H = (it.h && it.h[g]) || {}, ys = Object.keys(H).map(Number).filter(y => y && H[y]).sort((a, b) => b - a), ym = ys[0], q = ym && H[ym];
        if (!q || q.s == null) continue;                                             // 매매 호가가 없으면 그 평형은 표시하지 않음
        let r = q.r ?? null, rs = r != null ? 'o' : '';
        if (r == null) { const y3 = ys.find(y => y < ym && y >= ymAdd(ym, -3) && H[y].r != null); if (y3) { r = H[y3].r; rs = 'o3'; } }
        let need = false;
        if (r == null) { const t = rentOf ? rentOf(g) : null; if (t && t.d >= cut) { r = t.price; rs = 'x'; } else need = true; }
        const old = by.get(g);
        if (!old || ym > old.ym || (ym === old.ym && q.s < old.s)) by.set(g, { g, ym, s: q.s, sk: !!q.sk, r, rs, need });
      }
    }
    return [...by.values()].sort((a, b) => a.g - b.g);
  }
  const pcOf = (g) => { const p = CONFIG.toPyeong(g); return p <= 22 ? 's' : p <= 25 ? '59' : p <= 31 ? '74' : p <= 36 ? '84' : 'L'; };     // js/home.js 의 평형 묶음과 같은 기준
  const PCS = [['s', '소형'], ['59', '59'], ['74', '74'], ['84', '84'], ['L', '대형']];
  /** 전용면적 묶음 · 매매 호가 범위(억)에 맞는 줄만 */
  function filter(rows, f) { return rows.filter(r => (!(f.pcs || []).length || f.pcs.includes(pcOf(r.g))) && (!f.pmin || r.s >= f.pmin * 10000) && (!f.pmax || r.s <= f.pmax * 10000)); }
  const filtering = (f) => !!((f.pcs || []).length || f.pmin || f.pmax);
  /** 줄(만원) → 라벨 글자 */
  const rowText = (r) => ({ g: r.g, gt: `${r.g}㎡`, sT: F(r.s / 10000) + '억', rT: r.r == null ? '' : F(r.r / 10000), iT: r.r == null ? '' : F((r.s - r.r) / 10000), sup: r.rs === 'x' ? '실' : '', sk: r.sk, eok: r.s / 10000, ratio: r.r == null ? 0 : r.r / r.s * 100 });
  /** 라벨 하나에 넣을 값 */
  function pack(d, rows, max) {
    const n = max > 0 ? rows.slice(0, max) : rows, lim = ymAdd(NOW(), -3), olds = n.filter(r => r.ym < lim).map(r => r.ym), y = olds.length ? Math.min(...olds) : 0;
    const rep = rows.slice().sort((a, b) => Math.abs(a.g - 84) - Math.abs(b.g - 84) || b.g - a.g)[0];      // 자리가 좁을 때 남길 대표 평형 = 84㎡에 가장 가까운 평형
    return { rep: rep ? rowText(rep) : null, nm: d.nm, star: d.star, yy: d.yr ? `'${String(d.yr).slice(2)}` : '', hh: d.hh, kt: d.kt, mo: y ? `${Math.floor(y / 100) === new Date().getFullYear() ? '' : String(y).slice(2, 4) + '.'}${y % 100}월` : '', more: rows.length - n.length, rows: n.map(rowText) };
  }
  /** 라벨을 눌렀을 때 창에 보일 한판정리 호가 전체 (평형 하나에 한 줄) */
  function listHtml(rows) {
    if (!rows.length) return '';
    const src = { x: '실', o3: '지난' };
    return `<div class="cl-list"><div class="t">한판정리 호가 <small>실 = 실거래 · 지난 = 3개월 안의 지난 호가</small></div>${rows.map(r => { const t = rowText(r); return `<div class="r"><span>${t.gt}</span><b>${t.sT}${r.sk ? '<small> 세낀</small>' : ''}</b><span>전세 ${t.rT ? t.rT + '억' : '-'}${src[r.rs] ? `<small> ${src[r.rs]}</small>` : ''}</span><span>투자금 ${t.iT ? t.iT + '억' : '-'}</span><small>${String(r.ym).slice(2, 4)}.${r.ym % 100}월</small></div>`; }).join('')}</div>`;
  }

  /* ═════════ 시세지도(js/smapstyles.js)에서 쓰기 ═════════ */
  function fromSmap(id, x) {
    const eokT = (t) => (/^-?[\d.]+$/.test(t) ? t + '억' : t);
    const gT = (r) => (/^\d+$/.test(r.gs) ? r.gs + '㎡' : r.gs);
    const rows = x.rows.filter(r => r.sN != null).map(r => ({ gt: gT(r), sT: eokT(r.sP), rT: r.rN == null ? '' : r.rP, iT: r.iN == null ? '' : r.iP, sup: r.rm || '', ss: r.sm || '', sk: r.sk, dim: r.dim, eok: r.sN, ratio: r.ratio || 0, col: r.col }));
    return render(id, { nm: x.nm, yy: x.yy, hh: x.hhN, kt: x.kt, rows, rep: x.rep ? { gt: gT(x.rep) } : null }, { rent: x.show.r, inv: x.show.inv });
  }
  const isDark = (id) => has(id) && !!specOf(id).dk;

  /* ═════════ 설정 창 (PC: 오른쪽 서랍 · 휴대폰: 아래 반쪽 창 — 같은 화면을 씀) ═════════ */
  let ui = null;                      // { host, m(지도: pc·m·smap), grp, edit, sample, close }
  const SAMPLE = { nm: '예시단지', yy: "'93", hh: 780, rows: [{ g: 59, s: 85000, r: 40000, rs: 'o' }, { g: 74, s: 110000, r: 46000, rs: 'x' }, { g: 84, s: 128000, r: 55000, rs: 'o' }].map(rowText) };
  function mountUi(host, m, opt = {}) { css(); const f = st().fav.length; ui = { host, m, grp: opt.grp || (f && cfg(m).ds ? 'fav' : 'all'), edit: null, sample: opt.sample || null, close: opt.close || (() => {}), after: opt.after }; host.classList.add('clu'); host.onclick = click; host.oninput = input; host.onchange = input; paint(); if (opt.make) startEdit(null, opt.base); return ui; }
  const unmountUi = () => { ui = null; };
  const smp = () => (ui && ui.sample && ui.sample.rows.length ? ui.sample : SAMPLE);
  /** 지금 묶음에서 보여 줄 디자인 (새 시안은 추천이 먼저) */
  const pickList = () => { const g = ui.grp; return g === 'all' ? all() : g === 'fav' ? all().filter(d => st().fav.includes(d.id)) : g === 'new' ? D.filter(d => d.f) : all().filter(d => d.g === g); };
  const seg = (k, list, v) => `<span class="sg">${list.map(([a, t]) => `<button type="button" data-k="${k}" data-v="${a}" class="${String(v) === String(a) ? 'on' : ''}">${t}</button>`).join('')}</span>`;
  function paint() {
    if (!ui) return;
    if (ui.edit) return paintEdit();
    const m = ui.m, o = m === 'smap' ? { rent: 1, inv: 1, ds: '' } : cfg(m), top = ui.host.scrollTop, on = !!o.ds, lg = legendOf(o.ds);
    const list = pickList(), card = (d) => `<div class="cd${o.ds === d.id ? ' on' : ''}" data-d="${d.id}" role="button" tabindex="0"><div class="pv${d.no === 57 ? ' nt' : ''}">${render(d.id, smp(), o)}</div>${d.why ? `<p class="wy">${E(d.why)}</p>` : ''}<div class="ft"><button type="button" data-f="${d.id}" aria-label="즐겨찾기 ${st().fav.includes(d.id) ? '빼기' : '넣기'}">${st().fav.includes(d.id) ? '★' : '☆'}</button><span>${d.no ? d.no + ' ' : ''}${E(d.name)}</span>${d.top ? '<em class="rc">추천</em>' : ''}${d.my ? `<button type="button" data-e="${d.id}">고치기</button>` : ''}</div></div>`;
    /* 전체·새 시안은 묶음마다 제목을 달아 나눠 보여 줌 */
    const best = ui.grp === 'new' ? list.filter(d => d.top).sort((a, b) => a.top - b.top) : [], head = (t, s) => `<div class="gh"><b>${t}</b>${s ? `<small>${s}</small>` : ''}</div>`;
    const cards = ui.grp !== 'all' && ui.grp !== 'new' ? list.map(card).join('') : (best.length ? head('먼저 볼 만한 것') + best.map(card).join('') : '') + [...KINDS, ['my', '내 디자인', '']].map(([k, t, w]) => { const a = list.filter(d => d.g === k && !best.includes(d)); return a.length ? head(t, w || '') + a.map(card).join('') : ''; }).join('');
    const opts = m === 'smap' ? '' : `<div class="bx${on ? '' : ' off'}">${on ? '' : '<p class="nt">지금은 기존 라벨이에요. 아래에서 새 디자인을 고르면 이 설정이 쓰여요.</p>'}
      <div class="ln"><label>보이는 단지</label>${seg('only', [[1, '한판 호가만'], [0, '전체 단지']], o.only)}</div>
      <div class="ln"><label>넣을 값</label><button type="button" class="tg${o.rent ? ' on' : ''}" data-t="rent">전세</button><button type="button" class="tg${o.inv ? ' on' : ''}" data-t="inv">투자금</button></div>
      <div class="ln"><label>평형 줄 수</label>${seg('max', [[1, '1'], [2, '2'], [3, '3'], [5, '5'], [0, '전부']], o.max)}</div>
      <div class="ln"><label>크기</label><input type="range" min="0.8" max="1.5" step="0.05" data-r="sz" value="${o.sz}" aria-label="라벨 크기"><em>${(+o.sz).toFixed(2)}배</em></div>
      <div class="ln"><label>매매 호가</label><input type="number" inputmode="decimal" min="0" step="0.5" data-n="pmin" value="${o.pmin || ''}" placeholder="처음" aria-label="매매 호가 최저(억)">~<input type="number" inputmode="decimal" min="0" step="0.5" data-n="pmax" value="${o.pmax || ''}" placeholder="끝" aria-label="매매 호가 최고(억)">억</div>
      ${m === 'm' ? `<div class="ln"><label>전용면적</label>${PCS.map(([k, t]) => `<button type="button" class="tg${o.pcs.includes(k) ? ' on' : ''}" data-pc="${k}">${t}</button>`).join('')}</div>` : ''}
      <div class="ln"><label>가격 색 기준</label>${band().map((b, i) => `<input type="number" inputmode="decimal" min="0.5" step="0.5" data-b="${i}" value="${b}" aria-label="가격 색 기준 ${i + 1}(억)">`).join('')}억</div>
      <div class="ln cols">${lg.items.map(([k, t, h]) => `<span>${h || `<i style="background:${k}"></i>`}${t}</span>`).join('')}</div>${lg.note ? `<p class="nt">그림의 뜻: ${E(lg.note)}</p>` : ''}</div>`;
    ui.host.innerHTML = `<div class="hd"><b>🏷 ${m === 'smap' ? '내 디자인' : '라벨'}</b><small>${m === 'smap' ? '시세지도 · 홈 · 휴대폰에서 함께 써요' : `지금: ${E(nameOf(o.ds))}`}</small><span class="gw"></span>${m === 'smap' ? '' : '<button type="button" class="x" data-a="prev" title="지도를 보면서 앞 디자인으로" aria-label="앞 디자인">◀</button><button type="button" class="x" data-a="next" title="지도를 보면서 다음 디자인으로" aria-label="다음 디자인">▶</button>'}<button type="button" class="x" data-a="close" aria-label="닫기">✕</button></div>${opts}
      ${m === 'smap' ? '' : `<div class="ln" style="margin:0 0 10px"><label>겹칠 때</label>${seg('fr', [[1, '모두 펼치기'], [0, '점으로 줄이기']], cfg(m).fr)}</div>`}
      <div class="gp">${m === 'smap' ? '' : GROUPS.map(([k, t]) => `<button type="button" data-g="${k}" class="${ui.grp === k ? 'on' : ''}">${t}</button>`).join('')}</div>
      <div class="gr">${m !== 'smap' && ['all', 'fav'].includes(ui.grp) ? `<div class="cd${on ? '' : ' on'}" data-d="" role="button" tabindex="0"><div class="pv"><span class="old">기존 라벨<br>지금까지 쓰던 모양</span></div><div class="ft">기존 라벨</div></div>` : ''}
      ${cards}
      ${ui.grp === 'my' && !list.length ? '<p class="nt">아직 만든 디자인이 없어요. 아래 버튼으로 만들어 보세요.</p>' : ''}${ui.grp === 'fav' && !list.length ? '<p class="nt">☆를 누르면 여기에 모여요.</p>' : ''}</div>
      <div class="bt"><button type="button" data-a="new">＋ 내 디자인 만들기</button>${m === 'm' ? '<button type="button" data-a="same">PC와 똑같이</button>' : ''}</div>`;
    ui.host.scrollTop = top;
  }
  function startEdit(id, base) {
    const b = id && st().my[id] ? { ...st().my[id] } : { ...MY0, base: baseOk(base) ? base : baseOk(cfg(ui.m).ds) ? cfg(ui.m).ds : 'N1', name: `내 디자인 ${Object.keys(st().my).length + 1}` };
    ui.edit = { id: id || '', v: b }; paint(); ui.host.scrollTop = 0;
  }
  function paintEdit() {
    const { id, v } = ui.edit, col = (k, t) => `<label class="cl-i">${t}<input type="color" data-ed="${k}" value="${v[k] || '#185fa5'}"></label>`;
    ui.host.innerHTML = `<div class="hd"><b>${id ? '내 디자인 고치기' : '＋ 내 디자인 만들기'}</b><span class="gw"></span><button type="button" class="x" data-a="back" aria-label="목록으로">←</button></div>
      <div class="pv big" data-pv>${render('', smp(), { rent: 1, inv: 1 }, v)}</div>
      <div class="ln"><label>이름</label><input type="text" maxlength="16" data-ed="name" value="${E(v.name)}" aria-label="디자인 이름"></div>
      <div class="ln"><label>바탕 모양</label><select data-ed="base" aria-label="바탕 모양">${BASES.map(d => `<option value="${d.id}"${d.id === v.base ? ' selected' : ''}>${d.no} ${E(d.name)}</option>`).join('')}</select></div>${NX ? `<p class="nt">색과 테두리를 바꿀 수 있는 1~${BASES.length}번 모양이에요.</p>` : ''}
      <div class="ln wr">${col('bg', '바탕색')}${col('ink', '글자색')}${col('nm', '이름색')}${col('bd', '테두리색')}</div>
      <div class="ln"><label>매매가 색</label><button type="button" class="tg${v.pr ? '' : ' on'}" data-a="prauto">가격대별 색</button><button type="button" class="tg${v.pr ? ' on' : ''}" data-a="prone">한 가지 색</button>${v.pr ? `<input type="color" data-ed="pr" value="${v.pr}" aria-label="매매가 색">` : ''}</div>
      ${[['bw', '테두리 두께', 0, 4, 0.5, 'px'], ['rad', '모서리 둥글기', 0, 18, 1, 'px'], ['fs', '글자 크기', 0.8, 1.4, 0.05, '배']].map(([k, t, a, z, s, u]) => `<div class="ln"><label>${t}</label><input type="range" min="${a}" max="${z}" step="${s}" data-ed="${k}" value="${v[k]}" aria-label="${t}"><em data-em="${k}">${F(v[k])}${u}</em></div>`).join('')}
      <div class="bt"><button type="button" class="pri" data-a="savemy">저장</button>${id ? '<button type="button" data-a="delmy">지우기</button>' : ''}<button type="button" data-a="back">취소</button></div>`;
  }
  const say = (t) => { try { U.toast(t); } catch (e) { /* 무시 */ } };
  function click(e) {
    if (!ui) return;
    const b = e.target.closest('[data-f],[data-e],[data-a],[data-k],[data-t],[data-pc],[data-g],[data-d]'); if (!b) return;
    const d = b.dataset, m = ui.m, after = () => { if (ui && ui.after) ui.after(); };
    if (d.f) { const a = st().fav, i = a.indexOf(d.f); if (i >= 0) a.splice(i, 1); else a.push(d.f); save(); return paint(); }
    if (d.e) return startEdit(d.e);
    if (d.g) { ui.grp = d.g; return paint(); }
    if (d.k) { set(m, { [d.k]: +d.v }); return paint(); }
    if (d.t) { set(m, { [d.t]: cfg(m)[d.t] ? 0 : 1 }); return paint(); }
    if (d.pc) { const a = cfg(m).pcs; set(m, { pcs: a.includes(d.pc) ? a.filter(x => x !== d.pc) : [...a, d.pc] }); return paint(); }
    if (d.a === 'close') return ui.close();
    if (d.a === 'prev' || d.a === 'next') {                                          // 지금 묶음 안에서 하나씩 넘겨 보기 (화면에 보이는 순서대로)
      const ids = [...ui.host.querySelectorAll('.cd[data-d]')].map(x => x.dataset.d).filter(Boolean), i = ids.indexOf(cfg(m).ds); if (!ids.length) return;
      choose(m, ids[i < 0 ? (d.a === 'next' ? 0 : ids.length - 1) : (i + (d.a === 'next' ? 1 : ids.length - 1)) % ids.length]); paint();
      const on = ui.host.querySelector('.cd.on'); if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest' }); return;
    }
    if (d.a === 'back') { ui.edit = null; return paint(); }
    if (d.a === 'new') return startEdit(null);
    if (d.a === 'same') { st().maps.m = { ...(st().maps.pc || {}) }; save(); fire(); paint(); return say(`PC와 똑같이 맞췄어요 (${nameOf(cfg('m').ds)})`); }
    if (d.a === 'prauto') { ui.edit.v.pr = ''; return paintEdit(); }
    if (d.a === 'prone') { ui.edit.v.pr = ui.edit.v.pr || '#185fa5'; return paintEdit(); }
    if (d.a === 'savemy') {
      const v = ui.edit.v, id = ui.edit.id || 'my' + Date.now().toString(36); v.name = String(v.name || '').trim() || '내 디자인';
      st().my[id] = v; if (!st().fav.includes(id)) st().fav.push(id);
      if (m !== 'smap') st().maps[m] = { ...(st().maps[m] || {}), ds: id };
      save(); ui.edit = null; ui.grp = 'my'; fire(); after(); paint(); return say(m === 'smap' ? `'${v.name}'을 저장했어요. 디자인 목록의 [내 디자인]에서 고르세요.` : `'${v.name}'을 저장하고 지도에 적용했어요.`);
    }
    if (d.a === 'delmy') {
      const id = ui.edit.id; if (!confirm(`'${st().my[id].name}'을 지울까요? 이 디자인을 쓰던 지도는 기존 라벨로 돌아가요.`)) return;
      delete st().my[id]; st().fav = st().fav.filter(x => x !== id); Object.values(st().maps).forEach(o => { if (o && o.ds === id) o.ds = ''; });
      save(); ui.edit = null; fire(); after(); return paint();
    }
    if (d.d !== undefined && m !== 'smap') { choose(m, d.d); return paint(); }
    if (d.d && m === 'smap' && st().my[d.d]) return startEdit(d.d);
  }
  /** 디자인 바꾸기 */
  function choose(m, id) {
    const first = !('ds' in (st().maps[m] || {})), p = { ds: id };
    if (first && id && !hasOp()) { p.only = 0; say('한판정리에 넣은 단지가 없어서 전체 단지로 보여 드려요.'); }
    set(m, p);
  }
  let inT = null;
  function input(e) {
    if (!ui) return;
    const d = e.target.dataset || {}, v = e.target.value;
    if (d.ed && ui.edit) {
      const x = ui.edit.v; x[d.ed] = ['bw', 'rad', 'fs'].includes(d.ed) ? +v : v;
      const pv = ui.host.querySelector('[data-pv]'); if (pv) pv.innerHTML = render('', smp(), { rent: 1, inv: 1 }, x);
      const em = ui.host.querySelector(`[data-em="${d.ed}"]`); if (em) em.textContent = F(v) + (d.ed === 'fs' ? '배' : 'px');
      return;
    }
    if (d.r) { const em = e.target.nextElementSibling; if (em) em.textContent = (+v).toFixed(2) + '배'; clearTimeout(inT); const m = ui.m; inT = setTimeout(() => set(m, { [d.r]: +v }), 80); return; }
    if (e.type !== 'change') return;                                                 // 숫자 칸은 다 적은 뒤에 적용
    if (d.n) { set(ui.m, { [d.n]: Math.max(0, +v || 0) }); const o = cfg(ui.m); if (o.pmin && o.pmax && o.pmin > o.pmax) set(ui.m, { pmin: o.pmax, pmax: o.pmin }); return paint(); }
    if (d.b != null) { const a = band().slice(); a[+d.b] = +v || a[+d.b]; st().band = a.sort((p, q) => p - q); save(); fire(); return paint(); }
  }
  document.addEventListener('keydown', (e) => { if (ui && (e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('.clu .cd')) { e.preventDefault(); e.target.click(); } if (e.key === 'Escape' && drawer) closeDrawer(); });
  /** PC: 오른쪽 서랍 (지도를 보면서 바꿀 수 있게 화면을 가리지 않음) */
  let drawer = null;
  function openDrawer(m, opt = {}) { closeDrawer(); drawer = document.createElement('div'); drawer.className = 'cl-dw'; document.body.appendChild(drawer); mountUi(drawer, m, { ...opt, close: closeDrawer }); }
  function closeDrawer() { if (!drawer) return; drawer.remove(); drawer = null; unmountUi(); }

  /* ═════════ 모양 규칙 ═════════ */
  let cssOn = false;
  function css() {
    if (cssOn) return; cssOn = true;
    const s = document.createElement('style'); s.id = 'cxLabelsCss';
    s.textContent = (NX ? NX.CSS : '') + `
.cl{display:inline-block;font-size:11px;line-height:1.45;font-weight:500;letter-spacing:0;text-align:center;white-space:nowrap;vertical-align:top}
.cl .cl-b{border-radius:8px;overflow:hidden;text-align:center;box-sizing:border-box}
.cl .cl-h{padding:3px 8px 2px}
.cl b.cl-n{display:inline;font-size:1.18em;font-weight:700}
.cl i{font-style:normal}.cl .cl-s{color:#f5b301;margin-right:2px}
.cl small{display:inline;font-size:.86em;font-weight:500;opacity:.85}.cl small.cl-m{margin-left:3px;padding:0 3px;border-radius:4px;background:rgba(128,128,128,.28)}
.cl .cl-t{display:table;width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}
.cl .cl-t>div{display:table-row}
.cl .cl-t>div>span{display:table-cell;padding:1px 3px;text-align:right;white-space:nowrap;font-size:1em;font-weight:600}
.cl .cl-t>div>span:first-child{padding-left:8px;text-align:left}.cl .cl-t>div>span:last-child{padding-right:8px}
.cl .cl-dot{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:4px}
.cl .cl-ar{display:inline-block;min-width:1.75em;padding:0 3px;line-height:1.7;border-radius:99px;text-align:center;color:#fff}
.cl .cl-ln{padding-left:12px}.cl .cl-ln .cl-t>div>span:first-child{border-left:4px solid #0F6E56}
.cl .cl-st{display:inline-block;width:8px;height:8px;box-sizing:border-box;border-radius:50%;background:#fff;border:2px solid #0F6E56;margin:0 4px 0 -14px;vertical-align:-1px}
.cl .cl-sp{display:flex;flex-direction:column;align-items:center;gap:2px}.cl .cl-fl{border-left:3px solid #1f2937;padding-bottom:10px}
.cl .cl-tb{text-align:left}.cl .cl-tb>.cl-b:first-child{display:table}
.cl .cl-y{display:flex}.cl .cl-y>span{display:flex;align-items:center;background:#64748b;color:#fff;padding:0 6px;font-size:1.2em}.cl .cl-y .cl-h{flex:1}
.cl .cl-bg{display:flex;justify-content:space-between;align-items:center;gap:8px}.cl .cl-bg>span{background:#E6F1FB;color:#0C447C;border-radius:9px;padding:0 6px}
.lk.lk-cl{font-size:var(--lkf,13px);transition:none}.lk-cl .cl{font-size:calc(11px*var(--clz,1))}.lk-cl .lk-b{border-radius:8px;filter:drop-shadow(0 1px 3px rgba(15,23,42,.35))}
.lk-cl .cl-nm{display:none}.lk-host[data-lkz="mid"] .lk-cl:not(.on):not(.emph) .cl-fu{display:none}.lk-host[data-lkz="mid"] .lk-cl:not(.on):not(.emph) .cl-nm{display:block}
.clw{position:relative;margin-bottom:7px;filter:drop-shadow(0 1px 3px rgba(0,0,0,.4))}.clw .cl{font-size:calc(11px*var(--clz,1));display:block}
.clw::after{content:'';position:absolute;left:50%;bottom:-6px;margin-left:-5px;border:5px solid transparent;border-top-color:var(--clc);border-bottom:0}
.clw.trk .cl{outline:2px solid var(--acc);outline-offset:1px;border-radius:9px}
.mkw.mini .clw{width:12px;height:12px;box-sizing:border-box;border-radius:50%;background:var(--clc);border:2px solid var(--card);margin:0;filter:none}.mkw.mini .clw>*,.mkw.mini .clw::after{display:none}
.cl-list{border-top:1px solid var(--line);margin-top:8px;padding-top:6px;font-size:12.5px;text-align:left}.cl-list .t{color:var(--sub);font-size:12px;margin-bottom:2px}
.cl-list .r{display:flex;gap:6px;justify-content:space-between;padding:2px 0;white-space:nowrap;font-size:12px}.cl-list small{color:var(--sub);font-size:11px}
.clu{--a:var(--accent,var(--acc));--ai:var(--on-accent,var(--acc-ink));--p2:var(--panel2,var(--btn));color:var(--text);font-size:13px;line-height:1.45;text-align:left}
.clu button,.clu input,.clu select{font:inherit;color:inherit;box-sizing:border-box}
.clu .hd{display:flex;align-items:center;gap:8px;margin-bottom:8px}.clu .hd b{font-size:16px}.clu .hd small,.clu .nt{color:var(--sub);font-size:12px}.clu .nt{margin:0 0 6px}.clu .gw{flex:1}
.clu button{min-height:34px;padding:0 11px;border-radius:9px;border:1px solid var(--line2,var(--line));background:var(--p2);cursor:pointer;white-space:nowrap}
.clu button.on,.clu .pri{background:var(--a);border-color:var(--a);color:var(--ai);font-weight:700}.clu .x{min-width:38px;font-size:15px}
.clu .bx{border:1px solid var(--line);border-radius:12px;padding:8px 10px;margin-bottom:10px}.clu .bx.off .ln{opacity:.55}
.clu .ln{display:flex;align-items:center;gap:6px;margin:6px 0;flex-wrap:wrap}.clu .ln>label:first-child{width:78px;flex:none;color:var(--sub);font-size:12.5px}
.clu .sg{display:inline-flex;gap:4px;flex-wrap:wrap}.clu input[type=range]{flex:1;min-width:90px;accent-color:var(--a)}.clu em{font-style:normal;min-width:44px;text-align:right}
.clu input[type=number]{width:62px;height:34px;padding:0 6px;border-radius:8px;border:1px solid var(--line2,var(--line));background:var(--p2)}.clu input[type=text],.clu select{flex:1;min-width:0;height:38px;padding:0 10px;border-radius:8px;border:1px solid var(--line2,var(--line));background:var(--p2)}
.clu input[type=color]{width:44px;height:34px;padding:2px;border-radius:8px;border:1px solid var(--line2,var(--line));background:var(--p2)}.clu .cl-i{display:inline-flex;align-items:center;gap:6px;width:auto!important;font-size:12.5px;margin-right:8px}
.clu .cols{gap:10px;font-size:11.5px;color:var(--sub)}.clu .cols i{display:inline-block;width:9px;height:9px;border-radius:3px;margin-right:4px}
.clu .gp{display:flex;gap:6px;overflow-x:auto;padding-bottom:6px;margin-bottom:4px;scrollbar-width:none}
.cl-dw .hd{position:sticky;top:-14px;z-index:3;margin:-14px -16px 8px;padding:12px 16px 8px;background:var(--panel)}      /* 아래로 내려도 ◀ ▶ 가 보이게 */
.m-sheet-body.clu .hd{position:sticky;top:-8px;z-index:3;margin:-8px -16px 6px;padding:8px 16px;background:var(--input)}
.sm2w.pn .nmx :is(.cl-n,.clx-n,.clx-e){color:inherit!important}      /* 시세지도 [칠할 곳: 이름 칸]: 이름 글자도 칠한 색에 맞춤 */
.cl-dw .gp{flex-wrap:wrap;overflow:visible}.cl-dw .gp button{min-height:30px;padding:0 9px;font-size:12.5px}
.clu .gr{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.clu .gr .nt,.clu .gh{grid-column:1/-1}
.clu .gh{display:flex;align-items:baseline;gap:8px;margin:8px 0 0}.clu .gh:first-child{margin-top:0}.clu .gh b{font-size:14px}.clu .gh small{color:var(--sub);font-size:12px}
.clu .cd{border:1px solid var(--line);border-radius:12px;overflow:hidden;cursor:pointer;display:flex;flex-direction:column}.clu .cd.on{border-color:var(--a);box-shadow:0 0 0 1px var(--a)}
.clu .pv{flex:1;min-height:104px;padding:10px 2px;display:flex;align-items:center;justify-content:center;background:#dfe6dd;color:#222;overflow:hidden}.clu .pv.big{border-radius:12px;margin-bottom:8px;min-height:120px}.clu .pv.nt{background:#26313c}.clu .old{font-size:12px;color:#475569;text-align:center}.clu .wy{margin:0;padding:6px 8px 0;font-size:12px;line-height:1.4;color:var(--sub);word-break:keep-all}
.clu .ft{display:flex;align-items:center;gap:4px;padding:4px 6px;font-size:12px;min-height:38px}.clu .ft span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.clu .ft button{min-height:30px;padding:0 7px;border:0;background:none;color:var(--gold,#d99a00);font-size:14px}.clu .ft [data-e]{font-size:12px;color:var(--a)}.clu .ft .rc{min-width:0;padding:0 6px;border-radius:99px;background:var(--a);color:var(--ai);font-size:11px;font-weight:700;line-height:18px;text-align:center}
.clu .bt{display:flex;gap:8px;margin-top:10px;flex-wrap:wrap}
.cl-dw{position:fixed;top:0;right:0;bottom:0;width:min(420px,100vw);z-index:100000;overflow-y:auto;padding:14px 16px 24px;background:var(--panel);border-left:1px solid var(--line);box-shadow:-10px 0 30px rgba(0,0,0,.35);box-sizing:border-box}
.m-sheet.cl-live{background:transparent}.m-sheet.cl-live .m-sheet-box{max-height:54vh;max-height:54dvh;box-shadow:0 -8px 30px rgba(0,0,0,.5)}
html[data-font="l"] .clw .cl{font-size:calc(12.3px*var(--clz,1))}`;
    document.head.appendChild(s);
  }
  css();

  return { D, GROUPS, PCS, CK, cfg, set, active, has, all, myList, nameOf, band, reload, onChange, fresh, hasOp, quotes, filter, filtering, pack, render, short, nameOnly, tone, legendOf, listHtml, fromSmap, isDark, pcOf, mountUi, unmountUi, openDrawer, closeDrawer };
})();
