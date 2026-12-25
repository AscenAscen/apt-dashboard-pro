/* ─────────────────────────────────────────────────────────
   smapauto.js — [시세지도]에 시세를 저절로 채우는 부분 (2026.12.25)
   시세지도에 내가 적은 호가가 없는 평형에 ① 시세트래킹에 적은 호가 → ② 한판정리 호가 → ③ 국토부 최근 실거래 순으로 값을 찾아 줍니다.
   · 화면에서만 계산하고 어디에도 저장하지 않음 (apt.smap.v1 에는 직접 적은 것만 들어감)
   · 석 달 넘게 묵은 호가보다 그 뒤에 신고된 실거래가 있으면 실거래를 씀
   · 실거래는 시·도마다 요약 파일 하나(data/cx/시도.json)라 어느 지역을 열어도 가벼움. 계산 기준(신규 전세·1~3층 빼기)은 js/data.js Basis 를 따름
   · 네이버 단지 목록이 없는 시군구는 실거래 단지를 만들어 주고, 위치는 지번 주소로 찾음 (카카오 정책상 좌표는 이번 접속 동안만 기억)

   SmapAuto.load(지역코드들) → 새로 읽은 것이 있으면 true
   SmapAuto.of(단지, { vm: 기준 달(0=최신), au: 'all'|'q'|'x', per: 실거래 기간(달), old: 흐리게 }) → Map(평형 → 줄) | null
     줄 = { q: { s, r, sk, src: { s, r }, sd, rd, rym }, ym, dim, au: { s, r }, hs: 달별 호가(변동 계산용) }
     출처(src·au) = 't' 시세트래킹 · 'o' 한판정리 · 'o3' 지난달 한판 전세 · 'x' 실거래
   SmapAuto.complexes(지역코드) → 실거래 단지 목록(위치 없음) · SmapAuto.locate(단지들, 찾을 때마다, 계속할지) → 위치 찾기 (6곳씩)
   ───────────────────────────────────────────────────────── */
