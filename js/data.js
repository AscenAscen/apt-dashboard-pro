/* ─────────────────────────────────────────────────────────
   data.js — 데이터 읽기 + 공통 계산/도구
   (화면과 무관한 기능은 모두 여기 있습니다)

   데이터 파일 구조
     data/regions.json              [[지역코드, 시도, 시군구, 등급], …]
     data/index/{지역코드}.json      { c: {단지키: 건축년도}, y: {sale:[연도…], rent:[연도…]} }
     data/sale/{지역코드}/{연도}.json  { 단지키: { 면적키: [월일,층,금액, 월일,층,금액, …] } }
     data/rent/…                    (전세, 구조 동일)
     단지키 = "동|지번|단지명",  면적키 = 전용면적(매매: 끝에 d 가 붙으면 직거래 · 전세: n 신규 계약 · r 갱신 계약, 없으면 모름),  금액 단위 = 만원
     data/salex/{지역코드}/{연도}.json  매매 덧붙임(동·등기·법인), data/cancel/{지역코드}.json 취소된 매매 (2026.12.24)
   ───────────────────────────────────────────────────────── */
/** 엑셀 라이브러리(약 880KB)는 처음부터 읽지 않고, 엑셀을 저장·읽을 때 한 번만 불러옵니다. */
let _xlsxP = null;
function needXLSX() {
  if (typeof XLSX !== 'undefined') return Promise.resolve();
  if (!_xlsxP) _xlsxP = new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = 'lib/xlsx.full.min.js';
    s.onload = () => res(); s.onerror = () => { _xlsxP = null; rej(new Error('엑셀 기능(lib/xlsx.full.min.js)을 불러오지 못했습니다.')); };
    document.head.appendChild(s);
  });
  return _xlsxP;
}

