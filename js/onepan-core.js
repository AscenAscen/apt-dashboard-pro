/* ─────────────────────────────────────────────────────────
   onepan-core.js — [한판정리] 계산 부분 (2026.12 · 휴대폰 새 화면 M2 에서 떼어 냄)
   · PC 한판정리 탭(js/onepan.js)과 휴대폰 한판 화면(js/m-onepan.js)이 같은 규칙을 씀 → 한쪽만 고치면 둘 다 바뀜
   · 들어 있는 것: 저장(apt.onepan.v1 · apt.onepanOpts.v1) · 달별 호가 기록 · 억대 칸 · 지역 순서 · 평형 묶음(59/74/84) ·
     필터 · 카드 만들기 · 비교 달 · 정렬 · 수집 결과 읽기/미리보기/올리기 · 네이버 단지 → 한판 단지
   · 화면(HTML)은 없습니다. 상태는 OnePanCore.S (items · opts · regMap) 하나를 둘이 함께 씁니다.
   · 2026.12 빈 값 채우기: 매매 호가가 없으면 최근 매매 실거래(빨강) · 전세 호가가 없으면 지난 전세 호가(주황) → 최근 전세 실거래(빨강)
     채운 값은 화면에서만 계산해요 (달별 호가 기록에는 저장하지 않음 → 지난 호가 비교가 섞이지 않음)
     켜고 끄기·기간은 S.fill (apt.onepanFill.v1 · 기기마다 따로) · 지난 전세 호가 기간은 S.opts.rfb (m3·m6·m12·none)
   ───────────────────────────────────────────────────────── */
