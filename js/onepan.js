/* ─────────────────────────────────────────────────────────
   onepan.js — [한판정리] 탭 : 수도권 단지를 한 장의 판에 "가격대별로" 늘어놓는 탭
   · 가로 = 지역 (서울 급지순 → 경기 급지순, 급지 이름은 표시하지 않음 · 순서는 설정에서 바꿈)
   · 세로 = 억대 칸 (네이버 매매 호가 기준 · 기본 1억 단위 · 폭 또는 경계를 직접 정함)
   · 카드 = 단지명·연식·세대수 / 평형·매매 호가·전세 호가 — 호가가 없으면 판 아래 "호가 없음" 칸
   · 다른 탭과 완전히 독립: 이 탭은 자기 저장 공간만 쓰고, 시세트래킹 등 다른 탭 기록은 읽기만 합니다.
   저장 위치: apt.onepan.v1 (단지 — { 네이버번호: 단지 }) · apt.onepanOpts.v1 (지역 순서·억대 칸·필터·올린 기록)
     둘 다 자동 동기화·백업·안전 보관(복구 지점)에 들어갑니다.
   단계: 0단계(뼈대·빈 판) → 1단계(단지 넣기·평형 넣고 빼기) → 2단계(엑셀로 호가 넣기) → 3단계(지역 전체) → 4단계(시세트래킹 보기) → 5단계(설정·휴대폰)
   ───────────────────────────────────────────────────────── */