const Data = (() => {
  const cache = new Map();

  /* 속도·요청 수: 자료 파일은 "수집 시각(status.json)" 을 주소 뒤에 붙여 받습니다.
     → 수집으로 자료가 바뀌면 주소가 달라져 새로 받고, 안 바뀌었으면 브라우저에 저장된 것을 그대로 씁니다(요청 0번).
     예전엔 { cache: 'no-cache' } 라서 새로고침할 때마다 파일 하나하나를 서버에 "바뀌었어요?" 하고 물어봤습니다. */
  let verP = null;
  function dataVer() {
    if (!verP) verP = getJson('status.json', null)
      .then(j => (j && (j.updatedAt || j.lastUpdate) ? encodeURIComponent(String(j.updatedAt || j.lastUpdate)) : String(Math.floor(Date.now() / 600000))))
      .catch(() => String(Math.floor(Date.now() / 600000)));
    return verP;
  }
  /* 2026.12 바뀐 파일만 다시 받기: 자료 사이트가 배포할 때 만드는 ver.json(파일마다 내용 지문)을 먼저 한 번 읽고,
     파일 주소 뒤에 그 파일의 지문을 붙입니다 → 내용이 같으면 주소도 같아서 저장해 둔 것을 그대로 씀(요청 0번).
     ver.json 이 없거나 목록에 없는 파일은 예전처럼 수집 시각을 붙임. 오래된 해 실거래는 지역마다 묶은 지문(sale/코드/old). */
  let mapP = null;
  function verMap() {
    if (!mapP) mapP = fetch(`${CONFIG.DATA_URL}/ver.json?t=${Math.floor(Date.now() / 60000)}`, { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null)).catch(() => null);
    return mapP;
  }
  async function withVer(path) {
    const m = await verMap();
    if (m && m.f) {
      let v = m.f[path];
      if (!v) { const t = /^(sale|rent|salex)\/(\d{5})\/(\d{4})\.json$/.exec(path); if (t && (t[1] === 'salex' || +t[3] < (m.y0 || 0))) v = m.f[`${t[1]}/${t[2]}/old`]; }
      if (v) return `${CONFIG.DATA_URL}/${path}?v=${v}`;
    }
    return `${CONFIG.DATA_URL}/${path}?v=${await dataVer()}`;
  }

  function getJson(path, fallback) {
    if (!cache.has(path)) {
      const p = path === 'status.json'
        ? fetch(`${CONFIG.DATA_URL}/${path}`, { cache: 'no-cache' })
        : withVer(path).then(u => fetch(u));
      cache.set(path, p.then(r => (r.ok ? r.json() : fallback)).catch(() => fallback));
    }
    return cache.get(path);
  }

  /** 네이버 단지 목록(data/naver/○○.json) — 지문이 같으면 저장해 둔 것을 그대로 씀.
      예전에는 주소에 시각(?t=…)을 붙여, 켤 때마다(10분이 지나면) 107개 3.7MB 를 다시 받았음. 바뀐 파일만 새로 받게 함 (2026.12.24) */
  const naver = (file) => withVer(`naver/${file}`).then(u => fetch(u)).then(r => (r.ok ? r.json() : null)).catch(() => null);

  /** 있을 수도 없을 수도 있는 파일: 지문 표(ver.json)에 없으면 요청하지 않고 fallback (없는 파일을 불러 404 를 남기지 않게, 2026.12.24) */
  async function opt(path, fallback) {
    const m = await verMap(), t = /^salex\/(\d{5})\//.exec(path);
    if (m && m.f && !(t ? m.f[`salex/${t[1]}/old`] : m.f[path])) return fallback;
    return getJson(path, fallback);
  }

  const regions = () => getJson('regions.json', []);
  const status = () => getJson('status.json', null);
  const index = (code) => getJson(`index/${code}.json`, { c: {}, y: { sale: [], rent: [] } });

  /** 한 지역의 여러 해 파일을 읽어 { sale: {연도: 자료}, rent: {…} } 로 돌려줌 */
  async function loadYears(code, fromYear, toYear) {
    room(code);
    const idx = await index(code);
    const out = { sale: {}, rent: {} };
    const jobs = [];
    for (const kind of ['sale', 'rent']) {
      for (const y of idx.y[kind] || []) {
        if (y >= fromYear && y <= toYear) {
          jobs.push(getJson(`${kind}/${code}/${y}.json`, {}).then(d => { out[kind][y] = d; }));
        }
      }
    }
    await Promise.all(jobs);
    return out;
  }

  /* 기억해 두는 지역 수에 상한: 최근에 본 8개 지역의 해별 파일만 남김 (2026.12.25: 예전엔 여러 지역을 훑을수록 끝없이 쌓여 메모리가 수백 MB~GB 까지 커졌음.
     내려놓은 지역은 다시 볼 때 기기에 저장해 둔 파일에서 바로 읽음) */
  const seen = [];
  function room(code) {
    const i = seen.indexOf(code); if (i >= 0) seen.splice(i, 1); seen.push(code);
    while (seen.length > 8) { const old = seen.shift(); for (const k of [...cache.keys()]) if (k.startsWith(`sale/${old}/`) || k.startsWith(`rent/${old}/`)) cache.delete(k); }
  }

  /* ── 내 단지 몇 곳의 거래만 (2026.12.25) ──
     loadYears 는 지역 전체의 해별 파일(지역마다 14개 · 약 1MB)을 읽음. 시세트래킹처럼 "몇 단지"만 필요할 때는 그 단지의 거래만 잘라
     이 기기(IndexedDB 'apt-cache')에 파일 지문과 함께 적어 두고, 지문이 바뀐 파일만 다시 읽음 → 접속할 때마다 수십 MB 를 읽던 것이 거의 0
     돌려주는 모양은 loadYears 와 같음 (달라고 한 단지 말고 다른 단지도 섞여 있을 수 있으니 eachTrade 에 단지 거르기를 꼭 넣을 것) */
  let cdb = null; const cut = new Map(), fly = new Map();
  const openC = () => cdb || (cdb = new Promise((res) => {
    try { const r = indexedDB.open('apt-cache', 1); r.onupgradeneeded = () => r.result.createObjectStore('tr'); r.onsuccess = () => res(r.result); r.onerror = r.onblocked = () => res(null); } catch (e) { res(null); }
  }));
  const cutOf = (code) => { if (!cut.has(code)) cut.set(code, openC().then(d => (d ? new Promise(r => { const q = d.transaction('tr').objectStore('tr').get(code); q.onsuccess = () => r(q.result); q.onerror = () => r(null); }) : null)).then(x => (x && x.f ? x : { f: {} })).catch(() => ({ f: {} }))); return cut.get(code); };
  const keepCut = (code, R) => openC().then(d => { if (d) d.transaction('tr', 'readwrite').objectStore('tr').put(R, code); }).catch(() => {});
  /** 파일 하나를 잠깐만 (동시에 여러 곳이 부르면 한 번만 받고, 다 쓰면 잊음). 못 받으면 null */
  function once(path, hold) {                                        // hold: 이만큼은 기억해 둠 (같은 지역의 다른 단지를 이어서 볼 때 다시 안 읽게)
    if (cache.has(path)) return cache.get(path);
    let f = fly.get(path); if (!f) { f = { p: withVer(path).then(u => fetch(u)).then(r => (r.ok ? r.json() : null)).catch(() => null) }; fly.set(path, f); }
    f.till = Math.max(f.till || 0, Date.now() + (hold || 1500)); f.p.then(sweep);
    return f.p;
  }
  let sweepT = null;
  function sweep() { if (sweepT) return; sweepT = setTimeout(() => { sweepT = null; const now = Date.now(); for (const [k, f] of fly) if (f.till < now) fly.delete(k); if (fly.size) sweep(); }, 2000); }
  const verOf = (path) => withVer(path).then(u => u.slice(u.indexOf('?v=') + 3));
  async function loadKeys(code, keys, fromYear, toYear, hold) {
    const want = [...new Set(keys)]; if (want.length > 300) return loadYears(code, fromYear, toYear);
    const [R, iv] = await Promise.all([cutOf(code), verOf(`index/${code}.json`)]); let chg = false;
    if (R.iv !== iv || !R.y) { const ix = await index(code); if (ix && ix.y && ((ix.y.sale || []).length || (ix.y.rent || []).length)) { R.iv = iv; R.y = ix.y; chg = true; } else R.y = (ix && ix.y) || {}; }
    const out = { sale: {}, rent: {} }, jobs = [];
    for (const kind of ['sale', 'rent']) for (const y of R.y[kind] || []) {
      if (y < fromYear || y > toYear) continue;
      jobs.push((async () => {
        const path = `${kind}/${code}/${y}.json`, id = kind + y, v = await verOf(path), c = R.f[id];
        if (c && c.v === v && want.every(k => k in c.k)) { out[kind][y] = c.k; return; }
        const d = await once(path, hold); if (!d) { out[kind][y] = {}; return; }                       // 못 받은 파일은 적어 두지 않음 → 다음에 다시
        const now = R.f[id], k = {}; new Set([...want, ...(now ? Object.keys(now.k) : [])]).forEach(x => { k[x] = d[x] || 0; });
        R.f[id] = { v, k }; out[kind][y] = k; chg = true;
      })());
    }
    await Promise.all(jobs);
    if (chg) keepCut(code, R);
    return out;
  }

  function parseKey(key) {
    const p = key.split('|');
    return { dong: p[0], jibun: p[1] || '', name: p.slice(2).join('|') };
  }

  /** 매매 덧붙임 자료(동·등기·법인) → Map("날짜|전용|층|금액" → { dong, reg:등기됨, buy:법인 매수, sell:법인 매도 }) (한 단지). 2023년 거래부터, 없으면 빈 Map (2026.12.24) */
  async function saleExtra(code, key, fromYear, toYear) {
    const out = new Map(), ys = []; for (let y = Math.max(2023, fromYear); y <= toYear; y++) ys.push(y);
    const js = await Promise.all(ys.map(y => opt(`salex/${code}/${y}.json`, null)));
    js.forEach((j, i) => { const ar = j && j[key]; if (!ar) return;
      for (const ak in ar) { const f = ar[ak], a = parseFloat(ak); for (let k = 0; k < f.length; k += 5) { const fl = f[k + 4] || 0;
        out.set(`${ys[i] * 10000 + f[k]}|${a}|${f[k + 1]}|${f[k + 2]}`, { dong: f[k + 3] || '', reg: !!(fl & 1), buy: !!(fl & 2), sell: !!(fl & 4) }); } } });
    return out;
  }
  const xkey = (t) => `${t.d}|${t.area}|${t.floor}|${t.price}`;
  /** 취소(해제)된 매매: [[단지키, 면적키, 월일, 층, 금액, 해제일]…] → 한 단지(와 평형)만 { d, area, g, floor, price, cd } */
  async function cancels(code, key, g) {
    const j = await opt(`cancel/${code}.json`, null), out = []; if (!j) return out;
    for (const ym in j) for (const r of j[ym]) { if (key && r[0] !== key) continue; const a = parseFloat(r[1]), gg = Math.floor(a); if (g != null && gg !== g) continue; out.push({ key: r[0], d: Math.floor(+ym / 100) * 10000 + r[2], area: a, g: gg, direct: String(r[1]).endsWith('d'), floor: r[3], price: r[4], cd: r[5] || 0 }); }
    return out.sort((x, y) => y.d - x.d);
  }

  /** 연도별 자료에서 거래를 하나씩 꺼내 fn(단지키, 거래) 호출. keyFilter(단지키) 가 false 면 건너뜀 */
  function eachTrade(yearMap, keyFilter, fn) {
    for (const y of Object.keys(yearMap)) {
      const ydata = yearMap[y];
      for (const key in ydata) {
        if (keyFilter && !keyFilter(key)) continue;
        const areas = ydata[key];
        for (const akey in areas) {
          const mark = akey[akey.length - 1], direct = mark === 'd', rk = mark === 'n' || mark === 'r' ? mark : '';      // rk = 전세 신규(n)·갱신(r)·모름('')
          const area = parseFloat(akey);
          const g = Math.floor(area);
          const flat = areas[akey];
          for (let i = 0; i < flat.length; i += 3) {
            fn(key, { d: y * 10000 + flat[i], area, g, direct, rk, floor: flat[i + 1], price: flat[i + 2] });
          }
        }
      }
    }
  }

  /** 전고점·전저점 (대시보드 전체가 이 한 곳의 기준을 씀). trades = 한 단지·한 평형의 거래 (순서 상관없음)
      같은 평형의 "달마다 평균 매매가"(월평균)로 찾습니다. 기간은 js/config.js 의 PEAK_RANGE · TROUGH_TO (전국 공통)
      · 전고점 peak   = PEAK_RANGE(2021.01~2022.12) 중 월평균이 가장 높은 달 (1건짜리 달도 인정, 같으면 나중 달)
      · 전저점 trough = 전고점 다음 달 ~ TROUGH_TO(2024.12): 앞뒤 달을 묶은 3개월 평균이 가장 낮은 구간을 고른 뒤,
                        그 앞뒤 한 달 안에서 실제 월평균이 가장 낮은 달 (같으면 먼저 달). 한두 건 튀는 거래를 거르기 위함
      · 최근 recent   = 가장 최근에 거래가 있던 달의 월평균 → 하락률·상승률의 기준
      · 기간 밖 고점 outside = 2020년(PEAK_FROM~) 또는 2023년 이후에 3개월 평균이 전고점보다 높은 구간의 가장 높은 달
      · hot  = 최근 월평균이 전고점보다 높음 (🔥 전고점 돌파)
      · warn = 기간 밖 고점이 있음 (최근이어도 표시) → 화면에 📈 기간 밖 고점 (전고점이 없으면 기간 밖에서 가장 높은 달)
      돌려주는 달 값: { d: 연월일(그 달 1일), ym, price: 월평균(만원), n: 건수, m: 1(월평균 표시), floor: null }
      · noLow = 최근 월평균(recent)에서 1~3층을 뺌 (⚙ 계산 기준, 2026.12.24) — 4층 이상 거래가 하나도 없으면 그대로 */
  const ymAdd = (ym, k) => { const t = Math.floor(ym / 100) * 12 + (ym % 100) - 1 + k; return Math.floor(t / 12) * 100 + (t % 12) + 1; };
  function peakTrough(trades, noLow) {
    const PR = CONFIG.PEAK_RANGE || [202101, 202212], TT = CONFIG.TROUGH_TO || 202412, SCAN = Math.floor((CONFIG.PEAK_FROM || 20200101) / 100);
    const mp = new Map();                                      // 연월 → { s: 합계, n: 건수 }
    for (const t of trades || []) {
      if (!t || !(t.price > 0) || !t.d) continue;
      const ym = Math.floor(t.d / 100), o = mp.get(ym);
      if (o) { o.s += t.price; o.n++; } else mp.set(ym, { s: t.price, n: 1 });
    }
    const yms = [...mp.keys()].sort((a, b) => a - b);
    const avg = (ym) => { const o = mp.get(ym); return o ? o.s / o.n : null; };
    const win = (ym, lo, hi, a = -1, b = 1) => {               // ym 앞뒤 달을 묶은 평균 (lo~hi 밖의 달은 섞지 않음)
      let s = 0, n = 0;
      for (let k = a; k <= b; k++) { const x = ymAdd(ym, k); if (x < lo || x > hi) continue; const o = mp.get(x); if (o) { s += o.s; n += o.n; } }
      return n ? s / n : null;
    };
    const snap = (ym, lo, hi, low) => {                        // ym 앞뒤 한 달 안에서 실제 월평균이 가장 낮은(높은) 달
      let best = null;
      for (let k = -1; k <= 1; k++) {
        const x = ymAdd(ym, k); if (x < lo || x > hi || !mp.has(x)) continue;
        const p = avg(x); if (best == null || (low ? p < avg(best) : p > avg(best))) best = x;
      }
      return best;
    };
    const mk = (ym) => { const o = mp.get(ym); return { d: ym * 100 + 1, ym, price: Math.round(o.s / o.n), n: o.n, m: 1, floor: null }; };

    let pk = null;                                             // 전고점 달
    for (const ym of yms) if (ym >= PR[0] && ym <= PR[1] && (pk == null || avg(ym) >= avg(pk))) pk = ym;
    let tr = null;                                             // 전저점 달
    if (pk != null) {
      const lo = ymAdd(pk, 1), hi = TT;
      let c = null, cw = null;
      for (const ym of yms) if (ym >= lo && ym <= hi) { const w = win(ym, lo, hi); if (cw == null || w < cw) { c = ym; cw = w; } }
      if (c != null) tr = snap(c, lo, hi, true);
    }
    const last = yms.length ? yms[yms.length - 1] : null;
    let out = null, outW = null;                               // 기간 밖 고점 (2020년 / 2023년 이후)
    const pkP = pk != null ? avg(pk) : null;
    for (const ym of yms) {
      if (ym < SCAN || (ym >= PR[0] && ym <= PR[1])) continue;
      const before = ym < PR[0], lo = before ? SCAN : ymAdd(PR[1], 1), hi = before ? ymAdd(PR[0], -1) : 999912;
      const w = win(ym, lo, hi);
      if (w != null && (pkP == null || w > pkP) && (outW == null || w > outW)) { out = ym; outW = w; }
    }
    if (out != null) { const before = out < PR[0]; out = snap(out, before ? SCAN : ymAdd(PR[1], 1), before ? ymAdd(PR[0], -1) : 999912, false); }

    const peak = pk != null ? mk(pk) : null, trough = tr != null ? mk(tr) : null; let recent = last != null ? mk(last) : null;
    if (noLow && recent) {                                     // 1~3층을 뺀 가장 최근 달의 평균
      let lm = 0, ls = 0, ln = 0;
      for (const t of trades) { if (!t || !(t.price > 0) || !t.d || (t.floor && t.floor < 4)) continue; const ym = Math.floor(t.d / 100); if (ym > lm) { lm = ym; ls = t.price; ln = 1; } else if (ym === lm) { ls += t.price; ln++; } }
      if (lm && lm >= ymAdd(last, -24)) recent = { d: lm * 100 + 1, ym: lm, price: Math.round(ls / ln), n: ln, m: 1, floor: null };
    }
    const outside = out != null ? mk(out) : null;
    const warn = !!outside;                                    // 📈 표시 여부 (기간 밖에 전고점보다 높은 구간이 있으면 늘 표시)
    const hot = !!(peak && recent && recent.price > peak.price);
    return { peak, trough, recent, outside, warn, hot };
  }

  /** 전고점·전저점·등락률 계산. sale/rent = 날짜순 거래 배열
      · last = 최근 거래 1건(화면의 "최근 매매"), recent = 최근 거래가 있던 달의 월평균 → 하락률·상승률은 recent 기준 */
  function stats(sale, rent, noDirect) {
    const s = noDirect ? sale.filter(t => !t.direct) : sale;
    const ru = Basis.rents(rent);                             // 전세 기준(신규 계약만 / 모두)에 맞는 거래
    const a = { last: Basis.lastSale(s), ...peakTrough(s, Basis.noLow()) }, b = { last: ru[ru.length - 1] || null, ...peakTrough(ru) };
    const rate = (x, base) => (x && base ? (x.price / base.price - 1) * 100 : null);
    return {
      last: a.last, peak: a.peak, trough: a.trough, recent: a.recent, outside: a.outside, warn: a.warn, hot: a.hot,
      drop: rate(a.recent, a.peak),        // 전고대비 하락률(%) — 최근 월평균 기준
      rise: rate(a.recent, a.trough),      // 전저대비 상승률(%) — 최근 월평균 기준
      lastLow: a.last && s.length && s[s.length - 1] !== a.last ? s[s.length - 1] : null,      // 1~3층이라 건너뛴 더 최근 거래
      rentRenew: rent.length && ru !== rent && rent[rent.length - 1] !== b.last ? rent[rent.length - 1] : null,      // 갱신이라 건너뛴 더 최근 전세
      rentLast: b.last, rentPeak: b.peak, rentTrough: b.trough, rentRecent: b.recent,
      rentDrop: rate(b.recent, b.peak), rentRise: rate(b.recent, b.trough),
      ratio: a.last && b.last ? b.last.price / a.last.price * 100 : null,  // 전세가율(%)
    };
  }

  /** 하락률·상승률 기준값: 내가 적은 값(호가 등)이 없을 때 쓰는 실거래 기준 = 최근 월평균 (없으면 최근 거래 1건) */
  const refPrice = (rl) => (rl ? (rl.recent?.price ?? rl.sale?.price ?? rl.last?.price ?? null) : null);

  /** 한 단지·한 평형의 거래를 날짜순으로 → { sale:[…], rent:[…] }. g 를 비우면 모든 평형 */
  async function complexTrades(code, key, g, fromYear, toYear) {
    const data = await loadKeys(code, [key], fromYear, toYear, 45000);      // 이 단지의 거래만 (한 번 본 단지는 다음부터 바로)
    const out = { sale: [], rent: [] };
    for (const kind of ['sale', 'rent']) {
      eachTrade(data[kind], k => k === key, (k, t) => { if (g == null || t.g === g) out[kind].push(t); });
      out[kind].sort((a, b) => a.d - b.d);
    }
    return out;
  }

  /** 작은 상태 파일만 잊고 다시 받게 함 (큰 자료·실거래는 그대로 둠) — 수집 상태 확인용 */
  const STATUS_FILES = ['status.json', 'extra_status.json', 'kapt_file_status.json', 'population_status.json', 'supply_status.json', 'migration_status.json', 'bldg_status.json', 'movein_status.json', 'macro_status.json', 'reminders_status.json'];
  function refreshStatus() { STATUS_FILES.forEach(f => cache.delete(f)); mapP = null; }

  /** 저장해 둔 파일을 잊고 다음에 다시 받게 함 (code 를 주면 그 지역만) */
  function refresh(code) {
    for (const k of [...cache.keys()]) if (!code || k.includes(`/${code}/`) || k === `index/${code}.json`) cache.delete(k);
    if (code) kaptCache.delete(code); else kaptCache.clear();
    mapP = null;                                                   // 지문 표도 새로 받아서 바뀐 파일이면 새로 받게
  }

  const summary = () => getJson('summary.json', null);
  /* 전국 단지 이름 목록 = 실거래 단지(names.json) + 실거래가 아직 없는 단지(names_extra.json: K-apt·청약홈, scripts/names_extra.py)
     보충 단지 정보: extraOf(지역코드, 단지키) → { hh, year, ym, src, addr, approx }  (실거래 단지면 null) */
  let EX = {}, namesP = null, exP = null;
  /** 보충 단지(실거래 없는 단지)만 — 세대수·지도처럼 한 지역만 볼 때는 전국 이름 목록(1.7MB) 대신 이것(330KB)만 받음 (2026.12.25) */
  const extra = () => exP || (exP = getJson('names_extra.json', null).then((x) => { EX = (x && x.r) || {}; return EX; }));
  /** 한 지역의 단지키 전부 (실거래 단지 + 보충 단지) = 전국 이름 목록의 그 지역 칸과 같음 */
  const keysOf = (code) => Promise.all([index(code), extra().catch(() => ({}))]).then(([ix]) => { const c = (ix && ix.c) || {}, out = Object.keys(c); for (const k of Object.keys(EX[code] || {})) if (!(k in c)) out.push(k); return out; });
  /** 다 쓴 큰 파일을 기억에서 내려놓음 (다시 필요하면 저장해 둔 것을 다시 읽음) */
  const forget = (path) => { cache.delete(path); if (path === 'names.json') namesP = null; };
  /** 파일 맨 앞 몇 글자만 (수집 상태처럼 날짜만 볼 때 — 큰 파일을 다 받지 않음): 필요한 만큼 읽으면 받기를 멈춤.
      주소에 지문(?v=)을 안 붙여서, 저장해 둔 온전한 파일과 섞이지 않게 함 (2026.12.25) */
  async function head(path, n = 700) {
    try {
      const r = await fetch(`${CONFIG.DATA_URL}/${path}`);
      if (!r.ok) return '';
      if (!r.body || !r.body.getReader) return (await r.text()).slice(0, n);
      const rd = r.body.getReader(), dec = new TextDecoder(); let t = '';
      while (t.length < n) { const { done, value } = await rd.read(); if (done) break; t += dec.decode(value.length > n * 4 ? value.subarray(0, n * 4) : value, { stream: true }); }
      rd.cancel().catch(() => {}); return t.slice(0, n);
    } catch (e) { return ''; }
  }
  const names = () => namesP || (namesP = Promise.all([getJson('names.json', null), extra()]).then(([a]) => {
    if (!a || !a.r) return a;
    const r = {}; let n = a.n || 0;
    for (const c of Object.keys(a.r)) r[c] = a.r[c];
    for (const c of Object.keys(EX)) {
      const have = new Set(r[c] || []), add = Object.keys(EX[c]).filter(k => !have.has(k));
      if (add.length) { r[c] = (r[c] || []).concat(add); n += add.length; }
    }
    return { ...a, n, r };
  }));
  function extraOf(code, key) {
    const v = EX[code] && EX[code][key]; if (!v) return null;
    const ym = v[2] === 'k' ? null : v[1];
    return { hh: v[0] || null, year: v[2] === 'k' ? (v[1] || null) : Math.floor(v[1] / 100), ym, src: v[2], addr: v[3] || '', approx: v[2] === 's1' };
  }
  /** 단지 정보(세대수 등): { m: {단지키: [세대수, 동수, 단지코드]} } — 아직 못 받은 지역은 빈 값 */
  /** 단지 세대수 등: 네이버 단지 목록(data/naver) → K-apt(data/kapt) → 건축물대장(data/bldg) 합본.  m[단지키] = [세대수, 동수, 단지코드, 복도유형, 표시]
      · K-apt 값이 먼저. 단, K-apt 가 여러 단지를 한데 묶은 값('g')이면 지번별로 정확한 건축물대장 값으로 바꿈
      · K-apt 에 없으면 건축물대장 값으로 채움(표시 'b').  b[단지키] = [세대수, 용적률, 건폐율, 동수, 출처]  (용적률 0 = 대장에 없음) */
  const kaptCache = new Map();
  const kapt = (code) => {
    if (!kaptCache.has(code)) kaptCache.set(code, Promise.all([
      getJson(`kapt/${code}.json`, { m: {} }), getJson(`bldg/${code}.json`, { m: {} }), extra().catch(() => null),
      getJson('naver/index.json', null).then(ix => (ix && ix.r && ix.r[code] ? getJson(`naver/${code}.json`, null) : null)).catch(() => null),   // 목록이 있는 지역만 받음 (없는 지역에 404 안 남김)
    ]).then(([k, b, , nv]) => {
      const m = Object.assign({}, (k && k.m) || {}), bm = (b && b.m) || {};
      for (const key in bm) {
        const v = bm[key], cur = m[key];
        if (!v || !v[0]) continue;
        if (!cur || !cur[0] || cur[4] === 'g') m[key] = [v[0], v[3] || (cur && cur[1]) || 0, (cur && cur[2]) || '', (cur && cur[3]) || '', 'b'];
      }
      /* 2026.12: 세대수는 네이버 단지 목록(data/naver/<지역>.json)을 가장 먼저 씀 — 연결된 실거래 단지키(a)마다 hh 로 덮어씀 (표시 'n').
         동수·단지코드·복도유형은 원래 값을 그대로 둠. 네이버 목록이 없는 지역은 예전처럼 K-apt → 건축물대장 */
      ((nv && nv.items) || []).forEach((it) => {
        if (!it || !(+it.hh > 0) || !Array.isArray(it.a)) return;
        it.a.forEach((x) => { if (!x || x[0] !== code || !x[1]) return; const cur = m[x[1]]; m[x[1]] = [+it.hh, (cur && cur[1]) || +it.dc || 0, (cur && cur[2]) || '', (cur && cur[3]) || '', 'n']; });
      });
      for (const key of Object.keys(EX[code] || {})) {             // 실거래 없는 단지 (K-apt·청약홈)
        const e = extraOf(code, key); if (e && e.hh && !(m[key] && m[key][0])) m[key] = [e.hh, 0, '', '', e.approx ? 'x' : 'e'];
      }
      return { m, b: bm };
    }));
    return kaptCache.get(code);
  };
  /** 용적률(%) — 건축물대장에 있을 때만, 없으면 null */
  const vlRat = (kp, key) => { const v = kp && kp.b && kp.b[key]; return v && v[1] > 0 ? v[1] : null; };
  const bldgStatus = () => getJson('bldg_status.json', null);
  const signals = () => getJson('signals.json', null);      // 시장 신호 (신고가·급락·월별 거래량)
  const rone = () => getJson('rone.json', null);
  const monthly = () => getJson('monthly_summary.json', null);   // 월간 요약 (scripts/monthly_summary.py)
  const kbWeekly = () => getJson('kb_weekly.json', null);    // KB 주간 시계열 (kb/ 폴더 엑셀을 자동 변환)            // 한국부동산원 가격지수
  const extraStatus = () => getJson('extra_status.json', null);
  const cx = (sd) => getJson(`cx/${sd}.json`, null);   // 단지 요약 (비슷한 단지 찾기용, scripts/cx_summary.py)
  const kaptFile = () => getJson('kapt_file_status.json', null);   // K-apt 엑셀 → 세대수 변환 결과 (scripts/kapt_file.py)
  /* 2026.12.24 새 자료 — 자료 저장소가 아직 만들지 않았으면 null */
  const wolse = () => opt('wolse.json', null);              // 지역·달별 [전세, 월세] 건수 (scripts/collect.py)
  const movein = () => opt('movein.json', null);            // 입주 예정 물량 전체 세대 (scripts/movein.py)
  const macro = () => opt('macro.json', null);              // 금리·미분양 (scripts/macro.py)
  const roneWeek = () => opt('rone_week.json', null);       // 부동산원 주간 지수 (scripts/extra.py)
  const naverSearch = () => opt('naver/search.json', null); // 네이버 단지 목록 검색용 (scripts/naver_lite.py)
  /** 주차·난방·시공사·최고층: 단지키 → { pk 주차, per 세대당, pu 지하, heat, bd, mf } (scripts/kapt_file.py) */
  const kaptx = (code) => opt(`kaptx/${String(code).slice(0, 2)}.json`, null).then(j => { const m = (j && j.m && j.m[code]) || {};
    return (key) => { const v = m[key]; if (!v) return null; const per = v[0] > 0 && v[6] > 0 ? v[0] / v[6] : null; return { pk: v[0] || null, per: per && per <= 4 ? +per.toFixed(2) : null, pu: v[1], heat: v[2] || '', bd: v[3] || '', mf: v[4] || null }; }; });
  /** 지난 하락장 성적표: "단지키#전용" → { d1,p1,t1,r1, d2,p2,t2,r2 } (scripts/downturn.py). 시도마다 파일 1개 */
  const downM = new Map();
  const down = (code) => { const sd = String(code).slice(0, 2); if (!downM.has(sd)) downM.set(sd, opt(`down/${sd}.json`, null).then(j => { const m = new Map(); ((j && j.rows) || []).forEach(r => m.set(`${r[0]}|${r[1]}#${r[2]}`, { d1: r[3], p1: r[4], t1: r[5], r1: r[6], d2: r[7], p2: r[8], t2: r[9], r2: r[10] })); return m; })); return downM.get(sd); };

  return { json: getJson, verUrl: withVer, naver, refreshStatus, regions, status, index, loadYears, loadKeys, peek: once, parseKey, eachTrade, stats, peakTrough, refPrice, ymAdd, complexTrades, refresh, summary, kapt, vlRat, extraOf, extra, keysOf, forget, head, bldgStatus, signals, rone, monthly, kbWeekly, extraStatus, kaptFile, cx, names, opt, saleExtra, xkey, cancels, wolse, movein, macro, roneWeek, naverSearch, kaptx, down };
})();