const OnePanCore = (() => {
  const KEY = 'apt.onepan.v1', OKEY = 'apt.onepanOpts.v1', FKEY = 'apt.onepanFill.v1';
  const KO = new Intl.Collator('ko').compare;                                 // 이름 가나다순 (localeCompare 보다 훨씬 빠름)
  /** 빈 값 채우기 설정 (기기마다 따로 — 동기화하지 않음) · per = 몇 개월 안의 실거래까지 */
  const DEF_FILL = { sr: { on: false, per: 12 }, rr: { on: false, per: 12 } };
  const FILL_PER = [6, 12, 24, 36], RFB_PER = { m3: 3, m6: 6, m12: 12 };

  /* ── 기본 가로 순서 (지역코드) — 서울 급지순 → 경기 급지순 ── */
  const SEOUL = ['11680', '11650', '11170', '11710',                 // 강남 서초 용산 송파
    '11200', '11440', '11215', '11470',                              // 성동 마포 광진 양천
    '11740', '11590', '11560', '11110', '11140',                     // 강동 동작 영등포 종로 중구
    '11410', '11230', '11500', '11290', '11380', '11620', '11350',   // 서대문 동대문 강서 성북 은평 관악 노원
    '11530', '11545', '11260', '11305', '11320'];                    // 구로 금천 중랑 강북 도봉
  const GG = ['41290', '41135', '41465', '41173', '41131', '41463', '41133',   // 과천 분당 수지 동안 수정 기흥 중원
    '41310', '41410', '41192', '41194', '41196', '41461'];                     // 구리 군포 원미 소사 오정 처인
  const DEF_ORDER = [...SEOUL, ...GG];
  const DEF_OPTS = { v: 1, order: DEF_ORDER, band: { w: 1, lo: 3, hi: 30, cuts: null }, rent: true, ls: true, empty: false, rf: null, trk: false, trkF: '', cmp: true, cmpOnly: false, f: { hh: 300, hhNa: true, yr: 0, ps: [], gmin: 0, gmax: 0 }, log: [],
    vm: 0, cm: 'd28', cmv: 1, axis: 'sale', ib: { w: 1, lo: 1, hi: 10, cuts: null }, sort: 'sd', invMax: 0, invNa: false, rfb: 'm3', keep: 24,
    fav: [], notes: {}, tagList: ['관심', '학군', '역세권', '임장완료', '보류'], show: { star: true, tag: true, memo: true, surge: false, real: false, rateBar: false, chg: true, jit: true, flow: true },
    f2: { star: false, tag: '', surge: false }, colFold: [], colHide: [], remindOff: '',
    gv: { show: true, open: true, m: 's', rg: 12 }, rc: { show: true, open: true, k: 'sn', rg: 6, codes: null, fair: true },
    rper: 3,                                                                       // 2026.12 세로 기준 '실거래': 최근 몇 개월 안의 마지막 매매 실거래
    tr: { show: true, open: true, m: 't', u: 'cx', p: 3, lk: 1 } };               // 2026.12 🏁 거래·매물 순위 (m: t 회전율·l 매물 증감·d 거래 증감 / u: cx 단지·rg 지역 / p: 거래 비교 개월 / lk: 매물 비교 개월)

  const S = { items: {},                 // { 네이버번호: 단지 }
    opts: { ...DEF_OPTS },
    fill: { sr: { ...DEF_FILL.sr }, rr: { ...DEF_FILL.rr } },
    regMap: new Map() };         // 지역코드 → [코드, 시도, 시군구]

  let once = false;
  function load() {
    const v = once ? Store.get(KEY, null) : Store.view(KEY, null); once = true;      // 처음에는 다른 화면이 이미 풀어 둔 것이 있으면 그대로 씀 (수 MB 를 또 풀지 않게)
    S.items = v && typeof v === 'object' && !Array.isArray(v) ? v : {};
    const o = Store.get(OKEY, null) || {};
    S.opts = { ...DEF_OPTS, ...o, band: { ...DEF_OPTS.band, ...(o.band || {}) }, ib: { ...DEF_OPTS.ib, ...(o.ib || {}) }, gv: { ...DEF_OPTS.gv, ...(o.gv || {}) }, show: { ...DEF_OPTS.show, ...(o.show || {}) }, f2: { ...DEF_OPTS.f2, ...(o.f2 || {}) }, rc: { ...DEF_OPTS.rc, ...(o.rc || {}) }, f: { ...DEF_OPTS.f, ...(o.f || {}) } };
    if (o.cmp !== undefined && !o.cmv) { S.opts.cmv = 1; if (!o.cm || o.cm === 'auto') { S.opts.cm = 'd28'; S.opts.cmp = true; } else S.opts.cm = o.cm; }      // 2027.01 비교 기준: '바로 전 기록 달' → '4주 전' 으로 한 번 바꿈 (다시 고르면 그대로)
    if (!Array.isArray(S.opts.order) || !S.opts.order.length) S.opts.order = DEF_ORDER.slice();
    if (!Array.isArray(S.opts.fav)) S.opts.fav = [];
    ['colFold', 'colHide', 'tagList'].forEach(k => { if (!Array.isArray(S.opts[k])) S.opts[k] = DEF_OPTS[k].slice(); });
    if (!S.opts.notes || typeof S.opts.notes !== 'object') S.opts.notes = {};
    let moved = 0;
    for (const it of Object.values(S.items)) if (it && migrate(it)) moved++;      // 예전 "최신·지난 호가" → 달별 기록으로 (한 번만)
    if (moved) save(); else Store.share(KEY, S.items);                            // 다른 화면(지도 라벨 등)도 이 한 벌을 같이 봄 (17MB 를 두 번 풀지 않게)
    const fl = Store.get(FKEY, null) || {};
    S.fill = { sr: { ...DEF_FILL.sr, ...(fl.sr || {}) }, rr: { ...DEF_FILL.rr, ...(fl.rr || {}) } };
    if (!RFB_PER[S.opts.rfb] && S.opts.rfb !== 'none') S.opts.rfb = 'm3';
  }
  const saveFill = () => Store.set(FKEY, S.fill);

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
  function pickView(map) { const ys = ymsOf(map); if (!ys.length) return 0; if (!S.opts.vm) return ys[0]; return map[S.opts.vm] ? S.opts.vm : 0; }
  /** 비교 달: auto = 바로 전 기록 · mN = N개월 전(없으면 그 전 기록) · YYYYMM = 그 달 */
  function pickCmp(map, base) {
    const ys = ymsOf(map); let cm = String(S.opts.cm || 'auto');
    if (!base) return 0;
    if (FL.is(cm)) { if (FL.live()) return 0; cm = 'auto'; }                    // 1주·4주 전처럼 날짜 기준이면 시세 일지에서 (cards). 지난 달 판·시세트래킹 보기는 일지가 없어 바로 전 달
    if (cm === 'auto') return ys.find(y => y < base) || 0;
    if (/^m\d+$/.test(cm)) { const t = ymAdd(base, -+cm.slice(1)); return ys.find(y => y <= t) || 0; }
    const y = +cm; return y && y < base && map[y] ? y : 0;
  }
  /* ═════════ 시세 일지 (js/opflow.js) 와 잇기 (2027.01) ═════════
     카드마다 1주·4주 전 값(c.f7 · c.f28)과 비교 기준이 날짜일 때의 비교값(q.prev)을 일지에서 가져옴.
     일지는 따로 저장돼 있어 한 번 읽어 표(MAP)로 만들어 두고, 카드 수집일이나 일지가 바뀌었을 때만 다시 만듦 */
  const FL = (() => {
    const ok = typeof OpFlow !== 'undefined' && typeof indexedDB !== 'undefined';
    let MAP = {}, key = '', run = null;
    const is = (c) => (ok ? OpFlow.isBase(c) : /^d\d+$|^D\d{8}$/.test(String(c || '')));
    const live = () => ok && !S.opts.trk && !S.opts.vm;
    const cur = (it, g) => { const H = hist(it, g), y = ymsOf(H)[0]; return y ? { y, q: H[y] } : null; };
    function sig() { let n = 0, m = '', x = 0; for (const it of Object.values(S.items)) for (const g of (it && it.sel) || []) { const at = ((it.q || {})[g] || {}).at; if (!at) continue; n++; if (at > m) m = at; x = (x * 31 + at.charCodeAt(8) * 100 + at.charCodeAt(9) * 10 + at.charCodeAt(at.length - 1) + (+it.n % 9973)) | 0; } return `${n}|${m}|${x}`; }
    const bases = () => [...new Set(['d7', 'd28', ...(is(S.opts.cm) ? [String(S.opts.cm)] : [])])];
    const rec = (it, g, q) => ({ code: String(it.code), n: it.n, g: +g, at: q.at, s: q.s ?? null, r: q.r ?? null, sn: q.sn ?? null, rn: q.rn ?? null });
    /** 달별 기록 → 일지에 옮겨 적기: 처음 한 번은 남아 있는 모든 달, 그 뒤에는 최근 달만 (다른 기기에서 올린 값도 빠지지 않게) */
    async function seed(sg) {
      const old = await OpFlow.getM('seed'); if (old === sg) return;
      const L = []; for (const it of Object.values(S.items)) { if (!it || !it.h) continue; for (const g in it.h) { const H = it.h[g] || {}, ys = ymsOf(H); for (const y of old ? ys.slice(0, 1) : ys) if (H[y].at) L.push(rec(it, g, H[y])); } }
      await OpFlow.put(L); await OpFlow.setM('seed', sg);
    }
    /** 표 준비. 바뀐 게 있어 새로 만들었으면 cb() */
    function ensure(cb) {
      if (!live()) return Promise.resolve(false);
      const sg = sig(), k = `${sg}|${OpFlow.stamp()}|${bases()}`; if (k === key) return Promise.resolve(false);
      if (run) return run.then(() => ensure(cb));
      let bad = 0; run = (async () => {
        await seed(sg);
        const L = []; for (const it of Object.values(S.items)) for (const g of (it && it.sel) || []) { const c = cur(it, g); if (c && c.q.at) L.push({ code: String(it.code), n: it.n, g, at: c.q.at }); }
        const bs = bases(), st = OpFlow.stamp(); MAP = await OpFlow.refs(L, bs); key = `${sg}|${st}|${bs}`;
      })().catch(e => { console.warn('[onepan] 시세 일지', e); bad = 1; key = `${sg}|${OpFlow.stamp()}|${bases()}`; }).finally(() => { run = null; });
      return run.then(() => { if (bad) return false; if (cb) cb(); OpFlow.fresh().then(() => { if (`${sig()}|${OpFlow.stamp()}|${bases()}` !== key) ensure(cb); }); return true; });
    }
    const get = (b, n, g) => { const m = MAP[b]; return (m && m.get(`${n}#${g}`)) || null; };
    /** 올리기 계획(planMany) → 일지 */
    const record = (pm) => (ok ? OpFlow.put(pm.plans.flatMap(p => p.P.pl.map(x => rec(x.it, x.x.g, { ...x.x, at: x.x.at || p.at })))) : Promise.resolve(0));
    const md = (d) => `${Math.floor(d / 100) % 100}/${d % 100}`;
    const prev = (n, g) => { const v = get(String(S.opts.cm), n, g); return v ? { s: v.s, r: v.r, sn: v.sn, rn: v.rn, at: md(v.d), ym: 0 } : null; };
    return { is, live, ensure, get, record, prev, md, rec, ok };
  })();
  /** 1주·4주 변화: 지금 값 v, 지난 값 p → { d(만원), pc(%) } */
  const flD = (v, p) => (v == null || p == null || !(p > 0) ? null : { d: v - p, pc: (v / p - 1) * 100 });
  /** 카드의 1주(f7)·4주(f28) 변화 — 세로 기준이 투자금이면 투자금 */
  function flowOf(c) {
    if (!FL.live() || c.it.trk || c.sR || S.opts.axis === 'real') return null;
    const inv = S.opts.axis === 'inv', f = (b) => { const p = FL.get(b, c.it.n, c.g); if (!p) return null; if (!inv) return flD(c.s, p.s); return c.q.r == null || c.s == null || p.s == null || p.r == null ? null : { d: (c.s - c.q.r) - (p.s - p.r), pc: ((c.s - c.q.r) / Math.max(1, p.s - p.r) - 1) * 100 }; };
    const a = f('d7'), b = f('d28'); return a || b ? { a, b } : null;
  }
  /** 지역 흐름: 지금 필터에 맞는 모든 카드(권역·가격대 거르기 전)를 묶음마다 — groupOf(지역코드) → [묶음 이름, …]
      변화 = 두 때 모두 매매 호가가 있는 같은 카드끼리 % 의 평균 (50% 넘게 다른 값은 잘못 모은 것으로 보고 뺌) · 오름·내림 = 1% 넘게 바뀐 카드 */
  function flowGroups(groupOf) {
    const o = S.opts, keep = { trk: o.trk, vm: o.vm, axis: o.axis }; o.trk = false; o.vm = 0; o.axis = 'sale';
    try {
      const G = new Map();
      for (const c of cards().list) {
        if (c.s == null || c.sR) continue; const ks = groupOf(String(c.it.code)); if (!ks || !ks.length) continue;
        const v = ['d7', 'd28'].map(b => { const x = flD(c.s, (FL.get(b, c.it.n, c.g) || {}).s); return x && Math.abs(x.pc) < 50 ? x.pc : null; });
        for (const k of ks) { let g = G.get(k); if (!g) G.set(k, g = { k, n: 0, n7: 0, n28: 0, s7: 0, s28: 0, up: 0, dn: 0, up7: 0, dn7: 0 }); g.n++;
          if (v[0] != null) { g.n7++; g.s7 += v[0]; if (v[0] >= 1) g.up7++; else if (v[0] <= -1) g.dn7++; } if (v[1] != null) { g.n28++; g.s28 += v[1]; if (v[1] >= 1) g.up++; else if (v[1] <= -1) g.dn++; } }
      }
      return [...G.values()].map(g => ({ ...g, p7: g.n7 ? g.s7 / g.n7 : null, p28: g.n28 ? g.s28 / g.n28 : null }));
    } finally { Object.assign(o, keep); }
  }
  /** 잠깐 "한판 단지 · 최신" 으로 바꿔 계산 (시세트래킹 보기·지난 달 판이어도 시세 흐름은 늘 지금 한판 기준) */
  function flowNow(fn, sale) { const o = S.opts, keep = { trk: o.trk, vm: o.vm, axis: o.axis }; o.trk = false; o.vm = 0; if (sale || o.axis === 'real') o.axis = 'sale'; try { return fn(); } finally { Object.assign(o, keep); } }
  const flowReady = (cb) => flowNow(() => FL.ensure(cb));
  /** 단지 찾기 표 (2027.01 2차): kind = up 많이 오른 · dn 많이 내린 · inv 투자금 줄어든 · lo 급매 후보 / base = 'd7'|'d28' / ok(카드) = 지금 판에 보이는 카드인지
      → [{ c, s, r, d, pc, ds, dr, inv, sn0, sn1, sp, t }]  (d·pc = 정렬에 쓴 변화 만원·%, ds/dr = 매매/전세 변화, sp = 매물 증감 %, t = 견준 실거래)
      50% 넘게 다른 값은 잘못 모은 것으로 보고 뺌. 매물은 10% 넘게 바뀌면 늘거나 줄어든 것으로 봄 (snK) */
  function flowPick(kind, base, ok) {
    const L = flowNow(() => cards().list.filter(c => c.s != null && !c.sR && (!ok || ok(c))).map(c => ({ c, p: FL.get(base, c.it.n, c.g) }))), out = [];
    for (const { c, p } of L) {
      if (!p || !(p.s > 0)) continue; const q = c.q || {}, ds = c.s - p.s, ps = ds / p.s * 100; if (Math.abs(ps) >= 50) continue;
      const x = { c, s: c.s, r: q.r ?? null, ds, dr: q.r != null && p.r != null ? q.r - p.r : null, sn0: p.sn, sn1: q.sn ?? null, d: ds, pc: ps, day: p.d };
      x.sp = p.sn > 0 && x.sn1 != null ? (x.sn1 - p.sn) / p.sn * 100 : null;
      if (kind === 'up' && ps >= 1) out.push(x); else if (kind === 'dn' && ps <= -1) out.push(x);
      else if (kind === 'inv' && x.dr != null) { x.inv = c.s - q.r; x.d = x.ds - x.dr; x.pc = null; if (x.d <= -100 && Math.abs(x.dr) < p.r * .5) out.push(x); }
    }
    return out.sort((a, b) => (kind === 'up' ? b.pc - a.pc : kind === 'dn' ? a.pc - b.pc : a.d - b.d) || b.s - a.s);
  }
  /** 급매 후보: 4주 안에서 가장 싼 값이면서(그사이 더 비쌌던 적이 있고) 최근 3개월 실거래보다 싼 카드. 실거래는 후보가 있는 지역 것만 받음 */
  async function flowCheap(ok) {
    const L = flowNow(() => cards().list.filter(c => c.s != null && !c.sR && (c.q || {}).at && (!ok || ok(c))));
    const M = await OpFlow.range(L.map(c => ({ code: String(c.it.code), n: c.it.n, g: c.g, at: c.q.at })), 28);
    const A = L.filter(c => { const m = M.get(`${c.it.n}#${c.g}`); return m && m.n >= 7 && c.s <= m.lo && c.s < m.hi; }); if (!A.length) return [];
    const nb = nowYm(), z = new Date(), d92 = OpFlow.ymdOf(OpFlow.dayNo(z.getFullYear() * 10000 + (z.getMonth() + 1) * 100 + z.getDate()) - 92); await flowNow(() => Real.load(A.map(c => c.it.code), null, Math.floor(ymAdd(nb, -3) / 100)));
    return A.map(c => { const t = Real.latest(c.it, c.g, 'sale', nb, 3), m = M.get(`${c.it.n}#${c.g}`), p = FL.get('d28', c.it.n, c.g) || {}, sn1 = c.q.sn ?? null; return t && { c, s: c.s, r: c.q.r ?? null, t, d: c.s - t.price, pc: (c.s / t.price - 1) * 100, hi: m.hi, sn0: p.sn ?? null, sn1, sp: p.sn > 0 && sn1 != null ? (sn1 - p.sn) / p.sn * 100 : null }; })
      .filter(x => x && x.t.d >= d92 && x.pc < 0 && x.pc > -30).sort((a, b) => a.pc - b.pc);
  }
  const snK = (x) => (x.sp == null ? '' : x.sp >= 10 ? 'up' : x.sp <= -10 ? 'dn' : 'same');
  /** 겹쳐 보기에 넣을 카드 (지금 평형·세대수·연식 필터) */
  const flowCards = (inG) => flowNow(() => cards().list.filter(c => inG(String(c.it.code))).map(c => ({ code: String(c.it.code), n: c.it.n, g: c.g })), true);
  /** 변화 금액 글자: ▲3,000만 · ▼1.2억 · 그대로 */
  const amtD = (d) => (!d ? '그대로' : `${d > 0 ? '▲' : '▼'}${Math.abs(d) >= 10000 ? (Math.abs(d) / 10000).toFixed(2).replace(/\.?0+$/, '') + '억' : Math.abs(d).toLocaleString() + '만'}`);
  /** 전세 호가가 없을 때 최근 N개월(rfb: 3·6·12) 안의 지난 전세 호가로 대신 */
  function rentAlt(map, base) {
    const n = RFB_PER[S.opts.rfb]; if (!n || !base) return null;
    const lo = ymAdd(base, -n), y = ymsOf(map).find(x => x < base && x >= lo && map[x].r != null);
    return y ? { r: map[y].r, ym: y } : null;
  }
  /** 한 달 기록(map) → 카드에 쓸 q (+ 비교용 prev · 대신 쓴 전세) */
  function viewQ(map) {
    const vy = pickView(map); if (!vy) return { q: {}, vy: 0 };
    const q = { ...map[vy], ym: vy }, base = vy, py = pickCmp(map, base);
    if (py) q.prev = { s: map[py].s ?? null, r: map[py].r ?? null, sn: map[py].sn ?? null, rn: map[py].rn ?? null, at: ymLabel(py), ym: py };
    if (q.r == null) { const a = rentAlt(map, base); if (a) { q.rAlt = a.r; q.rAltYm = a.ym; } }   // 매매 호가가 없어도 (실거래로 채울 수 있으니) 지난 전세는 찾아 둠
    return { q, vy };
  }
  /** 카드 값 채우기: 매매(실거래로 채우기) · 전세(지난 호가 → 실거래) · 투자금 · 전세가율 · 세로 칸 값(v)
      c.sR / c.rR = 채운 실거래 { d, price, floor } · c.sNo = 실거래 채우기를 켰는데 기간 안 거래가 없음 */
  /* ── 2026.12 세로 기준 '실거래' (한판 앱 실거래 한판): 최근 rper 개월 안의 마지막 매매 실거래로 칸을 정함 ──
     c.rl = 그 거래 · c.rlD = 직전 거래 대비 · c.rlN = 그 거래까지 3달 건수 · c.rlHi/rlLo = 3달 안 최고(신고가)·최저(신저가) */
  const dBack = (d, days) => { const t = new Date(Math.floor(d / 10000), Math.floor(d / 100) % 100 - 1, d % 100); t.setDate(t.getDate() - days); return t.getFullYear() * 10000 + (t.getMonth() + 1) * 100 + t.getDate(); };
  function realOf(c) {
    const t = Real.latest(c.it, c.g, 'sale', S.opts.vm || nowYm(), +S.opts.rper || 3);
    c.rl = t || null; c.v = t ? t.price : null; c.rlD = null; c.rlN = 0; c.rlHi = false; c.rlLo = false;
    c.rlNo = !t && Real.ready(c.it.code, c.it.key);
    if (!t) return;
    const a = Real.list(c.it, c.g) || [], from = dBack(t.d, 92), i = a.indexOf(t);
    const H = a.filter(x => x.d >= from && x.d <= t.d), ps = H.map(x => x.price), hi = Math.max(...ps), lo = Math.min(...ps);
    const prev = a.slice(i + 1).find(x => x.d < t.d || x.price !== t.price);
    c.rlN = H.length; c.rlD = prev ? t.price - prev.price : null;
    c.rlHi = H.length > 1 && t.price >= hi; c.rlLo = H.length > 1 && !c.rlHi && t.price <= lo;
  }
  function enrich(c) {
    const q = c.q || {}, fl = S.fill || DEF_FILL, base = q.ym || S.opts.vm || nowYm();
    c.sR = null; c.rR = null; c.sNo = false;
    if (c.s == null && fl.sr.on) {
      const t = Real.latest(c.it, c.g, 'sale', base, fl.sr.per);
      if (t) { c.s = t.price; c.sR = t; } else c.sNo = Real.ready(c.it.code, c.it.key);
    }
    let r = q.r ?? q.rAlt ?? null;
    if (r == null && fl.rr.on) { const t = Real.latest(c.it, c.g, 'rent', base, fl.rr.per); if (t) { r = t.price; c.rR = t; } }
    c.rr = r; c.rAlt = q.r == null && q.rAlt != null;
    c.inv = c.s != null && r != null ? c.s - r : null;
    c.rate = c.s && r != null ? Math.round(r / c.s * 1000) / 10 : null;
    c.v = S.opts.axis === 'inv' ? c.inv : c.s;
    if (S.opts.axis === 'real') realOf(c);
    const p = q.prev, a = q.sn, b = p && p.sn;                        // 매물 급증·급감: 비교 달보다 ±30% 이상 (둘 다 3건 이상일 때)
    c.surge = a != null && b != null && Math.max(a, b) >= 3 && b > 0 && Math.abs(a - b) / b >= 0.3 ? Math.round((a - b) / b * 100) : null;
    c.note = noteOf(c.it.n);
    return c;
  }
  /* ── 별표 · 태그 · 메모 (단지마다 · 한판정리 설정에 저장) ── */
  const noteOf = (n) => (S.opts.notes || {})[String(n)] || null;
  function setNote(n, patch) {
    const k = String(n), cur = { ...(S.opts.notes[k] || {}), ...patch };
    if (!cur.star && !(cur.tags || []).length && !cur.memo) delete S.opts.notes[k]; else S.opts.notes[k] = cur;
    saveOpts();
  }
  function passNote(c) {
    const f = S.opts.f2 || {}, nt = c.note || {};
    if (f.star && !nt.star) return false;
    if (f.tag && !(nt.tags || []).includes(f.tag)) return false;
    if (f.surge && c.surge == null) return false;
    return true;
  }
  /** 투자금 필터 */
  function passInv(c) {
    if (!(S.opts.invMax > 0)) return true;
    if (c.inv == null) return !!S.opts.invNa && c.s != null;
    return c.inv <= S.opts.invMax * 10000;
  }
  const save = () => { const r = Store.set(KEY, S.items); Store.share(KEY, S.items); return r; };
  const saveOpts = () => Store.set(OKEY, S.opts);

  /* ── 억대 칸: [{ lo, hi, label }] 비싼 칸이 위 (단위: 억) ── */
  function bands() {
    const inv = S.opts.axis === 'inv', b = inv ? S.opts.ib : S.opts.band;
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
    const list = S.opts.order.filter(c => S.regMap.has(c));
    Object.values(S.items).forEach(it => { if (it && it.code && !list.includes(it.code) && S.regMap.has(it.code)) list.push(it.code); });
    return list;
  }

  /* ── 평형 묶음 (수집 버튼과 같은 기준: 59 = 58~60.9㎡, 74 = 72~76.9㎡, 84 = 83~85.9㎡) ── */
  const binOf = (a) => { a = +a; return a >= 58 && a < 61 ? 59 : a >= 72 && a < 77 ? 74 : a >= 83 && a < 86 ? 84 : Math.floor(a); };
  /** 만원 → 억 (늘 소수 2자리까지 — 바뀐 날 표처럼 100만 원 단위 차이가 보여야 할 때) */
  const eok2 = (man) => (man == null ? '' : (man / 10000).toFixed(2).replace(/\.?0+$/, '') + '억');
  const eok = (man) => (man == null ? '' : (man / 10000).toFixed(man >= 100000 ? 1 : 2).replace(/\.0+$|(\.\d*?)0+$/, '$1') + '억');
  const KIND = { A04: '재건축', B01: '분양권' };
  const nvLink = (n, g, t) => (typeof NvUrl !== 'undefined' ? NvUrl.url(n, { t: t || 's' }) : `https://fin.land.naver.com/complexes/${n}`);   // 2026.12 매매만 · 낮은 가격순 (평형은 NvChip 이 붙임)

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
  /** 검색에서 고른 단지 → 저장할 단지 (평형 목록을 받아야 해서 기다림) */
  async function fromFinder(x) {
    const nv = await Finder.full(x.code, x.key);
    return { n: x.nv, code: x.code, key: x.key, nm: x.nvName || x.name, dn: x.dong || (nv && nv.dn) || '', yr: x.yr || (nv && +String(nv.ua || '').slice(0, 4)) || null,
      hh: x.hh || (nv && nv.hh) || null, kind: x.kind || (nv && nv.t) || '', ps: pyeongsOf(nv), sel: [], q: {}, t: Date.now() };
  }

  /* ── 필터 (보기만 바꿈 — 넣어 둔 평형은 지우지 않음) ── */
  function passItem(it) {
    const f = S.opts.f;
    if (f.hh && it.hh && it.hh < f.hh) return false;
    if (f.hh && !it.hh && !f.hhNa) return false;
    if (f.yr && it.yr && it.yr < f.yr) return false;
    return true;
  }
  function passG(g) {
    const f = S.opts.f, ps = f.ps || [];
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
    const f = S.opts.trkF || '';
    for (const t of Tracking.all()) {
      if (f && !(t.folders || []).includes(f)) continue;
      const qs0 = t.quotes || {}, qs = {};
      Object.keys(qs0).forEach(y => { const v = qs0[y]; if (v && (v.s != null || v.r != null)) qs[y] = { s: v.s ?? null, sn: v.sn ?? null, r: v.r ?? null, rn: v.rn ?? null, sk: !!((t.qs || {})[y]) }; });
      const it = { n: 'trk:' + t.id, id: t.id, code: t.code, key: t.key, nm: t.name, dn: t.dong || '', yr: +t.buildYear || null, hh: +String(t.households || '').replace(/[^\d]/g, '') || null, kind: '', trk: true };
      const g = +t.g;
      if (!passItem(it) || !passG(g)) { hid++; continue; }
      const { q, vy } = viewQ(qs);
      if (S.opts.vm && !vy) { hid++; continue; }                                    // 고른 달에 기록이 없는 단지
      q.atText = vy ? `${ymLabel(vy)}${(t.qt || {})[vy] ? ` · ${(t.qt || {})[vy]} 입력` : ''}` : '';
      const c = enrich({ it, g, s: q.s ?? null, q });
      if (!passInv(c) || !passNote(c)) { hid++; continue; }
      out.push(c);
    }
    return { list: out, hid };
  }
  function cards() {
    if (S.opts.trk) return trkCards();
    const out = [], byDay = FL.live() && FL.is(S.opts.cm); let hid = 0;
    for (const it of Object.values(S.items)) {
      if (!it || !Array.isArray(it.sel)) continue;
      for (const g of it.sel) {
        if (!passItem(it) || !passG(g)) { hid++; continue; }
        const H = hist(it, g);
        let q;
        if (Object.keys(H).length) q = viewQ(H).q;
        else q = S.opts.vm ? {} : { ...((it.q || {})[g] || {}) };                   // 기록이 없는 카드 (예전 형식)
        if (byDay && q.ym) { const p = FL.prev(it.n, g); if (p) q.prev = p; else delete q.prev; }
        const c = enrich({ it, g, s: q.s ?? null, q });
        if (!passInv(c) || !passNote(c)) { hid++; continue; }
        c.fl = flowOf(c); out.push(c);
      }
    }
    return { list: out, hid };
  }
  const bandIdx = (bs, s) => (s == null ? -1 : bs.findIndex(b => s / 10000 >= b.lo && s / 10000 < b.hi));
  /** 카드가 놓일 줄: 칸 번호 · 'none'(호가 없음) · 'nor'(전세 호가 없음 — 투자금 기준) */
  const rowOf = (bs, c) => (c.v != null ? (bandIdx(bs, c.v) < 0 ? 'none' : bandIdx(bs, c.v)) : S.opts.axis === 'inv' && c.s != null ? 'nor' : 'none');

  /** 기록이 있는 달들 (최근부터) */
  function monthsAll() {
    const set = new Set();
    if (S.opts.trk && typeof Tracking !== 'undefined') Tracking.all().forEach(t => Object.keys(t.quotes || {}).forEach(y => { const v = t.quotes[y]; if (v && (v.s != null || v.r != null)) set.add(+y); }));
    else Object.values(S.items).forEach(it => Object.values(it.h || {}).forEach(H => Object.keys(H || {}).forEach(y => set.add(+y))));
    return [...set].filter(Boolean).sort((a, b) => b - a);
  }
  const cmpName = () => { let c = String(S.opts.cm || 'auto'); if (FL.is(c)) { if (FL.live()) return OpFlow.baseName(c); c = 'auto'; } return c === 'auto' ? '바로 전 기록' : /^m\d+$/.test(c) ? (c === 'm12' ? '1년 전' : `${c.slice(1)}개월 전`) : ymLabel(+c); };
  /** 비교 달과 비교: { d(만원), kind: up|dn|same|new|gone|none, prev, moved } — 투자금 기준이면 투자금 변동 */
  function cmpOf(c, bs) {
    if (S.opts.axis === 'real') return { kind: 'none' };                       // 실거래 판은 호가 비교 대신 직전 거래 대비(c.rlD)
    const p = c.q && c.q.prev, inv = S.opts.axis === 'inv';
    const pv = !p ? null : inv ? (p.s != null && p.r != null ? p.s - p.r : null) : p.s;
    const cv = c.sR || (inv && c.rR) ? null : inv ? c.inv : c.s;          // 실거래로 채운 값은 호가 비교에서 뺌
    if (!p || pv == null) return { kind: cv != null && p ? 'new' : 'none' };
    if (cv == null) return { kind: 'gone', prev: p, pv };
    const d = cv - pv, bi = bandIdx(bs, cv), pi = bandIdx(bs, pv);
    return { d, kind: d > 0 ? 'up' : d < 0 ? 'dn' : 'same', tiny: d !== 0 && Math.abs(d) < Math.abs(pv) * 0.01, prev: p, pv, moved: bi !== pi ? (bi < pi ? 'up' : 'dn') : '' };
  }
  /* 칸 안 정렬 */
  const SORTS = { sd: ['매매 높은 순', c => c.s, -1], sa: ['매매 낮은 순', c => c.s, 1], inv: ['투자금 적은 순', c => c.inv, 1], rate: ['전세가율 높은 순', c => c.rate, -1],
    hh: ['세대수 많은 순', c => +c.it.hh || null, -1], yr: ['신축 순', c => +c.it.yr || null, -1] };
  function sortCards(arr) {
    if (S.opts.axis === 'real') return arr.sort((a, b) => ((b.v ?? -Infinity) - (a.v ?? -Infinity)) || KO(a.it.nm, b.it.nm) || a.g - b.g);   // 실거래 판: 칸 안은 최근 거래가 높은 순
    const [, f, dir] = SORTS[S.opts.sort] || SORTS.sd;
    const k = (a, b) => { const x = f(a), y = f(b); if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1; return dir * (x - y); };
    return arr.sort((a, b) => k(a, b) || (b.s || 0) - (a.s || 0) || KO(a.it.nm, b.it.nm) || a.g - b.g);
  }

  /* ═════════ 국토부 실거래 (매매: 직거래 제외 · 전세: 월세 제외 · 취소 거래는 수집 때 이미 빠짐) ═════════
     지역마다 필요한 해만 한 번 불러와 기억해요. 평형은 전용㎡(내림)로 맞추고, 없으면 ±1㎡까지 같은 평형으로 봐요.
     단지는 네이버 단지 ↔ 실거래 단지 연결(it.key = 동|지번|단지명)로 찾아요 — 연결이 없으면 못 찾음 */
  const Real = (() => {
    // 2026.12 가볍게: 지역 전체를 정리해 두지 않고, 받은 자료(단지 이름으로 바로 찾을 수 있음)에서
    //   판에 있는 단지·평형의 거래만 필요할 때 꺼내 기억해 둠 (memo). 자료 자체는 Data 가 이미 기억하고 있어 복사하지 않음
    // 2026.12.25: 지역 전체가 아니라 판에 있는 단지의 거래만 읽음 (Data.loadKeys — 한 번 읽은 단지는 이 기기에 적어 둬서 다음부터 바로)
    const byCode = new Map(), busy = new Map();       // code → { from, keys: 받은 단지들, data: { sale: {연도: 자료}, rent }, memo: Map }
    let toasted = false;
    const ymOfD = (d) => Math.floor(d / 100);
    /** 지금 설정에 필요한 가장 이른 해 */
    function needFrom() {
      const fl = S.fill || DEF_FILL, base = S.opts.vm || nowYm();
      let back = S.opts.show && S.opts.show.real ? 12 : 0;
      if (S.opts.axis === 'real') back = Math.max(back, (+S.opts.rper || 3) + 4);   // 실거래 판: 기간 + 신고가를 볼 3달 앞
      if (fl.sr.on) back = Math.max(back, +fl.sr.per || 12);
      if (fl.rr.on) back = Math.max(back, +fl.rr.per || 12);
      return back ? Math.floor(ymAdd(base, -back) / 100) : 0;
    }
    const on = () => needFrom() > 0;
    /** 지역마다 지금 판에 있는 단지들 */
    function keysNow() {
      const m = new Map();
      for (const it of (S.opts.trk && typeof Tracking !== 'undefined' ? Tracking.all() : Object.values(S.items))) {
        if (!it || !it.code || !it.key) continue; let a = m.get(it.code); if (!a) m.set(it.code, a = new Set()); a.add(it.key);
      }
      return m;
    }
    const fresh = (c, from, ks) => { const b = byCode.get(c); if (!b || b.from > from) return false; if (ks) for (const k of ks) if (!b.keys.has(k)) return false; return true; };
    /** 아직 안 불러온 지역을 6곳씩 동시에 받고, 다 받으면 cb() 한 번 (오래 걸리면 가끔 중간에도). 다른 곳에서 받는 중인 지역은 그것이 끝날 때까지 기다림 */
    async function load(codes, cb, minFrom) {
      const nf = needFrom(), from = minFrom ? (nf ? Math.min(nf, minFrom) : minFrom) : nf; if (!from || typeof Data === 'undefined' || !Data.loadKeys) return;   // minFrom: 🏁 순위 칸처럼 더 오래 필요한 때
      const y = new Date().getFullYear(), K = keysNow(), NO = new Set();
      const want = [...new Set(codes)].filter(c => c && !fresh(c, from, K.get(c))); if (!want.length) return;
      let last = Date.now(), gap = 1500, i = 0, got = 0;
      const tt = !toasted && typeof U !== 'undefined' && U.toast ? setTimeout(() => { toasted = true; U.toast(`실거래 자료를 불러오는 중… (${want.length}개 지역)`); }, 900) : 0;
      const one = async (code) => {
        for (let n = 0; busy.has(code) && n < 4; n++) await busy.get(code);
        if (fresh(code, from, K.get(code))) return;                          // 그사이 다른 호출이 불러옴
        const old = byCode.get(code), ks = new Set([...(K.get(code) || NO), ...(old ? old.keys : NO)]), f0 = old ? Math.min(old.from, from) : from;
        const job = Data.loadKeys(code, [...ks], f0, y)
          .then(data => { byCode.set(code, { from: f0, keys: ks, data: ks.size > 300 ? only(data, ks) : data, memo: new Map() }); })
          .catch(e => { console.warn('[onepan] 실거래', code, e); byCode.set(code, { from: f0, keys: ks, data: { sale: {}, rent: {} }, memo: new Map() }); });
        busy.set(code, job); await job; busy.delete(code); got++;
        if (cb && Date.now() - last > gap) { last = Date.now(); gap *= 2; cb(); }      // 오래 걸리면 중간에 가끔만
      };
      const worker = async () => { while (i < want.length) await one(want[i++]); };
      await Promise.all([worker(), worker(), worker(), worker(), worker(), worker()]);
      clearTimeout(tt);
      if (cb && got) cb();                                                   // 다 받은 뒤 한 번
    }
    /** 지역 전체를 읽은 경우(단지가 300곳 넘을 때): 판에 있는 단지만 남김 → 나머지는 메모리에서 내려놓을 수 있게 */
    function only(data, ks) {
      const out = { sale: {}, rent: {} };
      for (const k of ['sale', 'rent']) for (const y in data[k]) { const d = data[k][y] || {}, o = out[k][y] = {}; for (const x of ks) if (d[x]) o[x] = d[x]; }
      return out;
    }
    const ready = (code, key) => { const b = byCode.get(code); return !!b && (!key || b.keys.has(key)); };
    /** 한 단지·평형의 거래 (최근부터). 직거래 빼고, 전용㎡(내림)가 같은 것 */
    function scan(box, kind, key, g) {
      const out = [], ym = box.data[kind] || {};
      for (const y in ym) {
        const ar = (ym[y] || {})[key]; if (!ar) continue;
        for (const ak in ar) {
          if (ak.endsWith('d') || Math.floor(parseFloat(ak)) !== g) continue;
          const f = ar[ak], yy = +y * 10000;
          const rk = /[nr]$/.test(ak) ? ak[ak.length - 1] : '';                      // 전세 신규(n)·갱신(r)
          for (let i = 0; i < f.length; i += 3) out.push({ d: yy + f[i], price: f[i + 2], floor: f[i + 1], rk });
        }
      }
      return out.length ? out.sort((x, z) => z.d - x.d) : null;
    }
    /** 같은 평형이 없으면 ±1㎡ 까지 */
    function listOf(it, g, kind) {
      const box = byCode.get(it.code); if (!box || !it.key) return null;
      const mk = `${kind}|${it.key}|${g}`;
      if (box.memo.has(mk)) return box.memo.get(mk);
      const a = scan(box, kind, it.key, g) || scan(box, kind, it.key, g - 1) || scan(box, kind, it.key, g + 1);
      box.memo.set(mk, a); return a;
    }
    /** base 달까지, per 개월 안의 가장 최근 거래 (없으면 null). 계산 기준(⚙)에 따라 전세는 신규 계약을, 매매는 4층 이상을 먼저 고름 */
    function latest(it, g, kind, base, per) {
      const a = listOf(it, g, kind); if (!a) return null;
      const hi = (base || nowYm()), lo = ymAdd(hi, -(+per || 12)), rank = kind === 'rent' ? Basis.rankRent : Basis.rankSale;
      let one = null; for (const t of a) { const ym = ymOfD(t.d); if (ym > hi) continue; if (ym < lo) break; if (rank(t)) return t; if (!one) one = t; }
      return one;
    }
    /** 가장 최근 매매 실거래 (실거래 대비 호가 % 용) */
    function of(it, g) { const a = listOf(it, g, 'sale'); return a && a[0] ? (Basis.noLow() && a.slice(0, 40).find(t => !Basis.isLow(t))) || a[0] : null; }
    /** 2026.12 🏁 순위: 판에 있는 단지의 달별 매매 건수 (모든 평형 · 직거래 빼고) → Map(단지키 → { YYYYMM: 건수 }) */
    function monthly(code) {
      const box = byCode.get(code); if (!box) return null;
      if (!box.memo.has('#mon')) box.memo.set('#mon', months(box.data.sale));
      return box.memo.get('#mon');
    }
    function months(sale) {
      const out = new Map(); sale = sale || {};
      for (const y in sale) {
        const yd = sale[y] || {};
        for (const key in yd) {
          const ar = yd[key]; let m = out.get(key);
          for (const ak in ar) {
            if (ak.endsWith('d')) continue;
            const f = ar[ak];
            for (let i = 0; i < f.length; i += 3) { if (!m) { m = {}; out.set(key, m); } const ym = +y * 100 + Math.floor(f[i] / 100); m[ym] = (m[ym] || 0) + 1; }
          }
        }
      }
      return out;
    }
    /** 🏁 순위의 '지역' 단위: 그 시군구의 모든 단지 달별 건수 (건수만 남기고 거래 자료는 바로 내려놓음) */
    const regM = new Map(), regReady = (code, from) => regM.has(code) && regM.get(code).from <= from, regionMonthly = (code) => (regM.has(code) ? regM.get(code).mon : null);
    async function loadRegions(codes, from) {
      const y1 = new Date().getFullYear(), todo = [...new Set(codes)].filter(c => c && !regReady(c, from)); let i = 0;
      const one = async (code) => {
        const sale = {};
        try {
          const ix = await Data.index(code), ys = ((ix && ix.y && ix.y.sale) || []).filter(y => y >= from && y <= y1);
          await Promise.all(ys.map(async y => { sale[y] = (await Data.peek(`sale/${code}/${y}.json`)) || {}; }));
        } catch (e) { console.warn('[onepan] 지역 거래', code, e); }
        regM.set(code, { from, mon: months(sale) });
        await new Promise(r => setTimeout(r, 0));                            // 지역마다 한 박자 쉬어 화면이 멈추지 않게
      };
      const worker = async () => { while (i < todo.length) await one(todo[i++]); };
      await Promise.all([worker(), worker(), worker(), worker()]);
    }
    const loadedFrom = (code) => (byCode.has(code) ? byCode.get(code).from : 0);
    return { load, ready, latest, of, on, list: (it, g) => listOf(it, g, 'sale'), monthly, loadedFrom, loadRegions, regReady, regionMonthly };
  })();
  /** 실거래 날짜 25.10 */
  const dShort = (d) => `${String(d).slice(2, 4)}.${String(d).slice(4, 6)}`;
  const dFull = (d) => String(d).replace(/(\d{4})(\d{2})(\d{2})/, '$1-$2-$3');
  /** 카드 금액 출처: { s: 'q'|'real'|'', r: 'q'|'alt'|'real'|'' , sTxt, rTxt } */
  function srcOf(c) {
    const q = c.q || {};
    return { s: c.sR ? 'real' : c.s != null ? 'q' : '', r: q.r != null ? 'q' : c.rAlt ? 'alt' : c.rR ? 'real' : '',
      sTxt: c.sR ? `실거래 ${dShort(c.sR.d)}` : c.s != null ? '호가' : c.sNo ? '최근거래 없음' : '호가 없음',
      rTxt: q.r != null ? '호가' : c.rAlt ? `${q.rAltYm % 100}월 호가` : c.rR ? `실거래 ${dShort(c.rR.d)}` : '전세 없음' };
  }

  const ymLabel = (ym) => `${Math.floor(ym / 100)}년 ${ym % 100}월`;
  const nowYm = () => { const d = new Date(); return d.getFullYear() * 100 + d.getMonth() + 1; };
  const rowId = (it, g) => `${it.code}|${it.key || `${it.dn || ''}||${it.nm}`}#${g}`;     // 아틀라스ID 칸 (수집 버튼이 그대로 돌려줌)
  /* ── 지역 이름 (2026.12 광역시 구분): 지역코드 앞 두 자리 = 시·도. 전국에 같은 이름이 있는 구(중구·남구·강서구 …)는 "부산 남구"처럼 시·도를 붙임 ── */
  const SIDO = { 11: '서울', 26: '부산', 27: '대구', 28: '인천', 29: '광주', 30: '대전', 31: '울산', 36: '세종', 41: '경기', 42: '강원', 51: '강원', 43: '충북', 44: '충남', 45: '전북', 52: '전북', 46: '전남', 47: '경북', 48: '경남', 50: '제주' };
  const SIDO_ORDER = ['11', '41', '28', '26', '27', '29', '30', '31', '36', '42', '51', '43', '44', '45', '52', '46', '47', '48', '50'];
  /* 2026.12 광주 고침: 2026년 7월 광주·전남이 "전남광주통합특별시"로 합쳐지면서 지역코드 앞자리가 12 로 바뀜
     (광주 5개 구 = 12210~12330, 전남 시·군 = 12110~12190 · 12710~12870). 앞 두 자리만 보면 광주가 "기타"로 빠져서,
     12xxx 는 뒤 세 자리로 광주(예전 29)·전남(예전 46)을 나눠 예전 시·도 칸에 넣음 */
  const sidoCode = (code) => {
    if (typeof RegFix !== 'undefined' && RegFix.sido2) return RegFix.sido2(code);
    const c = String(code || ''), k = c.slice(0, 2);
    if (k === '12') { const n = +c.slice(2, 5); return n >= 200 && n < 400 ? '29' : '46'; }
    return k;
  };
  const sidoKey = (code) => { const k = sidoCode(code); return k === '51' ? '42' : k === '52' ? '45' : k; };   // 강원·전북 새 코드는 예전 코드와 한 묶음
  const sidoOf = (code) => SIDO[sidoCode(code)] || '';
  let dupSet = new Set(), dupFrom = null;
  function dups() {
    if (dupFrom !== S.regMap) {
      dupFrom = S.regMap; const c = new Map();
      for (const r of S.regMap.values()) { const k = String(r[2] || ''); c.set(k, (c.get(k) || 0) + 1); }
      dupSet = new Set([...c].filter(([, n]) => n > 1).map(([k]) => k));
    }
    return dupSet;
  }
  /** 시군구 이름 그대로 (예: 남구 · 수원시 장안구) */
  const regRaw = (code) => (S.regMap.get(code) ? String(S.regMap.get(code)[2] || '') : String(code || ''));
  /** 화면·파일 이름용: 겹치는 이름이면 시·도를 붙임 (예: 부산 남구) */
  const regName = (code) => { const n = regRaw(code); return S.regMap.has(code) && dups().has(n) ? `${sidoOf(code)} ${n}` : n; };
  const regDup = (code) => S.regMap.has(code) && dups().has(regRaw(code));

  /** ② 결과 파일 읽기 → [{ n, g, s, sn, r, rn, sk }] */
  async function readResult(f) {
    const res = await NaverQuote.readFile(f);           // 수집 버튼 결과(.json/.xlsx) 읽기 — 시세트래킹 기록은 건드리지 않음
    const byId = new Map();
    for (const it of Object.values(S.items)) for (const g of Object.keys(it.ps || {})) byId.set(rowId(it, +g), { n: it.n, g: +g });
    const out = [], miss = [];
    for (const x of res.rows) {
      let hit = byId.get(String(x.id));
      if (!hit && x.n && S.items[x.n]) { const g = +(x.g ?? String(x.id).split('#')[1]); if (g) hit = { n: x.n, g: Math.floor(g) }; }
      if (!hit) { miss.push(x); continue; }
      out.push({ ...hit, s: x.s ?? null, sn: x.sn ?? null, r: x.r ?? null, rn: x.rn ?? null, sk: !!x.sk, ls: x.ls ?? null, lsd: x.lsd || '' });
    }
    const fail = [];
    for (const id of (res.skippedIds || [])) { const hit = byId.get(String(id)); if (hit) fail.push(hit); }
    return { ym: res.ym, at: res.at || '', rows: out, miss, skipped: res.skipped || 0, fail };   // skipped = 수집 버튼이 못 모은 줄(수집일 빈칸) — 지난 호가 그대로 둠
  }

  /** 네이버 단지 하나 → 저장할 단지 (평형 목록 포함) */
  function fromNaver(code, x) {
    const link = (x.a || []).find(([c]) => c === code);
    return { n: x.n, code, key: link ? link[1] : `${x.dn || ''}|${x.j || ''}|${x.nm || x.n}`, nm: x.nm, dn: x.dn || '', yr: +String(x.ua || '').slice(0, 4) || null,
      hh: x.hh || null, kind: x.t || '', ps: pyeongsOf(x), sel: [], q: {}, t: Date.now() };
  }

  /* ── ② 수집 결과 올리기: 미리보기 계산 · 달별 기록에 넣기 (PC 탭과 휴대폰 화면이 같이 씀) ── */
  function plan(res) {
    const ym = ymOfAt(res.at) || (+res.ym > 190000 ? +res.ym : 0) || nowYm();
    const keepAxis = S.opts.axis; S.opts.axis = 'sale';                       // 미리보기는 매매 호가 억대 기준
    const bs = bands(); S.opts.axis = keepAxis;
    const lab = (s) => { if (s == null) return '호가 없음'; const i = bandIdx(bs, s); return i < 0 ? '' : bs[i].label; };
    const before = (it, g) => { const H = hist(it, g); if (H[ym]) return H[ym]; const y = ymsOf(H).find(v => v < ym); return y ? H[y] : ((it.q || {})[g] || {}); };
    const pl = res.rows.map(x => {
      const it = S.items[x.n], old = it ? before(it, x.g) : {};
      const kind = old.s == null && x.s != null ? 'nw' : old.s != null && x.s != null && x.s !== old.s ? (x.s > old.s ? 'up' : 'dn') : (old.s != null && x.s == null ? 'gone' : 'same');
      const why = x.s == null ? (x.sn > 0 ? 'low' : 'none') : '';            // 매매 빈칸 이유: low = 저층·꼭대기 층만 · none = 매매 매물 없음
      return { x, it, old, kind, why, jit: jitOf(old.s, x.s, x.sn), move: lab(old.s) !== lab(x.s) };
    }).filter(p => p.it);
    const cnt = (k) => pl.filter(p => p.kind === k).length, moves = pl.filter(p => p.move).length;
    const had = pl.filter(p => hist(p.it, p.x.g)[ym]).length;
    const later = pl.filter(p => ymsOf(hist(p.it, p.x.g))[0] > ym).length;
    return { ym, bs, lab, pl, cnt, moves, had, later };
  }
  function applyRows(pl, ym, at, fname, noLog) {
      const cut = ymAdd(nowYm(), -Math.max(3, +S.opts.keep || 24));          // 보관 기간보다 오래된 달은 정리
      for (const p of pl) {
        const it = p.it, g = p.x.g;
        migrate(it); it.h = it.h || {};
        const H = it.h[g] = it.h[g] || {};
        const at1 = p.x.at || at;                                                   // 여러 파일을 합쳐 올리면 줄마다 자기 수집 시각
        H[ym] = recOf({ s: p.x.s, sn: p.x.sn, r: p.x.r, rn: p.x.rn, sk: p.x.sk || undefined, ls: p.x.ls ?? undefined, lsd: p.x.ls != null && p.x.lsd ? p.x.lsd : undefined, at: at1 });
        if (it.fl) { delete it.fl[g]; if (!Object.keys(it.fl).length) delete it.fl; }   // 이번에 모았으면 "수집 실패" 표시 지움
        Object.keys(H).forEach(y => { if (+y < cut) delete H[y]; });
        syncQ(it, g);
      }
      if (!noLog) S.opts.log = [{ at: at, ym, file: fname, n: pl.length }, ...(S.opts.log || [])].slice(0, 30);
      save(); saveOpts();
  }


  /* ── 수집 버튼 [지역 호가] 결과 (.xlsx · .json) — 2026.12 3단계 C2 ──
     [내 단지 호가] 결과와 달리 아틀라스ID 가 비어 있고, 지역 전체 단지 × 평형 묶음(59·74·84 …)이 한 줄씩 있어요.
     판에 있는 카드는 같은 평형 묶음 카드에 넣고, 판에 없는 단지·평형은 add 로 따로 돌려줌 (미리보기에서 골라 넣기) */
  const KIND_OF = { '아파트': 'A01', '분양권': 'B01', '재건축': 'A04' };
  const numOr = (v) => (v === '' || v == null || isNaN(+v) ? null : Math.round(+v));
  async function readRegion(f) {
    if (/\.json$/i.test(f.name)) {
      let j; try { j = JSON.parse(await f.text()); } catch (e) { return null; }
      if (!j || j.type !== 'atlas-naver-region-quotes' || !Array.isArray(j.rows)) return null;
      const at = j.local || j.at || '';
      return { at, ym: ymOfAt(at) || +j.ym || 0, rows: j.rows.map(x => ({ n: +x.n, exc: +x.exc || +x.bin || 0, sup: +x.sup || null, code: String(x.d || '').slice(0, 5), nm: x.nm || '', dn: x.dn || '', j: String(x.j || ''),
        yr: +x.yr || null, hh: +x.hh || null, kind: x.t || '', s: x.s ?? null, sn: x.sn ?? null, r: x.r ?? null, rn: x.rn ?? null, sk: !!x.sk, ls: x.ls ?? null, lsd: x.lsd || '' })).filter(x => x.n && x.exc) };
    }
    if (!/\.xlsx$/i.test(f.name)) return null;
    if (typeof needXLSX === 'function') await needXLSX();
    const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' }), ws = wb.Sheets[wb.SheetNames[0]];
    const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
    const h = aoa.findIndex(r => r.includes('법정동코드') && r.includes('네이버번호'));
    if (h < 1) return null;
    const head = aoa[h], top = aoa[h - 1], ci = (n) => head.indexOf(n);
    const idC = ci('아틀라스ID'), nC = ci('네이버번호'), body = aoa.slice(h + 1).filter(r => +r[nC]);
    if (!body.length || (idC >= 0 && body.some(r => String(r[idC] || '').trim()))) return null;     // 아틀라스ID 가 있으면 [내 단지 호가] 결과
    const dC = ci('수집일'), at = String((body.find(r => r[dC]) || [])[dC] || ''), ym = ymOfAt(at);
    if (!ym) return null;
    let gi = head.findIndex((x, i) => x === '매매' && String(top[i]).trim() === ymLabel(ym)); if (gi < 0) gi = head.indexOf('매매');
    if (gi < 0) return null;
    const c = { exc: ci('전용㎡'), nm: ci('단지명'), dn: ci('동'), yr: ci('연식'), hh: ci('세대수'), d: ci('법정동코드'), j: ci('지번'), k: ci('종류'), sk: ci('세낀'), ls: ci('세낀최저'), lsd: ci('세낀입주') };
    const g = (r, k) => (c[k] >= 0 ? r[c[k]] : '');
    return { at, ym, rows: body.filter(r => String(r[dC] || '').trim()).map(r => ({ n: +r[nC], exc: +g(r, 'exc') || 0, sup: null, code: String(g(r, 'd') || '').slice(0, 5), nm: String(g(r, 'nm') || ''), dn: String(g(r, 'dn') || ''), j: String(g(r, 'j') || ''),
      yr: +g(r, 'yr') || null, hh: +g(r, 'hh') || null, kind: KIND_OF[String(g(r, 'k')).trim()] || '', s: numOr(r[gi]), sn: numOr(r[gi + 1]), r: numOr(r[gi + 3]), rn: numOr(r[gi + 4]),
      sk: String(g(r, 'sk')).trim() === '세낀', ls: numOr(g(r, 'ls')), lsd: String(g(r, 'lsd') || '') })).filter(x => x.n && x.exc) };
  }
  /** 지역 호가 → 판의 카드 (같은 평형 묶음) + 판에 없는 것(add) */
  function fromRegion(rg) {
    const rows = [], add = [];
    for (const x of rg.rows) {
      const it = S.items[x.n], b = binOf(x.exc);
      const g = it ? (it.sel || []).filter(v => binOf(v) === b).sort((p, q) => Math.abs(p - x.exc) - Math.abs(q - x.exc))[0] : null;
      if (g) rows.push({ n: x.n, g, s: x.s, sn: x.sn, r: x.r, rn: x.rn, sk: x.sk, ls: x.ls, lsd: x.lsd });
      else add.push({ ...x, bin: b, has: !!it });
    }
    return { ym: rg.ym, at: rg.at, rows, miss: [], fail: [], skipped: 0, add, region: true };
  }

  /* ═════════ 여러 결과 파일 한 번에 올리기 · 변동 기록 (2026.12 2단계) ═════════
     readMany(files) → 파일마다 읽고, 같은 달끼리 합침 (같은 카드가 두 파일에 있으면 수집 시각이 늦은 값)
       · 이미 올린 파일(파일 이름 + 수집 시각이 올린 기록에 있음)은 건너뜀 — force 면 그래도 올림
       · fail = 수집 버튼이 못 모은 카드 (수집일 빈칸) → 지난 호가 그대로 두고 "⚠ 수집 실패" 표시
     applyMany → 달마다 기록에 넣고, 파일마다 올린 기록(S.opts.log), 바뀐 카드를 변동 기록(S.opts.chg, 최근 20번)에 남김 */
  /** 작은 흔들림: 1% 미만 변동이거나 매물이 1개뿐인 값 */
  const jitOf = (a, b, sn) => (a != null && b != null && a > 0 && Math.abs(b - a) / a < 0.01) || sn === 1;
  async function readMany(files, force) {
    const info = [], groups = new Map(), miss = [], fails = new Map(), seen = new Set(), adds = new Map();
    const logged = new Set((S.opts.log || []).map(l => `${l.file}|${l.at}`));
    for (const f of files) {
      let res;
      let rg = null; try { rg = await readRegion(f); } catch (e) { rg = null; }                  // [지역 호가] 결과면 그쪽으로
      if (rg) res = fromRegion(rg);
      else try { res = await readResult(f); } catch (e) { info.push({ name: f.name, err: String(e && e.message || e) }); continue; }
      const key = `${f.name}|${res.at}`;
      if (seen.has(key)) { info.push({ name: f.name, dup: 'twice' }); continue; }
      seen.add(key);
      if (!force && logged.has(key)) { info.push({ name: f.name, dup: 'before', at: res.at, n: res.rows.length }); continue; }
      const ym = ymOfAt(res.at) || (+res.ym > 190000 ? +res.ym : 0) || nowYm();
      const g = groups.get(ym) || { ym, at: '', rows: new Map() }; groups.set(ym, g);
      if (String(res.at) > g.at) g.at = String(res.at);
      for (const x of res.rows) {
        const k = `${x.n}#${x.g}`, pv = g.rows.get(k);
        if (!pv || String(res.at) >= String(pv.at)) g.rows.set(k, { ...x, at: res.at, file: f.name });
      }
      for (const x of res.fail || []) { const k = `${x.n}#${x.g}`; if (!fails.has(k)) fails.set(k, { ...x, at: res.at, file: f.name }); }
      res.miss.forEach(x => miss.push({ ...x, file: f.name }));
      (res.add || []).forEach(x => { const k = `${x.n}#${x.bin}`, pv = adds.get(k); if (!pv || String(res.at) >= String(pv.at)) adds.set(k, { ...x, at: res.at, file: f.name }); });
      info.push({ name: f.name, at: res.at, ym, n: res.rows.length, skipped: res.skipped || 0, fail: (res.fail || []).length, miss: res.miss.length, add: (res.add || []).length, region: !!res.region });
    }
    const out = [...groups.values()].sort((a, b) => a.ym - b.ym).map(g => ({ ym: g.ym, at: g.at, rows: [...g.rows.values()] }));
    const ok = new Set(out.flatMap(g => g.rows.map(x => `${x.n}#${x.g}`)));
    return { groups: out, info, miss, add: [...adds.values()], fail: [...fails.values()].filter(x => !ok.has(`${x.n}#${x.g}`) && S.items[x.n]) };
  }
  /** 달마다 미리보기 계산 + 합계 */
  function planMany(rd) {
    const plans = rd.groups.map(g => ({ ym: g.ym, at: g.at, P: plan(g) }));
    const pl = plans.flatMap(x => x.P.pl);
    const cnt = (k) => pl.filter(p => p.kind === k).length;
    return { plans, pl, cnt, moves: pl.filter(p => p.move).length, had: plans.reduce((a, x) => a + x.P.had, 0), later: plans.reduce((a, x) => a + x.P.later, 0),
      lab: plans.length ? plans[0].P.lab : (() => ''), yms: plans.map(x => x.ym) };
  }
  const nowStr = () => { const d = new Date(), p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };
  /** 올리기: 달별 기록 · 올린 기록 · 수집 실패 표시 · 변동 기록 */
  function applyMany(rd, pm) {
    FL.record(pm).catch(e => console.warn('[onepan] 시세 일지', e));                      // 카드마다 바뀐 값 (js/opflow.js)
    try { OpDay.record(pm); } catch (e) { console.warn('[onepan] 하루 한 줄', e); }      // 지역별 그날 평균 호가·매물 수 (달 기록을 덮어쓰기 전에 앞 값과 견줌)
    for (const x of pm.plans) applyRows(x.P.pl, x.ym, x.at, '', true);
    const okInfo = rd.info.filter(f => f.n != null && !f.dup && !f.err);
    S.opts.log = [...okInfo.map(f => ({ at: f.at, ym: f.ym, file: f.name, n: f.n })), ...(S.opts.log || [])].slice(0, 30);
    S.opts.upl = [...new Set([...rd.info.filter(f => f.n != null).map(f => f.name), ...(S.opts.upl || [])])].slice(0, 800);   // 올린(또는 이미 올린) 결과 파일 이름 — 📁 폴더에서 새 결과만 고를 때 씀
    const day = nowStr().slice(0, 10), fails = [];
    for (const x of rd.fail) {
      const it = S.items[x.n]; if (!it) continue;
      (it.fl = it.fl || {})[x.g] = day;
      fails.push({ n: x.n, g: x.g, old: ((it.q || {})[x.g] || {}).s ?? null });
    }
    recordChange(pm, okInfo.map(f => f.name), fails);
    save(); saveOpts();
  }
  /* 변동 기록 S.opts.chg = [{ id, at, files, yms, n, c:{nw,up,dn,gone,same,mv,fail}, rows:[[네이버번호, 평형, 이전 매매, 새 매매, kind, 억대이동 0/1, 달, 새 매물수, 이전 매물수, 빈칸 이유]] }] — 바뀐 카드만, 최근 20번 */
  const CHG_N = 20, CHG_ROWS = 3000;
  function recordChange(pm, files, fails) {
    const c = { nw: 0, up: 0, dn: 0, gone: 0, same: 0, mv: 0, fail: fails.length }, rows = [];
    for (const x of pm.plans) for (const p of x.P.pl) {
      c[p.kind] = (c[p.kind] || 0) + 1; if (p.move) c.mv++;
      if (p.kind === 'same' && !p.move) continue;
      rows.push([p.it.n, p.x.g, p.old.s ?? null, p.x.s ?? null, p.kind, p.move ? 1 : 0, x.ym, p.x.sn ?? null, p.old.sn ?? null, p.why || '']);
    }
    for (const f of fails) rows.push([f.n, f.g, f.old, null, 'fail', 0, 0, null, null, '']);
    S.opts.chg = [{ id: Date.now(), at: nowStr(), files, yms: pm.yms, n: pm.pl.length + fails.length, c, rows: rows.slice(0, CHG_ROWS) }, ...(Array.isArray(S.opts.chg) ? S.opts.chg : [])].slice(0, CHG_N);
  }
  /** 가장 최근 올리기의 바뀐 카드 → Map(`번호#평형` → row) */
  function chgLatest() {
    const e = Array.isArray(S.opts.chg) && S.opts.chg[0];
    return e ? { e, map: new Map(e.rows.map(r => [`${r[0]}#${r[1]}`, r])) } : null;
  }

  return { KO, Real, srcOf, dShort, dFull, saveFill, FILL_PER, RFB_PER, DEF_FILL, FKEY, S, KEY, SEOUL, GG, DEF_ORDER, DEF_OPTS, load, ymOfAt, ymAdd, ymShort, hist, ymsOf, recOf, migrate, syncQ, pickView, pickCmp, rentAlt, viewQ, enrich, noteOf, setNote, passNote, passInv, save, saveOpts, bands, fmt, columns, binOf, eok, KIND, nvLink, pyeongsOf, fromFinder, passItem, passG, trkCards, cards, bandIdx, rowOf, monthsAll, cmpName, cmpOf, SORTS, sortCards, ymLabel, nowYm, rowId, regName, readResult, fromNaver, plan, applyRows, OKEY,
    SIDO, SIDO_ORDER, sidoCode, sidoKey, sidoOf, regRaw, regDup, jitOf, readMany, planMany, applyMany, chgLatest, nowStr, readRegion, fromRegion, FL, flowOf, flowGroups, flowReady, flowPick, flowCheap, snK, flowCards, amtD, eok2 };
})();