const OnePan = (() => {
  const root = document.getElementById('tab-onepan');
  if (!root) return {};
  const KEY = 'apt.onepan.v1', OKEY = 'apt.onepanOpts.v1';
  const esc = (s) => U.esc(s);

  /* ── 기본 가로 순서 (지역코드) — 서울 급지순 → 경기 급지순 ── */
  const SEOUL = ['11680', '11650', '11170', '11710',                 // 강남 서초 용산 송파
    '11200', '11440', '11215', '11470',                              // 성동 마포 광진 양천
    '11740', '11590', '11560', '11110', '11140',                     // 강동 동작 영등포 종로 중구
    '11410', '11230', '11500', '11290', '11380', '11620', '11350',   // 서대문 동대문 강서 성북 은평 관악 노원
    '11530', '11545', '11260', '11305', '11320'];                    // 구로 금천 중랑 강북 도봉
  const GG = ['41290', '41135', '41465', '41173', '41131', '41463', '41133',   // 과천 분당 수지 동안 수정 기흥 중원
    '41310', '41410', '41192', '41194', '41196', '41461'];                     // 구리 군포 원미 소사 오정 처인
  const DEF_ORDER = [...SEOUL, ...GG];
  const DEF_OPTS = { v: 1, order: DEF_ORDER, band: { w: 1, lo: 3, hi: 30, cuts: null }, rent: true, ls: true, empty: false, rf: null, trk: false, trkF: '', cmp: false, cmpOnly: false, f: { hh: 300, hhNa: true, yr: 0, ps: [], gmin: 0, gmax: 0 }, log: [],
    vm: 0, cm: 'auto', axis: 'sale', ib: { w: 1, lo: 1, hi: 10, cuts: null }, sort: 'sd', invMax: 0, invNa: false, rfb: 'm3', keep: 24,
    fav: [], notes: {}, tagList: ['관심', '학군', '역세권', '임장완료', '보류'], show: { star: true, tag: true, memo: true, surge: false, real: false, rateBar: false },
    f2: { star: false, tag: '', surge: false }, colFold: [], colHide: [], remindOff: '',
    gv: { show: true, open: true, m: 's', rg: 12 }, rc: { show: true, open: true, k: 'sn', rg: 6, codes: null, fair: true } };

  let items = {};                 // { 네이버번호: 단지 }
  let opts = { ...DEF_OPTS };
  let regMap = new Map();         // 지역코드 → [코드, 시도, 시군구]
  let inited = false;

  function load() {
    const v = Store.get(KEY, null); items = v && typeof v === 'object' && !Array.isArray(v) ? v : {};
    const o = Store.get(OKEY, null) || {};
    opts = { ...DEF_OPTS, ...o, band: { ...DEF_OPTS.band, ...(o.band || {}) }, ib: { ...DEF_OPTS.ib, ...(o.ib || {}) }, gv: { ...DEF_OPTS.gv, ...(o.gv || {}) }, show: { ...DEF_OPTS.show, ...(o.show || {}) }, f2: { ...DEF_OPTS.f2, ...(o.f2 || {}) }, rc: { ...DEF_OPTS.rc, ...(o.rc || {}) }, f: { ...DEF_OPTS.f, ...(o.f || {}) } };
    if (!Array.isArray(opts.order) || !opts.order.length) opts.order = DEF_ORDER.slice();
    if (!Array.isArray(opts.fav)) opts.fav = [];
    ['colFold', 'colHide', 'tagList'].forEach(k => { if (!Array.isArray(opts[k])) opts[k] = DEF_OPTS[k].slice(); });
    if (!opts.notes || typeof opts.notes !== 'object') opts.notes = {};
    let moved = 0;
    for (const it of Object.values(items)) if (it && migrate(it)) moved++;      // 예전 "최신·지난 호가" → 달별 기록으로 (한 번만)
    if (moved) save();
  }

  /* ═════════ 달별 호가 기록: it.h = { 평형: { YYYYMM: { s, sn, r, rn, sk, ls, lsd, at } } } ═════════
     it.q[평형] 은 가장 최근 달 기록의 복사본 (수집용 엑셀 등 예전 기능이 그대로 쓰도록) */
  const ymOfAt = (at) => { const m = String(at || '').match(/(\d{4})\D{1,3}(\d{1,2})/); return m && +m[2] >= 1 && +m[2] <= 12 ? +m[1] * 100 + +m[2] : 0; };
  const ymAdd = (ym, k) => { let y = Math.floor(ym / 100), mo = (ym % 100) + k; while (mo < 1) { mo += 12; y--; } while (mo > 12) { mo -= 12; y++; } return y * 100 + mo; };
  const ymShort = (ym) => `${String(Math.floor(ym / 100)).slice(2)}.${ym % 100}`;
  const hist = (it, g) => (it.h && it.h[g]) || {};
  const ymsOf = (map) => Object.keys(map || {}).map(Number).filter(y => y && map[y]).sort((a, b) => b - a);   // 최근 달부터
  const recOf = (q) => { const r = {}; ['s', 'sn', 'r', 'rn', 'sk', 'ls', 'lsd', 'at'].forEach(k => { if (q[k] !== undefined && q[k] !== null && q[k] !== '') r[k] = q[k]; }); if (!('s' in r)) r.s = null; return r; };
  function migrate(it) {
    if (it.h && it.hv === 1) return false;
    it.h = it.h || {};
    for (const [g, q] of Object.entries(it.q || {})) {
      if (!q || (it.h[g] && Object.keys(it.h[g]).length)) continue;
      const ym = ymOfAt(q.at); if (!ym) continue;
      const H = it.h[g] = {}; H[ym] = recOf(q);
      const p = q.prev, pym = p && ymOfAt(p.at);
      if (p && pym && pym !== ym && (p.s != null || p.r != null)) H[pym] = recOf({ s: p.s ?? null, r: p.r ?? null, at: p.at });
    }
    it.hv = 1; return true;
  }
  /** it.q[평형] = 가장 최근 달 기록 */
  function syncQ(it, g) {
    const H = hist(it, g), y = ymsOf(H)[0];
    it.q = it.q || {};
    if (y) it.q[g] = { ...H[y] }; else if (it.h && it.h[g]) delete it.q[g];
  }
  /** 기준 달: 0 = 카드마다 가장 최근 기록 */
  function pickView(map) { const ys = ymsOf(map); if (!ys.length) return 0; if (!opts.vm) return ys[0]; return map[opts.vm] ? opts.vm : 0; }
  /** 비교 달: auto = 바로 전 기록 · mN = N개월 전(없으면 그 전 기록) · YYYYMM = 그 달 */
  function pickCmp(map, base) {
    const ys = ymsOf(map), cm = String(opts.cm || 'auto');
    if (!base) return 0;
    if (cm === 'auto') return ys.find(y => y < base) || 0;
    if (/^m\d+$/.test(cm)) { const t = ymAdd(base, -+cm.slice(1)); return ys.find(y => y <= t) || 0; }
    const y = +cm; return y && y < base && map[y] ? y : 0;
  }
  /** 전세 호가가 없을 때 최근 3개월 안 전세로 대신 */
  function rentAlt(map, base) {
    if (opts.rfb === 'none' || !base) return null;
    const lo = ymAdd(base, -3), y = ymsOf(map).find(x => x < base && x >= lo && map[x].r != null);
    return y ? { r: map[y].r, ym: y } : null;
  }
  /** 한 달 기록(map) → 카드에 쓸 q (+ 비교용 prev · 대신 쓴 전세) */
  function viewQ(map) {
    const vy = pickView(map); if (!vy) return { q: {}, vy: 0 };
    const q = { ...map[vy], ym: vy }, base = vy, py = pickCmp(map, base);
    if (py) q.prev = { s: map[py].s ?? null, r: map[py].r ?? null, sn: map[py].sn ?? null, rn: map[py].rn ?? null, at: ymLabel(py), ym: py };
    if (q.r == null && q.s != null) { const a = rentAlt(map, base); if (a) { q.rAlt = a.r; q.rAltYm = a.ym; } }
    return { q, vy };
  }
  /** 카드 값 채우기: 전세(대신 포함) · 투자금 · 전세가율 · 세로 칸 값(v) */
  function enrich(c) {
    const q = c.q || {}, r = q.r ?? q.rAlt ?? null;
    c.rr = r; c.rAlt = q.r == null && q.rAlt != null;
    c.inv = c.s != null && r != null ? c.s - r : null;
    c.rate = c.s && r != null ? Math.round(r / c.s * 1000) / 10 : null;
    c.v = opts.axis === 'inv' ? c.inv : c.s;
    const p = q.prev, a = q.sn, b = p && p.sn;                        // 매물 급증·급감: 비교 달보다 ±30% 이상 (둘 다 3건 이상일 때)
    c.surge = a != null && b != null && Math.max(a, b) >= 3 && b > 0 && Math.abs(a - b) / b >= 0.3 ? Math.round((a - b) / b * 100) : null;
    c.note = noteOf(c.it.n);
    return c;
  }
  /* ── 별표 · 태그 · 메모 (단지마다 · 한판정리 설정에 저장) ── */
  const noteOf = (n) => (opts.notes || {})[String(n)] || null;
  function setNote(n, patch) {
    const k = String(n), cur = { ...(opts.notes[k] || {}), ...patch };
    if (!cur.star && !(cur.tags || []).length && !cur.memo) delete opts.notes[k]; else opts.notes[k] = cur;
    saveOpts();
  }
  function passNote(c) {
    const f = opts.f2 || {}, nt = c.note || {};
    if (f.star && !nt.star) return false;
    if (f.tag && !(nt.tags || []).includes(f.tag)) return false;
    if (f.surge && c.surge == null) return false;
    return true;
  }
  /** 투자금 필터 */
  function passInv(c) {
    if (!(opts.invMax > 0)) return true;
    if (c.inv == null) return !!opts.invNa && c.s != null;
    return c.inv <= opts.invMax * 10000;
  }
  const save = () => Store.set(KEY, items);
  const saveOpts = () => Store.set(OKEY, opts);

  /* ── 억대 칸: [{ lo, hi, label }] 비싼 칸이 위 (단위: 억) ── */
  function bands() {
    const inv = opts.axis === 'inv', b = inv ? opts.ib : opts.band;
    let cuts = Array.isArray(b.cuts) && b.cuts.length >= 2 ? [...new Set(b.cuts.map(Number).filter(x => x > 0))].sort((x, y) => x - y) : null;
    if (!cuts) { const w = Math.max(0.5, +b.w || 1); cuts = []; for (let x = +b.lo || (inv ? 1 : 3); x <= (+b.hi || (inv ? 10 : 30)) + 1e-9; x = Math.round((x + w) * 100) / 100) cuts.push(x); }
    const out = [{ lo: cuts[cuts.length - 1], hi: Infinity, label: `${fmt(cuts[cuts.length - 1])}억 이상` }];
    for (let i = cuts.length - 1; i > 0; i--) {
      const lo = cuts[i - 1], hi = cuts[i];
      out.push({ lo, hi, label: hi - lo === 1 && Number.isInteger(lo) ? `${fmt(lo)}억대` : `${fmt(lo)}~${fmt(hi)}억` });
    }
    out.push({ lo: -Infinity, hi: cuts[0], label: `${fmt(cuts[0])}억 미만` });
    return out;
  }
  const fmt = (x) => (Number.isInteger(x) ? String(x) : x.toFixed(1).replace(/\.0$/, ''));

  /* ── 가로 지역: 기본 순서 + 단지가 있는데 순서에 없는 지역은 끝에 붙임 ── */
  function columns() {
    const list = opts.order.filter(c => regMap.has(c));
    Object.values(items).forEach(it => { if (it && it.code && !list.includes(it.code) && regMap.has(it.code)) list.push(it.code); });
    return list;
  }
  function colName(code) {
    const r = regMap.get(code); if (!r) return code;
    const sgg = String(r[2] || ''), m = sgg.match(/^(\S+시)\s+(\S+구)$/);
    return m ? `${m[2]}<small>${esc(m[1])}</small>` : esc(sgg);
  }

  /* ── 평형 묶음 (수집 버튼과 같은 기준: 59 = 58~60.9㎡, 74 = 72~76.9㎡, 84 = 83~85.9㎡) ── */
  const binOf = (a) => { a = +a; return a >= 58 && a < 61 ? 59 : a >= 72 && a < 77 ? 74 : a >= 83 && a < 86 ? 84 : Math.floor(a); };
  const eok = (man) => (man == null ? '' : (man / 10000).toFixed(man >= 100000 ? 1 : 2).replace(/\.0+$|(\.\d*?)0+$/, '$1') + '억');
  const KIND = { A04: '재건축', B01: '분양권' };
  const nvLink = (n) => `https://fin.land.naver.com/complexes/${n}`;

  /** 네이버 단지 정보 → 평형 목록 { g: { exc, sup, hh, types } } (g = 전용㎡ 내림) */
  function pyeongsOf(it) {
    const out = {};
    (it && it.p || []).forEach(p => {
      const g = Math.floor(+p[1]); if (!(g > 0)) return;
      const o = out[g] || (out[g] = { exc: +p[1], sup: +p[2] || null, hh: 0, types: [] });
      o.hh += +p[4] || 0; if (p[3]) o.types.push(String(p[3]));
    });
    return out;
  }
  /** 검색에서 고른 단지 → 저장할 단지 */
  function fromFinder(x) {
    const nv = Finder.naver(x.code, x.key);
    return { n: x.nv, code: x.code, key: x.key, nm: x.nvName || x.name, dn: x.dong || (nv && nv.dn) || '', yr: x.yr || (nv && +String(nv.ua || '').slice(0, 4)) || null,
      hh: x.hh || (nv && nv.hh) || null, kind: x.kind || (nv && nv.t) || '', ps: pyeongsOf(nv), sel: [], q: {}, t: Date.now() };
  }

  /* ── 필터 (보기만 바꿈 — 넣어 둔 평형은 지우지 않음) ── */
  function passItem(it) {
    const f = opts.f;
    if (f.hh && it.hh && it.hh < f.hh) return false;
    if (f.hh && !it.hh && !f.hhNa) return false;
    if (f.yr && it.yr && it.yr < f.yr) return false;
    return true;
  }
  function passG(g) {
    const f = opts.f, ps = f.ps || [];
    if (ps.length && !ps.includes(binOf(g))) return false;
    if (f.gmin && g < f.gmin) return false;
    if (f.gmax && g > f.gmax) return false;
    return true;
  }
  /** 판에 놓을 카드들: [{ it, g, s(만원)|null }] */
  /** 시세트래킹 단지 → 카드 (읽기만 — 시세트래킹 기록은 바꾸지 않음) */
  function trkCards() {
    const out = []; let hid = 0;
    if (typeof Tracking === 'undefined') return { list: out, hid };
    const f = opts.trkF || '';
    for (const t of Tracking.all()) {
      if (f && !(t.folders || []).includes(f)) continue;
      const qs0 = t.quotes || {}, qs = {};
      Object.keys(qs0).forEach(y => { const v = qs0[y]; if (v && (v.s != null || v.r != null)) qs[y] = { s: v.s ?? null, sn: v.sn ?? null, r: v.r ?? null, rn: v.rn ?? null, sk: !!((t.qs || {})[y]) }; });
      const it = { n: 'trk:' + t.id, id: t.id, code: t.code, key: t.key, nm: t.name, dn: t.dong || '', yr: +t.buildYear || null, hh: +String(t.households || '').replace(/[^\d]/g, '') || null, kind: '', trk: true };
      const g = +t.g;
      if (!passItem(it) || !passG(g)) { hid++; continue; }
      const { q, vy } = viewQ(qs);
      if (opts.vm && !vy) { hid++; continue; }                                    // 고른 달에 기록이 없는 단지
      q.atText = vy ? `${ymLabel(vy)}${(t.qt || {})[vy] ? ` · ${(t.qt || {})[vy]} 입력` : ''}` : '';
      const c = enrich({ it, g, s: q.s ?? null, q });
      if (!passInv(c) || !passNote(c)) { hid++; continue; }
      out.push(c);
    }
    return { list: out, hid };
  }
  function cards() {
    if (opts.trk) return trkCards();
    const out = []; let hid = 0;
    for (const it of Object.values(items)) {
      if (!it || !Array.isArray(it.sel)) continue;
      for (const g of it.sel) {
        if (!passItem(it) || !passG(g)) { hid++; continue; }
        const H = hist(it, g);
        let q;
        if (Object.keys(H).length) q = viewQ(H).q;
        else q = opts.vm ? {} : { ...((it.q || {})[g] || {}) };                   // 기록이 없는 카드 (예전 형식)
        const c = enrich({ it, g, s: q.s ?? null, q });
        if (!passInv(c) || !passNote(c)) { hid++; continue; }
        out.push(c);
      }
    }
    return { list: out, hid };
  }
  const bandIdx = (bs, s) => (s == null ? -1 : bs.findIndex(b => s / 10000 >= b.lo && s / 10000 < b.hi));
  /** 카드가 놓일 줄: 칸 번호 · 'none'(호가 없음) · 'nor'(전세 호가 없음 — 투자금 기준) */
  const rowOf = (bs, c) => (c.v != null ? (bandIdx(bs, c.v) < 0 ? 'none' : bandIdx(bs, c.v)) : opts.axis === 'inv' && c.s != null ? 'nor' : 'none');

  /* ── 그리기 ── */
  function css() {
    if (document.getElementById('onepanCss')) return;
    const s = document.createElement('style'); s.id = 'onepanCss';
    s.textContent = `#tab-onepan .ophead{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:6px}
#tab-onepan .ophead h2{margin:0;font-size:18px}
#tab-onepan .opbar{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;margin:6px 0}
#tab-onepan .opbar .fhost{position:relative;flex:1 1 280px;max-width:460px}
#tab-onepan .opbar input[type=search]{width:100%}
#tab-onepan .opbar input[type=number]{width:76px}
#tab-onepan .opbar label{font-size:13px;display:inline-flex;gap:4px;align-items:center}
#tab-onepan .opnote{font-size:12.5px;color:var(--sub,#8b949e);line-height:1.6;margin:0 0 8px}
#tab-onepan .opwrap{overflow:auto;max-height:calc(100vh - 250px);border:1px solid var(--line,#30363d);border-radius:10px}
#tab-onepan table.opboard{border-collapse:separate;border-spacing:0;font-size:12px;min-width:100%}
#tab-onepan .opboard th,#tab-onepan .opboard td{border-right:1px solid var(--line,#30363d);border-bottom:1px solid var(--line,#30363d);vertical-align:top;padding:4px}
#tab-onepan .opboard thead th{position:sticky;top:0;z-index:3;background:var(--card,#161b22);font-weight:700;text-align:center;min-width:132px;white-space:nowrap;line-height:1.25}
#tab-onepan .opboard thead th small{display:block;font-weight:400;font-size:10.5px;color:var(--sub,#8b949e)}
#tab-onepan .opboard th.band{position:sticky;left:0;z-index:2;background:var(--card,#161b22);text-align:right;white-space:nowrap;min-width:70px;font-weight:700}
#tab-onepan .opboard thead th.band{z-index:4}
#tab-onepan .opboard td{height:30px}
#tab-onepan .opboard tr.none th.band,#tab-onepan .opboard tr.none td{background:rgba(139,148,158,.08)}
#tab-onepan .opcard{display:block;width:100%;text-align:left;background:var(--panel2,#1c2128);border:1px solid var(--line,#30363d);border-left:3px solid var(--accent,#58a6ff);border-radius:7px;padding:4px 6px;margin:0 0 4px;color:var(--text);font-size:12px;line-height:1.35;cursor:pointer}
#tab-onepan .opcard:hover{border-color:var(--accent,#58a6ff)}
#tab-onepan .opcard b{font-size:12.5px}
#tab-onepan .opcard .m{color:var(--sub,#8b949e);font-size:11px}
#tab-onepan .opcard .p{display:block;font-size:11.5px}
#tab-onepan .opcard .p em{font-style:normal;font-weight:800}
.opbxpre button{width:auto!important;padding:3px 10px!important;font-size:12px;margin:0!important}
#tab-onepan .opcard .p2{display:block;font-size:10.5px;color:var(--sub,#8b949e)}
#tab-onepan .opcard small.alt{font-size:9.5px;color:var(--sub,#8b949e);margin-left:1px}
#tab-onepan .opseg{display:inline-flex;align-items:center;gap:0;font-size:13px}
#tab-onepan .opseg button{border-radius:0;padding:4px 10px;margin:0}
#tab-onepan .opseg button:first-of-type{border-radius:8px 0 0 8px;margin-left:6px}#tab-onepan .opseg button:last-of-type{border-radius:0 8px 8px 0;border-left:0}
#tab-onepan .opseg button.on{background:var(--accent,#58a6ff);border-color:var(--accent,#58a6ff);color:var(--on-accent,#fff);font-weight:700}
#tab-onepan #opView{padding-top:2px;border-top:1px dashed var(--line,#30363d)}
#tab-onepan .opcard .lx{display:block;font-size:10.5px;color:#d97706;opacity:.9}
#tab-onepan .opcard.noq{border-left-color:var(--sub,#8b949e);opacity:.85}
#tab-onepan .opcard.old{opacity:.55}
#tab-onepan .dl{font-size:10.5px;font-weight:700;white-space:nowrap}#tab-onepan .dl.up{color:#e5484d}#tab-onepan .dl.dn{color:#3e8bff}#tab-onepan .dl.same{color:var(--sub,#8b949e);font-weight:400}#tab-onepan .dl.nw{color:#16a34a}
#tab-onepan.trkmode .opcard{border-left-color:#30a46c}
#tab-onepan[data-size="s"] .opcard{font-size:11px;padding:2px 5px}#tab-onepan[data-size="s"] .opcard b{font-size:11.5px}#tab-onepan[data-size="s"] .opboard thead th{min-width:104px}
#tab-onepan[data-size="l"] .opcard{font-size:13.5px;padding:6px 8px}#tab-onepan[data-size="l"] .opcard b{font-size:14px}#tab-onepan[data-size="l"] .opboard thead th{min-width:170px}
#tab-onepan .oppager{display:flex;gap:6px;align-items:center;padding:6px;position:sticky;left:0;background:var(--card,#161b22);border-bottom:1px solid var(--line,#30363d)}
#tab-onepan .oppager select{flex:1;min-width:0}
#tab-onepan .opmob{display:none}
@media (max-width:700px){#tab-onepan .opmob{display:inline-flex}#tab-onepan #opFilters,#tab-onepan #opView{display:none}#tab-onepan .opddm{position:fixed;left:8px;right:8px;top:auto}#tab-onepan.fopen #opFilters,#tab-onepan.fopen #opView{display:flex}#tab-onepan .opwrap{max-height:calc(100vh - 170px)}#tab-onepan .opboard thead th{min-width:0;width:45%}#tab-onepan .opboard th.band{min-width:54px;font-size:11px}#tab-onepan .opnote{display:none}#tab-onepan .opbar .fhost{flex-basis:100%;max-width:none}}
#opSetDlg .ordlist{max-height:44vh;overflow:auto;border:1px solid var(--line);border-radius:8px;padding:4px}
#opSetDlg .ordlist div{display:flex;gap:6px;align-items:center;padding:4px 6px;border-radius:6px;cursor:grab;font-size:13px}
#opSetDlg .ordlist div:hover{background:var(--hover)}#opSetDlg .ordlist div.drag{opacity:.4}#opSetDlg .ordlist div.over{box-shadow:inset 0 2px 0 var(--accent)}
#opSetDlg .ordlist .num{width:26px;color:var(--sub);text-align:right;font-size:11px}#opSetDlg .ordlist .grow{flex:1}
#opSetDlg .ordlist button{padding:1px 7px;font-size:12px}
#tab-onepan .opbar button:disabled,#tab-onepan .opbar input:disabled{opacity:.35;cursor:not-allowed}
#tab-onepan .optrk{background:rgba(48,164,108,.12);border:1px solid rgba(48,164,108,.4);border-radius:8px;padding:3px 8px}
#tab-onepan .opcard .tg{display:inline-block;font-size:10px;padding:0 4px;border-radius:5px;background:rgba(234,179,8,.18);color:#d97706;margin-left:3px;vertical-align:1px}
#opModal .opps{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:6px;margin:8px 0}
#opModal .opps label{display:flex;gap:6px;align-items:flex-start;border:1px solid var(--line);border-radius:8px;padding:6px 8px;font-size:13px;cursor:pointer}
#opModal .opps label small{display:block;color:var(--sub);font-size:11px}
#opModal .opps label.on{border-color:var(--accent);background:rgba(88,166,255,.08)}
#opModal table{width:100%;border-collapse:collapse;font-size:13px}#opModal td,#opModal th{padding:4px 6px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}
#opModal .up{color:#e5484d;font-weight:700}#opModal .dn{color:#3e8bff;font-weight:700}#opModal .nw{color:#16a34a;font-weight:700}
#opModal .tg{display:inline-block;font-size:10px;padding:0 4px;border-radius:5px;background:rgba(234,179,8,.18);color:#d97706}
#tab-onepan .opcard .st{color:#eab308;margin-right:2px}
#tab-onepan .opcard .tgu{display:inline-block;font-size:10px;padding:0 5px;border-radius:999px;background:rgba(88,166,255,.15);color:var(--accent,#58a6ff);margin-left:3px;vertical-align:1px}
#tab-onepan .opcard .sg{font-size:10.5px;font-weight:700}#tab-onepan .opcard .sg.up{color:#e5484d}#tab-onepan .opcard .sg.dn{color:#3e8bff}
#tab-onepan .opcard .rl{display:block;font-size:10.5px;color:var(--sub,#8b949e)}#tab-onepan .opcard .rl b.up{color:#e5484d}#tab-onepan .opcard .rl b.dn{color:#3e8bff}
#tab-onepan .opcard .mm{display:block;font-size:10.5px;color:var(--sub,#8b949e);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#tab-onepan .opdd{position:relative}
#tab-onepan .opddm{position:absolute;z-index:20;top:100%;left:0;margin-top:4px;background:var(--card,#161b22);border:1px solid var(--line,#30363d);border-radius:10px;padding:8px 10px;display:flex;flex-direction:column;gap:5px;min-width:250px;box-shadow:0 8px 24px rgba(0,0,0,.35)}
#tab-onepan .opddm[hidden]{display:none}
#tab-onepan .opddm button{padding:3px 8px;font-size:12px}
#tab-onepan .opremind{background:rgba(234,179,8,.12);border:1px solid rgba(234,179,8,.45);border-radius:10px;padding:7px 10px;margin:4px 0 6px;font-size:13px;display:flex;flex-wrap:wrap;gap:8px;align-items:center}
#tab-onepan .opremind[hidden]{display:none}
#tab-onepan .opremind button{padding:3px 9px;font-size:12px}
#tab-onepan .opboard thead th[data-code]{cursor:pointer}
#tab-onepan .opboard th.fold{min-width:34px!important;max-width:40px;writing-mode:vertical-rl;padding:6px 2px;font-size:11px}
#tab-onepan .opboard td.fold{min-width:34px;max-width:40px;text-align:center;color:var(--sub);font-size:11px;cursor:pointer}
#tab-onepan .opcapbar,#tab-onepan .opcaptitle{display:none}
#tab-onepan.capmode .opcapbar{display:block;position:sticky;top:0;z-index:30;text-align:right;margin-bottom:4px}
#tab-onepan.capmode .opcaptitle{display:inline;font-weight:700;font-size:15px}
#tab-onepan.capmode .opbar,#tab-onepan.capmode .opnote,#tab-onepan.capmode #opSum,#tab-onepan.capmode .opremind,#tab-onepan.capmode .oppanel{display:none!important}
#tab-onepan.capmode .opwrap{max-height:none}
#opModal .opnoteui{display:flex;flex-direction:column;gap:6px;margin:8px 0;padding:8px;border:1px dashed var(--line);border-radius:8px}
#opModal .opnoteui #opNStar.on{color:#eab308;font-weight:700}
#opModal .optags{display:flex;flex-wrap:wrap;gap:4px}#opModal .optags button{padding:2px 8px;font-size:12px;border-radius:999px;width:auto}
#opModal .optags button.on{background:rgba(88,166,255,.18);border-color:var(--accent);color:var(--accent);font-weight:700}
#opModal .opnoteui textarea{width:100%;font-size:13px;resize:vertical}
#tab-onepan .oppanel{margin-top:12px;border:1px solid var(--line,#30363d);border-radius:10px;padding:8px 10px;background:var(--card,#161b22)}
#tab-onepan .oppanel[hidden]{display:none}
#tab-onepan .oppanel .ph{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center}
#tab-onepan .oppanel .ph strong{font-size:14px;cursor:pointer}
#tab-onepan .oppanel .ph button{padding:3px 9px;font-size:12px}
#tab-onepan .oppanel .seg button{border-radius:0;margin:0;padding:3px 9px;font-size:12px}#tab-onepan .oppanel .seg button.on,#opModal .seg button.on{background:var(--accent,#58a6ff);color:var(--on-accent,#fff);border-color:var(--accent,#58a6ff);font-weight:700}
#tab-onepan .oppanel .seg button:first-child{border-radius:7px 0 0 7px}#tab-onepan .oppanel .seg button:last-child{border-radius:0 7px 7px 0}
#tab-onepan .gbox{position:relative;height:300px;margin-top:8px}
#tab-onepan .gchips{display:flex;flex-wrap:wrap;gap:5px;margin-top:6px}
#tab-onepan .gchips span{display:inline-flex;align-items:center;gap:4px;border:1px solid var(--line);border-radius:999px;padding:2px 4px 2px 9px;font-size:12px;cursor:pointer;user-select:none}
#tab-onepan .gchips span i{width:9px;height:9px;border-radius:50%;display:inline-block}
#tab-onepan .gchips span.off{opacity:.4}
#tab-onepan .gchips span button{padding:0 6px;font-size:11px;border:0;background:none}
#tab-onepan table.gtbl{border-collapse:collapse;font-size:12.5px;margin-top:8px;width:100%}
#tab-onepan .gtbl th,#tab-onepan .gtbl td{border-bottom:1px solid var(--line);padding:4px 8px;text-align:right;white-space:nowrap}
#tab-onepan .gtbl th{cursor:pointer;color:var(--sub)}#tab-onepan .gtbl td:first-child,#tab-onepan .gtbl th:first-child{text-align:left}
#tab-onepan .gtbl .up{color:#e5484d;font-weight:700}#tab-onepan .gtbl .dn{color:#3e8bff;font-weight:700}
#tab-onepan .gtbl a{cursor:pointer;color:var(--text);text-decoration:underline dotted}
#tab-onepan .opboard th.flash{outline:2px solid #eab308;outline-offset:-2px}
#opModal .seg button{border-radius:0;margin:0;padding:3px 9px;font-size:12px}
#opModal .gbox{position:relative;height:320px;margin-top:8px}
#opModal .oprow{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:8px}`;
    document.head.appendChild(s);
  }
  function shell() {
    root.innerHTML = `<div class="opcapbar"><button type="button" id="opCapEnd" class="primary">✕ 캡처 모드 끝내기</button></div>
      <div class="ophead"><h2>한판정리</h2><span class="opcaptitle" id="opCapT"></span><span class="hint" id="opSum"></span></div>
      <div class="opremind" id="opRemind" hidden></div>
      <div class="opbar">
        <span class="fhost"><input type="search" id="opFind" placeholder="🔎 단지 검색해서 넣기 (네이버 단지 이름, 예: 헬리오시티)" autocomplete="off"></span>
        <button type="button" id="opRegion" title="지역을 골라 그 지역 네이버 단지를 조건에 맞게 한꺼번에 넣어요 (호가는 모으지 않아요)">🗺 지역 전체 넣기</button>
        <button type="button" id="opXls" title="넣어 둔 평형을 아틀라스 수집 버튼 [내 단지 호가]에 넣을 엑셀로 받아요">⬇ ① 수집용 엑셀 받기</button>
        <button type="button" id="opUp" class="primary" title="수집 버튼이 만든 결과 엑셀(.xlsx) 또는 .json">⬆ ② 수집 결과 올리기</button>
        <button type="button" id="opBoardX" title="호가가 채워진 지금 한판을 엑셀로 받아요 (시트 두 장: 한판 · 목록). 내 컴퓨터에만 저장돼요">📥 한판 엑셀</button>
        <input type="file" id="opFile" accept=".xlsx,.json" hidden>
        <button type="button" id="opFTog" class="opmob" title="평형·세대수·연식 필터 열기/닫기">필터 ▾</button>
        <button type="button" id="opImg" title="표 전체를 그림(PNG)으로 저장해요">🖼 한판 이미지</button>
        <button type="button" id="opCap" title="버튼·필터를 숨기고 제목과 판만 남겨요 (보고서용 캡처)">📷 캡처 모드</button>
        <button type="button" id="opSet" title="지역 순서 · 억대 칸 · 카드 크기">⚙ 설정</button>
        <span class="hint" id="opUpd"></span>
      </div>
      <div class="opbar" id="opFilters">
        <span class="presets" id="opPs" title="평형 묶음: 59 = 58~60.9㎡ · 74 = 72~76.9㎡ · 84 = 83~85.9㎡">
          <button type="button" data-ps="">전체</button><button type="button" data-ps="59">59</button><button type="button" data-ps="74">74</button><button type="button" data-ps="84">84</button></span>
        <label>전용 <input type="number" id="opGmin" min="0" placeholder="㎡~"> ~ <input type="number" id="opGmax" min="0" placeholder="~㎡"></label>
        <label>세대수 <input type="number" id="opHh" min="0" step="50" placeholder="전체"> 이상</label>
        <label>연식 <input type="number" id="opYr" min="1970" max="2035" placeholder="전체"> 년 이후</label>
        <span class="opdd" id="opShowDD"><button type="button" id="opShowB" title="카드에 보일 항목을 켜고 꺼요 (기록은 그대로)">🏷 카드 표시 ▾</button>
          <span class="opddm" id="opShowM" hidden>
            <label><input type="checkbox" id="opRent"> 전세</label>
            <label title="세 낀 매물까지 포함한 최저 호가가 매매 호가보다 쌀 때 (수집 버튼 v3.4 결과부터)"><input type="checkbox" id="opLs"> 세낀 최저</label>
            <label><input type="checkbox" data-shc="1"> 지난 호가와 비교 (▲▼)</label>
            <label><input type="checkbox" data-sh="star"> ★ 별표</label>
            <label><input type="checkbox" data-sh="tag"> 태그</label>
            <label><input type="checkbox" data-sh="memo"> 📝 메모</label>
            <label title="비교 달보다 매물 수가 30% 넘게 늘거나 줄면"><input type="checkbox" data-sh="surge"> 🔺🔻 매물 급증·급감</label>
            <label title="국토부 최근 매매 실거래와 비교 (처음 켤 때 실거래 자료를 불러와요)"><input type="checkbox" data-sh="real"> 실거래 대비 호가 %</label>
            <label title="전세가율이 높을수록 카드 왼쪽 띠가 진한 초록"><input type="checkbox" data-sh="rateBar"> 전세가율 색 띠</label>
            <span class="oprow" style="margin:4px 0 0"><button type="button" data-sha="1">모두 켜기</button><button type="button" data-sha="0">모두 끄기</button><button type="button" data-sha="d">기본값</button></span>
          </span></span>
        <label><input type="checkbox" id="opStarOnly"> ★만 보기</label>
        <label>태그 <select id="opTagF"></select></label>
        <label title="비교 달보다 매물 수가 30% 넘게 늘거나 줄어든 카드만"><input type="checkbox" id="opSurgeOnly"> 매물 급증·급감만</label>
        <label><input type="checkbox" id="opEmpty"> 빈 지역도 보기</label>
        <label title="비교 달(아래 줄에서 고름)의 호가와 비교해 오름·내림을 카드에 표시해요"><input type="checkbox" id="opCmp"> 📊 지난 호가와 비교</label>
        <label id="opCmpOnlyL" hidden><input type="checkbox" id="opCmpOnly"> 바뀐 카드만</label>
        <label class="optrk" title="시세트래킹 단지와 그 최근 호가로 판을 그려요 (시세트래킹에 있는 지역만 · 읽기만 해요)"><input type="checkbox" id="opTrk"> 📈 시세트래킹 단지로 보기</label>
        <select id="opTrkF" hidden title="시세트래킹 폴더"></select>
      </div>
      <div class="opbar" id="opView">
        <label title="판을 그 달 호가 기록으로 보여 줘요. '최신'은 카드마다 가장 최근에 올린 달">🗓 기준 달 <select id="opVm"></select></label>
        <label title="📊 지난 호가와 비교를 켰을 때 ▲▼를 어느 달과 비교할지">비교 달 <select id="opCm"></select></label>
        <button type="button" id="opHist" title="달별로 올린 호가 기록 보기 · 지우기 · 엑셀로 받기">🗂 달별 기록</button>
        <span class="opseg" id="opAxis" title="세로 칸을 매매 호가 억대 또는 투자금(매매−전세) 억대로">세로 기준 <button type="button" data-ax="sale">매매 호가</button><button type="button" data-ax="inv">투자금</button></span>
        <label>칸 안 정렬 <select id="opSort">${Object.entries(SORTS).map(([k, v]) => `<option value="${k}">${v[0]}</option>`).join('')}</select></label>
        <label title="투자금(매매−전세)이 이 금액 이하인 카드만">투자금 <input type="number" id="opInv" min="0" step="0.5" placeholder="전체"> 억 이하</label>
        <label id="opInvNaL" hidden title="전세 호가가 없어 투자금을 계산하지 못한 카드도 남겨요"><input type="checkbox" id="opInvNa"> 전세 없는 카드도 보기</label>
        <span class="grow"></span>
        <button type="button" id="opGoFav" class="ghost" title="표 아래 관심 단지 그래프로 내려가요">📈 관심 그래프 ↓</button>
        <button type="button" id="opGoCnt" class="ghost" title="표 아래 지역별 매물 개수로 내려가요">📊 매물 개수 ↓</button>
      </div>
      <p class="opnote">가로는 서울 → 경기 순으로 지역, 세로는 <b>네이버 매매 호가</b>(또는 <b>투자금</b>) 억대 칸이에요. 호가는 올린 <b>달별로 기록</b>돼서 🗓 기준 달로 지난 판을 볼 수 있어요. 호가가 없는 카드는 맨 아래 <b>호가 없음</b> 줄에 모여요. 카드를 누르면 평형 넣기/빼기·네이버 페이지·빼기를 할 수 있어요.
      <br>호가 넣기: <b>① 수집용 엑셀 받기</b> → 네이버페이 부동산에서 <a href="#atlas-collector">아틀라스 수집 버튼</a> <b>[내 단지 호가]</b>에 그 엑셀 넣기 → 나온 결과 엑셀을 <b>② 수집 결과 올리기</b>. 이 탭은 다른 탭과 따로 저장되고, 다른 탭의 기록은 바꾸지 않아요.</p>
      <div class="opwrap" id="opWrap"></div>
      <section class="oppanel" id="opFavP"></section>
      <section class="oppanel" id="opCntP"></section>`;
    Finder.attach(document.getElementById('opFind'), (x) => { document.getElementById('opFind').value = ''; addFound(x); });
    const $ = (id) => document.getElementById(id);
    $('opPs').onclick = (e) => {
      const b = e.target.closest('button[data-ps]'); if (!b) return;
      const v = b.dataset.ps, cur = new Set(opts.f.ps || []);
      if (!v) cur.clear(); else if (cur.has(+v)) cur.delete(+v); else cur.add(+v);
      opts.f.ps = [...cur].sort((a, c) => a - c); saveOpts(); syncFilters(); render();
    };
    const num = (id, k) => { $(id).onchange = () => { const v = $(id).value.trim(); opts.f[k] = v === '' ? 0 : +v; saveOpts(); render(); }; };
    num('opGmin', 'gmin'); num('opGmax', 'gmax'); num('opHh', 'hh'); num('opYr', 'yr');
    $('opRent').onchange = () => { opts.rent = $('opRent').checked; saveOpts(); render(); };
    $('opLs').onchange = () => { opts.ls = $('opLs').checked; saveOpts(); render(); };
    $('opEmpty').onchange = () => { opts.empty = $('opEmpty').checked; saveOpts(); render(); };
    $('opCmp').onchange = () => { opts.cmp = $('opCmp').checked; saveOpts(); syncFilters(); render(); };
    $('opCmpOnly').onchange = () => { opts.cmpOnly = $('opCmpOnly').checked; saveOpts(); render(); };
    $('opTrk').onchange = () => { opts.trk = $('opTrk').checked; saveOpts(); syncFilters(); render(); };
    $('opTrkF').onchange = () => { opts.trkF = $('opTrkF').value; saveOpts(); render(); };
    $('opVm').onchange = () => { opts.vm = +$('opVm').value || 0; saveOpts(); syncFilters(); render(); };
    $('opCm').onchange = () => { opts.cm = $('opCm').value; opts.cmp = true; saveOpts(); syncFilters(); render(); };
    $('opHist').onclick = histDlg;
    $('opAxis').onclick = (e) => { const b = e.target.closest('button[data-ax]'); if (!b) return; opts.axis = b.dataset.ax; saveOpts(); syncFilters(); render(); };
    $('opSort').onchange = () => { opts.sort = $('opSort').value; saveOpts(); render(); };
    $('opInv').onchange = () => { const v = $('opInv').value.trim(); opts.invMax = v === '' ? 0 : Math.max(0, +v); saveOpts(); syncFilters(); render(); };
    $('opInvNa').onchange = () => { opts.invNa = $('opInvNa').checked; saveOpts(); render(); };
    // 🏷 카드 표시
    $('opShowB').onclick = (e) => { e.stopPropagation(); $('opShowM').hidden = !$('opShowM').hidden; };
    document.addEventListener('click', (e) => { const mm = document.getElementById('opShowM'); if (mm && !mm.hidden && !e.target.closest('#opShowDD')) mm.hidden = true; });
    $('opShowM').onchange = (e) => {
      const k = e.target.dataset.sh;
      if (k) { opts.show[k] = e.target.checked; if (k === 'real' && e.target.checked) Real.load(); }
      if (e.target.dataset.shc) opts.cmp = e.target.checked;
      saveOpts(); syncFilters(); render();
    };
    $('opShowM').onclick = (e) => {
      const b = e.target.closest('button[data-sha]'); if (!b) return;
      const v = b.dataset.sha, on = v === '1';
      if (v === 'd') { opts.show = { ...DEF_OPTS.show }; opts.rent = true; opts.ls = true; }
      else { Object.keys(DEF_OPTS.show).forEach(k => { opts.show[k] = on; }); opts.rent = on; opts.ls = on; opts.cmp = on; }
      if (opts.show.real) Real.load();
      saveOpts(); syncFilters(); render();
    };
    $('opStarOnly').onchange = () => { opts.f2.star = $('opStarOnly').checked; saveOpts(); render(); };
    $('opTagF').onchange = () => { opts.f2.tag = $('opTagF').value; saveOpts(); render(); };
    $('opSurgeOnly').onchange = () => { opts.f2.surge = $('opSurgeOnly').checked; if (opts.f2.surge && !opts.cmp) { opts.cmp = true; } saveOpts(); syncFilters(); render(); };
    $('opCap').onclick = () => capture(true);
    $('opCapEnd').onclick = () => capture(false);
    $('opImg').onclick = imgDlg;
    $('opRemind').onclick = (e) => {
      if (e.target.closest('[data-rx]')) exportXls();
      if (e.target.closest('[data-rclose]')) { opts.remindOff = new Date().toISOString().slice(0, 10); saveOpts(); $('opRemind').hidden = true; }
    };
    $('opGoFav').onclick = () => G.jump('gv');
    $('opGoCnt').onclick = () => G.jump('rc');
    $('opFavP').onclick = (e) => G.favClick(e);
    $('opCntP').onclick = (e) => G.cntClick(e);
    $('opXls').onclick = exportXls;
    $('opRegion').onclick = regionDlg;
    $('opSet').onclick = settingsDlg;
    $('opFTog').onclick = () => root.classList.toggle('fopen');
    window.addEventListener('resize', () => { if (!root.hidden && isMobile() !== lastMobile) render(); });
    $('opUp').onclick = () => $('opFile').click();
    $('opBoardX').onclick = boardXlsDlg;
    $('opFile').onchange = (e) => {
      const f = e.target.files[0]; e.target.value = ''; if (!f) return;
      if (opts.trk) {                                   // 시세트래킹 보기: 결과는 시세트래킹 기록으로 (미리보기·복구 지점·직접 적은 값 보호는 시세트래킹과 같음)
        if (typeof NaverQuote === 'undefined' || !NaverQuote.upload) return U.toast('시세트래킹 올리기 기능을 찾지 못했어요.');
        return NaverQuote.upload(f, () => render());
      }
      upload(f);
    };
    $('opWrap').onchange = (e) => { if (e.target.id === 'opPgSel') { mPage = +e.target.value; render(); } };
    $('opWrap').onclick = (e) => {
      const pg = e.target.closest('button[data-pg]'); if (pg) { mPage += +pg.dataset.pg; render(); return; }
      const th = e.target.closest('thead th[data-code]'); if (th) { colMenu(th.dataset.code); return; }
      const fc = e.target.closest('td.fold'); if (fc) { colMenu(fc.dataset.code); return; }
      const c = e.target.closest('.opcard'); if (!c) return; if (opts.trk) trkMenu(c.dataset.n, +c.dataset.g); else cardMenu(c.dataset.n, +c.dataset.g); };
    syncFilters();
  }
  function syncFilters() {
    const $ = (id) => document.getElementById(id), f = opts.f, ps = f.ps || [];
    $('opPs').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.ps ? ps.includes(+b.dataset.ps) : !ps.length));
    $('opGmin').value = f.gmin || ''; $('opGmax').value = f.gmax || ''; $('opHh').value = f.hh || ''; $('opYr').value = f.yr || '';
    $('opRent').checked = !!opts.rent; $('opLs').checked = opts.ls !== false; $('opEmpty').checked = !!opts.empty;
    $('opCmp').checked = !!opts.cmp; $('opCmpOnly').checked = !!opts.cmpOnly; $('opCmpOnlyL').hidden = !opts.cmp;
    const trk = !!opts.trk; $('opTrk').checked = trk;
    ['opFind', 'opRegion'].forEach(id => { $(id).disabled = trk; });
    $('opXls').disabled = false; $('opUp').disabled = false;
    $('opXls').title = trk ? '지금 보는 시세트래킹 단지를 아틀라스 수집 버튼 [내 단지 호가]에 넣을 엑셀로 받아요' : '넣어 둔 평형을 아틀라스 수집 버튼 [내 단지 호가]에 넣을 엑셀로 받아요';
    $('opUp').title = trk ? '수집 결과를 시세트래킹 기록에 올려요 (한판정리 시세트래킹 보기에도 바로 보여요)' : '수집 버튼이 만든 결과 엑셀(.xlsx) 또는 .json';
    $('opTrkF').hidden = !trk;
    if (trk && typeof Tracking !== 'undefined') {
      const fs = Tracking.folderList ? Tracking.folderList() : [];
      $('opTrkF').innerHTML = `<option value="">모든 폴더</option>${fs.map(f => `<option value="${esc(f)}">${esc(f)}</option>`).join('')}`;
      $('opTrkF').value = fs.includes(opts.trkF) ? opts.trkF : '';
    }
    root.classList.toggle('trkmode', trk);
    // 기준 달 · 비교 달 (기록이 있는 달만)
    const ms = monthsAll();
    if (opts.vm && !ms.includes(opts.vm)) opts.vm = 0;
    $('opVm').innerHTML = `<option value="0">최신 (카드마다 가장 최근)</option>${ms.map(y => `<option value="${y}">${ymLabel(y)}</option>`).join('')}`;
    $('opVm').value = String(opts.vm || 0);
    const base = opts.vm || ms[0] || 0;
    $('opCm').innerHTML = [['auto', '바로 전 기록 달'], ['m1', '1개월 전'], ['m3', '3개월 전'], ['m6', '6개월 전'], ['m12', '1년 전']].map(([v, t]) => `<option value="${v}">${t}</option>`).join('')
      + ms.filter(y => !base || y < base).map(y => `<option value="${y}">${ymLabel(y)}</option>`).join('');
    if (![...$('opCm').options].some(o => o.value === String(opts.cm))) opts.cm = 'auto';
    $('opCm').value = String(opts.cm);
    $('opAxis').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.ax === (opts.axis || 'sale')));
    $('opSort').value = SORTS[opts.sort] ? opts.sort : 'sd';
    m3sync();
    $('opInv').value = opts.invMax || ''; $('opInvNa').checked = !!opts.invNa; $('opInvNaL').hidden = !(opts.invMax > 0);
  }
  function m3sync() {
    const $ = (id) => document.getElementById(id);
    $('opShowM').querySelectorAll('input[data-sh]').forEach(x => { x.checked = !!opts.show[x.dataset.sh]; });
    $('opShowM').querySelector('input[data-shc]').checked = !!opts.cmp;
    $('opStarOnly').checked = !!opts.f2.star; $('opSurgeOnly').checked = !!opts.f2.surge;
    const tags = new Set(opts.tagList || []); Object.values(opts.notes || {}).forEach(n => (n.tags || []).forEach(t => tags.add(t)));
    $('opTagF').innerHTML = `<option value="">전체</option>${[...tags].map(t => `<option value="${esc(t)}">${esc(t)}</option>`).join('')}`;
    $('opTagF').value = tags.has(opts.f2.tag) ? opts.f2.tag : '';
  }
  /** 기록이 있는 달들 (최근부터) */
  function monthsAll() {
    const set = new Set();
    if (opts.trk && typeof Tracking !== 'undefined') Tracking.all().forEach(t => Object.keys(t.quotes || {}).forEach(y => { const v = t.quotes[y]; if (v && (v.s != null || v.r != null)) set.add(+y); }));
    else Object.values(items).forEach(it => Object.values(it.h || {}).forEach(H => Object.keys(H || {}).forEach(y => set.add(+y))));
    return [...set].filter(Boolean).sort((a, b) => b - a);
  }
  const cmpName = () => { const c = String(opts.cm || 'auto'); return c === 'auto' ? '바로 전 기록' : /^m\d+$/.test(c) ? (c === 'm12' ? '1년 전' : `${c.slice(1)}개월 전`) : ymLabel(+c); };
  /** 비교 달과 비교: { d(만원), kind: up|dn|same|new|gone|none, prev, moved } — 투자금 기준이면 투자금 변동 */
  function cmpOf(c, bs) {
    const p = c.q && c.q.prev, inv = opts.axis === 'inv';
    const pv = !p ? null : inv ? (p.s != null && p.r != null ? p.s - p.r : null) : p.s;
    const cv = inv ? c.inv : c.s;
    if (!p || pv == null) return { kind: cv != null && p ? 'new' : 'none' };
    if (cv == null) return { kind: 'gone', prev: p, pv };
    const d = cv - pv, bi = bandIdx(bs, cv), pi = bandIdx(bs, pv);
    return { d, kind: d > 0 ? 'up' : d < 0 ? 'dn' : 'same', prev: p, pv, moved: bi !== pi ? (bi < pi ? 'up' : 'dn') : '' };
  }
  /* 칸 안 정렬 */
  const SORTS = { sd: ['매매 높은 순', c => c.s, -1], sa: ['매매 낮은 순', c => c.s, 1], inv: ['투자금 적은 순', c => c.inv, 1], rate: ['전세가율 높은 순', c => c.rate, -1],
    hh: ['세대수 많은 순', c => +c.it.hh || null, -1], yr: ['신축 순', c => +c.it.yr || null, -1] };
  function sortCards(arr) {
    const [, f, dir] = SORTS[opts.sort] || SORTS.sd;
    const k = (a, b) => { const x = f(a), y = f(b); if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1; return dir * (x - y); };
    return arr.sort((a, b) => k(a, b) || (b.s || 0) - (a.s || 0) || a.it.nm.localeCompare(b.it.nm, 'ko') || a.g - b.g);
  }
  const eokD = (d) => `${d > 0 ? '+' : d < 0 ? '−' : ''}${Math.abs(d) >= 10000 ? (Math.abs(d) / 10000).toFixed(2).replace(/\.?0+$/, '') + '억' : Math.abs(d).toLocaleString() + '만'}`;
  function cardHtml(c) {
    const it = c.it, q = c.q || {}, yy = it.yr ? `’${String(it.yr).slice(2)}` : '', hh = it.hh ? `${(+it.hh).toLocaleString()}세대` : '';
    const inv = opts.axis === 'inv';
    const altTxt = c.rAlt ? `(${q.rAltYm % 100}월)` : '';
    const rentV = q.r != null ? eok(q.r) : c.rAlt ? `${eok(q.rAlt)}<small class="alt" title="이번 달 전세 호가가 없어 ${ymLabel(q.rAltYm)} 전세 호가를 썼어요">${altTxt}</small>` : '';
    const rent = opts.rent && rentV ? ` · 전세 ${rentV}` : '';
    let cmp = '';
    if (opts.cmp && c.cmp) {
      const k = c.cmp.kind, pv = c.cmp.prev, what = inv ? '투자금' : '매매';
      cmp = k === 'up' || k === 'dn' ? ` <span class="dl ${k}" title="${what} ${esc(pv.at || '')} ${eok(c.cmp.pv)} → ${eok(inv ? c.inv : c.s)}">${k === 'up' ? '▲' : '▼'}${eokD(c.cmp.d).replace(/^[+−]/, '')}${c.cmp.moved ? (c.cmp.moved === 'up' ? ' ⇡칸' : ' ⇣칸') : ''}</span>`
        : k === 'same' ? ' <span class="dl same">→ 그대로</span>' : k === 'new' ? ' <span class="dl nw">새 호가</span>' : k === 'gone' ? ` <span class="dl" title="${esc(pv.at || '')} ${what} ${eok(c.cmp.pv)}">호가 사라짐</span>` : '';
    }
    const skTag = q.sk ? '<span class="tg" title="세입자 없는 매물이 없어 세 낀 매물 최저가">세낀</span>' : '';
    let line;
    if (!inv) line = `<span class="p">${c.g}㎡ · ${c.s != null ? `매매 <em>${eok(c.s)}</em>${skTag}${rent}` : `호가 없음${rent}`}${cmp}</span>`;
    else if (c.inv != null) line = `<span class="p">${c.g}㎡ · 투자금 <em>${eok(c.inv)}${c.rAlt ? '*' : ''}</em> · 전세가율 <em>${c.rate}%${c.rAlt ? '*' : ''}</em>${cmp}</span><span class="p2">매매 ${eok(c.s)}${skTag} · 전세 ${rentV}</span>`;
    else line = `<span class="p">${c.g}㎡ · ${c.s != null ? `매매 <em>${eok(c.s)}</em>${skTag} · 전세 호가 없음` : '호가 없음'}${cmp}</span>`;
    const nt = c.note || {}, sh = opts.show || {};
    const star = sh.star && nt.star ? '<span class="st" title="별표">★</span>' : '';
    const tags = sh.tag && (nt.tags || []).length ? nt.tags.map(t => `<span class="tgu">${esc(t)}</span>`).join('') : '';
    const surge = sh.surge && c.surge != null ? ` <span class="sg ${c.surge > 0 ? 'up' : 'dn'}" title="매물 수 ${esc(q.prev && q.prev.at || '')} ${q.prev && q.prev.sn}개 → ${q.sn}개">${c.surge > 0 ? '🔺' : '🔻'}매물 ${c.surge > 0 ? '+' : ''}${c.surge}%</span>` : '';
    const rl = sh.real && c.s != null ? Real.of(it, c.g) : null;
    const real = rl ? `<span class="rl" title="국토부 최근 매매 실거래 ${String(rl.d).replace(/(\d{4})(\d{2})(\d{2})/, '$1-$2-$3')} · ${rl.floor}층">실거래 ${eok(rl.price)}(${String(rl.d).slice(2, 4)}.${+String(rl.d).slice(4, 6)}) 대비 호가 <b class="${c.s >= rl.price ? 'up' : 'dn'}">${c.s >= rl.price ? '+' : ''}${((c.s / rl.price - 1) * 100).toFixed(1)}%</b></span>` : '';
    const memo = sh.memo && nt.memo ? `<span class="mm" title="${esc(nt.memo)}">📝 ${esc(String(nt.memo).slice(0, 40))}${String(nt.memo).length > 40 ? '…' : ''}</span>` : '';
    const bar = sh.rateBar && c.rate != null ? ` style="border-left-color:rgba(48,164,108,${Math.min(1, Math.max(.15, (c.rate - 40) / 40)).toFixed(2)})"` : '';
    const old = !it.trk && !opts.vm && q.at && (Date.now() - new Date(String(q.at).replace(' ', 'T')).getTime()) > 30 * 864e5;
    return `<button type="button" class="opcard${c.s == null ? ' noq' : ''}${old ? ' old' : ''}"${bar} data-n="${esc(String(it.n))}" data-g="${c.g}" title="${esc(it.dn || '')} ${esc(it.nm)}${q.ym ? ` · ${ymLabel(q.ym)} 기록` : ''}${q.at ? ` · ${esc(String(q.at).slice(0, 16))} 수집` : ''}${q.atText ? ` · ${esc(q.atText)}` : ''}${old ? ' (30일 넘은 호가)' : ''}${c.rAlt ? ` · * 전세는 ${ymLabel(q.rAltYm)} 호가로 계산` : ''} · 눌러서 메뉴">` +
      `${star}<b>${esc(it.nm)}</b>${KIND[it.kind] ? `<span class="tg">${KIND[it.kind]}</span>` : ''} <span class="m">${[yy, hh].filter(Boolean).join(' · ')}</span>${tags}` + line.replace(/<\/span>$/, `${surge}</span>`) + real + memo +
      (opts.ls !== false && q.ls != null && (c.s == null || q.ls < c.s) ? `<span class="lx" title="세 낀 매물까지 포함한 최저 호가${q.lsd ? ' · 그 매물 입주가능일: ' + esc(q.lsd) : ''}">세낀 최저 ${eok(q.ls)}${q.lsd ? ` · ${esc(String(q.lsd).replace(/\s*이후.*$/, '').slice(0, 14))}` : ''}</span>` : '') + `</button>`;
  }
  function render() {
    const wrap = document.getElementById('opWrap'); if (!wrap) return;
    const bs = bands(), got = cards(), hid = got.hid;
    let list = got.list;
    list.forEach(c => { c.cmp = cmpOf(c, bs); });
    let cmpHid = 0;
    if (opts.cmp && opts.cmpOnly) { const keep = list.filter(c => ['up', 'dn', 'new', 'gone'].includes(c.cmp.kind)); cmpHid = list.length - keep.length; list = keep; }
    // 칸마다 카드 모으기
    const cell = new Map();          // `${code}|${band idx or 'none'}` → [card]
    const used = new Set();
    for (const c of list) {
      const k = `${c.it.code}|${rowOf(bs, c)}`;
      if (!cell.has(k)) cell.set(k, []); cell.get(k).push(c); used.add(c.it.code);
    }
    for (const arr of cell.values()) sortCards(arr);
    let all = columns();
    if (opts.trk) { const tc = new Set(typeof Tracking !== 'undefined' ? Tracking.all().map(t => t.code) : []); all = [...all, ...[...tc].filter(c => !all.includes(c) && regMap.has(c))].filter(c => tc.has(c)); }   // 시세트래킹에 있는 지역만
    let cols = opts.empty || !used.size ? all : all.filter(c => used.has(c));
    const hidCols = cols.filter(c => (opts.colHide || []).includes(c));
    cols = cols.filter(c => !(opts.colHide || []).includes(c));
    // 휴대폰: 지역 2곳씩 넘겨 보기
    lastMobile = isMobile();
    let pager = '';
    if (lastMobile && cols.length > MPER) {
      const pages = Math.ceil(cols.length / MPER); mPage = Math.min(Math.max(0, mPage), pages - 1);
      const opt = cols.map((c, i) => `<option value="${Math.floor(i / MPER)}" ${Math.floor(i / MPER) === mPage && i % MPER === 0 ? 'selected' : ''}>${esc(regName(c))}</option>`).filter((_, i) => i % MPER === 0).join('');
      pager = `<div class="oppager"><button type="button" data-pg="-1" ${mPage ? '' : 'disabled'}>◀</button><select id="opPgSel">${cols.map((c, i) => i % MPER === 0 ? `<option value="${i / MPER}" ${i / MPER === mPage ? 'selected' : ''}>${cols.slice(i, i + MPER).map(regName).map(esc).join(' · ')}</option>` : '').join('')}</select><span class="hint">${mPage + 1}/${pages}</span><button type="button" data-pg="1" ${mPage < pages - 1 ? '' : 'disabled'}>▶</button></div>`;
      void opt;
      cols = cols.slice(mPage * MPER, mPage * MPER + MPER);
    }
    const folded = new Set(opts.colFold || []);
    const td = (code, k) => { const arr = cell.get(`${code}|${k}`) || []; return folded.has(code) ? `<td class="fold" data-code="${code}" title="접힌 지역 — 눌러서 펴기">${arr.length ? arr.length + '장' : ''}</td>` : `<td>${arr.map(cardHtml).join('')}</td>`; };
    const inv = opts.axis === 'inv';
    const head = `<tr><th class="band">${inv ? '투자금' : '억대'}</th>${cols.map(c => `<th data-code="${c}" class="${folded.has(c) ? 'fold' : ''}" title="눌러서 이 지역 열 접기 · 숨기기">${folded.has(c) ? esc(regName(c).replace(/^\S+시\s+/, '')) : colName(c)}</th>`).join('')}</tr>`;
    // 카드가 없는 맨 위·맨 아래 억대 줄은 접음 (단지가 있을 때만)
    let top = 0, bot = bs.length - 1;
    const idx = list.map(c => bandIdx(bs, c.v)).filter(i => i >= 0);
    if (idx.length) { top = Math.max(0, Math.min(...idx)); bot = Math.min(bs.length - 1, Math.max(...idx)); }
    const rows = bs.map((b, i) => (i < top || i > bot ? '' : `<tr><th class="band">${esc(b.label)}</th>${cols.map(c => td(c, i)).join('')}</tr>`)).join('');
    const nor = inv && list.some(c => rowOf(bs, c) === 'nor') ? `<tr class="none"><th class="band" title="매매 호가는 있는데 전세 호가가 없어(최근 3개월에도 없음) 투자금을 계산하지 못한 카드">전세 호가 없음</th>${cols.map(c => td(c, 'nor')).join('')}</tr>` : '';
    const none = `<tr class="none"><th class="band">호가 없음</th>${cols.map(c => td(c, 'none')).join('')}</tr>`;
    root.dataset.size = opts.size || 'm';
    wrap.innerHTML = pager + `<table class="opboard"><thead>${head}</thead><tbody>${rows}${nor}${none}</tbody></table>`;
    const nCx = opts.trk ? new Set(list.map(c => c.it.id)).size : Object.keys(items).length, nCard = list.length, nQ = list.filter(c => c.s != null).length;
    const last = (opts.log || [])[0];
    document.getElementById('opUpd').textContent = opts.vm ? `🗓 ${ymLabel(opts.vm)} 기록으로 보는 중${opts.trk ? ' (시세트래킹)' : ''}` : opts.trk ? '📈 시세트래킹 단지를 보는 중 (각 단지의 가장 최근 달 호가 · 읽기만 해요)' : last ? `호가 업데이트: ${String(last.at).slice(0, 16)} (${last.n}장)` : '아직 올린 호가가 없어요';
    const cc = (k) => list.filter(c => c.cmp && c.cmp.kind === k).length;
    const nAlt = list.filter(c => c.rAlt).length;
    const cmpTxt = opts.cmp ? ` · ${cmpName()} 대비${inv ? ' 투자금' : ''} 오름 ${cc('up')} · 내림 ${cc('dn')} · 그대로 ${cc('same')}${cc('new') ? ` · 새 호가 ${cc('new')}` : ''}${cmpHid ? ` · 그대로이거나 비교할 호가가 없는 카드 ${cmpHid}장 숨김` : ''}` : '';
    G.draw();
    remind();
    document.getElementById('opCapT').textContent = `· ${opts.vm ? ymLabel(opts.vm) : (() => { const ms = monthsAll(); return ms[0] ? ymLabel(ms[0]) : ''; })()} · ${inv ? '투자금(매매−전세)' : '매매 호가'} 기준 · 카드 ${list.length}장`;
    const hc = document.getElementById('opHidCols');
    document.getElementById('opSum').innerHTML = esc(`${opts.trk ? '시세트래킹 ' : ''}단지 ${nCx}개 · 카드 ${nCard}장 (호가 있음 ${nQ}) · 지역 ${cols.length}곳`) + (hidCols.length ? ` · <a href="#" id="opHidCols" title="숨긴 지역 다시 보이기">숨긴 지역 ${hidCols.length}곳 (다시 보이기)</a>` : '') + esc(`${hid ? ` · 필터로 숨긴 카드 ${hid}장` : ''}${nAlt && (inv || opts.rent) ? ` · *지난 전세로 계산 ${nAlt}장` : ''}${cmpTxt}`);
    void hc;
    const hl = document.getElementById('opHidCols'); if (hl) hl.onclick = (e) => { e.preventDefault(); opts.colHide = []; saveOpts(); render(); };
  }

  /* ── 단지 넣기 · 평형 넣고 빼기 ── */
  async function addFound(x) {
    if (!x) return;
    if (!x.nv) { U.toast('네이버 단지 목록이 없는 지역의 단지예요. 🔗 네이버 단지 연결에서 그 지역 목록을 먼저 올려 주세요.'); return; }
    const had = items[x.nv];
    const it = had || fromFinder(x);
    if (!Object.keys(it.ps || {}).length) { U.toast('이 단지의 평형 정보를 찾지 못했어요.'); return; }
    pickPyeong(it, !had);
  }
  function modal() {
    let m = document.getElementById('opModal');
    if (!m) {
      m = document.createElement('div'); m.className = 'modal'; m.id = 'opModal'; m.hidden = true;
      m.addEventListener('click', (e) => { if (e.target === m || e.target.closest('[data-close]')) m.hidden = true; });
      document.body.appendChild(m);
    }
    return m;
  }
  /** 평형 넣기/빼기 창 — isNew 면 저장하며 단지를 새로 넣음 */
  function pickPyeong(it, isNew) {
    const m = modal(), gs = Object.keys(it.ps).map(Number).sort((a, b) => a - b), sel = new Set(it.sel || []);
    const opt = (g) => { const p = it.ps[g]; return `<label class="${sel.has(g) ? 'on' : ''}"><input type="checkbox" data-g="${g}" ${sel.has(g) ? 'checked' : ''}>
      <span><b>${g}㎡</b> <small>${p.sup ? `공급 ${Math.round(p.sup)}㎡ · ` : ''}${p.hh ? `${p.hh.toLocaleString()}세대` : ''}${p.types.length > 1 ? ` · ${p.types.length}타입` : ''}</small></span></label>`; };
    m.innerHTML = `<div class="modalbox" style="width:min(640px,100%)"><div class="bar"><strong>${esc(it.nm)} — 평형 ${isNew ? '골라서 넣기' : '넣기/빼기'}</strong><span class="grow"></span><button data-close>닫기</button></div>
      <p class="hint" style="margin:6px 0 0">${esc(regMap.get(it.code) ? regMap.get(it.code)[2] : '')} ${esc(it.dn || '')}${it.yr ? ` · ${it.yr}년` : ''}${it.hh ? ` · ${(+it.hh).toLocaleString()}세대` : ''} · 체크한 평형마다 카드가 한 장씩 생겨요.</p>
      <div class="presets" style="margin-top:8px"><button type="button" data-q="b3">59·74·84</button><button type="button" data-q="all">모두</button><button type="button" data-q="none">모두 해제</button></div>
      <div class="opps">${gs.map(opt).join('')}</div>
      <div class="oprow"><button class="primary" id="opOk">${isNew ? '이 평형으로 넣기' : '저장'}</button><button data-close>취소</button></div></div>`;
    m.hidden = false;
    const boxes = () => [...m.querySelectorAll('input[data-g]')];
    m.querySelector('.opps').onchange = (e) => { const l = e.target.closest('label'); if (l) l.classList.toggle('on', e.target.checked); };
    m.querySelector('.presets').onclick = (e) => {
      const q = e.target.dataset.q; if (!q) return;
      boxes().forEach(b => { b.checked = q === 'all' ? true : q === 'none' ? false : [59, 74, 84].includes(binOf(+b.dataset.g)); b.closest('label').classList.toggle('on', b.checked); });
    };
    document.getElementById('opOk').onclick = () => {
      const pick = boxes().filter(b => b.checked).map(b => +b.dataset.g);
      if (!pick.length) { if (isNew) return U.toast('평형을 하나 이상 골라 주세요.'); if (!confirm(`${it.nm}의 평형을 모두 빼면 단지도 판에서 빠져요. 뺄까요?`)) return; delete items[it.n]; }
      else { it.sel = pick; items[it.n] = it; }
      save(); m.hidden = true; render();
      const hidden = pick.length && (!passItem(it) || !pick.some(passG));
      U.toast(pick.length ? `${it.nm}: ${pick.map(g => g + '㎡').join(', ')} ${isNew ? '넣었어요' : '로 바꿨어요'}${hidden ? ' — 지금 필터(세대수·연식·평형) 때문에 판에는 안 보여요' : ''}` : `${it.nm}을(를) 뺐어요`);
    };
  }
  /** 카드 메뉴 안 ★ · 태그 · 메모 */
  function noteUi(n) {
    const nt = noteOf(n) || {}, tags = [...new Set([...(opts.tagList || []), ...(nt.tags || [])])];
    return `<div class="opnoteui"><button type="button" id="opNStar" class="${nt.star ? 'on' : ''}">${nt.star ? '★ 별표 빼기' : '☆ 별표 달기'}</button>
      <div class="optags">${tags.map(t => `<button type="button" data-tag="${esc(t)}" class="${(nt.tags || []).includes(t) ? 'on' : ''}">#${esc(t)}</button>`).join('')}<button type="button" data-newtag="1" title="새 태그 만들기">＋ 태그</button></div>
      <textarea id="opNMemo" rows="2" maxlength="200" placeholder="📝 메모 (예: 동 간 거리 좁음, 104동 뷰 좋음)">${esc(nt.memo || '')}</textarea></div>`;
  }
  function noteBind(m, n) {
    const re = () => { render(); const box = m.querySelector('.opnoteui'); if (box) box.outerHTML = noteUi(n); noteBind(m, n); };
    document.getElementById('opNStar').onclick = () => { setNote(n, { star: !(noteOf(n) || {}).star }); re(); };
    m.querySelector('.optags').onclick = (e) => {
      const b = e.target.closest('button[data-tag]');
      if (b) { const t = b.dataset.tag, cur = new Set((noteOf(n) || {}).tags || []); cur.has(t) ? cur.delete(t) : cur.add(t); setNote(n, { tags: [...cur] }); syncFilters(); re(); return; }
      if (e.target.closest('button[data-newtag]')) { const t = (prompt('새 태그 이름 (예: 초품아)') || '').trim().replace(/^#/, '').slice(0, 12); if (!t) return; if (!opts.tagList.includes(t)) opts.tagList.push(t); const cur = new Set((noteOf(n) || {}).tags || []); cur.add(t); setNote(n, { tags: [...cur] }); syncFilters(); re(); }
    };
    const ta = document.getElementById('opNMemo'); ta.onchange = () => { setNote(n, { memo: ta.value.trim() }); render(); };
  }
  /** 시세트래킹 보기에서 카드를 눌렀을 때 — 보기만 */
  function trkMenu(n, g) {
    const c = trkCards().list.find(x => x.it.n === n && x.g === g); if (!c) return;
    const it = c.it, q = c.q, m = modal();
    m.innerHTML = `<div class="modalbox small"><div class="bar"><strong>${esc(it.nm)} ${g}㎡</strong><span class="grow"></span><button data-close>닫기</button></div>
      <p class="hint" style="margin:0">${esc(regName(it.code))} ${esc(it.dn || '')}${it.yr ? ` · ${it.yr}년` : ''}${it.hh ? ` · ${(+it.hh).toLocaleString()}세대` : ''}<br>
      ${q.s != null || q.r != null ? `매매 ${q.s != null ? eok(q.s) : '-'}${q.r != null ? ` · 전세 ${eok(q.r)}` : ''} · ${esc(q.atText || '')}` : '시세트래킹에 적힌 호가가 없어요.'}<br>
      시세트래킹 단지는 여기서 볼 수만 있어요. 호가를 고치려면 시세트래킹 탭에서 해 주세요.</p>
      ${noteUi(n)}
      <button id="opTGr" class="primary">📈 호가 그래프</button>
      <button id="opTFav">${G.isFav(n, g) ? '➖ 관심 그래프에서 빼기' : '➕ 관심 그래프에 담기'}</button>
      <button id="opTGo">시세트래킹 탭으로 가기</button></div>`;
    m.hidden = false;
    document.getElementById('opTGr').onclick = () => G.cardDlg(n, g);
    noteBind(m, n);
    document.getElementById('opTFav').onclick = () => { m.hidden = true; G.toggleFav(n, g); };
    document.getElementById('opTGo').onclick = () => { m.hidden = true; const b = document.querySelector('#tabs button[data-tab="tracking"]'); if (b) b.click(); };
  }
  /** 카드를 눌렀을 때 */
  function cardMenu(n, g) {
    const it = items[n]; if (!it) return;
    const m = modal(), q = (it.q || {})[g] || {}, H = hist(it, g), hy = ymsOf(H).slice(0, 6);
    const hrows = hy.length ? `<table style="margin:6px 0;font-size:12.5px"><tr><th>달</th><th>매매</th><th>전세</th><th>투자금</th><th>매물(매/전)</th></tr>${hy.map(y => { const v = H[y]; return `<tr><td>${ymLabel(y)}</td><td>${v.s != null ? eok(v.s) : '-'}${v.sk ? ' <span class="tg">세낀</span>' : ''}</td><td>${v.r != null ? eok(v.r) : '-'}</td><td>${v.s != null && v.r != null ? eok(v.s - v.r) : '-'}</td><td>${v.sn ?? '-'} / ${v.rn ?? '-'}</td></tr>`; }).join('')}</table>` : '';
    m.innerHTML = `<div class="modalbox small"><div class="bar"><strong>${esc(it.nm)} ${g}㎡</strong><span class="grow"></span><button data-close>닫기</button></div>
      <p class="hint" style="margin:0">${esc(regMap.get(it.code) ? regMap.get(it.code)[2] : '')} ${esc(it.dn || '')}${it.yr ? ` · ${it.yr}년` : ''}${it.hh ? ` · ${(+it.hh).toLocaleString()}세대` : ''}<br>
      ${q.s != null ? `매매 ${eok(q.s)}${q.sn != null ? ` (${q.sn}개)` : ''}${q.r != null ? ` · 전세 ${eok(q.r)}` : ''}${q.at ? ` · ${esc(String(q.at).slice(0, 10))} 수집` : ''}` : '아직 호가가 없어요.'}</p>${hrows}
      ${noteUi(n)}
      <button id="opMGr" class="primary">📈 호가 그래프</button>
      <button id="opMFav">${G.isFav(n, g) ? '➖ 관심 그래프에서 빼기' : '➕ 관심 그래프에 담기'}</button>
      <button id="opMPs">평형 넣기/빼기</button>
      <button id="opMNv">네이버 단지 페이지 열기</button>
      <button id="opMDelG">이 평형(${g}㎡)만 빼기</button>
      <button id="opMDel">단지 통째로 빼기</button></div>`;
    m.hidden = false;
    document.getElementById('opMPs').onclick = () => pickPyeong(it, false);
    document.getElementById('opMGr').onclick = () => G.cardDlg(n, g);
    noteBind(m, n);
    document.getElementById('opMFav').onclick = () => { m.hidden = true; G.toggleFav(n, g); };
    document.getElementById('opMNv').onclick = () => { window.open(nvLink(it.n), '_blank', 'noopener'); };
    document.getElementById('opMDelG').onclick = () => {
      it.sel = (it.sel || []).filter(x => x !== g);
      if (!it.sel.length) delete items[n];
      save(); m.hidden = true; render(); U.toast(`${it.nm} ${g}㎡ 카드를 뺐어요`);
    };
    document.getElementById('opMDel').onclick = () => {
      if (!confirm(`${it.nm}을(를) 한판정리에서 뺄까요? (모은 호가도 같이 지워져요)`)) return;
      delete items[n]; save(); m.hidden = true; render(); U.toast(`${it.nm}을(를) 뺐어요`);
    };
  }

  /* ═════════ 2단계: 엑셀로 호가 넣기 ═════════ */
  const GROUP = ['매매', '매매 개수', '전월 대비', '전세', '전세 개수', '전월 대비', '매-전(투자금)', '전월 대비', '전세가율', '전월 대비'];   // 수집 버튼·시세트래킹과 같은 양식
  const ymLabel = (ym) => `${Math.floor(ym / 100)}년 ${ym % 100}월`;
  const nowYm = () => { const d = new Date(); return d.getFullYear() * 100 + d.getMonth() + 1; };
  const rowId = (it, g) => `${it.code}|${it.key || `${it.dn || ''}||${it.nm}`}#${g}`;     // 아틀라스ID 칸 (수집 버튼이 그대로 돌려줌)
  const regName = (code) => (regMap.get(code) ? regMap.get(code)[2] : code);

  /* ── 📥 한판 엑셀: 호가가 채워진 판을 그대로 (시트 ① 한판 · ② 목록) ── */
  function boardCards(all) {
    if (!all) {                                       // 지금 화면 그대로 (필터 · 바뀐 카드만 적용)
      const bs = bands(); let list = cards().list;
      list.forEach(c => { c.cmp = cmpOf(c, bs); });
      if (opts.cmp && opts.cmpOnly) list = list.filter(c => ['up', 'dn', 'new', 'gone'].includes(c.cmp.kind));
      return list;
    }
    const keep = opts;                                // 필터를 잠깐 끄고 모든 카드
    opts = { ...opts, f: { ...DEF_OPTS.f, hh: 0, hhNa: true, yr: 0, ps: [], gmin: 0, gmax: 0 }, cmpOnly: false, invMax: 0, f2: { star: false, tag: '', surge: false } };
    try { const bs = bands(), list = cards().list; list.forEach(c => { c.cmp = cmpOf(c, bs); }); return list; }
    finally { opts = keep; }
  }
  function boardXlsDlg() {
    const vis0 = boardCards(false), all0 = boardCards(true);
    if (!all0.length) return U.toast('한판에 카드가 없어요. 먼저 단지를 넣어 주세요.');
    const bx = { lo: '', hi: '', none: false, ...(opts.bx || {}) };
    const PRE = [['전체', '', ''], ['~5억', '', 5], ['5~10억', 5, 10], ['10~15억', 10, 15], ['15~20억', 15, 20], ['20~30억', 20, 30], ['30억~', 30, '']];
    const m = modal();
    m.innerHTML = `<div class="modalbox small"><div class="bar"><strong>📥 한판 엑셀 받기</strong><span class="grow"></span><button data-close>닫기</button></div>
      <p class="hint" style="margin:0">호가가 채워진 한판을 엑셀로 받아요. 시트 두 장이에요 — <b>한판</b>(화면 모양 그대로) · <b>목록</b>(카드 한 장 = 한 줄, 정렬·필터·계산용).<br>
      ${opts.trk ? '지금은 📈 시세트래킹 단지로 보는 중이라 그 화면을 받아요.<br>' : ''}호가가 들어 있으니 <b>내 컴퓨터에만</b> 두세요.</p>
      <div class="oprow" style="flex-wrap:wrap;gap:6px;align-items:center;margin-top:8px">
        <b style="font-size:13px">가격대 (매매 호가)</b>
        <input type="number" id="opBxLo" min="0" step="0.5" placeholder="최소" style="width:62px" value="${bx.lo}">억 이상 ~
        <input type="number" id="opBxHi" min="0" step="0.5" placeholder="최대" style="width:62px" value="${bx.hi}">억 미만
        <label style="font-size:12.5px"><input type="checkbox" id="opBxNone" ${bx.none ? 'checked' : ''}> 호가 없는 카드도 넣기</label></div>
      <div class="oprow chips opbxpre" style="flex-wrap:wrap;gap:4px;margin-top:4px" id="opBxPre">${PRE.map(([t, lo, hi]) => `<button type="button" class="chip" data-lo="${lo}" data-hi="${hi}">${t}</button>`).join('')}</div>
      <div class="hint" id="opBxCnt" style="margin:6px 0 2px"></div>
      <button class="primary" id="opBxVis"></button>
      <button id="opBxAll"></button>
      <div class="hint" id="opBxWhy" style="margin-top:4px"></div></div>`;
    m.hidden = false;
    const $i = (id) => document.getElementById(id);
    const read = () => {
      const lo = $i('opBxLo').value.trim(), hi = $i('opBxHi').value.trim();
      return { lo: lo === '' ? '' : +lo, hi: hi === '' ? '' : +hi, none: $i('opBxNone').checked };
    };
    const pass = (r) => (c) => {
      if (c.s == null) return r.none;
      const e = c.s / 10000;
      return (r.lo === '' || e >= r.lo) && (r.hi === '' || e < r.hi);
    };
    const tagOf = (r) => (r.lo === '' && r.hi === '' ? '' : `${r.lo === '' ? '' : r.lo}-${r.hi === '' ? '' : r.hi}억`);
    let cur = null;
    const upd = () => {
      const r = read(), f = pass(r), vis = vis0.filter(f), all = all0.filter(f), ranged = r.lo !== '' || r.hi !== '';
      cur = { r, vis, all };
      $i('opBxCnt').innerHTML = ranged || !r.none
        ? `조건: ${ranged ? `<b>${r.lo === '' ? '' : r.lo + '억 이상'}${r.lo !== '' && r.hi !== '' ? ' ~ ' : ''}${r.hi === '' ? '' : r.hi + '억 미만'}</b>` : '<b>모든 가격</b>'}${r.none ? ' · 호가 없는 카드 포함' : ' · 호가 없는 카드 빼고'}`
        : '조건: <b>모든 가격</b> · 호가 없는 카드 포함';
      if (r.lo !== '' && r.hi !== '' && r.lo >= r.hi) $i('opBxCnt').innerHTML += ' — <span style="color:#ef4444">최소가 최대보다 작아야 해요</span>';
      $i('opBxVis').textContent = `지금 화면에 보이는 카드만 (${vis.length}장)`;
      $i('opBxVis').disabled = !vis.length;
      $i('opBxAll').textContent = `필터 없이 전체 (${all0.length}장 중 ${all.length}장)`;
      const same = vis0.length === all0.length;
      $i('opBxAll').disabled = same || !all.length;
      $i('opBxWhy').textContent = same ? '아래 버튼이 꺼진 이유: 지금은 화면 필터(평형·세대수·연식·전용)로 숨긴 카드가 없어서, "보이는 카드만"과 "전체"가 같은 파일이에요. 위 버튼으로 받으면 돼요.'
        : !all.length ? '이 가격대에 맞는 카드가 없어요.' : '';
      document.querySelectorAll('#opBxPre .chip').forEach(b => b.classList.toggle('on', String(b.dataset.lo) === String(r.lo) && String(b.dataset.hi) === String(r.hi)));
    };
    ['opBxLo', 'opBxHi'].forEach(id => { $i(id).oninput = upd; });
    $i('opBxNone').onchange = upd;
    $i('opBxPre').onclick = (e) => { const b = e.target.closest('.chip'); if (!b) return; $i('opBxLo').value = b.dataset.lo; $i('opBxHi').value = b.dataset.hi; upd(); };
    const go = (list, isAll) => {
      const r = cur.r; opts.bx = r; saveOpts();
      if (r.lo !== '' && r.hi !== '' && r.lo >= r.hi) return U.toast('가격대의 최소가 최대보다 작아야 해요.');
      m.hidden = true; writeBoardXls(list, isAll, tagOf(r), r);
    };
    $i('opBxVis').onclick = () => go(cur.vis, false);
    $i('opBxAll').onclick = () => go(cur.all, true);
    upd();
  }
  async function writeBoardXls(list, isAll, ptag, pr) {
    try { await needXLSX(); } catch (e) { return U.toast(e.message); }
    const bs = bands(), cols0 = columns();
    const sgg = (c) => String((regMap.get(c) || [])[2] || c);
    const inv = opts.axis === 'inv';
    const bi = (c) => bandIdx(bs, c.v);
    const bandLab = (c) => { const r = rowOf(bs, c); return r === 'none' ? '호가 없음' : r === 'nor' ? '전세 호가 없음' : bs[r].label; };
    const used = [...new Set(list.map(c => c.it.code))];
    let cols = cols0.filter(c => used.includes(c)).concat(used.filter(c => !cols0.includes(c)));
    if (opts.empty && !isAll && !opts.trk) cols = cols0.slice();
    const ord = (c) => { const i = cols.indexOf(c); return i < 0 ? 999 : i; };
    const sorted = sortCards(list.slice()).sort((a, b) => ord(a.it.code) - ord(b.it.code));   // 지역 순 (같은 지역 안은 칸 안 정렬 순서 — 정렬은 순서를 지켜요)
    const cmpTxt = (c) => {
      const k = c.cmp && c.cmp.kind;
      if (k === 'up' || k === 'dn') return `${k === 'up' ? '▲' : '▼'}${eokD(c.cmp.d).replace(/^[+−]/, '')}${c.cmp.moved ? ' (칸 이동)' : ''}`;
      return k === 'new' ? '새 호가' : k === 'gone' ? '호가 사라짐' : k === 'same' ? '그대로' : '';
    };
    const lsOk = (c) => c.q && c.q.ls != null && (c.s == null || c.q.ls < c.s);
    const cellText = (c) => {
      const q = c.q || {};
      const rr = c.rr != null ? `${eok(c.rr)}${c.rAlt ? `(${q.rAltYm % 100}월)` : ''}` : '';
      let t = inv && c.inv != null ? `${c.it.nm} ${c.g}㎡ 투자금 ${eok(c.inv)}${c.rAlt ? '*' : ''} (매매 ${eok(c.s)} / 전세 ${rr} · ${c.rate}%)`
        : `${c.it.nm} ${c.g}㎡ ${c.s != null ? eok(c.s) : '호가 없음'}${q.sk ? ' 세낀' : ''}`;
      if (!inv && opts.rent && rr) t += ` / 전세 ${rr}`;
      if (opts.ls !== false && lsOk(c)) t += ` (세낀 최저 ${eok(q.ls)})`;
      const nt = c.note || {};
      if (opts.show.star && nt.star) t = '★ ' + t;
      if (opts.show.tag && (nt.tags || []).length) t += ' ' + nt.tags.map(x => '#' + x).join(' ');
      if (opts.cmp) { const x = cmpTxt(c); if (x && x !== '그대로') t += ` ${x}`; }
      return t;
    };
    const d = new Date(), pad = (n) => String(n).padStart(2, '0'), ymd = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const W = cols.length + 1;
    // 시트 ① 한판: 억대 칸마다 카드 수만큼 줄을 써요 (한 칸에 카드 한 장)
    const prTxt = pr && (pr.lo !== '' || pr.hi !== '') ? ` · 가격대 ${pr.lo === '' ? '' : pr.lo + '억 이상'}${pr.lo !== '' && pr.hi !== '' ? ' ~ ' : ''}${pr.hi === '' ? '' : pr.hi + '억 미만'}` : '';
    const title = `한판정리 · ${ymd}${opts.vm ? ` · ${ymLabel(opts.vm)} 기록` : ''} · ${isAll ? '전체' : '보이는 카드'} ${list.length}장${prTxt} · 세로 기준: ${inv ? '투자금(매매−전세)' : opts.trk ? '시세트래킹 매매 호가' : '네이버 매매 호가'} · 금액은 억 원${list.some(c => c.rAlt) ? ' · * = 지난 달 전세로 계산' : ''}`;
    const A = [[title, ...Array(W - 1).fill('')], [inv ? '투자금' : '억대', ...cols.map(sgg)]];
    const merges = [{ s: { r: 0, c: 0 }, e: { r: 0, c: Math.max(0, W - 1) } }];
    const idxs = list.map(bi).filter(i => i >= 0);
    const top = idxs.length ? Math.min(...idxs) : 0, bot = idxs.length ? Math.max(...idxs) : -1;
    const blocks = [];
    for (let i = top; i <= bot; i++) blocks.push({ lab: bs[i].label, pick: (c) => bi(c) === i });
    if (inv) blocks.push({ lab: '전세 호가 없음', pick: (c) => rowOf(bs, c) === 'nor', opt: 1 });
    blocks.push({ lab: '호가 없음', pick: (c) => rowOf(bs, c) === 'none', opt: 1 });
    for (const b of blocks) {
      const per = cols.map(code => sorted.filter(c => c.it.code === code && b.pick(c)));
      const n = Math.max(1, ...per.map(a => a.length));
      if (b.opt && per.every(a => !a.length)) continue;
      const r0 = A.length;
      for (let k = 0; k < n; k++) A.push([k ? '' : b.lab, ...per.map(a => (a[k] ? cellText(a[k]) : ''))]);
      if (n > 1) merges.push({ s: { r: r0, c: 0 }, e: { r: r0 + n - 1, c: 0 } });
    }
    const ws1 = XLSX.utils.aoa_to_sheet(A);
    ws1['!merges'] = merges;
    ws1['!cols'] = [{ wch: 11 }, ...cols.map((_, j) => ({ wch: Math.min(48, Math.max(12, ...A.slice(1).map(r => String(r[j + 1] || '').length * 1.6))) }))];
    // 시트 ② 목록: 카드 한 장 = 한 줄 (금액은 만원 숫자)
    const head = ['지역', '단지명', '동', '종류', '연식', '세대수', '전용㎡', '매매(만원)', '매매 개수', '전세(만원)', '전세 개수', '투자금(만원)', '전세가율(%)', '투자금 계산 방법', '세낀', '세낀 최저(만원)', '세낀 입주', inv ? '투자금 칸' : '억대 칸',
      '기록 달', inv ? '비교 달 투자금(만원)' : '비교 달 매매(만원)', '변동(만원)', '비교', '비교 달', '매물 증감(%)', '최근 실거래(만원)', '실거래일', '실거래 대비 호가(%)', '별표', '태그', '메모', '수집일', '네이버번호'];
    const B = [head, ...sorted.map(c => {
      const it = c.it, q = c.q || {}, pv = q.prev || {};
      const rl = Real.of(it, c.g), nt = c.note || {};
      const how = c.inv == null ? (c.s == null ? '' : '계산 불가 (전세 없음)') : c.rAlt ? `${ymLabel(q.rAltYm)} 전세 사용` : '이번 달';
      return [sgg(it.code), it.nm, it.dn || '', KIND[it.kind] || (it.trk ? '' : '아파트'), it.yr || '', it.hh || '', c.g,
        c.s ?? '', q.sn ?? '', c.rr ?? '', q.r != null ? (q.rn ?? '') : '', c.inv ?? '', c.rate ?? '', how, q.sk ? '세낀' : '', lsOk(c) ? q.ls : '', lsOk(c) ? (q.lsd || '') : '', bandLab(c),
        q.ym ? ymLabel(q.ym) : '', c.cmp && c.cmp.pv != null ? c.cmp.pv : '', c.cmp && c.cmp.d != null ? c.cmp.d : '', cmpTxt(c), pv.at ? String(pv.at).slice(0, 16) : '',
        c.surge ?? '', rl ? rl.price : '', rl ? String(rl.d).replace(/(\d{4})(\d{2})(\d{2})/, '$1-$2-$3') : '', rl && c.s != null ? Math.round((c.s / rl.price - 1) * 1000) / 10 : '', nt.star ? '★' : '', (nt.tags || []).join(', '), nt.memo || '', it.trk ? (q.atText || '') : (q.at ? String(q.at).slice(0, 16) : ''), it.trk ? '' : (it.n ?? '')];
    })];
    const ws2 = XLSX.utils.aoa_to_sheet(B);
    ws2['!cols'] = head.map((h, i) => ({ wch: Math.min(30, Math.max(String(h).length * 2 + 1, ...B.slice(1, 300).map(r => String(r[i] ?? '').length * 1.4)) + 1) }));
    ws2['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(1, B.length - 1), c: head.length - 1 } }) };
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws1, '한판');
    XLSX.utils.book_append_sheet(wb, ws2, '목록');
    const tag = `${opts.trk ? '시세트래킹_' : ''}${inv ? '투자금기준_' : ''}${opts.vm ? opts.vm + '기록_' : ''}${isAll ? '전체_' : ''}${ptag ? ptag + '_' : ''}`;
    XLSX.writeFile(wb, `한판정리_${tag}${ymd.replace(/-/g, '')}.xlsx`);
    U.toast(`한판 엑셀을 받았어요 (${list.length}장 · 시트 한판 · 목록)`);
  }

  /** ① 수집용 엑셀 — 전체 또는 지금 판에 보이는 카드만 */
  /** 📈 시세트래킹 단지로 보는 중: 그 단지만 수집용 엑셀 (형식은 시세트래킹 탭과 같음 → 결과는 ②로 시세트래킹 기록에) */
  function exportTrkXls() {
    if (typeof Tracking === 'undefined' || typeof NaverQuote === 'undefined' || !NaverQuote.exportList) return U.toast('시세트래킹 기능을 찾지 못했어요.');
    const byId = new Map(Tracking.all().map(t => [t.id, t]));
    const f = opts.trkF || '';
    const all = Tracking.all().filter(t => !f || (t.folders || []).includes(f));
    const vis = [...new Set(cards().list.map(c => c.it.id))].map(id => byId.get(id)).filter(Boolean);
    if (!all.length) return U.toast('시세트래킹 단지가 없어요.');
    const m = modal(), fTxt = f ? `[${esc(f)}] 폴더 ` : '', safe = (s) => String(s).replace(/[\\/:*?"<>|\s]+/g, '_');
    m.innerHTML = `<div class="modalbox small"><div class="bar"><strong>① 수집용 엑셀 받기 · 📈 시세트래킹 단지</strong><span class="grow"></span><button data-close>닫기</button></div>
      <p class="hint" style="margin:0">받은 엑셀을 네이버페이 부동산(fin.land.naver.com)에서 <b><a href="#atlas-collector">아틀라스 수집 버튼</a> → [내 단지 호가]</b>에 넣고, 나온 결과를 <b>② 수집 결과 올리기</b>로 올리면 <b>시세트래킹 기록</b>에 들어가요 (이 판에도 바로 보여요).<br>호가가 들어 있는 파일이니 <b>내 컴퓨터에만</b> 두세요.</p>
      <div class="oprow"><button class="primary" id="opXVis" ${vis.length ? '' : 'disabled'}>지금 판에 보이는 카드만 (${vis.length}개)</button>
      <button id="opXAll">${fTxt}시세트래킹 단지 전부 (${all.length}개)</button></div></div>`;
    m.hidden = false;
    const go = (list, tag) => { m.hidden = true; NaverQuote.exportList(list, tag); };
    const codesIn = [...new Set(vis.map(t => t.code))];
    const cols0 = columns(); codesIn.sort((a, b) => cols0.indexOf(a) - cols0.indexOf(b));
    if (codesIn.length > 1) {
      m.querySelector('.modalbox').insertAdjacentHTML('beforeend', `<div class="oprow"><select id="opXReg">${codesIn.map(c => `<option value="${c}">${esc(regName(c))} (${vis.filter(t => t.code === c).length}개)</option>`).join('')}</select><button id="opXRegGo">이 지역만 (보이는 카드 중)</button></div>`);
      document.getElementById('opXRegGo').onclick = () => { const c = document.getElementById('opXReg').value; go(vis.filter(t => t.code === c), '한판정리_' + safe(regName(c))); };
    }
    document.getElementById('opXVis').onclick = () => go(vis, '한판정리_보이는카드');
    document.getElementById('opXAll').onclick = () => go(all, '한판정리' + (f ? '_' + safe(f) : ''));
  }
  function exportXls() {
    if (opts.trk) return exportTrkXls();
    const all = [];
    for (const it of Object.values(items)) for (const g of (it.sel || [])) all.push({ it, g });
    if (!all.length) return U.toast('먼저 단지를 넣어 주세요.');
    const vis = cards().list;
    const m = modal();
    m.innerHTML = `<div class="modalbox small"><div class="bar"><strong>① 수집용 엑셀 받기</strong><span class="grow"></span><button data-close>닫기</button></div>
      <p class="hint" style="margin:0">받은 엑셀을 네이버페이 부동산(fin.land.naver.com)에서 <b><a href="#atlas-collector">아틀라스 수집 버튼</a> → [내 단지 호가]</b>에 넣으면 호가가 채워진 결과 엑셀이 나와요.</p>
      <button class="primary" id="opXAll">넣어 둔 평형 전부 (${all.length}장)</button>
      <button id="opXVis" ${vis.length && vis.length !== all.length ? '' : 'disabled'}>지금 판에 보이는 카드만 (${vis.length}장)</button></div>`;
    m.hidden = false;
    const go = (list, tag) => { writeXls(list, tag); m.hidden = true; };
    const codesIn = [...new Set(all.map(x => x.it.code))];
    const cols0 = columns(); codesIn.sort((a, b) => cols0.indexOf(a) - cols0.indexOf(b));
    if (codesIn.length > 1) {
      m.querySelector('.modalbox').insertAdjacentHTML('beforeend', `<div class="oprow"><select id="opXReg">${codesIn.map(c => `<option value="${c}">${esc(regName(c))} (${all.filter(x => x.it.code === c).length}장)</option>`).join('')}</select><button id="opXRegGo">이 지역만 받기</button></div>`);
      document.getElementById('opXRegGo').onclick = () => { const c = document.getElementById('opXReg').value; go(all.filter(x => x.it.code === c), regName(c)); };
    }
    document.getElementById('opXAll').onclick = () => go(all);
    document.getElementById('opXVis').onclick = () => go(vis.map(c => ({ it: c.it, g: c.g })));
  }
  /** 수집용 엑셀 파일 만들기 (list = [{ it, g }], tag = 파일 이름에 넣을 지역) */
  function writeXls(list, tag) {
    {
      const cols = columns(), ord = (c) => { const i = cols.indexOf(c); return i < 0 ? 999 : i; };
      list.sort((a, b) => ord(a.it.code) - ord(b.it.code) || a.it.nm.localeCompare(b.it.nm, 'ko') || a.g - b.g);
      const ym = nowYm();
      const fixed = ['지역', '단지명', '동', '연식', '세대수', '종류'], tail = ['아틀라스ID', '네이버번호', '전용㎡', '수집일', '세낀'];
      const top = ['한판정리 수집용 엑셀 — 아틀라스 수집 버튼 [내 단지 호가]에 넣으세요', '', '', '', '', '', ymLabel(ym), ...Array(GROUP.length - 1).fill(''), ...tail.map(() => '')];
      const head = [...fixed, ...GROUP, ...tail];
      const rows = list.map(({ it, g }) => [regName(it.code), it.nm, it.dn || '', it.yr || '', it.hh || '', KIND[it.kind] || '아파트', ...GROUP.map(() => ''), rowId(it, g), it.n, g, '', '']);
      const d = new Date(), pad = (n) => String(n).padStart(2, '0');
      const safe = (t) => String(t || '').replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/\s+/g, '').slice(0, 30);
      U.xlsx(`네이버수집용_한판정리_${tag ? safe(tag) + '_' : ''}${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}.xlsx`, [{ name: '시세트래킹', rows: [top, head, ...rows] }]);
      U.toast(`${list.length}장짜리 수집용 엑셀을 받았어요. 수집 버튼 [내 단지 호가]에 넣어 주세요.`);
    }
  }

  /** ② 결과 파일 읽기 → [{ n, g, s, sn, r, rn, sk }] */
  async function readResult(f) {
    const res = await NaverQuote.readFile(f);           // 수집 버튼 결과(.json/.xlsx) 읽기 — 시세트래킹 기록은 건드리지 않음
    const byId = new Map();
    for (const it of Object.values(items)) for (const g of Object.keys(it.ps || {})) byId.set(rowId(it, +g), { n: it.n, g: +g });
    const out = [], miss = [];
    for (const x of res.rows) {
      let hit = byId.get(String(x.id));
      if (!hit && x.n && items[x.n]) { const g = +(x.g ?? String(x.id).split('#')[1]); if (g) hit = { n: x.n, g: Math.floor(g) }; }
      if (!hit) { miss.push(x); continue; }
      out.push({ ...hit, s: x.s ?? null, sn: x.sn ?? null, r: x.r ?? null, rn: x.rn ?? null, sk: !!x.sk, ls: x.ls ?? null, lsd: x.lsd || '' });
    }
    return { ym: res.ym, at: res.at || '', rows: out, miss };
  }
  async function upload(f) {
    let res;
    try { res = await readResult(f); } catch (e) { return U.toast('읽지 못했어요: ' + (e.message || e)); }
    if (!res.rows.length) return U.toast(res.miss.length ? '이 파일의 단지가 한판정리에 없어요. 한판정리에서 받은 수집용 엑셀로 수집한 결과인지 확인해 주세요.' : '파일에 단지가 없어요.');
    const ym = ymOfAt(res.at) || (+res.ym > 190000 ? +res.ym : 0) || nowYm();
    const keepAxis = opts.axis; opts.axis = 'sale';                       // 미리보기는 매매 호가 억대 기준
    const bs = bands(); opts.axis = keepAxis;
    const lab = (s) => { if (s == null) return '호가 없음'; const i = bandIdx(bs, s); return i < 0 ? '' : bs[i].label; };
    const before = (it, g) => { const H = hist(it, g); if (H[ym]) return H[ym]; const y = ymsOf(H).find(v => v < ym); return y ? H[y] : ((it.q || {})[g] || {}); };
    const pl = res.rows.map(x => {
      const it = items[x.n], old = it ? before(it, x.g) : {};
      const kind = old.s == null && x.s != null ? 'nw' : old.s != null && x.s != null && x.s !== old.s ? (x.s > old.s ? 'up' : 'dn') : (old.s != null && x.s == null ? 'gone' : 'same');
      return { x, it, old, kind, move: lab(old.s) !== lab(x.s) };
    }).filter(p => p.it);
    const cnt = (k) => pl.filter(p => p.kind === k).length, moves = pl.filter(p => p.move).length;
    const had = pl.filter(p => hist(p.it, p.x.g)[ym]).length;
    const later = pl.filter(p => ymsOf(hist(p.it, p.x.g))[0] > ym).length;
    const fmtQ = (q) => (q.s != null ? eok(q.s) : '-');
    const body = pl.filter(p => p.kind !== 'same').slice(0, 400).map(p => `<tr><td>${esc(regName(p.it.code))} <b>${esc(p.it.nm)}</b> ${p.x.g}㎡${p.x.sk ? ' <span class="tg">세낀</span>' : ''}</td>
      <td class="${p.kind === 'gone' ? '' : p.kind}">${fmtQ(p.old)} → ${fmtQ(p.x)}</td><td>${p.move ? `${esc(lab(p.old.s))} → <b>${esc(lab(p.x.s))}</b>` : ''}</td></tr>`).join('');
    const m = modal();
    m.innerHTML = `<div class="modalbox" style="width:min(820px,100%);max-height:92vh;overflow:auto"><div class="bar"><strong>② 수집 결과 올리기 — 미리보기</strong><span class="grow"></span><button data-close>닫기</button></div>
      <p style="margin:6px 0">수집 ${esc(String(res.at).slice(0, 16))} · 카드 ${pl.length}장 — 새로 생긴 호가 <b class="nw">${cnt('nw')}</b> · 오름 <b class="up">${cnt('up')}</b> · 내림 <b class="dn">${cnt('dn')}</b> · 같음 ${cnt('same')}${cnt('gone') ? ` · 호가 사라짐 ${cnt('gone')}` : ''} · 억대 칸이 바뀌는 카드 <b>${moves}</b>장${res.miss.length ? ` · 한판정리에 없는 줄 ${res.miss.length}개(건너뜀)` : ''}</p>
      <p style="margin:0 0 6px">🗓 수집일 ${esc(String(res.at).slice(0, 10))} → <b>${ymLabel(ym)}</b> 기록으로 넣어요.${had ? ` 이 달 기록이 이미 있는 카드 ${had}장은 <b>새 것으로 바꿔요.</b>` : ''}${later ? ` (더 최근 달 기록이 있는 카드 ${later}장은 판의 '최신'이 그대로예요)` : ''}</p>
      <p class="hint" style="margin:0 0 6px">올리기 직전 상태는 <b>복구 지점</b>으로 자동 저장돼요. 다른 탭(시세트래킹·전수조사)의 기록은 바뀌지 않아요.</p>
      <div style="max-height:50vh;overflow:auto"><table><tr><th>단지 · 평형</th><th>매매 호가</th><th>억대 칸</th></tr>${body || '<tr><td colspan="3">바뀌는 호가가 없어요. (수집일만 새로 적어요)</td></tr>'}</table></div>
      <div class="oprow"><button class="primary" id="opApply">한판에 올리기</button><button data-close>취소</button></div></div>`;
    m.hidden = false;
    document.getElementById('opApply').onclick = async () => {
      document.getElementById('opApply').disabled = true;
      if (typeof Safety !== 'undefined' && Safety.point) {
        const ok = await Safety.point('한판정리 호가 올리기 직전', `${f.name} · ${pl.length}장`);
        if (!ok && !confirm('복구 지점을 저장하지 못했어요. 그래도 올릴까요?')) { document.getElementById('opApply').disabled = false; return; }
      }
      const cut = ymAdd(nowYm(), -Math.max(3, +opts.keep || 24));          // 보관 기간보다 오래된 달은 정리
      for (const p of pl) {
        const it = p.it, g = p.x.g;
        migrate(it); it.h = it.h || {};
        const H = it.h[g] = it.h[g] || {};
        H[ym] = recOf({ s: p.x.s, sn: p.x.sn, r: p.x.r, rn: p.x.rn, sk: p.x.sk || undefined, ls: p.x.ls ?? undefined, lsd: p.x.ls != null && p.x.lsd ? p.x.lsd : undefined, at: res.at });
        Object.keys(H).forEach(y => { if (+y < cut) delete H[y]; });
        syncQ(it, g);
      }
      opts.log = [{ at: res.at, ym, file: f.name, n: pl.length }, ...(opts.log || [])].slice(0, 30);
      save(); saveOpts(); m.hidden = true; render();
      syncFilters(); U.toast(`${ymLabel(ym)} 호가를 올렸어요: ${pl.length}장 (억대 칸 바뀐 카드 ${moves}장) — 되돌리려면 가이드·설정 → 안전 보관 → 복구 지점`);
    };
  }

  /* ── 🗂 달별 기록 창: 달마다 카드 수 · 수집일 · 지우기 · 엑셀 ── */
  function histDlg() {
    if (opts.trk) return U.toast('시세트래킹 단지로 보는 중에는 시세트래킹 탭의 기록을 써요. 한판정리 달별 기록은 시세트래킹 보기를 끄고 열어 주세요.');
    const stat = new Map();
    for (const it of Object.values(items)) for (const g of it.sel || []) for (const [y, v] of Object.entries(hist(it, g))) {
      const o = stat.get(+y) || { n: 0, q: 0, at: '' }; o.n++; if (v.s != null) o.q++; if (String(v.at || '') > o.at) o.at = String(v.at || ''); stat.set(+y, o);
    }
    const ys = [...stat.keys()].sort((a, b) => b - a);
    const m = modal();
    m.innerHTML = `<div class="modalbox" style="width:min(640px,100%);max-height:92vh;overflow:auto"><div class="bar"><strong>🗂 달별 호가 기록</strong><span class="grow"></span><button data-close>닫기</button></div>
      <p class="hint" style="margin:6px 0">② 수집 결과를 올리면 <b>수집일이 속한 달</b>에 기록돼요. 같은 달에 다시 올리면 새 것으로 바뀌어요. 위쪽 🗓 기준 달로 그 달 판을 볼 수 있어요.</p>
      ${ys.length ? `<table><tr><th>달</th><th>카드</th><th>호가 있음</th><th>마지막 수집</th><th></th></tr>${ys.map(y => { const o = stat.get(y); return `<tr><td><b>${ymLabel(y)}</b></td><td>${o.n}</td><td>${o.q}</td><td>${esc(o.at.slice(5, 16))}</td><td><button type="button" data-view="${y}">이 달 보기</button> <button type="button" data-del="${y}">지우기</button></td></tr>`; }).join('')}</table>` : '<p>아직 기록이 없어요. ② 수집 결과 올리기로 호가를 넣으면 달별로 쌓여요.</p>'}
      <div class="oprow"><label>보관 기간 <select id="opKeep">${[12, 24, 36, 60].map(k => `<option value="${k}" ${(+opts.keep || 24) === k ? 'selected' : ''}>${k}개월</option>`).join('')}</select></label><span class="hint">이보다 오래된 달은 다음에 올릴 때 정리돼요</span></div>
      <div class="oprow"><button id="opHistX" ${ys.length ? '' : 'disabled'}>📥 달별 기록 엑셀로 받기</button><button data-close>닫기</button></div></div>`;
    m.hidden = false;
    document.getElementById('opKeep').onchange = (e) => { opts.keep = +e.target.value; saveOpts(); };
    document.getElementById('opHistX').onclick = () => histXls(ys);
    m.querySelector('table') && (m.querySelector('table').onclick = async (e) => {
      const v = e.target.closest('button[data-view]'), d = e.target.closest('button[data-del]');
      if (v) { opts.vm = +v.dataset.view; saveOpts(); m.hidden = true; syncFilters(); render(); return; }
      if (!d) return;
      const y = +d.dataset.del;
      if (!confirm(`${ymLabel(y)} 기록을 모든 카드에서 지울까요? (지우기 전 상태는 복구 지점으로 저장돼요)`)) return;
      if (typeof Safety !== 'undefined' && Safety.point) await Safety.point(`한판정리 ${ymLabel(y)} 기록 지우기 직전`, '');
      for (const it of Object.values(items)) for (const g of Object.keys(it.h || {})) if (it.h[g][y]) { delete it.h[g][y]; syncQ(it, g); }
      if (opts.vm === y) opts.vm = 0;
      save(); saveOpts(); syncFilters(); render(); histDlg(); U.toast(`${ymLabel(y)} 기록을 지웠어요`);
    });
  }
  async function histXls(ys) {
    try { await needXLSX(); } catch (e) { return U.toast(e.message); }
    const asc = ys.slice().sort((a, b) => a - b), cols = columns(), ord = (c) => { const i = cols.indexOf(c); return i < 0 ? 999 : i; };
    const cardsAll = [];
    for (const it of Object.values(items)) for (const g of it.sel || []) cardsAll.push({ it, g, H: hist(it, g) });
    cardsAll.sort((a, b) => ord(a.it.code) - ord(b.it.code) || a.it.nm.localeCompare(b.it.nm, 'ko') || a.g - b.g);
    const base = (c) => [regName(c.it.code), c.it.nm, c.it.dn || '', c.g];
    const wide = (k) => [['지역', '단지명', '동', '전용㎡', ...asc.map(ymLabel)], ...cardsAll.map(c => [...base(c), ...asc.map(y => (c.H[y] && c.H[y][k] != null ? c.H[y][k] : ''))])];
    const invW = [['지역', '단지명', '동', '전용㎡', ...asc.map(ymLabel)], ...cardsAll.map(c => [...base(c), ...asc.map(y => { const v = c.H[y]; return v && v.s != null && v.r != null ? v.s - v.r : ''; })])];
    const long = [['지역', '단지명', '동', '전용㎡', '달', '매매(만원)', '매매 개수', '전세(만원)', '전세 개수', '투자금(만원)', '전세가율(%)', '세낀', '세낀 최저(만원)', '수집일', '네이버번호']];
    for (const c of cardsAll) for (const y of asc) { const v = c.H[y]; if (!v) continue; long.push([...base(c), ymLabel(y), v.s ?? '', v.sn ?? '', v.r ?? '', v.rn ?? '', v.s != null && v.r != null ? v.s - v.r : '', v.s && v.r != null ? Math.round(v.r / v.s * 1000) / 10 : '', v.sk ? '세낀' : '', v.ls ?? '', String(v.at || '').slice(0, 16), c.it.n]); }
    const wb = XLSX.utils.book_new(), add = (aoa, name, w) => { const ws = XLSX.utils.aoa_to_sheet(aoa); ws['!cols'] = aoa[0].map((h, i) => ({ wch: i === 1 ? 22 : w })); ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(1, aoa.length - 1), c: aoa[0].length - 1 } }) }; XLSX.utils.book_append_sheet(wb, ws, name); };
    add(wide('s'), '매매 달별', 12); add(wide('r'), '전세 달별', 12); add(invW, '투자금 달별', 12); add(wide('sn'), '매매 개수 달별', 10); add(long, '전체 기록', 12);
    const d = new Date(), ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
    XLSX.writeFile(wb, `한판정리_달별기록_${ymd}.xlsx`);
    U.toast('달별 기록 엑셀을 받았어요 (금액은 만원)');
  }

  /* ═════════ 3단계: 지역 전체 넣기 (네이버 단지 목록에서 단지만 — 호가는 모으지 않음) ═════════ */
  const nvGet = (f) => fetch(`${CONFIG.DATA_URL}/naver/${f}?t=${Math.floor(Date.now() / 600000)}`).then(r => (r.ok ? r.json() : null)).catch(() => null);
  let nvIndex = null;
  /** 네이버 단지 하나 → 저장할 단지 (평형 목록 포함) */
  function fromNaver(code, x) {
    const link = (x.a || []).find(([c]) => c === code);
    return { n: x.n, code, key: link ? link[1] : `${x.dn || ''}|${x.j || ''}|${x.nm || x.n}`, nm: x.nm, dn: x.dn || '', yr: +String(x.ua || '').slice(0, 4) || null,
      hh: x.hh || null, kind: x.t || '', ps: pyeongsOf(x), sel: [], q: {}, t: Date.now() };
  }
  async function regionDlg() {
    if (!nvIndex) nvIndex = await nvGet('index.json');
    const regs = Object.entries((nvIndex && nvIndex.r) || {});
    if (!regs.length) return U.toast('올라간 네이버 단지 목록이 없어요. 🔗 네이버 단지 연결에서 지역 목록을 먼저 만들어 올려 주세요.');
    const cols = columns(), ord = (c) => { const i = cols.indexOf(c); return i < 0 ? 999 : i; };
    regs.sort((a, b) => ord(a[0]) - ord(b[0]) || a[1].label.localeCompare(b[1].label, 'ko'));
    const inPan = (code) => Object.values(items).filter(it => it.code === code).length;
    const f = opts.rf || { ps: [59, 74, 84], gmin: 0, gmax: 0, hh: 300, yr: 0, kinds: ['A01', 'A04', 'B01'] };
    const m = modal();
    m.innerHTML = `<div class="modalbox" style="width:min(720px,100%);max-height:92vh;overflow:auto"><div class="bar"><strong>🗺 지역 전체 넣기</strong><span class="grow"></span><button data-close>닫기</button></div>
      <p class="hint" style="margin:6px 0">고른 지역의 네이버 단지 중 조건에 맞는 단지·평형을 한꺼번에 넣어요. <b>호가는 모으지 않아요</b> — 넣은 카드는 "호가 없음" 줄에 모였다가, ① 수집용 엑셀 → 수집 버튼 → ② 결과 올리기로 호가를 넣으면 억대 칸으로 올라가요.</p>
      <div class="oprow"><label>지역 <select id="opRg">${regs.map(([c, r]) => `<option value="${c}">${esc(r.label.replace(/^(서울특별시|경기도|인천광역시)\s*/, ''))} (${r.n}${inPan(c) ? ` · 판에 ${inPan(c)}` : ''})</option>`).join('')}</select></label></div>
      <div class="oprow"><span>평형</span><span class="presets" id="opRPs">${[59, 74, 84].map(b => `<button type="button" data-b="${b}" class="${f.ps.includes(b) ? 'on' : ''}">${b}</button>`).join('')}<button type="button" data-b="all" class="${!f.ps.length ? 'on' : ''}">전체 평형</button></span>
        <label>전용 <input type="number" id="opRGmin" min="0" style="width:70px" value="${f.gmin || ''}" placeholder="㎡~"> ~ <input type="number" id="opRGmax" min="0" style="width:70px" value="${f.gmax || ''}" placeholder="~㎡"></label></div>
      <div class="oprow"><label>세대수 <input type="number" id="opRHh" min="0" step="50" style="width:80px" value="${f.hh || ''}" placeholder="전체"> 이상</label>
        <label>연식 <input type="number" id="opRYr" min="1970" max="2035" style="width:80px" value="${f.yr || ''}" placeholder="전체"> 년 이후</label></div>
      <div class="oprow"><span>종류</span>${[['A01', '아파트'], ['A04', '재건축'], ['B01', '분양권']].map(([k, n]) => `<label><input type="checkbox" data-k="${k}" ${f.kinds.includes(k) ? 'checked' : ''}> ${n}</label>`).join('')}</div>
      <p id="opRCnt" style="margin:8px 0;font-weight:700">조건에 맞는 단지를 세는 중…</p>
      <div id="opRList" style="max-height:32vh;overflow:auto;font-size:12.5px"></div>
      <div class="oprow"><button class="primary" id="opRGoX" disabled title="조건에 맞는 단지를 판에 넣고, 이 단지들만 수집용 엑셀로 바로 받아요">넣고 수집용 엑셀 받기</button><button id="opRGo" disabled>넣기만</button><button id="opRDel">이 지역 단지 판에서 모두 빼기</button><button data-close>닫기</button></div></div>`;
    m.hidden = false;
    const $ = (id) => document.getElementById(id);
    let file = null, picks = [];
    const read = () => ({ ps: [...m.querySelectorAll('#opRPs button.on[data-b]')].map(b => b.dataset.b).filter(b => b !== 'all').map(Number),
      gmin: +$('opRGmin').value || 0, gmax: +$('opRGmax').value || 0, hh: +$('opRHh').value || 0, yr: +$('opRYr').value || 0,
      kinds: [...m.querySelectorAll('input[data-k]:checked')].map(x => x.dataset.k) });
    const count = async () => {
      const code = $('opRg').value; $('opRCnt').textContent = '단지 목록을 불러오는 중…'; $('opRGo').disabled = true;
      if (!file || file.code !== code) { const j = await nvGet(`${code}.json`); file = { code, items: (j && j.items) || [] }; }
      if (code !== $('opRg').value) return;
      const c = read(); picks = [];
      for (const x of file.items) {
        if (c.kinds.length && !c.kinds.includes(x.t || 'A01')) continue;
        if (c.hh && (+x.hh || 0) < c.hh) continue;
        const yr = +String(x.ua || '').slice(0, 4) || 0;
        if (c.yr && yr && yr < c.yr) continue;
        const gs = Object.keys(pyeongsOf(x)).map(Number).filter(g => (!c.ps.length || c.ps.includes(binOf(g))) && (!c.gmin || g >= c.gmin) && (!c.gmax || g <= c.gmax));
        if (gs.length) picks.push({ x, gs });
      }
      picks.sort((a, b) => (b.x.hh || 0) - (a.x.hh || 0));
      const nCard = picks.reduce((a, p) => a + p.gs.length, 0), had = picks.filter(p => items[p.x.n]).length;
      $('opRCnt').textContent = `조건에 맞는 단지 ${picks.length}개 · 카드 ${nCard}장${had ? ` (이미 판에 있는 단지 ${had}개는 평형만 더해요)` : ''}`;
      $('opRList').innerHTML = picks.slice(0, 300).map(p => `<div>${esc(p.x.nm)}${KIND[p.x.t] ? ` <span class="tg">${KIND[p.x.t]}</span>` : ''} <span class="hint">${esc(p.x.dn || '')} · ${(+p.x.hh || 0).toLocaleString()}세대${p.x.ua ? ` · ${String(p.x.ua).slice(0, 4)}년` : ''} · ${p.gs.map(g => g + '㎡').join(', ')}</span>${items[p.x.n] ? ' <span class="hint">(판에 있음)</span>' : ''}</div>`).join('') + (picks.length > 300 ? `<div class="hint">… 외 ${picks.length - 300}개</div>` : '');
      $('opRGo').disabled = $('opRGoX').disabled = !picks.length;
    };
    m.querySelector('#opRPs').onclick = (e) => {
      const b = e.target.closest('button[data-b]'); if (!b) return;
      if (b.dataset.b === 'all') { m.querySelectorAll('#opRPs button').forEach(x => x.classList.toggle('on', x === b)); }
      else { b.classList.toggle('on'); const any = m.querySelectorAll('#opRPs button.on[data-b]:not([data-b="all"])').length; m.querySelector('#opRPs [data-b="all"]').classList.toggle('on', !any); }
      count();
    };
    ['opRg', 'opRGmin', 'opRGmax', 'opRHh', 'opRYr'].forEach(id => { $(id).onchange = count; });
    m.querySelectorAll('input[data-k]').forEach(x => { x.onchange = count; });
    const addPicks = (withXls) => {
      const code = $('opRg').value; let nNew = 0, nCard = 0;
      for (const { x, gs } of picks) {
        const it = items[x.n] || fromNaver(code, x);
        if (!items[x.n]) nNew++;
        const before = new Set(it.sel || []); gs.forEach(g => before.add(g));
        nCard += before.size - (it.sel || []).length;
        it.sel = [...before].sort((a, b) => a - b); items[x.n] = it;
      }
      opts.rf = read(); save(); saveOpts(); m.hidden = true; render();
      const rn = regName(code);
      if (withXls) {
        const list = []; picks.forEach(({ x, gs }) => gs.forEach(g => list.push({ it: items[x.n], g })));
        writeXls(list, rn);
        U.toast(`${rn}: 단지 ${nNew}개 새로 넣고(카드 +${nCard}) 이 단지들 ${list.length}장짜리 수집용 엑셀을 받았어요. 수집 버튼 [내 단지 호가]에 넣어 주세요.`);
      } else U.toast(`${rn}: 단지 ${nNew}개 새로 넣고 카드 ${nCard}장 늘었어요. 이제 ① 수집용 엑셀로 호가를 모아 주세요.`);
    };
    $('opRGo').onclick = () => addPicks(false);
    $('opRGoX').onclick = () => addPicks(true);
    $('opRDel').onclick = async () => {
      const code = $('opRg').value, list = Object.values(items).filter(it => it.code === code);
      if (!list.length) return U.toast('이 지역에는 판에 넣은 단지가 없어요.');
      if (!confirm(`${regName(code)}의 단지 ${list.length}개를 한판정리에서 모두 뺄까요? (모은 호가도 같이 지워져요 · 복구 지점이 먼저 저장돼요)`)) return;
      if (typeof Safety !== 'undefined' && Safety.point) await Safety.point('한판정리 지역 빼기 직전', `${regName(code)} · ${list.length}개`);
      list.forEach(it => { delete items[it.n]; }); save(); m.hidden = true; render();
      U.toast(`${regName(code)} 단지 ${list.length}개를 뺐어요.`);
    };
    count();
  }

  /* ═════════ 5단계: 설정 (지역 순서 · 억대 칸 · 카드 크기) · 휴대폰 넘겨 보기 ═════════ */
  const MPER = 2;                    // 휴대폰에서 한 번에 보는 지역 수
  let mPage = 0, lastMobile = false;
  const isMobile = () => window.innerWidth <= 700;

  function settingsDlg() {
    const m = modal();
    let ord = columns();                                             // 지금 순서 (+ 단지가 있는 다른 지역)
    if (nvIndex && nvIndex.r) Object.keys(nvIndex.r).forEach(c => { if (!ord.includes(c) && regMap.has(c)) ord.push(c); });
    const b = opts.band, cutsTxt = Array.isArray(b.cuts) && b.cuts.length ? b.cuts.join(', ') : '';
    const inPan = (c) => Object.values(items).filter(it => it.code === c).length;
    const def = new Set(DEF_ORDER);
    m.innerHTML = `<div class="modalbox" id="opSetDlg" style="width:min(720px,100%);max-height:94vh;overflow:auto"><div class="bar"><strong>⚙ 한판정리 설정</strong><span class="grow"></span><button data-close>닫기</button></div>
      <h4 style="margin:10px 0 4px">가로 지역 순서</h4>
      <p class="hint" style="margin:0 0 6px">끌어서 옮기거나 ▲▼로 옮겨요. 맨 위가 판의 맨 왼쪽이에요. (✕ = 순서에서 빼기 — 단지가 있으면 맨 끝에 다시 나와요)</p>
      <div class="ordlist" id="opOrd"></div>
      <div class="oprow"><button type="button" id="opOrdDef">기본 순서로 되돌리기</button>${nvIndex ? '' : '<button type="button" id="opOrdMore">네이버 목록이 있는 지역 모두 불러오기</button>'}</div>
      <h4 style="margin:14px 0 4px">세로 매매 호가 억대 칸</h4>
      <div class="oprow"><label><input type="radio" name="opBm" value="w" ${cutsTxt ? '' : 'checked'}> 같은 폭으로</label>
        <label>폭 <input type="number" id="opBw" min="0.5" step="0.5" style="width:70px" value="${b.w || 1}"> 억</label>
        <label>범위 <input type="number" id="opBlo" min="1" step="1" style="width:64px" value="${b.lo ?? 3}"> ~ <input type="number" id="opBhi" min="1" step="1" style="width:64px" value="${b.hi ?? 30}"> 억</label></div>
      <div class="oprow"><label><input type="radio" name="opBm" value="c" ${cutsTxt ? 'checked' : ''}> 경계 직접 입력</label>
        <input type="text" id="opBc" style="flex:1;min-width:220px" value="${esc(cutsTxt)}" placeholder="예: 3, 5, 6, 7, 8, 9, 10, 12, 15, 20, 30"></div>
      <p class="hint" style="margin:4px 0 0" id="opBprev"></p>
      <h4 style="margin:14px 0 4px">세로 투자금 칸 <span class="hint" style="font-weight:400">(세로 기준 = 투자금일 때)</span></h4>
      <div class="oprow"><label>폭 <input type="number" id="opIw" min="0.5" step="0.5" style="width:70px" value="${opts.ib.w || 1}"> 억</label>
        <label>범위 <input type="number" id="opIlo" min="0.5" step="0.5" style="width:64px" value="${opts.ib.lo ?? 1}"> ~ <input type="number" id="opIhi" min="1" step="1" style="width:64px" value="${opts.ib.hi ?? 10}"> 억</label></div>
      <p class="hint" style="margin:4px 0 0" id="opIprev"></p>
      <h4 style="margin:14px 0 4px">전세 호가가 없을 때 (투자금·전세가율 계산)</h4>
      <div class="oprow" style="flex-direction:column;align-items:flex-start;gap:4px">
        <label><input type="radio" name="opRfb" value="m3" ${opts.rfb !== 'none' ? 'checked' : ''}> 최근 3개월 안의 전세 호가로 계산 (카드에 * 표시)</label>
        <label><input type="radio" name="opRfb" value="none" ${opts.rfb === 'none' ? 'checked' : ''}> 계산하지 않고 "전세 호가 없음" 줄로</label></div>
      <h4 style="margin:14px 0 4px">카드 크기</h4>
      <div class="presets" id="opSz">${[['s', '작게'], ['m', '보통'], ['l', '크게']].map(([k, n]) => `<button type="button" data-sz="${k}" class="${(opts.size || 'm') === k ? 'on' : ''}">${n}</button>`).join('')}</div>
      <div class="oprow" style="margin-top:14px"><button class="primary" id="opSetOk">저장</button><button data-close>취소</button></div></div>`;
    m.hidden = false;
    const $ = (id) => document.getElementById(id);
    let size = opts.size || 'm', dragI = -1;
    const drawOrd = () => {
      $('opOrd').innerHTML = ord.map((c, i) => `<div draggable="true" data-i="${i}"><span class="num">${i + 1}</span><span class="grow">${esc(regName(c))}${inPan(c) ? ` <span class="hint">· 단지 ${inPan(c)}</span>` : ''}${def.has(c) ? '' : ' <span class="hint">(추가 지역)</span>'}</span>
        <button type="button" data-mv="-1" ${i ? '' : 'disabled'}>▲</button><button type="button" data-mv="1" ${i < ord.length - 1 ? '' : 'disabled'}>▼</button><button type="button" data-rm="1">✕</button></div>`).join('');
    };
    drawOrd();
    const L = $('opOrd');
    L.onclick = (e) => {
      const row = e.target.closest('div[data-i]'); if (!row) return; const i = +row.dataset.i;
      const mv = e.target.closest('button[data-mv]');
      if (mv) { const j = i + +mv.dataset.mv; [ord[i], ord[j]] = [ord[j], ord[i]]; drawOrd(); return; }
      if (e.target.closest('button[data-rm]')) { ord.splice(i, 1); drawOrd(); }
    };
    L.ondragstart = (e) => { const r = e.target.closest('div[data-i]'); if (!r) return; dragI = +r.dataset.i; r.classList.add('drag'); e.dataTransfer.effectAllowed = 'move'; };
    L.ondragover = (e) => { e.preventDefault(); L.querySelectorAll('.over').forEach(x => x.classList.remove('over')); const r = e.target.closest('div[data-i]'); if (r) r.classList.add('over'); };
    L.ondrop = (e) => {
      e.preventDefault(); const r = e.target.closest('div[data-i]'); if (!r || dragI < 0) return;
      const to = +r.dataset.i, [x] = ord.splice(dragI, 1); ord.splice(to, 0, x); dragI = -1; drawOrd();
    };
    L.ondragend = () => { dragI = -1; L.querySelectorAll('.drag,.over').forEach(x => x.classList.remove('drag', 'over')); };
    $('opOrdDef').onclick = () => { ord = DEF_ORDER.filter(c => regMap.has(c)); drawOrd(); };
    if ($('opOrdMore')) $('opOrdMore').onclick = async () => {
      nvIndex = nvIndex || await nvGet('index.json');
      Object.keys((nvIndex && nvIndex.r) || {}).forEach(c => { if (!ord.includes(c) && regMap.has(c)) ord.push(c); });
      $('opOrdMore').remove(); drawOrd();
    };
    const readBand = () => {
      const mode = (m.querySelector('input[name="opBm"]:checked') || {}).value;
      const cuts = $('opBc').value.split(/[,\s]+/).map(Number).filter(x => x > 0);
      return mode === 'c' && cuts.length >= 2 ? { w: +$('opBw').value || 1, lo: +$('opBlo').value || 3, hi: +$('opBhi').value || 30, cuts }
        : { w: Math.max(0.5, +$('opBw').value || 1), lo: Math.max(1, +$('opBlo').value || 3), hi: Math.max(1, +$('opBhi').value || 30), cuts: null };
    };
    const prev = () => {
      const keep = opts.band, ka = opts.axis; opts.band = readBand(); opts.axis = 'sale'; const bs = bands(); opts.band = keep; opts.axis = ka;
      $('opBprev').textContent = `칸 ${bs.length}개: ${bs.slice(0, 6).map(x => x.label).join(' · ')}${bs.length > 6 ? ' … ' + bs[bs.length - 1].label : ''}`;
    };
    ['opBw', 'opBlo', 'opBhi', 'opBc'].forEach(id => { $(id).oninput = prev; });
    m.querySelectorAll('input[name="opBm"]').forEach(x => { x.onchange = prev; });
    $('opBc').onfocus = () => { m.querySelector('input[name="opBm"][value="c"]').checked = true; prev(); };
    prev();
    const readIb = () => ({ w: Math.max(0.5, +$('opIw').value || 1), lo: Math.max(0.5, +$('opIlo').value || 1), hi: Math.max(1, +$('opIhi').value || 10), cuts: null });
    const iprev = () => { const k1 = opts.ib, k2 = opts.axis; opts.ib = readIb(); opts.axis = 'inv'; const bs = bands(); opts.ib = k1; opts.axis = k2; $('opIprev').textContent = `칸 ${bs.length}개: ${bs.slice(0, 5).map(x => x.label).join(' · ')}${bs.length > 5 ? ' … ' + bs[bs.length - 1].label : ''}`; };
    ['opIw', 'opIlo', 'opIhi'].forEach(id => { $(id).oninput = iprev; }); iprev();
    $('opSz').onclick = (e) => { const bt = e.target.closest('button[data-sz]'); if (!bt) return; size = bt.dataset.sz; $('opSz').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === bt)); };
    $('opSetOk').onclick = () => {
      const band = readBand();
      if (band.cuts === null && band.hi <= band.lo) return U.toast('범위의 끝이 시작보다 커야 해요.');
      const ib = readIb(); if (ib.hi <= ib.lo) return U.toast('투자금 칸 범위의 끝이 시작보다 커야 해요.');
      opts.order = ord.slice(); opts.band = band; opts.size = size; opts.ib = ib;
      opts.rfb = (m.querySelector('input[name="opRfb"]:checked') || {}).value || 'm3';
      saveOpts(); m.hidden = true; render(); U.toast('설정을 저장했어요.');
    };
  }

  /* ═════════ 3단계: 편의 기능 ═════════ */
  /** 수집 알림: 마지막 호가 올린 지 30일이 지나면 */
  function remind() {
    const el = document.getElementById('opRemind'); if (!el) return;
    const last = (opts.log || [])[0], today = new Date().toISOString().slice(0, 10);
    const days = last ? Math.floor((Date.now() - new Date(String(last.at).replace(' ', 'T')).getTime()) / 864e5) : null;
    const show = !opts.trk && days != null && days >= 30 && opts.remindOff !== today && Object.keys(items).length;
    el.hidden = !show; if (!show) return;
    el.innerHTML = `🔔 마지막 호가 수집이 <b>${days}일 전</b>이에요 (${esc(String(last.at).slice(0, 10))}). 이번 달 호가를 모을 때예요.
      <button type="button" data-rx="1">⬇ ① 수집용 엑셀 받기</button><button type="button" data-rclose="1">오늘은 닫기</button>`;
  }
  /** 📷 캡처 모드 */
  function capture(on) {
    root.classList.toggle('capmode', on);
    if (on) { window.scrollTo({ top: root.getBoundingClientRect().top + window.scrollY - 70 }); U.toast('캡처 모드: 버튼·필터를 숨겼어요. 표 전체가 필요하면 🖼 한판 이미지를 쓰세요.'); }
  }
  /** 지역 열 메뉴: 접기 · 숨기기 */
  function colMenu(code) {
    const m = modal(), fold = (opts.colFold || []).includes(code);
    m.innerHTML = `<div class="modalbox small"><div class="bar"><strong>${esc(regName(code))} 열</strong><span class="grow"></span><button data-close>닫기</button></div>
      <p class="hint" style="margin:0">접으면 좁은 열에 카드 수만 보여요. 숨기면 판에서 빠지고, 위 요약 줄의 "숨긴 지역 (다시 보이기)"로 되돌려요. (단지·기록은 그대로)</p>
      <button class="primary" id="opCF">${fold ? '펴기' : '접기'}</button><button id="opCH">숨기기</button>
      <button id="opCFA">${(opts.colFold || []).length ? '모든 열 펴기' : '이 열만 빼고 모두 접기'}</button></div>`;
    m.hidden = false;
    document.getElementById('opCF').onclick = () => { opts.colFold = fold ? opts.colFold.filter(c => c !== code) : [...(opts.colFold || []), code]; saveOpts(); m.hidden = true; render(); };
    document.getElementById('opCH').onclick = () => { opts.colHide = [...new Set([...(opts.colHide || []), code])]; saveOpts(); m.hidden = true; render(); };
    document.getElementById('opCFA').onclick = () => { opts.colFold = (opts.colFold || []).length ? [] : columns().filter(c => c !== code); saveOpts(); m.hidden = true; render(); };
  }
  /** 실거래 대비 호가: 국토부 최근 매매 실거래 (직거래 제외 · 최근 2년) — 지역마다 한 번 불러와 기억 */
  const Real = (() => {
    const byCode = new Map(), busy = new Set();
    let pending = null;
    function of(it, g) { const m = byCode.get(it.code); return m && it.key ? m.get(`${it.key}#${g}`) || null : null; }
    async function load() {
      if (typeof Data === 'undefined' || !Data.loadYears) return;
      const codes = [...new Set((opts.trk && typeof Tracking !== 'undefined' ? Tracking.all() : Object.values(items)).map(it => it.code))].filter(c => c && !byCode.has(c) && !busy.has(c));
      if (!codes.length) return;
      const y = new Date().getFullYear();
      U.toast(`실거래 자료를 불러오는 중… (${codes.length}개 지역)`);
      for (const code of codes) {
        busy.add(code);
        try {
          const data = await Data.loadYears(code, y - 1, y), mm = new Map();
          Data.eachTrade(data.sale || {}, null, (key, t) => { if (t.direct) return; const k = `${key}#${t.g}`, o = mm.get(k); if (!o || t.d > o.d) mm.set(k, t); });
          byCode.set(code, mm);
        } catch (e) { console.warn('[onepan] 실거래', code, e); byCode.set(code, new Map()); }
        busy.delete(code);
        clearTimeout(pending); pending = setTimeout(() => { if (opts.show.real) render(); }, 300);
      }
    }
    return { of, load };
  })();

  /* ── 🖼 한판 이미지 저장 (표 전체를 그림으로 — 직접 그려요) ── */
  function imgDlg() {
    const m = modal(), b = opts.bx || {};
    m.innerHTML = `<div class="modalbox small"><div class="bar"><strong>🖼 한판 이미지 저장</strong><span class="grow"></span><button data-close>닫기</button></div>
      <p class="hint" style="margin:0">지금 화면의 판(필터·세로 기준·카드 표시 그대로)을 스크롤 없이 <b>그림 한 장</b>으로 만들어요. 너무 길면 여러 장으로 나눠요.</p>
      <div class="oprow"><b style="font-size:13px">범위</b><label><input type="radio" name="opIr" value="all" checked> 보이는 카드 전체</label>
        <label><input type="radio" name="opIr" value="pr"> ${opts.axis === 'inv' ? '투자금' : '가격대'} <input type="number" id="opIlo2" style="width:56px" step="0.5" value="${b.lo ?? ''}">~<input type="number" id="opIhi2" style="width:56px" step="0.5" value="${b.hi ?? ''}">억</label></div>
      <div class="oprow"><b style="font-size:13px">지역</b>${[['all', '전체'], ['11', '서울만'], ['41', '경기만']].map(([v, t], i) => `<label><input type="radio" name="opIg" value="${v}" ${i ? '' : 'checked'}> ${t}</label>`).join('')}</div>
      <div class="oprow"><b style="font-size:13px">크기</b><label><input type="radio" name="opIs" value="1"> 보통</label><label><input type="radio" name="opIs" value="2" checked> 크게 (글씨 선명)</label>
        <label><input type="checkbox" id="opIt" checked> 맨 위에 제목 넣기</label></div>
      <p class="hint" id="opIinfo" style="margin:6px 0"></p>
      <button class="primary" id="opIgo">🖼 이미지 받기</button></div>`;
    m.hidden = false;
    const $ = (id) => document.getElementById(id), val = (n) => (m.querySelector(`input[name="${n}"]:checked`) || {}).value;
    const plan = () => {
      const bs = bands(); let list = boardCards(false);
      if (val('opIr') === 'pr') { const lo = $('opIlo2').value.trim(), hi = $('opIhi2').value.trim(); list = list.filter(c => c.v != null && (lo === '' || c.v / 10000 >= +lo) && (hi === '' || c.v / 10000 < +hi)); }
      const g = val('opIg'); if (g !== 'all') list = list.filter(c => String(c.it.code).startsWith(g));
      return { bs, list };
    };
    const info = () => { const { list } = plan(); $('opIinfo').textContent = `카드 ${list.length}장 · 지역 ${new Set(list.map(c => c.it.code)).size}곳`; };
    m.onchange = info; m.oninput = info; info();
    $('opIgo').onclick = () => { const { bs, list } = plan(); if (!list.length) return U.toast('그릴 카드가 없어요.'); m.hidden = true; drawImage(list, bs, +val('opIs') || 2, $('opIt').checked); };
  }
  function drawImage(list, bs, scale, withTitle) {
    const inv = opts.axis === 'inv', cs = getComputedStyle(document.documentElement), cv = (n, d) => cs.getPropertyValue(n).trim() || d;
    const COL = { bg: cv('--card', '#161b22'), card: cv('--panel2', '#1c2128'), line: cv('--line', '#30363d'), text: cv('--text', '#e6edf3'), sub: cv('--sub', '#8b949e'), acc: cv('--accent', '#58a6ff') };
    const cols0 = columns().filter(c => !(opts.colHide || []).includes(c)), used = new Set(list.map(c => c.it.code));
    const cols = cols0.filter(c => used.has(c)).concat([...used].filter(c => !cols0.includes(c)));
    const rowKeys = [], idx = list.map(c => bandIdx(bs, c.v)).filter(i => i >= 0);
    if (idx.length) for (let i = Math.min(...idx); i <= Math.max(...idx); i++) rowKeys.push(i);
    if (inv && list.some(c => rowOf(bs, c) === 'nor')) rowKeys.push('nor');
    if (list.some(c => rowOf(bs, c) === 'none')) rowKeys.push('none');
    const cellOf = new Map(); for (const c of list) { const k = `${c.it.code}|${rowOf(bs, c)}`; if (!cellOf.has(k)) cellOf.set(k, []); cellOf.get(k).push(c); }
    for (const a of cellOf.values()) sortCards(a);
    const linesOf = (c) => {
      const q = c.q || {}, nt = c.note || {}, sh = opts.show || {}, L = [];
      L.push({ t: `${sh.star && nt.star ? '★ ' : ''}${c.it.nm}${c.it.yr ? `  ’${String(c.it.yr).slice(2)}` : ''}${c.it.hh ? ` · ${(+c.it.hh).toLocaleString()}세대` : ''}`, b: 1 });
      const ch = opts.cmp && c.cmp && (c.cmp.kind === 'up' || c.cmp.kind === 'dn') ? ` ${c.cmp.kind === 'up' ? '▲' : '▼'}${eokD(c.cmp.d).replace(/^[+−]/, '')}` : '';
      if (inv && c.inv != null) { L.push({ t: `${c.g}㎡ · 투자금 ${eok(c.inv)}${c.rAlt ? '*' : ''} · ${c.rate}%${ch}`, b: 1, k: c.cmp && c.cmp.kind }); L.push({ t: `매매 ${eok(c.s)} · 전세 ${eok(c.rr)}${c.rAlt ? `(${q.rAltYm % 100}월)` : ''}`, s: 1 }); }
      else L.push({ t: `${c.g}㎡ · ${c.s != null ? `매매 ${eok(c.s)}${q.sk ? ' 세낀' : ''}` : '호가 없음'}${opts.rent && c.rr != null ? ` · 전세 ${eok(c.rr)}${c.rAlt ? `(${q.rAltYm % 100}월)` : ''}` : ''}${ch}`, k: c.cmp && c.cmp.kind });
      if (opts.ls !== false && q.ls != null && (c.s == null || q.ls < c.s)) L.push({ t: `세낀 최저 ${eok(q.ls)}`, s: 1, o: 1 });
      if (sh.surge && c.surge != null) L.push({ t: `매물 ${c.surge > 0 ? '+' : ''}${c.surge}%`, s: 1 });
      if (sh.tag && (nt.tags || []).length) L.push({ t: nt.tags.map(t => '#' + t).join(' '), s: 1, o: 1 });
      if (sh.memo && nt.memo) L.push({ t: '📝 ' + String(nt.memo).slice(0, 26), s: 1 });
      return L;
    };
    const W0 = 90, CW = 270, LH = 15, PAD = 5, GAP = 4;
    const cardH = (c) => linesOf(c).length * LH + PAD * 2;
    const rowH = rowKeys.map(k => Math.max(30, ...cols.map(code => (cellOf.get(`${code}|${k}`) || []).reduce((a, c) => a + cardH(c) + GAP, 8))));
    const TH = withTitle ? 40 : 0, HH = 30, width = W0 + cols.length * CW;
    const labOf = (k) => (k === 'none' ? '호가 없음' : k === 'nor' ? '전세 호가 없음' : bs[k].label);
    // 높이가 너무 크면 여러 장으로
    const MAXH = Math.floor(15000 / scale), pages = []; let cur = [], h = TH + HH;
    rowKeys.forEach((k, i) => { if (cur.length && h + rowH[i] > MAXH) { pages.push(cur); cur = []; h = TH + HH; } cur.push(i); h += rowH[i]; });
    if (cur.length) pages.push(cur);
    const font = (px, bold) => `${bold ? '700 ' : ''}${px}px Pretendard, 'Noto Sans KR', system-ui, sans-serif`;
    const fit = (x, t, w) => { if (x.measureText(t).width <= w) return t; while (t.length > 1 && x.measureText(t + '…').width > w) t = t.slice(0, -1); return t + '…'; };
    const d = new Date(), ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
    pages.forEach((rows, pi) => {
      const H = TH + HH + rows.reduce((a, i) => a + rowH[i], 0) + 2;
      const cvs = document.createElement('canvas'); cvs.width = width * scale; cvs.height = H * scale;
      const x = cvs.getContext('2d'); x.scale(scale, scale);
      x.fillStyle = COL.bg; x.fillRect(0, 0, width, H); x.textBaseline = 'middle';
      if (withTitle) { x.fillStyle = COL.text; x.font = font(16, 1); x.fillText(`한판정리 · ${opts.vm ? ymLabel(opts.vm) : '최신'} · ${inv ? '투자금(매매−전세)' : '매매 호가'} 기준 · 카드 ${list.length}장${pages.length > 1 ? ` (${pi + 1}/${pages.length})` : ''}`, 10, 20); }
      let y = TH;
      x.strokeStyle = COL.line; x.lineWidth = 1;
      x.fillStyle = COL.sub; x.font = font(12, 1); x.textAlign = 'right'; x.fillText(inv ? '투자금' : '억대', W0 - 8, y + HH / 2);
      x.textAlign = 'center'; x.fillStyle = COL.text;
      cols.forEach((code, j) => { x.fillText(fit(x, regName(code), CW - 10), W0 + j * CW + CW / 2, y + HH / 2); x.beginPath(); x.moveTo(W0 + j * CW, y); x.lineTo(W0 + j * CW, H); x.stroke(); });
      y += HH; x.beginPath(); x.moveTo(0, y); x.lineTo(width, y); x.stroke();
      for (const i of rows) {
        const k = rowKeys[i], rh = rowH[i];
        if (k === 'none' || k === 'nor') { x.fillStyle = 'rgba(139,148,158,.08)'; x.fillRect(0, y, width, rh); }
        x.textAlign = 'right'; x.fillStyle = COL.text; x.font = font(12, 1); x.fillText(labOf(k), W0 - 8, y + 14);
        cols.forEach((code, j) => {
          let cy = y + 4; const cx = W0 + j * CW + 4;
          for (const c of cellOf.get(`${code}|${k}`) || []) {
            const L = linesOf(c), ch = L.length * LH + PAD * 2;
            x.fillStyle = COL.card; x.fillRect(cx, cy, CW - 8, ch);
            x.fillStyle = opts.show.rateBar && c.rate != null ? `rgba(48,164,108,${Math.min(1, Math.max(.15, (c.rate - 40) / 40)).toFixed(2)})` : c.s == null ? COL.sub : COL.acc; x.fillRect(cx, cy, 3, ch);
            x.textAlign = 'left';
            L.forEach((l, li) => { x.font = font(l.s ? 10.5 : 11.5, l.b); x.fillStyle = l.o ? '#d97706' : l.s ? COL.sub : COL.text; x.fillText(fit(x, l.t, CW - 20), cx + 9, cy + PAD + LH * li + LH / 2); });
            cy += ch + GAP;
          }
        });
        y += rh; x.beginPath(); x.moveTo(0, y); x.lineTo(width, y); x.stroke();
      }
      const a = document.createElement('a'); a.href = cvs.toDataURL('image/png');
      a.download = `한판정리_${inv ? '투자금기준_' : ''}${ymd}${pages.length > 1 ? '_' + (pi + 1) : ''}.png`; document.body.appendChild(a); a.click(); a.remove();
    });
    U.toast(`한판 이미지를 ${pages.length}장 받았어요 (카드 ${list.length}장)`);
  }

  /* ═════════ 그래프 (표 아래): 단지 호가 그래프 · 관심 단지 겹쳐 보기 · 지역별 매물 개수 ═════════ */
  const G = (() => {
    const PAL = ['#e5484d', '#3e8bff', '#30a46c', '#f5a524', '#a855f7', '#06b6d4', '#ec4899', '#84cc16', '#f97316', '#64748b', '#14b8a6', '#eab308'];
    const charts = {};
    const kill = (k) => { if (charts[k]) { charts[k].destroy(); delete charts[k]; } };
    const okChart = () => typeof Chart !== 'undefined';
    const ok = (v) => v != null && isFinite(v);
    /** 카드(n, g) → { it, g, H: { YYYYMM: { s, sn, r, rn, ls } } } — 한판 단지 또는 시세트래킹 단지 */
    function src(n, g) {
      n = String(n); g = +g;
      if (n.startsWith('trk:')) {
        if (typeof Tracking === 'undefined') return null;
        const t = Tracking.all().find(x => String(x.id) === n.slice(4)); if (!t) return null;
        const H = {}; Object.keys(t.quotes || {}).forEach(y => { const v = t.quotes[y]; if (v && (v.s != null || v.r != null)) H[y] = { s: v.s ?? null, sn: v.sn ?? null, r: v.r ?? null, rn: v.rn ?? null }; });
        return { it: { n, code: t.code, nm: t.name, trk: true }, g: +t.g, H };
      }
      const it = items[n]; if (!it) return null;
      return { it, g, H: hist(it, g) };
    }
    const metric = { s: ['매매', (v) => v.s], r: ['전세', (v) => v.r], inv: ['투자금', (v) => (ok(v.s) && ok(v.r) ? v.s - v.r : null)], rate: ['전세가율', (v) => (v.s && ok(v.r) ? Math.round(v.r / v.s * 1000) / 10 : null)],
      sn: ['매매 개수', (v) => v.sn], rn: ['전세 개수', (v) => v.rn] };
    const monthsIn = (yset, rg) => { const ys = [...yset].filter(Boolean).sort((a, b) => a - b); if (!rg || !ys.length) return ys; const lo = ymAdd(ys[ys.length - 1], -(rg - 1)); return ys.filter(y => y >= lo); };
    const toE = (man) => (ok(man) ? Math.round(man / 100) / 100 : null);          // 만원 → 억 (소수 2자리)
    function savePng(ch, name) {
      if (!ch) return;
      const c = ch.canvas, o = document.createElement('canvas'); o.width = c.width; o.height = c.height;
      const x = o.getContext('2d'); x.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--card').trim() || '#161b22'; x.fillRect(0, 0, o.width, o.height); x.drawImage(c, 0, 0);
      const a = document.createElement('a'); a.href = o.toDataURL('image/png'); a.download = name; document.body.appendChild(a); a.click(); a.remove();
    }
    const fname = (t) => `한판정리_${t}_${new Date().toISOString().slice(0, 10).replace(/-/g, '')}.png`.replace(/[\\/:*?"<>|]/g, '');
    const rgSeg = (cur, key) => `<span class="seg" data-rgk="${key}">${[[6, '6개월'], [12, '1년'], [24, '2년'], [0, '전체']].map(([v, t]) => `<button type="button" data-rg="${v}" class="${+cur === v ? 'on' : ''}">${t}</button>`).join('')}</span>`;

    /* ── 관심 단지 ── */
    const favKey = (n, g) => `${n}#${g}`;
    const isFav = (n, g) => (opts.fav || []).includes(favKey(n, g));
    function toggleFav(n, g) {
      const k = favKey(n, g), had = isFav(n, g);
      opts.fav = had ? opts.fav.filter(x => x !== k) : [...(opts.fav || []), k];
      if (!had) { opts.gv.show = true; opts.gv.open = true; }
      saveOpts(); draw();
      const s0 = src(n, g);
      U.toast(had ? '관심 그래프에서 뺐어요' : `${s0 ? s0.it.nm + ' ' + g + '㎡ ' : ''}관심 그래프에 담았어요 — 표 아래 📈 관심 단지 그래프 (위의 [📈 관심 그래프 ↓])`);
    }

    /* ── 단지 하나 호가 그래프 창 ── */
    function cardDlg(n, g) {
      const S = src(n, g); if (!S) return;
      const m = modal(); let rg = 0;
      const ysAll = ymsOf(S.H).slice().reverse();
      m.innerHTML = `<div class="modalbox" style="width:min(860px,100%);max-height:94vh;overflow:auto"><div class="bar"><strong>📈 ${esc(S.it.nm)} ${S.g}㎡ 호가 변화</strong><span class="grow"></span>
        ${rgSeg(rg, 'card')} <button type="button" id="opGPng">🖼 그래프 저장</button> <button data-close>닫기</button></div>
        ${ysAll.length ? '' : '<p>아직 달별 기록이 없어요. ② 수집 결과를 올리면 쌓여요.</p>'}
        ${ysAll.length === 1 ? '<p class="hint" style="margin:4px 0">기록이 한 달뿐이라 점 하나로 보여요. 두 달 이상 모이면 선이 돼요.</p>' : ''}
        <p class="hint" style="margin:4px 0">선 = 매매 · 전세 · 세낀 최저 · 투자금(억) / 막대 = 매매 매물 수(오른쪽 눈금). 아래 이름을 누르면 켜고 꺼요.</p>
        <div class="gbox"><canvas id="opGC"></canvas></div><div id="opGT" style="max-height:30vh;overflow:auto"></div></div>`;
      m.hidden = false;
      const drawC = () => {
        kill('card');
        const ys = monthsIn(new Set(ysAll), rg), lab = ys.map(ymShort), V = (f) => ys.map(y => (S.H[y] ? f(S.H[y]) : null));
        document.getElementById('opGT').innerHTML = ys.length ? `<table style="font-size:12.5px"><tr><th>달</th><th>매매</th><th>전세</th><th>투자금</th><th>전세가율</th><th>세낀 최저</th><th>매물(매/전)</th><th>전달 대비 매매</th></tr>${ys.slice().reverse().map((y, i, arr) => {
          const v = S.H[y], pv = arr[i + 1] ? S.H[arr[i + 1]] : null, d = v && pv && ok(v.s) && ok(pv.s) ? v.s - pv.s : null;
          return `<tr><td>${ymLabel(y)}</td><td>${ok(v.s) ? eok(v.s) : '-'}${v.sk ? ' <span class="tg">세낀</span>' : ''}</td><td>${ok(v.r) ? eok(v.r) : '-'}</td><td>${ok(v.s) && ok(v.r) ? eok(v.s - v.r) : '-'}</td><td>${v.s && ok(v.r) ? (v.r / v.s * 100).toFixed(1) + '%' : '-'}</td><td>${ok(v.ls) ? eok(v.ls) : '-'}</td><td>${v.sn ?? '-'} / ${v.rn ?? '-'}</td><td class="${d > 0 ? 'up' : d < 0 ? 'dn' : ''}">${d == null ? '' : d === 0 ? '그대로' : (d > 0 ? '▲' : '▼') + eokD(d).replace(/^[+−]/, '')}</td></tr>`; }).join('')}</table>` : '';
        if (!okChart() || !ys.length) return;
        const inv = V(v => metric.inv[1](v)).map(toE);
        charts.card = new Chart(document.getElementById('opGC'), { data: { labels: lab, datasets: [
          { type: 'line', label: '매매', data: V(v => v.s).map(toE), borderColor: CK.C.sale(), backgroundColor: CK.C.sale(), spanGaps: true, yAxisID: 'y' },
          { type: 'line', label: '전세', data: V(v => v.r).map(toE), borderColor: CK.C.rent(), backgroundColor: CK.C.rent(), spanGaps: true, yAxisID: 'y' },
          { type: 'line', label: '세낀 최저', data: V(v => v.ls).map(toE), borderColor: '#d97706', backgroundColor: '#d97706', borderDash: [5, 4], spanGaps: true, yAxisID: 'y', hidden: !ys.some(y => S.H[y] && ok(S.H[y].ls)) },
          { type: 'line', label: '투자금', data: inv, borderColor: CK.C.quote(), backgroundColor: CK.C.quote(), spanGaps: true, yAxisID: 'y' },
          { type: 'bar', label: '매매 매물 수', data: V(v => v.sn), backgroundColor: 'rgba(139,148,158,.35)', yAxisID: 'y2', order: 9 }] },
          options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
            scales: { y: { ticks: { callback: (x) => x + '억' } }, y2: { position: 'right', grid: { display: false }, ticks: { callback: (x) => x + '개' }, beginAtZero: true } },
            plugins: { ckCross: true, tooltip: { callbacks: { label: (c) => `${c.dataset.label} ${c.raw == null ? '-' : c.raw + (c.dataset.yAxisID === 'y2' ? '개' : '억')}` } } } } });
      };
      drawC();
      m.querySelector('[data-rgk="card"]').onclick = (e) => { const b = e.target.closest('button[data-rg]'); if (!b) return; rg = +b.dataset.rg; m.querySelectorAll('[data-rgk="card"] button').forEach(x => x.classList.toggle('on', x === b)); drawC(); };
      document.getElementById('opGPng').onclick = () => savePng(charts.card, fname(`${S.it.nm}_${S.g}`));
      const obs = new MutationObserver(() => { if (m.hidden) { kill('card'); obs.disconnect(); } }); obs.observe(m, { attributes: true, attributeFilter: ['hidden'] });
    }

    /* ── 패널 머리 ── */
    const head = (key, title, extra) => {
      const o = opts[key];
      return `<div class="ph"><strong data-tog="1" title="접기/펴기">${o.open ? '▼' : '▶'} ${title}</strong>${o.open ? extra : ''}<span class="grow" style="flex:1"></span>
        ${o.open ? `<button type="button" data-png="1">🖼 그래프 저장</button>` : ''}<button type="button" data-top="1">↑ 표로</button><button type="button" data-tog="1">${o.open ? '접기' : '펴기'}</button><button type="button" data-hide="1" title="이 칸을 숨겨요 (위의 바로 가기 단추로 다시 보여요)">숨기기 ✕</button></div>`;
    };
    function panelCommon(e, key, chartKey, png) {
      const o = opts[key];
      if (e.target.closest('[data-tog]')) { o.open = !o.open; saveOpts(); draw(); return true; }
      if (e.target.closest('[data-hide]')) { o.show = false; saveOpts(); draw(); U.toast('그래프 칸을 숨겼어요. 위 보기 줄의 바로 가기 단추로 다시 볼 수 있어요.'); return true; }
      if (e.target.closest('[data-top]')) { root.scrollIntoView({ behavior: 'smooth', block: 'start' }); return true; }
      if (e.target.closest('[data-png]')) { savePng(charts[chartKey], fname(png)); return true; }
      const r = e.target.closest('button[data-rg]'); if (r) { o.rg = +r.dataset.rg; saveOpts(); draw(); return true; }
      return false;
    }
    function jump(key) {
      const o = opts[key]; if (!o.show || !o.open) { o.show = true; o.open = true; saveOpts(); draw(); }
      const el = document.getElementById(key === 'gv' ? 'opFavP' : 'opCntP'); if (el) setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'start' }), 30);
    }

    /* ── 📈 관심 단지 그래프 ── */
    function drawFav() {
      const P = document.getElementById('opFavP'); if (!P) return;
      const o = opts.gv; P.hidden = !o.show; kill('fav'); if (!o.show) return;
      const favs = (opts.fav || []).map(k => { const i = k.lastIndexOf('#'); return { k, n: k.slice(0, i), g: +k.slice(i + 1) }; }).map(f => ({ ...f, S: src(f.n, f.g) })).filter(f => f.S && (opts.trk ? f.n.startsWith('trk:') : !f.n.startsWith('trk:')));
      const mseg = `<span class="seg" data-ms="1">${['s', 'r', 'inv', 'rate'].map(k => `<button type="button" data-m="${k}" class="${o.m === k ? 'on' : ''}">${metric[k][0]}</button>`).join('')}</span>`;
      P.innerHTML = head('gv', `📈 관심 단지 그래프 (${favs.length}개)`, `${mseg} ${rgSeg(o.rg, 'gv')}`) + (!o.open ? '' : !favs.length
        ? '<p class="hint" style="margin:8px 0 2px">카드를 누르고 <b>➕ 관심 그래프에 담기</b>를 누르면 여기에 겹쳐 그려요. 여러 단지를 비교해 보세요.</p>'
        : `<div class="gbox"><canvas id="opFavC"></canvas></div><div class="gchips">${favs.map((f, i) => `<span data-k="${esc(f.k)}" title="누르면 그 단지 호가 그래프"><i style="background:${PAL[i % PAL.length]}"></i>${esc(f.S.it.nm)} ${f.S.g}㎡<button type="button" data-rm="${esc(f.k)}" title="빼기">✕</button></span>`).join('')}</div>`);
      if (!o.open || !favs.length || !okChart()) return;
      const ys = monthsIn(new Set(favs.flatMap(f => ymsOf(f.S.H))), o.rg), f0 = metric[o.m] || metric.s, pct = o.m === 'rate';
      charts.fav = new Chart(document.getElementById('opFavC'), { type: 'line', data: { labels: ys.map(ymShort), datasets: favs.map((f, i) => ({
        label: `${f.S.it.nm} ${f.S.g}㎡`, data: ys.map(y => { const v = f.S.H[y]; const x = v ? f0[1](v) : null; return pct ? x : toE(x); }), borderColor: PAL[i % PAL.length], backgroundColor: PAL[i % PAL.length], spanGaps: true })) },
        options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false }, plugins: { legend: { display: false }, ckCross: true, tooltip: { callbacks: { label: (c) => `${c.dataset.label} ${c.raw == null ? '-' : c.raw + (pct ? '%' : '억')}` } } },
          scales: { y: { ticks: { callback: (x) => x + (pct ? '%' : '억') } } } } });
    }
    function favClick(e) {
      if (panelCommon(e, 'gv', 'fav', '관심단지그래프')) return;
      const mb = e.target.closest('button[data-m]'); if (mb) { opts.gv.m = mb.dataset.m; saveOpts(); drawFav(); return; }
      const rm = e.target.closest('button[data-rm]'); if (rm) { opts.fav = opts.fav.filter(x => x !== rm.dataset.rm); saveOpts(); drawFav(); return; }
      const ch = e.target.closest('.gchips span[data-k]'); if (ch) { const k = ch.dataset.k, i = k.lastIndexOf('#'); cardDlg(k.slice(0, i), +k.slice(i + 1)); }
    }

    /* ── 📊 지역별 매물 개수 ── */
    function cntSrc() {                       // 지금 필터(평형·세대수·연식·전용)에 맞는 모든 카드의 달별 기록
      const out = [];
      if (opts.trk) { if (typeof Tracking !== 'undefined') for (const t of Tracking.all()) { const it = { code: t.code, hh: +String(t.households || '').replace(/[^\d]/g, '') || null, yr: +t.buildYear || null }; if (!passItem(it) || !passG(+t.g)) continue; const S = src('trk:' + t.id, +t.g); if (S) out.push({ code: t.code, H: S.H }); } }
      else for (const it of Object.values(items)) for (const g of it.sel || []) { if (!passItem(it) || !passG(g)) continue; out.push({ code: it.code, H: hist(it, g) }); }
      return out;
    }
    function drawCnt() {
      const P = document.getElementById('opCntP'); if (!P) return;
      const o = opts.rc; P.hidden = !o.show; kill('cnt'); if (!o.show) return;
      const kseg = `<span class="seg" data-ks="1">${[['sn', '매매'], ['rn', '전세']].map(([k, t]) => `<button type="button" data-kk="${k}" class="${o.k === k ? 'on' : ''}">${t}</button>`).join('')}</span>`;
      const fair = `<label style="font-size:12.5px" title="달마다 넣어 둔 단지가 달라도 공정하게: 비교하는 달 모두에 매물 수가 있는 카드만 더해요"><input type="checkbox" data-fair="1" ${o.fair ? 'checked' : ''}> 비교하는 달 모두 수집된 카드만</label>`;
      const rows = cntSrc(), cols = columns(), ord = (c) => { const i = cols.indexOf(c); return i < 0 ? 999 : i; };
      const ys = monthsIn(new Set(rows.flatMap(r => ymsOf(r.H))), o.rg);
      const K = o.k, has = (r, y) => r.H[y] && ok(r.H[y][K]);
      const codes = [...new Set(rows.map(r => r.code))].sort((a, b) => ord(a) - ord(b));
      const on = Array.isArray(o.codes) ? o.codes.filter(c => codes.includes(c)) : codes.slice(0, 6);
      // 그래프: 공정 모드면 보이는 달 모두에 값이 있는 카드만
      const use = (code) => rows.filter(r => r.code === code && (!o.fair || ys.every(y => has(r, y))));
      const sum = (rs, y) => { const v = rs.filter(r => has(r, y)); return v.length ? v.reduce((a, r) => a + r.H[y][K], 0) : null; };
      // 표: 마지막 두 달 (공정 모드면 두 달 모두 있는 카드만)
      const y1 = ys[ys.length - 1], y0 = ys[ys.length - 2];
      const trows = codes.map(code => {
        const rs = rows.filter(r => r.code === code), both = rs.filter(r => (!o.fair || (has(r, y0) && has(r, y1))));
        const val = (k, y) => { const v = both.filter(r => r.H[y] && ok(r.H[y][k])); return v.length ? v.reduce((a, r) => a + r.H[y][k], 0) : null; };
        const a = { code, n: o.fair ? rs.filter(r => has(r, y0) && has(r, y1)).length : rs.length, s0: y0 ? val('sn', y0) : null, s1: val('sn', y1), r0: y0 ? val('rn', y0) : null, r1: val('rn', y1) };
        a.sp = ok(a.s0) && a.s0 && ok(a.s1) ? (a.s1 - a.s0) / a.s0 * 100 : null; a.rp = ok(a.r0) && a.r0 && ok(a.r1) ? (a.r1 - a.r0) / a.r0 * 100 : null; return a;
      }).filter(a => ok(a.s1) || ok(a.r1) || ok(a.s0));
      const sk = o.sk || 'ord', sd = o.sd || 1;
      if (sk !== 'ord') trows.sort((a, b) => { const x = a[sk], y = b[sk]; if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1; return sd * (y - x); });
      const pc = (p) => (p == null ? '' : ` <span class="${p > 0 ? 'up' : p < 0 ? 'dn' : ''}">${p > 0 ? '▲' : p < 0 ? '▼' : ''}${Math.abs(p).toFixed(1)}%</span>`);
      const cell = (a, b) => `${a ?? '-'} → <b>${b ?? '-'}</b>`;
      const tbl = ys.length < 1 ? '' : `<table class="gtbl"><tr><th data-sk="ord">지역</th><th data-sk="sp">매매 ${y0 ? ymShort(y0) + '→' : ''}${ymShort(y1)} ${sk === 'sp' ? '↓' : ''}</th><th data-sk="rp">전세 ${y0 ? ymShort(y0) + '→' : ''}${ymShort(y1)} ${sk === 'rp' ? '↓' : ''}</th><th data-sk="n">비교 카드</th></tr>
        ${trows.map(a => `<tr><td><a data-col="${a.code}">${esc(regName(a.code))}</a></td><td>${cell(a.s0, a.s1)}${pc(a.sp)}</td><td>${cell(a.r0, a.r1)}${pc(a.rp)}</td><td>${a.n}장</td></tr>`).join('')}</table>`;
      P.innerHTML = head('rc', '📊 지역별 매물 개수', `${kseg} ${rgSeg(o.rg, 'rc')} ${fair}`) + (!o.open ? '' : !ys.length
        ? '<p class="hint" style="margin:8px 0 2px">아직 달별 기록이 없어요. ② 수집 결과를 올리면 지역별 매물 수가 달마다 쌓여요.</p>'
        : `<div class="gchips">${codes.map((c, i) => `<span data-code="${c}" class="${on.includes(c) ? '' : 'off'}" title="누르면 그래프에서 켜고 꺼요"><i style="background:${PAL[i % PAL.length]}"></i>${esc(regName(c))}</span>`).join('')}</div>
          ${ys.length === 1 ? '<p class="hint" style="margin:4px 0">기록이 한 달뿐이라 점으로 보여요. 두 달 이상 모이면 선이 되고 증감이 계산돼요.</p>' : ''}
          <div class="gbox"><canvas id="opCntC"></canvas></div>${tbl}
          <p class="hint" style="margin:6px 0 0">※ 한판에 넣어 둔 단지·평형(지금 필터 적용)의 매물 수 합계예요 — 지역 전체 매물 수가 아니에요. 같은 집을 여러 중개사가 올린 건 1건으로 세요.${o.fair ? ' 공정 비교: 비교하는 달 모두 수집된 카드만 더했어요.' : ''}</p>`);
      if (!o.open || !ys.length || !okChart()) return;
      charts.cnt = new Chart(document.getElementById('opCntC'), { type: 'line', data: { labels: ys.map(ymShort), datasets: codes.map((c, i) => ({ code: c, label: regName(c), data: ys.map(y => sum(use(c), y)), borderColor: PAL[i % PAL.length], backgroundColor: PAL[i % PAL.length], spanGaps: true, hidden: !on.includes(c) })) },
        options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false }, plugins: { legend: { display: false }, ckCross: true, tooltip: { filter: (it) => it.raw != null, callbacks: { label: (c) => `${c.dataset.label} ${c.raw}개` } } },
          scales: { y: { beginAtZero: false, ticks: { callback: (x) => x + '개' } } } } });
    }
    function cntClick(e) {
      if (panelCommon(e, 'rc', 'cnt', '지역별매물개수')) return;
      const o = opts.rc;
      const kb = e.target.closest('button[data-kk]'); if (kb) { o.k = kb.dataset.kk; saveOpts(); drawCnt(); return; }
      const fr = e.target.closest('input[data-fair]'); if (fr) { o.fair = fr.checked; saveOpts(); drawCnt(); return; }
      const th = e.target.closest('th[data-sk]'); if (th) { o.sd = o.sk === th.dataset.sk ? -(o.sd || 1) : 1; o.sk = th.dataset.sk; saveOpts(); drawCnt(); return; }
      const a = e.target.closest('a[data-col]'); if (a) { const t = document.querySelector(`#opWrap th[data-code="${a.dataset.col}"]`); if (t) { root.scrollIntoView({ behavior: 'smooth', block: 'start' }); t.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' }); t.classList.add('flash'); setTimeout(() => t.classList.remove('flash'), 1800); } else U.toast('그 지역은 지금 판에 보이지 않아요 (필터 · 휴대폰 넘겨 보기)'); return; }
      const ch = e.target.closest('.gchips span[data-code]'); if (ch) {
        const codes = [...document.querySelectorAll('#opCntP .gchips span[data-code]')].map(x => x.dataset.code);
        let cur = Array.isArray(o.codes) ? o.codes.filter(c => codes.includes(c)) : codes.slice(0, 6);
        const c = ch.dataset.code; cur = cur.includes(c) ? cur.filter(x => x !== c) : [...cur, c];
        o.codes = cur; saveOpts(); drawCnt();
      }
    }
    function draw() {
      if (!document.getElementById('opFavP')) return;
      drawFav(); drawCnt();
      const g1 = document.getElementById('opGoFav'), g2 = document.getElementById('opGoCnt');
      if (g1) g1.textContent = opts.gv.show ? '📈 관심 그래프 ↓' : '📈 관심 그래프 보이기';
      if (g2) g2.textContent = opts.rc.show ? '📊 매물 개수 ↓' : '📊 매물 개수 보이기';
    }
    return { draw, jump, favClick, cntClick, cardDlg, toggleFav, isFav };
  })();

  async function open() {
    css();
    if (!inited) {
      inited = true; load();
      try { regMap = await Kit.regions(); } catch (e) { console.warn('[onepan] 지역 목록', e); }
      shell();
    }
    if (opts.show && opts.show.real) Real.load();
    render();
  }
  /** 다른 기기·백업에서 값이 바뀌었을 때 */
  function reload() { load(); if (inited) { syncFilters(); render(); } }

  return { open, reload, bands, columns, cards, _keys: [KEY, OKEY] };
})();