/* ───────────── 공통 도구 ───────────── */
const U = {
  esc: (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
  /** 만원 → "12억 3,000" */
  price(v) {
    if (v == null) return '-';
    const neg = v < 0; v = Math.abs(Math.round(v));
    const eok = Math.floor(v / 10000), rest = v % 10000;
    const txt = eok ? `${eok}억${rest ? ' ' + rest.toLocaleString() : ''}` : rest.toLocaleString();
    return (neg ? '-' : '') + txt;
  },
  date: (d) => (d ? `${String(d).slice(2, 4)}.${String(d).slice(4, 6)}.${String(d).slice(6, 8)}` : ''),
  /** 전고점·전저점 날짜 글자: 월평균 값이면 "2022.05"(+ 1건이면 " · 1건"), 거래 1건이면 예전처럼 "22.05.14" */
  ptd: (t) => (!t ? '' : t.m ? `${String(t.ym).slice(0, 4)}.${String(t.ym).slice(4, 6)}${t.n === 1 ? ' · 1건' : ''}` : U.date(t.d)),
  /** 월평균 값의 "2022.05 · 3건 평균" (거래 1건 값이면 날짜만) */
  ptdn: (t) => (!t ? '' : t.m ? `${String(t.ym).slice(0, 4)}.${String(t.ym).slice(4, 6)} · ${t.n}건 평균` : U.date(t.d)),
  /** 🔥 전고점 돌파 / 📈 기간 밖 고점 표시 (pt = Data.peakTrough·stats 결과 또는 Real.get 값). text=true 면 글자만 */
  ptMark(pt, text) {
    if (!pt) return '';
    const o = pt.outside, out = [], ico = text === 'i';            // 'i' = 표 칸이 좁은 곳: 그림만 (마우스를 올리면 설명)
    if (ico) text = false;
    if (pt.warn && o) {
      const tip = `기간 밖 고점: ${U.ptd(o)} 월평균 ${U.price(o.price)}. ${pt.peak ? '2021~2022년 전고점보다 높았던 달이 있어요' : '2021~2022년 거래가 없어 기간 밖에서 가장 높은 달을 보여 드려요'} (앞뒤 달을 묶은 3개월 평균 기준).`;
      out.push(text ? `📈 기간 밖 고점 ${U.ptd(o)} ${U.price(o.price)}` : ico ? `<span class="pti" title="${U.esc(tip)}">📈</span>` : `<span class="ptout" title="${U.esc(tip)}">📈 기간 밖 고점 ${U.ptd(o)}</span>`);
    }
    if (pt.hot) out.push(text ? '🔥 전고점 돌파' : `<span class="${ico ? 'pti' : 'pthot'}" title="전고점 돌파 — 최근 월평균이 2021~2022년 전고점보다 높아요">🔥${ico ? '' : ' 전고점 돌파'}</span>`);
    return out.join(ico ? '' : ' ');
  },
  pct: (v, digits = 1) => (v == null ? '-' : `${v > 0 ? '+' : ''}${v.toFixed(digits)}%`),
  cls: (v) => (v == null || v === 0 ? '' : v > 0 ? 'up' : 'down'),
  diff: (v) => (v == null ? '-' : v === 0 ? '0' : `${v > 0 ? '+' : '-'}${U.price(Math.abs(v))}`),
  today: () => { const t = new Date(); return t.getFullYear() * 10000 + (t.getMonth() + 1) * 100 + t.getDate(); },
  /** 시도·시군구 → 엑셀의 "시", "구" */
  siGu(sido, sgg) {
    if (sgg.includes(' ')) { const [si, ...gu] = sgg.split(' '); return [si, gu.join(' ')]; }
    if (/특별시|광역시|특별자치시/.test(sido)) return [sido.replace(/특별자치시|특별시|광역시/, ''), sgg];
    return [sgg, ''];
  },
  landLink: (sgg, dong, name, nv) => CONFIG.landLink(sgg, dong, name, nv),
  toast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg; el.hidden = false;
    clearTimeout(U._t); U._t = setTimeout(() => { el.hidden = true; }, 2600);
  },
  /** 엑셀 저장. sheets = [{ name, rows: [[…], …] }] · opt.b64 = 저장하지 않고 파일 내용(base64)만 돌려줌 (수집 도우미로 보낼 때) */
  async xlsx(filename, sheets, opt) {
    await needXLSX();                                // 처음 한 번만 엑셀 라이브러리를 받음
    const wb = XLSX.utils.book_new();
    for (const s of sheets) {
      const ws = XLSX.utils.aoa_to_sheet(s.rows);
      const head = s.rows[0] || [];
      ws['!cols'] = head.map((h, i) => ({
        wch: Math.min(40, Math.max(String(h).length * 2, ...s.rows.slice(1, 200).map(r => String(r[i] ?? '').length * 1.3)) + 2),
      }));
      XLSX.utils.book_append_sheet(wb, ws, s.name.slice(0, 31));
    }
    if (opt && opt.b64) return XLSX.write(wb, { bookType: 'xlsx', type: 'base64' });
    XLSX.writeFile(wb, filename);
  },
  /** CSV 저장 (엑셀에서 한글이 깨지지 않게 BOM 포함). rows = [[…], …] */
  csv(filename, rows) {
    const cell = (v) => { const t = String(v ?? ''); return /[",\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
    const blob = new Blob(['\uFEFF' + rows.map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  },
  /** 파일 내려받기 공통: format 이 'csv' 이거나 엑셀 만들기에 실패하면 CSV 로 저장 */
  download(name, sheets, format) {
    if (format !== 'csv') {
      return U.xlsx(name + '.xlsx', sheets).catch((e) => {
        console.error(e); U.toast('엑셀 파일을 만들지 못해 CSV 로 저장합니다. (' + (e.message || e) + ')');
        for (const s of sheets) U.csv(sheets.length > 1 ? `${name}_${s.name}.csv` : `${name}.csv`, s.rows);
      });
    }
    for (const s of sheets) U.csv(sheets.length > 1 ? `${name}_${s.name}.csv` : `${name}.csv`, s.rows);
  },
  ymd: (dt) => dt.getFullYear() * 10000 + (dt.getMonth() + 1) * 100 + dt.getDate(),
  stamp: () => { const t = new Date(); return `${t.getFullYear()}${String(t.getMonth() + 1).padStart(2, '0')}${String(t.getDate()).padStart(2, '0')}`; },
};

/* 브라우저 저장소 (트래킹 목록·그룹핑 표 보관) */
/* ─────────────────────────────────────────────────────────
   Bg — 오래 걸리는 계산을 화면과 따로(Web Worker) 돌리기 (2026.12.25)
   · Bg.run(이름, 함수, 값) → 약속(결과).  함수는 바깥 변수를 쓰지 않아야 함 (글자로 바꿔 따로 돌리기 때문)
   · 따로 돌릴 수 없는 브라우저에서는 화면에서 그대로 계산함 (결과는 같음)
   · Bg.gzip(글자) → { gz: 1/0, buf } : 큰 기록을 압축하는 동안 화면이 멈추지 않게
   ───────────────────────────────────────────────────────── */
const Bg = (() => {
  const made = new Map(); let seq = 0;
  function get(name, fn) {
    let m = made.get(name); if (m) return m;
    made.set(name, m = { w: null, q: new Map() });
    const here = () => { m.w = null; const q = [...m.q.values()]; m.q.clear(); q.forEach(f => f()); };      // 못 쓰게 되면 남은 일은 화면에서
    try {
      const src = `const F=${fn};onmessage=async(e)=>{const{id,a}=e.data;try{const r=await F(a);postMessage({id,r},r&&r.buf instanceof ArrayBuffer?[r.buf]:[])}catch(x){postMessage({id,x:String(x&&x.message||x)})}}`;
      const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
      m.w = new Worker(url); m.done = new Map();
      m.w.onmessage = (e) => { const d = e.data, f = m.done.get(d.id); if (!f) return; m.done.delete(d.id); m.q.delete(d.id); if (d.x != null) f[1](new Error(d.x)); else f[0](d.r); };
      m.w.onerror = here;
    } catch (e) { m.w = null; }
    return m;
  }
  function run(name, fn, a) {
    const m = get(name, fn), here = () => new Promise(r => setTimeout(r, 0)).then(() => fn(a));
    if (!m.w) return here();
    return new Promise((res, rej) => {
      const id = ++seq; m.done.set(id, [res, rej]); m.q.set(id, () => { m.done.delete(id); here().then(res, rej); });
      try { m.w.postMessage({ id, a }); } catch (e) { m.done.delete(id); m.q.delete(id); here().then(res, rej); }
    });
  }
  async function gz(text) {
    const raw = new TextEncoder().encode(text);
    if (typeof CompressionStream === 'undefined') return { gz: 0, buf: raw.buffer };
    const cs = new CompressionStream('gzip'), out = new Response(cs.readable).arrayBuffer(), w = cs.writable.getWriter();
    await Promise.all([w.write(raw), w.close()]);
    return { gz: 1, buf: await out };
  }
  return { run, gzip: (text) => run('gzip', gz, text) };
})();

/* ─────────────────────────────────────────────────────────
   Store — 이 브라우저에 적어 두는 모든 값의 저장소
   · 큰 저장소(IndexedDB)를 씁니다. 예전 저장소(localStorage, 약 5MB 한도)에 있던 값은 처음 열 때 자동으로 옮겨집니다.
   · 쓰는 법은 예전과 같습니다: Store.get(이름, 없을 때 값) / Store.set(이름, 값) / Store.remove(이름)
   · 화면을 시작하기 전에 Store.ready() 가 한 번 끝나야 합니다 (index.html 맨 아래에서 처리).
   · saves 칸: 탭별 "저장함"(js/common.js 의 Saves)이 쓰는 별도 공간
   ───────────────────────────────────────────────────────── */
const Store = (() => {
  const cache = new Map();          // 이름 → JSON 글자
  let db = null, started = null;
  const MIRROR_MAX = 200000;        // 이보다 작은 값은 예전 저장소에도 같이 적어 둠 (큰 저장소를 못 쓰는 브라우저 대비)
  const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  function openDb() {
    return new Promise((res, rej) => {
      const r = indexedDB.open('apt-dashboard', 1);
      r.onupgradeneeded = () => { const d = r.result; if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv'); if (!d.objectStoreNames.contains('saves')) d.createObjectStore('saves', { keyPath: 'id' }); };
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); r.onblocked = () => rej(new Error('blocked'));
    });
  }
  /* 마지막에 고친 값 지키기 (2026.12.25): 큰 저장소에 적는 일은 조금 뒤에 끝나서, 고치자마자 새로 고치거나 창을 닫으면 그 값이 빠지고 앞 값으로 돌아가는 일이 있었음 (느린 기기에서 특히)
     → 적는 중인 이름을 예전 저장소에 표시해 두고(1 = 고침 · 0 = 지움), 다음에 켤 때 표시가 남아 있으면 바로 적어 둔 사본(작은 값은 늘 예전 저장소에도 먼저 적음)을 씀 */
  const PEND = 'atlas.pend', pend = new Map(); let putN = 0;
  const mark = () => { try { if (pend.size) localStorage.setItem(PEND, JSON.stringify(Object.fromEntries([...pend].map(([k, x]) => [k, x.on])))); else localStorage.removeItem(PEND); } catch (e) { /* 무시 */ } };
  /** 큰 저장소에 적기(v 가 undefined 면 지우기). mir: 예전 저장소에도 같은 값을 적어 뒀는지
      적을 때마다 도장(VK+이름)을 같은 묶음에 찍음. 적기 전 도장이 이 창이 알던 것이 아니면 = 다른 창이 먼저 적음 → 합쳐서 적음 */
  const put = (k, v, mir) => {
    const was = base.get(k) || { raw: null }, st = `${WIN}.${++stN}`; base.set(k, { raw: v ?? null, st });
    if (!db) return;
    try {
      const t = db.transaction('kv', 'readwrite'), os = t.objectStore('kv'), del = v === undefined, n = ++putN, g = os.get(VK + k); let m = v, over = null;
      if (del) os.delete(k); else if (!others) { if (v.length <= MIRROR_MAX) over = os.get(k); os.put(v, k); }      // 창이 하나: 기다리지 않고 바로 적음
      else g.onsuccess = () => {                                       // 창이 여럿: 확인하고, 다르면 합쳐서 (한 묶음이라 다른 창이 끼어들지 못함)
        if (g.result === was.st) { os.put(v, k); os.put(st, VK + k); return; }
        const c = os.get(k); c.onsuccess = () => { m = blend(k, was.raw, v, c.result ?? null); os.put(m, k); os.put(st + 'm', VK + k); };
      };
      if (del || !others) os.put(st, VK + k);
      if ((mir && !stale.has(k)) || del) { pend.set(k, { n, on: del ? 0 : 1 }); mark(); } else if (pend.delete(k)) mark();
      const fast = del || !others;
      t.oncomplete = () => {
        const x = pend.get(k); if (x && x.n === n) { pend.delete(k); mark(); }
        if (over && g.result !== was.st && over.result != null && over.result !== was.raw && over.result !== v) {      // 다른 창이 있는 줄 모르고 덮었음 → 덮인 것을 다시 합침
          others = true; const w = base.get(k), z = blend(k, was.raw, w.raw, over.result); if (z !== w.raw) { put(k, z, mirror(k, z)); stale.add(k); later(k); return; }
        }
        if (m !== v) { mirror(k, m); stale.add(k); later(k); }
        tell(k);
      };
      if (fast && t.commit) t.commit();                                 // 기다리지 않고 바로 마무리 (빠질 틈을 줄임)
    } catch (e) { console.error(e); }
  };
  /* ── 창(탭)을 여러 개 열어 둔 경우 (2026.12.25) ──
     창마다 기록을 따로 기억하고 있어서, 한 창에서 고친 뒤 다른 창에서 저장하면 앞의 것이 옛 기록으로 덮였음.
     · 저장이 끝나면 다른 창에 이름만 알림(BroadcastChannel). 받은 창은 새 기록을 읽어 화면까지 바꿈 (js/autosync.js 가 맡은 기록). 칸에 적는 중이면 다 적은 뒤에
     · 아직 못 바꾼 창에서 저장하면: 덮어쓰지 않고 [그 창이 알던 것 · 고친 것 · 저장돼 있는 것]을 합쳐서 적음 (위의 put)
     화면을 바꾸지 못하는 기록은 다시 열 때까지 cache 를 그대로 두고 저장할 때마다 합침.  base = 이 창이 알고 있는 기록과 그 도장 */
  const VK = 'v:', WIN = Math.random().toString(36).slice(2, 9), base = new Map(), stale = new Set(), wrote = new Map(), due = new Set();
  let link = null, applying = null, stN = 0, dueT = 0, bc = null, others = false;
  const say = (m) => { if (bc) try { bc.postMessage(m); } catch (e) { /* 무시 */ } }, tell = (k) => say({ k });
  const LSget = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  /** 작은 값은 예전 저장소에도 적어 둠. 못 적었으면 false */
  const mirror = (k, v) => { try { if (v.length <= MIRROR_MAX || !db) { localStorage.setItem(k, v); return true; } localStorage.removeItem(k); } catch (e) { try { localStorage.removeItem(k); } catch (e2) { /* 무시 */ } } return false; };
  /** 셋을 합친 글자 (같은 칸이면 now). 못 합치면 now */
  function blend(k, was, now, cur) {
    if (cur == null || cur === was || cur === now || !link || !k.startsWith('apt.')) return now;
    try { const p = (t) => (t == null ? undefined : JSON.parse(t)), r = link.merge(k, p(was), p(now), p(cur)); return r === undefined ? now : JSON.stringify(r); } catch (e) { console.warn('[창 합치기]', k, e); return now; }
  }
  /** 저장된 값과 도장을 한 번에 읽음 → { 이름: { raw, st } }. vals 가 없으면 도장만 */
  async function disk(ks, vals) {
    const R = new Map(); if (!db) { ks.forEach(k => { const raw = LSget(k); R.set(k, { raw, st: raw }); }); return R; }
    const os = db.transaction('kv').objectStore('kv');
    await Promise.all(ks.map(async k => { const [st, raw] = await Promise.all([req(os.get(VK + k)), vals ? req(os.get(k)) : null]); R.set(k, { raw: raw ?? null, st }); }));
    return R;
  }
  const same = (k, d) => { const b = base.get(k); return db ? (b ? b.st : undefined) === d.st : (b ? b.raw : null) === d.raw; };
  const typing = () => { const a = document.activeElement; return document.hasFocus() && !!a && (a.isContentEditable || a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && !/^(checkbox|radio|button|submit|range|file|color)$/.test(a.type))); };
  function later(k) { if (link && link.keys.has(k)) { due.add(k); if (!dueT) dueT = setTimeout(flush, 200); } }
  /** 밀린 기록을 읽어 이 창에 반영 (칸에 적는 중이면 나중에) */
  async function flush() {
    clearTimeout(dueT); dueT = 0; if (!link || !due.size) return;
    if (typing()) { dueT = setTimeout(flush, 1000); return; }
    const ks = [...due], n0 = ks.map(k => wrote.get(k) || 0); due.clear();
    let D; try { D = await disk(ks, 1); } catch (e) { ks.forEach(later); return; }
    if (typing()) { ks.forEach(later); return; }
    const go = new Map();
    ks.forEach((k, i) => {
      if ((wrote.get(k) || 0) !== n0[i]) return later(k);              // 읽는 사이 이 창에서 또 고침 → 다시
      const d = D.get(k); base.set(k, d); stale.delete(k);
      if (d.raw !== (cache.get(k) ?? null)) go.set(k, d.raw);
    });
    if (!go.size) return;
    applying = go;
    try { link.apply([...go.keys()], (k) => { const v = go.get(k); return v == null ? undefined : JSON.parse(v); }); } catch (e) { console.error('[다른 창 반영]', e); }
    finally { applying = null; go.forEach((v, k) => { if (v == null) cache.delete(k); else cache.set(k, v); }); }
  }
  /** 알림을 놓쳤을 때를 위해 도장을 훑어봄 (창으로 돌아올 때) */
  async function look() {
    if (!link || document.visibilityState !== 'visible') return;
    try { (await disk([...link.keys])).forEach((d, k) => { if (!same(k, d) && !pendingOwn(k)) { stale.add(k); later(k); } }); } catch (e) { /* 다음에 */ }
  }
  const pendingOwn = (k) => { const t = wrote.get(k + '\n'); return !!t && Date.now() - t < 1500; };      // 이 창에서 방금 적어 아직 도장이 안 끝난 것
  /** 뒤처진 기록을 모두 맞춤. extra: 화면과 상관없이 값만 새로 읽을 이름들. 다 맞췄으면 true */
  async function fresh(extra) {
    if (!link) return true;
    try {
      if (others) { await look(); await flush(); if (due.size || [...link.keys].some(k => stale.has(k))) return false; }
      const ks = (extra || []).filter(k => stale.has(k)), D = ks.length ? await disk(ks, 1) : null;
      ks.forEach(k => { const d = D.get(k); if (d.raw == null) cache.delete(k); else cache.set(k, d.raw); base.set(k, d); stale.delete(k); });
    } catch (e) { return false; }
    return true;
  }
  function listen() {
    if (typeof BroadcastChannel === 'undefined' || bc) return;
    bc = new BroadcastChannel('atlas.store');
    bc.onmessage = (e) => { const m = e.data || {}; others = true; if (m.hi) say({ yo: 1 }); if (m.k) { stale.add(m.k); later(m.k); } };
    say({ hi: 1 });
  }
  /** 창 사이 맞추기 켜기: { keys: 화면까지 바꿀 이름들, merge(이름, 알던 것, 고친 것, 저장된 것), apply(이름들, 값 읽기) } */
  function connect(o) {
    link = { ...o, keys: new Set(o.keys) }; link.keys.forEach(k => { if (stale.has(k)) later(k); });
    document.addEventListener('visibilitychange', look); window.addEventListener('focus', look); window.addEventListener('pageshow', look);
  }
  /** 지난번에 적다 만 값 되살리기 */
  function redo() {
    let p = null; try { p = JSON.parse(localStorage.getItem(PEND) || 'null'); } catch (e) { /* 무시 */ } if (!p) return;
    try { localStorage.removeItem(PEND); } catch (e) { /* 무시 */ }
    for (const k in p) {
      const v = localStorage.getItem(k);
      if (p[k] && v != null && cache.get(k) !== v) { cache.set(k, v); put(k, v, 1); }
      else if (!p[k] && v == null && cache.has(k)) { cache.delete(k); put(k, undefined); }
    }
  }
  function ready() {
    if (started) return started;
    started = (async () => {
      try {
        db = await Promise.race([openDb(), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 4000))]);
        listen();                                                        // 읽기 전부터 알림을 받아 둠
        const os = db.transaction('kv').objectStore('kv');
        const [keys, vals] = await Promise.all([req(os.getAllKeys()), req(os.getAll())]);
        const sts = new Map(); keys.forEach((k, i) => { if (String(k).startsWith(VK)) sts.set(k.slice(VK.length), vals[i]); else cache.set(k, vals[i]); });
        cache.forEach((v, k) => base.set(k, { raw: v, st: sts.get(k) })); sts.forEach((st, k) => { if (!base.has(k)) base.set(k, { raw: null, st }); }); redo();
      } catch (e) { console.warn('큰 저장소(IndexedDB)를 쓸 수 없어 예전 저장소를 씁니다.', e); db = null; }
      try {                          // 예전 저장소에만 있는 값 옮기기
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && k.startsWith('apt.') && !cache.has(k)) { const v = localStorage.getItem(k); cache.set(k, v); put(k, v); }
        }
      } catch (e) { /* 무시 */ }
    })();
    return started;
  }
  function get(key, fallback) {
    try { const v = cache.has(key) ? cache.get(key) : null; return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; }
  }
  /** 읽기만 할 때 쓰는 get: 한 번 푼 것을 기억해 두고 그대로 돌려줌 → 큰 기록(한판정리 등)을 여러 화면이 볼 때마다 다시 풀지 않음 (값이 바뀌면 저절로 다시 풂).
      돌려받은 것을 고치면 안 됨 — 고쳐서 저장할 땐 get 을 쓰세요 */
  const views = new Map();                                            // 이름 → { r: 저장된 글자, o: 푼 것 }
  function view(key, fallback) {
    const r = cache.has(key) ? cache.get(key) : null; if (!r) { views.delete(key); return fallback; }
    let v = views.get(key);
    if (!v || v.r !== r) { let o; try { o = JSON.parse(r); } catch (e) { return fallback; } views.set(key, v = { r, o }); }
    return v.o ?? fallback;
  }
  /** 이미 풀어서 쓰고 있는 것을 view 와 같이 씀 (같은 기록을 두 벌 갖지 않게) — 저장한 바로 뒤에만 */
  const share = (key, o) => { const r = cache.get(key); if (r) views.set(key, { r, o }); };
  /** 저장된 글자 그대로 (풀지 않음) — "그 사이 바뀌었나?"만 가볍게 볼 때 (js/autosync.js) */
  const raw = (key) => (cache.has(key) ? cache.get(key) : null);
  function set(key, value) {
    let v; try { v = JSON.stringify(value); } catch (e) { return false; }
    return setText(key, v);
  }
  /** 이미 JSON 글자로 된 값을 그대로 저장 (큰 기록을 풀었다가 다시 글자로 만들지 않게) */
  function setText(key, v) {
    if (v && db && cache.get(key) === v) return true;                   // 바뀐 것이 없으면 다시 쓰지 않음
    if (applying && applying.has(key)) { cache.set(key, v); return true; }      // 다른 창에서 고친 것을 화면에 옮기는 중 → 이미 적혀 있음
    const was = cache.get(key) ?? null; cache.set(key, v); wrote.set(key, (wrote.get(key) || 0) + 1); wrote.set(key + '\n', Date.now());
    if (!db) {
      const d = LSget(key), m = d !== was ? blend(key, was, v, d) : v; base.set(key, { raw: m, st: m });
      if (!mirror(key, m)) { U.toast('브라우저 저장에 실패했습니다. 백업 파일로 저장해 두세요.'); return false; }
      if (m !== v) { stale.add(key); later(key); } tell(key); return true;
    }
    put(key, v, mirror(key, v));
    return true;
  }
  function remove(key) {
    if (applying && applying.has(key)) { cache.delete(key); return; }
    cache.delete(key); stale.delete(key); wrote.set(key, (wrote.get(key) || 0) + 1); wrote.set(key + '\n', Date.now());
    try { localStorage.removeItem(key); } catch (e) { /* 무시 */ }
    put(key, undefined); if (!db) tell(key);
  }
  /** 쓰고 있는 용량(바이트)과 저장소 종류 */
  function usage() { let n = 0; for (const [k, v] of cache) if (k.startsWith('apt.')) n += (k.length + v.length) * 2; return { bytes: n, big: !!db }; }
  /* 저장함(saves) 전용 */
  const saves = {
    async all() { if (!db) return get('apt.saves.fallback', []); return req(db.transaction('saves').objectStore('saves').getAll()); },
    async put(rec) { if (!db) { const a = get('apt.saves.fallback', []).filter(x => x.id !== rec.id); a.push(rec); return set('apt.saves.fallback', a); } return req(db.transaction('saves', 'readwrite').objectStore('saves').put(rec)); },
    async del(id) { if (!db) return set('apt.saves.fallback', get('apt.saves.fallback', []).filter(x => x.id !== id)); return req(db.transaction('saves', 'readwrite').objectStore('saves').delete(id)); },
  };
  /** 저장된 이름 목록 (apt. 로 시작하는 것만) */
  const keys = () => [...cache.keys()].filter(k => String(k).startsWith('apt.'));
  return { ready, get, view, share, raw, set, setText, remove, usage, saves, keys, connect, fresh, _win: { stale, due, base } };
})();