/* ─────────────────────────────────────────────────────────
   OpDay — 호가 하루 한 줄 (2026.12.24)
   한판정리에 호가를 올릴 때마다 지역별로 "그날의 평균 호가 · 매물 수"만 한 줄 남김 (같은 달에 여러 번 올리면 달 기록은 덮어쓰지만 이 줄은 쌓임)
   저장 'apt.opDay.v1' = { 지역코드: { 20261224: [84㎡ 평균 매매, 84 전세, 59 매매, 59 전세, 매매 매물 수 합, 전세 매물 수 합, 카드 수, 앞 수집 대비 매매 변화%, 전세 변화%] } } (만원)
     · 변화% = 같은 단지·평형끼리 바로 앞에 적혀 있던 값과 견준 가운데값
     · 지역마다 최근 60일은 모두, 그 앞은 7일에 하나씩, 최대 150줄
   개인 자료라 동기화(내 계정)에만 들어가고 공개 저장소에는 올라가지 않음
   ───────────────────────────────────────────────────────── */
const OpDay = (() => {
  const K = 'apt.opDay.v1'; let mem = null;
  const all = () => mem || (mem = Store.get(K, {}) || {}), avg = (a) => (a.length ? Math.round(a.reduce((s, v) => s + v, 0) / a.length) : null), mid = (a) => { if (!a.length) return null; const b = [...a].sort((x, y) => x - y), n = b.length >> 1; return +(b.length % 2 ? b[n] : (b[n - 1] + b[n]) / 2).toFixed(2); };
  const dayOf = (at) => { const m = /(\d{4})-(\d{2})-(\d{2})/.exec(String(at || '')); return m ? +(m[1] + m[2] + m[3]) : U.today(); };
  /** 올리기 계획(planMany 결과) → 지역·날짜마다 한 줄 */
  function record(pm) {
    const by = new Map();
    for (const pl of pm.plans || []) for (const p of pl.P.pl) {
      const it = p.it, x = p.x, old = p.old || {}, code = String(it.code || '').slice(0, 5); if (!/^\d{5}$/.test(code)) continue;
      const k = `${code}|${dayOf(x.at || pl.at)}`, o = by.get(k) || by.set(k, { s84: [], r84: [], s59: [], r59: [], sn: 0, rn: 0, n: 0, ds: [], dr: [] }).get(k), b = x.g >= 80 && x.g <= 86 ? '84' : x.g >= 55 && x.g <= 62 ? '59' : '';
      o.n++; if (x.sn > 0) o.sn += +x.sn; if (x.rn > 0) o.rn += +x.rn;
      if (b && x.s > 0) o['s' + b].push(x.s); if (b && x.r > 0) o['r' + b].push(x.r);
      if (x.s > 0 && old.s > 0 && Math.abs(x.s / old.s - 1) < .5) o.ds.push((x.s / old.s - 1) * 100); if (x.r > 0 && old.r > 0 && Math.abs(x.r / old.r - 1) < .5) o.dr.push((x.r / old.r - 1) * 100);
    }
    if (!by.size) return; const A = all();
    for (const [k, o] of by) { if (o.n < 3) continue; const [c, d] = k.split('|'), M = A[c] = A[c] || {}, prev = M[d];
      if (prev && prev[6] > o.n * 1.5) continue;                       // 같은 날 일부만 다시 올린 것이면 먼저 올린 전체 값을 남김
      M[d] = [avg(o.s84), avg(o.r84), avg(o.s59), avg(o.r59), o.sn || null, o.rn || null, o.n, o.ds.length >= 5 ? mid(o.ds) : null, o.dr.length >= 5 ? mid(o.dr) : null]; trim(M); }
    Store.set(K, A);
  }
  function trim(M) {
    const ds = Object.keys(M).map(Number).sort((a, b) => b - a), T = (d) => new Date(Math.floor(d / 10000), Math.floor(d / 100) % 100 - 1, d % 100).getTime(), t0 = T(ds[0]); let last = Infinity;
    ds.forEach((d, i) => { const t = T(d); if (i >= 150 || (t0 - t > 60 * 864e5 && last - t < 7 * 864e5)) { delete M[d]; return; } last = t; });
  }
  const of = (code) => { const M = all()[code] || {}; return Object.keys(M).map(Number).sort((a, b) => a - b).map(d => { const [s84, r84, s59, r59, sn, rn, n, ds, dr] = M[d]; return { d, s84, r84, s59, r59, sn, rn, n, ds, dr }; }); };
  return { record, of, codes: () => Object.keys(all()), reload: () => { mem = null; }, KEY: K };
})();