const SmapAuto = (() => {
  const T = new Date(), NOW_YM = T.getFullYear() * 100 + T.getMonth() + 1;
  const ymAdd = (ym, k) => { let y = Math.floor(ym / 100), m = (ym % 100) + k; while (m < 1) { m += 12; y--; } while (m > 12) { m -= 12; y++; } return y * 100 + m; };
  const OLD_Q = 2, OLD_X = 6, FRESH = 3;                 // 호가는 2달 · 실거래는 6달이 넘으면 흐리게 / 석 달 안의 호가가 실거래보다 먼저

  /* ── 국토부 실거래 요약 ── */
  const real = new Map();                                // 지역코드 → Map(단지키 → { yr, hh, n, g: Map(평형 → { s, sd, sf, r, rd, rk }) })
  let ver = 0;
  async function load(codes) {
    const by = new Map();
    for (const c of new Set(codes)) { if (!c || real.has(c)) continue; const sd = String(c).slice(0, 2); if (!by.has(sd)) by.set(sd, []); by.get(sd).push(String(c)); }
    if (!by.size) return false;
    let got = false;
    await Promise.all([...by].map(async ([sd, cs]) => {
      const j = await Data.cx(sd).catch(() => null);
      if (!j || !Array.isArray(j.rows)) { if (Data.forget) Data.forget(`cx/${sd}.json`); return; }      // 못 받았으면 다음에 다시
      const c = {}; (j.cols || []).forEach((k, i) => { c[k] = i; });
      const want = new Map(cs.filter(x => !real.has(x)).map(x => [x, new Map()]));
      for (const r of j.rows) {
        const m = want.get(r[0]); if (!m) continue;
        const v = Real.cxVals(r, c); if (!v.sale) continue;
        let x = m.get(r[1]); if (!x) m.set(r[1], x = { yr: r[3] || null, hh: r[4] || null, n: 0, g: new Map() });
        x.n += r[9] || 0;
        x.g.set(+r[2], { s: v.sale, sd: v.saleD, sf: v.floor, r: v.rent || null, rd: v.rentD || 0, rk: v.rk, n: r[9] || 0 });
      }
      want.forEach((m, code) => { real.set(code, m); got = true; });
    }));
    if (got) ver++;
    return got;
  }
  const has = (code) => real.has(code);

  /* ── 시세트래킹에 적은 호가 ── */
  let trRaw = null, trV = 0, trIx = new Map();           // '지역|단지키' · 'nv:네이버번호' → Map(평형 → 달별 호가)
  function track() {
    const raw = typeof Tracking === 'undefined' ? '' : Store.raw('apt.tracking.v1');
    if (raw === trRaw) return trIx;
    trRaw = raw; trV++; trIx = new Map();
    const put = (k, g, q) => { let m = trIx.get(k); if (!m) trIx.set(k, m = new Map()); if (!m.has(g)) m.set(g, q); };
    if (raw) for (const it of Tracking.all()) {
      if (!it || !it.quotes || !it.code || !it.key || ((it.folders || [it.folder]).filter(Boolean).length && typeof Welcome !== 'undefined' && Welcome.isEx && Welcome.isEx(it))) continue;      // 처음 보여 주는 예시 단지는 뺌
      put(`${it.code}|${it.key}`, +it.g, it.quotes); if (it.nv) put('nv:' + it.nv, +it.g, it.quotes);
    }
    return trIx;
  }
  /* ── 한판정리 호가 ── */
  let opRaw = null, opV = 0, opAll = null;
  function onepan() {
    const raw = Store.raw('apt.onepan.v1');
    if (raw !== opRaw) { opRaw = raw; opV++; const v = Store.view('apt.onepan.v1', null); opAll = v && typeof v === 'object' ? v : null; }
    return opAll;
  }

  /** 달별 호가에서 기준 달까지의 가장 최근 매매·전세 */
  function pick(H, vm) {
    if (!H) return null;
    let s = null, sy = 0, r = null, ry = 0, sk = false;
    for (const y0 in H) {
      const y = +y0, q = H[y0]; if (!y || !q || (vm && y > vm)) continue;
      if (q.s != null && y > sy) { s = q.s; sy = y; sk = !!q.sk; }
      if (q.r != null && y > ry) { r = q.r; ry = y; }
    }
    return sy || ry ? { s, sy, r, ry, sk, H } : null;
  }
  /** 평형이 꼭 같은 것이 없으면 ±1㎡ (한판정리와 같은 규칙) */
  const near = (m, g, gs) => (m ? m.get(g) || (!gs || !gs.has(g - 1) ? m.get(g - 1) : null) || (!gs || !gs.has(g + 1) ? m.get(g + 1) : null) || null : null);      // gs: 옆 평형도 이 단지에 따로 있으면 빌려 오지 않음

  const memo = new Map();                                // 단지 id → { k, m }
  function of(cx, o) {
    const useQ = o.au !== 'x', useX = o.au !== 'q', op = useQ ? onepan() : null, tr = useQ ? track() : null;
    const k = `${ver}|${opV}|${trV}|${o.vm || 0}|${o.au}|${o.per}|${o.old ? 1 : 0}`, hit = memo.get(cx.id);
    if (hit && hit.k === k && hit.cx === cx) return hit.m;
    const m = calc(cx, o, op, tr, useX); memo.set(cx.id, { k, cx, m }); return m;
  }
  function calc(cx, o, op, tr, useX) {
    const links = cx.a || [], vm = o.vm || 0, base = vm || NOW_YM;
    /* 단지에 이어진 자료 모으기 */
    let X = null;
    if (useX) for (const [code, key] of links) { const x = real.get(String(code)); const c = x && x.get(key); if (!c) continue; if (!X) X = c.g; else { X = new Map(X); c.g.forEach((v, g) => { const a = X.get(g); if (!a || v.sd > a.sd) X.set(g, v); }); } }
    let Q = null, O = null;
    if (tr) { for (const [code, key] of links) { const a = tr.get(`${code}|${key}`); if (a) Q = Q ? new Map([...a, ...Q]) : a; } const b = tr.get('nv:' + cx.n); if (b) Q = Q ? new Map([...b, ...Q]) : b; }
    const it = op && !cx.custom ? op[String(cx.n)] : null;
    if (it && it.h) { O = new Map(); for (const g in it.h) O.set(+g, it.h[g]); }
    if (!X && !Q && !O) return null;
    /* 줄이 될 평형: 단지 평형 + (어느 평형과도 ±1㎡ 안에 없는) 자료의 평형 */
    const gs = new Set((cx.ps || []).map(p => p.g));
    for (const src of [X, Q, O]) if (src) for (const g of src.keys()) if (!gs.has(g) && !gs.has(g - 1) && !gs.has(g + 1)) gs.add(g);
    const lo = ymAdd(base, -(+o.per || 24)), fr = ymAdd(base, -FRESH), out = new Map();
    for (const g of gs) {
      const t = Q && pick(near(Q, g, gs), vm), p = O && pick(near(O, g, gs), vm);
      const x = X && near(X, g, gs); const xs = x && x.sd ? Math.floor(x.sd / 100) : 0, okS = x && xs >= lo && xs <= base;
      const xr = x && x.r && (vm ? !!x.rd && Math.floor(x.rd / 100) <= vm : true) && (!x.rd || Math.floor(x.rd / 100) >= lo);      // 날짜를 모르는 전세(갱신)는 1년 안 거래 → '최신'일 때만
      /* 매매: 석 달 안의 호가 → 실거래 → 묵은 호가 */
      let s = null, ss = '', sy = 0, sk = false, sd = 0, hs = null;
      const qs = t && t.sy ? ['t', t] : p && p.sy ? ['o', p] : null, q2 = qs && qs[0] === 't' && p && p.sy && t.sy < fr && p.sy > t.sy ? ['o', p] : qs;
      if (q2 && (q2[1].sy >= fr || !okS || xs < q2[1].sy)) { ss = q2[0]; s = q2[1].s; sy = q2[1].sy; sk = q2[1].sk; hs = q2[1].H; } else if (okS) { ss = 'x'; s = x.s; sy = xs; sd = x.sd; }
      /* 전세도 같은 순서 */
      let r = null, rs = '', ry = 0, rd = 0;
      const qr = t && t.ry ? ['t', t] : p && p.ry ? ['o', p] : null, xry = xr && x.rd ? Math.floor(x.rd / 100) : 0;
      if (qr && (qr[1].ry >= fr || !xr || (xry && xry < qr[1].ry))) { ry = qr[1].ry; r = qr[1].r; rs = qr[0] === 'o' && sy && ss === 'o' && ry < sy ? 'o3' : qr[0]; } else if (xr) { rs = 'x'; r = x.r; rd = x.rd || 0; ry = xry; }
      if (s == null && r == null) continue;
      const q = { s, r, src: {} }; if (ss) q.src.s = ss; if (rs) q.src.r = rs; if (sk) q.sk = true; if (sd) { q.sd = sd; q.sf = x.sf; } if (rd) q.rd = rd; if (rs === 'o3') q.rym = ry;
      const main = ss || rs, y = sy || ry || base;
      const dim = !!o.old && (main === 'x' ? !!(sy || ry) && y < ymAdd(base, -OLD_X) : vm ? y !== vm : y < ymAdd(NOW_YM, -OLD_Q));
      out.set(g, { q, ym: y, ry, dim, au: { s: ss, r: rs }, hs });
    }
    return out.size ? out : null;
  }
  /** 실거래가 신고된 건수 (여러 평형 중 많이 거래된 것부터 보일 때) */
  function trades(cx, g) { let n = 0; for (const [code, key] of cx.a || []) { const c = real.get(String(code)), x = c && c.get(key), v = x && near(x.g, g); if (v) n += v.n || 0; } return n; }

  /* ── 네이버 목록이 없는 지역: 실거래 단지 ── */
  const cxs = new Map();                                 // 지역코드 → [단지…]
  async function complexes(code) {
    if (cxs.has(code)) return cxs.get(code);
    await load([code]); const m = real.get(code); if (!m) return [];
    const list = [];
    for (const [key, x] of m) {
      const p = Data.parseKey(key), yr = x.yr || null, id = `r:${code}|${key}`;
      list.push({ id, n: id, code, key, nm: String(p.name || key).replace(/\(\d+(?:-\d+)?\)$/, ''), dn: p.dong || '', dc: '', gu: '', kind: 'A01', hh: x.hh, yr, ym: yr ? String(yr).slice(2) : '', lat: null, lng: null,
        ps: [...x.g.keys()].sort((a, b) => a - b).map(g => ({ g, exc: g, sup: null, hh: 0, types: [], py: CONFIG.toPyeong(g) })), rd: '', j: p.jibun || '', dosi: /도시형|생활형/.test(p.name || ''), a: [[code, key]], real: true, tn: x.n });
    }
    cxs.set(code, list); return list;
  }
  /** 위치 찾기: 6곳씩 동시에 (세대수 큰 단지부터 줄 세워 넘겨 줄 것). 동 가운데로만 찾아지는 단지는 엉뚱한 곳이라 뺌 */
  async function locate(list, onSome, alive) {                      // alive(단지) 가 false 면 그 단지는 건너뜀 (지역을 떠났을 때)
    const r = await Kit.regions(); let i = 0;
    const one = async (cx) => {
      const R = r.get(cx.code) || [];
      const p = await KMap.geocode({ code: cx.code, key: cx.key, sido: R[1] || '', sgg: R[2] || '', dong: cx.dn, jibun: cx.j, name: cx.nm }).catch(() => null);
      if (p && p.exact !== false) { cx.lat = p.lat; cx.lng = p.lng; } else { cx.nf = Date.now(); cx.nt = (cx.nt || 0) + 1; }      // 못 찾음 (잠깐의 통신 문제일 수도 있어 5분 뒤 한 번만 더)
      onSome(cx);
    };
    const worker = async () => { while (i < list.length) { const cx = list[i++]; if (alive(cx)) await one(cx); } };
    await Promise.all(Array.from({ length: 6 }, worker));
  }
  /** 시세트래킹·한판정리·실거래 자료가 바뀌면 달라지는 글자 (라벨을 다시 만들지 정할 때) */
  const sig = () => { track(); onepan(); return `${ver}|${opV}|${trV}`; };
  return { load, has, of, sig, trades, complexes, locate, OLD_X, _real: real };
})();