/* ─────────────────────────────────────────────────────────
   Basis — 계산 기준 (2026.12.24). 앱 전체가 "최근 매매·최근 전세·투자금"을 이 기준으로 고름
   · 전세: 신규 계약만(기본) / 갱신까지 모두 — 갱신은 시세보다 싸게 맺는 일이 많아 섞으면 투자금이 크게 나옴.
           신규 계약이 1년 안에 없으면 갱신이라도 보여 줌. 2021.6 이전 계약과 아직 구분을 못 받은 거래는 신규로 봄
   · 최근 매매: 모든 층(기본) / 1~3층 빼기 — 4층 이상 거래가 2년 안에 없으면 저층이라도 보여 줌. 전고점·전저점은 바꾸지 않음
   · 쓰는 법: Basis.chip() 을 탭에 넣으면 [기준: …] 단추. 바꾸면 화면을 다시 엶
   ───────────────────────────────────────────────────────── */
const Basis = (() => {
  const K = 'apt.basis.v1'; let mem = null;
  const st = () => mem || (mem = Object.assign({ rent: 'n', low: 0 }, Store.get(K, null) || {}));
  const ago = (y) => { const t = new Date(); return (t.getFullYear() - y) * 10000 + (t.getMonth() + 1) * 100 + t.getDate(); };
  let d1 = ago(1), d2 = ago(2);
  const newOnly = () => st().rent !== 'a', noLow = () => !!st().low;
  const isLow = (t) => !!(t && t.floor && t.floor < 4);
  /** 거래를 하나씩 보며 "최근 전세/매매"를 고를 때: t 가 지금 것(cur)보다 나으면 true */
  const rent = (cur, t) => { if (!cur) return true; if (newOnly()) { const a = t.rk !== 'r' && t.d >= d1, b = cur.rk !== 'r' && cur.d >= d1; if (a !== b) return a; } return t.d >= cur.d; };
  const sale = (cur, t) => { if (!cur) return true; if (noLow()) { const a = !isLow(t) && t.d >= d2, b = !isLow(cur) && cur.d >= d2; if (a !== b) return a; } return t.d >= cur.d; };
  /** 날짜순 배열에서 고르기 */
  const lastSale = (arr) => { let c = null; for (const t of arr || []) if (sale(c, t)) c = t; return c; };
  const lastRent = (arr) => { let c = null; for (const t of arr || []) if (rent(c, t)) c = t; return c; };
  /** 전세 목록에서 기준에 맞는 것만 (갱신을 뺐더니 1년 안 거래가 없으면 원래 목록 그대로) */
  const rents = (arr) => { if (!newOnly() || !arr || !arr.length) return arr || []; const a = arr.filter(t => t.rk !== 'r'); if (a.length === arr.length) return arr; const l = a[a.length - 1]; return l && (l.d >= d1 || arr[arr.length - 1].d < d1) ? a : arr; };
  /** 정해진 기간 안에서만 고를 때의 우선순위 (1 = 먼저) */
  const rankRent = (t) => (newOnly() && t.rk === 'r' ? 0 : 1), rankSale = (t) => (noLow() && isLow(t) ? 0 : 1);
  /** 기간 평균을 낼 때 이 전세를 셀지 */
  const useRent = (t) => !newOnly() || t.rk !== 'r';
  const rkText = (t) => (!t ? '' : t.rk === 'r' ? '갱신' : t.rk === 'n' ? '신규' : '');
  /** 금액 옆에 붙이는 작은 표시: 갱신뿐이라 갱신 값을 쓴 경우 · 저층뿐인 경우 */
  const rentMark = (t) => (t && t.rk === 'r' ? '<span class="bsm" title="갱신 계약이에요. 신규 계약보다 쌀 수 있어요">갱신</span>' : '');
  const saleMark = (t) => (isLow(t) && noLow() ? '<span class="bsm" title="4층 이상 거래가 2년 안에 없어 저층 거래를 보여 드려요">저층</span>' : '');
  const text = () => `전세 ${newOnly() ? '신규 계약만' : '갱신 포함'} · 매매 ${noLow() ? '1~3층 빼기' : '모든 층'}`;
  const chip = (only) => `<button type="button" class="bschip" data-basis title="최근 전세·최근 매매를 고르는 기준이에요. 눌러서 바꾸면 모든 탭에 함께 적용돼요">기준: ${only === 'rent' ? `전세 ${newOnly() ? '신규 계약만' : '갱신 포함'}` : text()} ▾</button>`;
  function set(k, v) { const o = Object.assign({}, st(), { [k]: v }); mem = o; Store.set(K, o); }
  /* 고르는 작은 창 */
  let box = null, dirty = false;
  function css() {
    if (document.getElementById('bsCss')) return; const e = document.createElement('style'); e.id = 'bsCss';
    e.textContent = `.bschip{display:inline-flex;align-items:center;font:inherit;font-size:12px;padding:3px 9px;border-radius:999px;border:1px solid var(--line,#2c3644);background:transparent;color:var(--sub,#9aa6b4);cursor:pointer;white-space:nowrap}.bschip:hover{color:var(--text,#fff);border-color:var(--accent,var(--acc,#4f9cff))}
.bsm{display:inline-block;margin-left:3px;padding:0 4px;border-radius:5px;font-size:10.5px;line-height:1.5;border:1px solid var(--line,#2c3644);color:var(--sub,#9aa6b4);vertical-align:1px;font-weight:500}
#bsPop{position:fixed;z-index:9500;width:min(350px,calc(100vw - 20px));padding:14px;border-radius:14px;background:var(--panel,var(--card,#151b24));color:var(--text,var(--fg,#e9eef4));border:1px solid var(--line,#2c3644);box-shadow:0 12px 34px rgba(0,0,0,.45);font-size:13.5px;line-height:1.55}
#bsPop h4{margin:0 0 6px;font-size:14px}#bsPop .r{display:flex;gap:6px;margin:0 0 4px}#bsPop .r button{flex:1;padding:8px 6px;border-radius:9px;border:1px solid var(--line,#2c3644);background:transparent;color:inherit;font:inherit;font-size:13px;cursor:pointer}#bsPop .r button.on{border-color:var(--accent,var(--acc,#4f9cff));box-shadow:inset 0 0 0 1px var(--accent,var(--acc,#4f9cff));font-weight:700}
#bsPop p{margin:0 0 12px;font-size:12px;color:var(--sub,#9aa6b4)}#bsPop .f{display:flex;gap:6px;justify-content:flex-end}#bsPop .f button{padding:7px 14px;border-radius:9px;border:1px solid var(--line,#2c3644);background:transparent;color:inherit;font:inherit;cursor:pointer}#bsPop .f .go{background:var(--accent,var(--acc,#4f9cff));color:var(--on-accent,var(--acc-ink,#fff));border-color:transparent;font-weight:700}`;
    document.head.appendChild(e);
  }
  let tmp = null;
  function draw() {
    const o = tmp, b = (k, v, t) => `<button type="button" data-k="${k}" data-v="${v}" class="${String(o[k]) === String(v) ? 'on' : ''}">${t}</button>`;
    box.innerHTML = `<h4>최근 전세</h4><div class="r">${b('rent', 'n', '신규 계약만')}${b('rent', 'a', '갱신도 포함')}</div><p>갱신 계약은 시세보다 싸게 맺는 일이 많아요. 섞으면 투자금(매매−전세)이 실제보다 크게 나와요. 신규 계약이 1년 안에 없으면 갱신 값을 <b>갱신</b> 표시와 함께 보여 드려요.</p>
      <h4>최근 매매</h4><div class="r">${b('low', 0, '모든 층')}${b('low', 1, '1~3층 빼기')}</div><p>마지막 거래가 저층이면 시세보다 낮아 보일 수 있어요. 전고점·전저점 계산은 바뀌지 않아요.</p>
      <div class="f"><button type="button" data-x>닫기</button><button type="button" class="go" data-go>적용</button></div>`;
  }
  function close() { if (box) { box.remove(); box = null; } }
  function open(anchor) {
    if (box) return close(); css();
    tmp = Object.assign({}, st()); box = document.createElement('div'); box.id = 'bsPop'; box.setAttribute('role', 'dialog'); draw(); document.body.appendChild(box);
    const r = anchor && anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : { left: 20, bottom: 60, top: 60 }, w = box.offsetWidth, h = box.offsetHeight;
    box.style.left = Math.min(Math.max(10, r.left), innerWidth - w - 10) + 'px'; box.style.top = (r.bottom + 6 + h > innerHeight - 8 ? Math.max(8, r.top - h - 6) : r.bottom + 6) + 'px';
    box.onclick = (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.k) { tmp[b.dataset.k] = b.dataset.k === 'low' ? +b.dataset.v : b.dataset.v; draw(); return; }
      if (b.dataset.x != null) return close();
      if (b.dataset.go != null) {
        if (tmp.rent === st().rent && !!tmp.low === !!st().low) return close();
        mem = Object.assign({}, tmp); Store.set(K, mem); close(); U.toast('기준을 바꿨어요. 화면을 다시 계산합니다.'); setTimeout(() => location.reload(), 500);
      }
    };
  }
  document.addEventListener('click', (e) => {
    const c = e.target.closest && e.target.closest('[data-basis]');
    if (c) { e.preventDefault(); e.stopPropagation(); return open(c); }
    if (box && !e.target.closest('#bsPop')) close();
  }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  if (document.head) css(); else document.addEventListener('DOMContentLoaded', css);
  return { get: () => Object.assign({}, st()), set, newOnly, noLow, isLow, rent, sale, lastSale, lastRent, rents, rankRent, rankSale, useRent, rkText, rentMark, saleMark, text, chip, open, reload: () => { mem = null; }, KEY: K };
})();
