/* ─────────────────────────────────────────────────────────
   sisexcel.js — [시세엑셀] 탭 (2027.01)
   지역을 고르면 "시세" 엑셀 양식(30칸 · 수식 · 색 · 숨긴 열 · 안내 시트)으로 내려받습니다.

   호가 가져오는 곳 두 가지
     ① 한판정리   : 저장된 호가(apt.onepan.v1)를 "읽기만" 함
     ② 수집 파일  : 아틀라스 수집 버튼 결과([지역 호가]·[내 단지 호가], .xlsx/.json)를 이 탭에서만 잠깐 씀 (저장 안 함 → 새로고침하면 사라짐)
   · 이 탭은 아무것도 저장하지 않습니다 (Store.set 을 쓰지 않음) → 다른 탭의 기록·동기화·백업에 영향 없음

   칸 채우는 기준
     매매가·매매개수·세낀최저 : 호가 (없으면 빈칸)
     전세가   : 호가 → 없으면 최근 1년 안의 전세 실거래(빨간 글씨, 거래일은 비고). 계산 기준(js/data.js Basis)이 "신규 계약만"이면 신규를 먼저
     전고점·전저점 : 대시보드 공통 기준(Data.peakTrough, 월평균) → 시점은 연-월
     최근 실거래가 : 직거래를 뺀 가장 최근 매매 (Basis 기준)
     공급·전용·유닛 세대수·방·화장실·구조 : 네이버 단지 목록(data/naver) · 구조가 K-apt 와 다르면 비고에 "구조 확인"
     묶음     : 같은 단지에서 공급평이 같고 전용 차이가 2㎡ 이하면 한 줄 (가격은 낮은 값, 개수는 합)
   ───────────────────────────────────────────────────────── */
const SiseExcel = (() => {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const KO = new Intl.Collator('ko', { numeric: true }).compare;
  const PY = 3.3058;
  /* 평형 거르기 (전용㎡ 기준) */
  const SIZES = [['소형', 0, 57], ['59', 57, 66], ['74', 66, 80], ['84', 80, 90], ['대형', 90, 1e9]];
  const sizeOf = (ex) => (SIZES.find(s => ex >= s[1] && ex < s[2]) || SIZES[4])[0];

  /* 화면 상태 (저장하지 않음) */
  const S = { src: 'op', q: '', pick: { op: [], file: [] }, view: '', hh: 0, age: 0, sizes: new Set(SIZES.map(s => s[0])), blank: false, busy: false,
    files: [], quotes: new Map() /* 지역코드 → Map(번호#전용 → 호가 줄) : 올린 파일 */ };
  let regs = [], regMap = new Map(), inited = false, drag = 0;
  const made = new Map();                       // `${출처}|${지역}` → { sig, rows } : 만들어 둔 줄
  const jobs = new Map(), fails = new Map();

  const canUp = () => typeof Access === 'undefined' || Access.canCollect();
  const pad = (n) => String(n).padStart(2, '0');
  const num = (v) => (v === '' || v == null || isNaN(+v) ? null : Math.round(+v));
  const binOf = (a) => (a >= 58 && a < 61 ? 59 : a >= 72 && a < 77 ? 74 : a >= 83 && a < 86 ? 84 : Math.floor(a));       // 수집 버튼 [지역 호가]의 평형 묶음과 같은 기준
  const ymOfAt = (at) => { const m = String(at || '').match(/(\d{4})\D{1,3}(\d{1,2})/); return m ? +m[1] * 100 + +m[2] : 0; };
  const dayOf = (at) => { const m = String(at || '').match(/(\d{4})\D{1,3}(\d{1,2})\D{1,3}(\d{1,2})/); return m ? `${m[1]}-${pad(+m[2])}-${pad(+m[3])}` : ''; };
  const dFull = (d) => String(d).replace(/^(\d{4})(\d\d)(\d\d)$/, '$1-$2-$3');
  const ymTxt = (ym) => `${Math.floor(ym / 100)}-${pad(ym % 100)}`;
  const regName = (c) => { const r = regMap.get(c); return r ? `${r[1]} ${r[2]}` : c; };
  const regShort = (c) => { const r = regMap.get(c); return r ? `${String(r[1]).replace(/특별자치시|특별자치도|통합특별시|특별시|광역시/, '').replace(/^(충청|전라|경상)(.)도$/, (m, a, b) => a[0] + b).replace(/도$/, '')} ${r[2]}` : c; };

  /* ═════════ 호가 읽기 → 지역별 줄 [{ n, g, exc, key, nm, dn, yr, hh, s, sn, r, rn, ls, sk, at }] ═════════ */
  const opItems = () => Store.view('apt.onepan.v1', null) || {};
  /** 한판정리: 지역코드 → { n: 줄 수, at: 가장 최근 수집일 } */
  let opIdx = null, opRef = null;
  function opIndex() {
    const items = opItems(); if (opIdx && opRef === items) return opIdx;
    const m = new Map();
    for (const it of Object.values(items)) {
      if (!it || !it.code || !Array.isArray(it.sel)) continue;
      for (const g of it.sel) { const q = lastQ(it, g); if (!q) continue; const o = m.get(it.code) || { n: 0, at: '' }; o.n++; if (String(q.at || '') > o.at) o.at = String(q.at); m.set(it.code, o); }
    }
    opIdx = m; opRef = items; return m;
  }
  /** 그 평형의 가장 최근 달 호가 기록 (없으면 null) */
  function lastQ(it, g) {
    const H = (it.h && it.h[g]) || null;
    if (H) { let y = 0; for (const k in H) if (H[k] && +k > y) y = +k; if (y) return Object.assign({ ym: y }, H[y]); }
    const q = (it.q || {})[g]; return q && (q.at || q.s != null || q.r != null) ? Object.assign({ ym: ymOfAt(q.at) }, q) : null;
  }
  function opRows(code) {
    const out = [];
    for (const it of Object.values(opItems())) {
      if (!it || it.code !== code || !Array.isArray(it.sel)) continue;
      for (const g of it.sel) {
        const q = lastQ(it, g); if (!q) continue;
        out.push({ n: +it.n || 0, g: +g, exc: ((it.ps || {})[g] || {}).exc || +g, key: it.key || '', nm: it.nm, dn: it.dn || '', yr: it.yr, hh: it.hh,
          s: num(q.s), sn: num(q.sn), r: num(q.r), rn: num(q.rn), ls: num(q.ls), sk: !!q.sk, at: q.at || '', ym: q.ym });
      }
    }
    return out;
  }
  const quoteRows = (src, code) => (src === 'op' ? opRows(code) : [...((S.quotes.get(code) || new Map()).values())]);
  const idx = (src) => {
    if (src === 'op') return opIndex();
    const m = new Map(); S.quotes.forEach((q, c) => { let at = ''; q.forEach(x => { if (String(x.at) > at) at = String(x.at); }); m.set(c, { n: q.size, at }); }); return m;
  };

  /* ── 수집 파일 읽기 ── */
  const isJson = (f) => /\.json$/i.test(f.name);
  /** [지역 호가] 결과가 아니면 null */
  async function readRegion(f) {
    if (isJson(f)) {
      let j; try { j = JSON.parse(await f.text()); } catch (e) { throw new Error('파일 내용이 깨져 있어요.'); }
      if (!j || j.type !== 'atlas-naver-region-quotes' || !Array.isArray(j.rows)) return null;
      const at = j.local || j.at || '';
      return j.rows.map(x => ({ n: +x.n, g: Math.floor(+x.exc || +x.bin || 0), exc: +x.exc || +x.bin || 0, bin: 1, code: String(x.d || '').slice(0, 5), nm: x.nm || '', dn: x.dn || '', yr: +x.yr || null, hh: +x.hh || null,
        s: num(x.s), sn: num(x.sn), r: num(x.r), rn: num(x.rn), sk: !!x.sk, ls: num(x.ls), at })).filter(x => x.n && x.exc && x.code);
    }
    await needXLSX();
    const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' }), ws = wb.Sheets[wb.SheetNames[0]], aoa = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
    const h = aoa.findIndex(r => r.includes('법정동코드') && r.includes('네이버번호')); if (h < 1) return null;
    const head = aoa[h], top = aoa[h - 1], ci = (t) => head.indexOf(t), idC = ci('아틀라스ID'), nC = ci('네이버번호'), dC = ci('수집일');
    const all = aoa.slice(h + 1).filter(r => +r[nC]); if (!all.length || (idC >= 0 && all.some(r => String(r[idC] || '').trim()))) return null;
    const body = all.filter(r => String(r[dC] || '').trim()); if (!body.length) throw new Error('"수집일" 칸이 모두 비어 있어요. 수집 버튼으로 채운 결과 파일을 올려 주세요.');
    const ym = ymOfAt(body[0][dC]), lab = `${Math.floor(ym / 100)}년 ${ym % 100}월`;
    let gi = head.findIndex((x, i) => x === '매매' && String(top[i]).trim() === lab); if (gi < 0) gi = head.indexOf('매매'); if (gi < 0) return null;
    const v = (r, t) => { const i = ci(t); return i >= 0 ? r[i] : ''; };
    return body.map(r => ({ n: +r[nC], g: Math.floor(+v(r, '전용㎡') || 0), exc: +v(r, '전용㎡') || 0, bin: 1, code: String(v(r, '법정동코드')).slice(0, 5), nm: String(v(r, '단지명')), dn: String(v(r, '동')), yr: +v(r, '연식') || null, hh: +v(r, '세대수') || null,
      s: num(r[gi]), sn: num(r[gi + 1]), r: num(r[gi + 3]), rn: num(r[gi + 4]), sk: String(v(r, '세낀')).trim() === '세낀', ls: num(v(r, '세낀최저')), at: String(r[dC]) })).filter(x => x.n && x.exc && x.code);
  }
  /** [내 단지 호가] 결과 — 아틀라스ID = "지역코드|동|지번|단지명#전용" */
  async function readMine(f) {
    const res = await NaverQuote.readFile(f);
    return res.rows.map(x => {
      const m = /^(\d{5})\|(.*)#(\d+)$/.exec(String(x.id || '')); if (!m) return null;
      const p = Data.parseKey(m[2]), g = +x.g ? Math.floor(+x.g) : +m[3];
      return { n: +x.n || 0, g, exc: g, code: m[1], key: m[2], nm: x.nm || p.name, dn: p.dong || '', yr: null, hh: null, s: num(x.s), sn: num(x.sn), r: num(x.r), rn: num(x.rn), sk: !!x.sk, ls: num(x.ls), at: res.at };
    }).filter(Boolean);
  }
  async function addFiles(list) {
    const fs = [...list].filter(f => /\.(xlsx|json)$/i.test(f.name)); if (!fs.length) return U.toast('수집 결과 파일(.xlsx 또는 .json)을 골라 주세요.');
    S.busy = true; draw(); const got = new Set();
    for (const f of fs) {
      try {
        const rg = await readRegion(f), rows = rg || await readMine(f);
        if (!rows.length) throw new Error('읽을 수 있는 줄이 없어요.');
        const codes = new Set();
        for (const x of rows) {
          let q = S.quotes.get(x.code); if (!q) S.quotes.set(x.code, q = new Map());
          const k = `${x.n || x.key}#${x.g}`, old = q.get(k); if (!old || String(x.at) >= String(old.at)) q.set(k, x);          // 같은 단지·평형이 두 파일에 있으면 늦게 모은 값
          codes.add(x.code); got.add(x.code);
        }
        S.files = S.files.filter(a => a.name !== f.name); S.files.push({ name: f.name, n: rows.length, codes: [...codes], kind: rg ? '지역 호가' : '내 단지 호가' });
      } catch (e) { console.warn('[시세엑셀]', f.name, e); S.files = S.files.filter(a => a.name !== f.name); S.files.push({ name: f.name, err: String((e && e.message) || e) }); }
    }
    for (const c of got) { made.delete('file|' + c); if (!S.pick.file.includes(c)) S.pick.file.push(c); }
    if (got.size) { S.src = 'file'; S.view = [...got][0]; }
    S.busy = false; draw(); ensure();
  }

  /* ═════════ 한 지역의 줄 만들기 ═════════ */
  const uniq = (a) => [...new Set(a)];
  const slash = (a) => { const u = uniq(a.filter(v => v > 0)).sort((x, y) => x - y); return !u.length ? '' : u.length === 1 ? u[0] : u.join('/'); };
  const KS = { 10: '계단식', 20: '복도식', 30: '복합식' };
  /** 현관 구조: 네이버 평형별 값 → 계단식·복도식·복합식. K-apt(단지 전체 값)와 어긋나면 chk */
  function structOf(ps, kp) {
    const u = uniq(ps.map(p => +p[7]).filter(v => KS[v])), k = kp === '혼합식' ? '복합식' : /^(계단식|복도식)$/.test(kp || '') ? kp : '';
    if (!u.length) return { t: k, chk: false };
    const t = u.length > 1 ? '복합식' : KS[u[0]]; return { t, chk: !!k && k !== t };
  }
  const min = (a) => { const v = a.filter(x => x != null); return v.length ? Math.min(...v) : null; };
  const sum = (a) => { const v = a.filter(x => x != null); return v.length ? v.reduce((p, c) => p + c, 0) : null; };
  const yearAgo = () => { const t = new Date(); t.setFullYear(t.getFullYear() - 1); return U.ymd(t); };

  async function build(src, code) {
    const Q = quoteRows(src, code), ni = await Data.json('naver/index.json', null), nv = ni && ni.r && ni.r[code] ? await Data.json(`naver/${code}.json`, null) : null;
    const byN = new Map(), byKey = new Map();
    ((nv && nv.items) || []).forEach(x => { byN.set(+x.n, x); const own = `${x.dn || ''}|${x.j || ''}|${x.nm || x.n}`; if (!byKey.has(own)) byKey.set(own, x); (x.a || []).forEach(a => { if (a && a[0] === code && a[1]) byKey.set(a[1], x); }); });
    const kp = ((await Data.kapt(code)) || {}).m || {};
    /* ① 단지마다 모으고, 같은 평형끼리 묶기 */
    const cx = new Map();
    for (const q of Q) {
      const x = byN.get(q.n) || byKey.get(q.key) || null, id = x ? x.n : q.n || q.key;
      const all = (x && x.p) || [], ps = all.filter(p => (q.bin ? binOf(+p[1]) === binOf(q.exc) : Math.floor(+p[1]) === q.g));
      const main = ps.slice().sort((a, b) => (+b[4] || 0) - (+a[4] || 0))[0];                     // 세대수가 가장 많은 타입의 면적을 대표로
      const c = cx.get(id) || cx.set(id, { x, q, L: [] }).get(id);
      c.L.push({ q: [q], ps, ex: main ? +main[1] : q.exc, py: main && +main[2] ? Math.floor(+main[2] / PY) : null, gs: uniq([q.g, ...ps.map(p => Math.floor(+p[1]))]) });
    }
    const keysOf = (c) => uniq([...((c.x && c.x.a) || []).filter(a => a && a[0] === code).map(a => a[1]), c.q.key].filter(Boolean));
    const keys = uniq([...cx.values()].flatMap(keysOf));
    /* ② 실거래 (필요한 단지만) */
    const Y1 = new Date().getFullYear(), tr = new Map();
    if (keys.length) {
      const want = new Set(keys), data = await Data.loadKeys(code, keys, Math.floor(CONFIG.PEAK_FROM / 10000), Y1);
      for (const kind of ['sale', 'rent']) Data.eachTrade(data[kind], k => want.has(k), (k, t) => { const o = tr.get(k) || tr.set(k, { sale: [], rent: [] }).get(k); o[kind].push(t); });
    }
    const latest = U.ymd(new Date()), from = yearAgo(), newest = Q.reduce((a, q) => Math.max(a, ymOfAt(q.at) || q.ym || 0), 0), out = [];
    for (const c of cx.values()) {
      const L = c.L.sort((a, b) => a.ex - b.ex), G = [];
      for (const l of L) {
        const p = G[G.length - 1];
        if (p && p.py != null && p.py === l.py && l.ex - p.lo <= 2) { p.q.push(...l.q); p.ps = uniq([...p.ps, ...l.ps]); p.gs = uniq([...p.gs, ...l.gs]); } else G.push(Object.assign({ lo: l.ex }, l));
      }
      const ks = keysOf(c), kx = ks.map(k => kp[k] && kp[k][3]).find(Boolean) || '';
      for (const r of G) {
        const main = r.ps.slice().sort((a, b) => (+b[4] || 0) - (+a[4] || 0))[0], memo = [];
        const pickT = (kind) => {                                                                   // 같은 전용(㎡ 내림) → 없으면 ±1㎡
          const T = ks.flatMap(k => (tr.get(k) || {})[kind] || []), a = T.filter(t => r.gs.includes(t.g));
          return (a.length ? a : T.filter(t => r.gs.some(g => Math.abs(g - t.g) === 1))).sort((x, y) => x.d - y.d);
        };
        const sale = pickT('sale').filter(t => !t.direct), pt = Data.peakTrough(sale, false), last = Basis.lastSale(sale);
        const s = min(r.q.map(q => q.s)), rq = min(r.q.map(q => q.r));
        let j = rq, rt = null;
        if (j == null) {
          const R = pickT('rent').filter(t => t.d >= from && t.d <= latest).reverse();
          rt = R.find(t => Basis.rankRent(t)) || R[0] || null; if (rt) { j = rt.price; memo.push(`전세 실거래 ${dFull(rt.d)}${rt.rk === 'r' ? ' (갱신)' : ''}`); }
        }
        if (rt && s != null && j / s < 0.3) memo.push('전세 금액 확인');                              // 특수한 계약(가족·일부 임대 등)으로 보이는 너무 낮은 값
        if (r.q.some(q => q.sk && q.s === s && s != null)) memo.push('매매가는 세낀 매물');
        const st = structOf(r.ps, kx); if (st.chk) memo.push('구조 확인');
        if (r.q.length > 1) memo.push(`전용 ${uniq(r.q.map(q => q.g)).sort((a, b) => a - b).join('·')} 묶음`);
        if (!ks.some(k => tr.has(k))) memo.push('실거래 자료 없음');
        const qym = Math.max(...r.q.map(q => ymOfAt(q.at) || q.ym || 0)); if (qym && qym < newest) memo.push(`${ymTxt(qym)} 호가`);
        const ex = main ? +main[1] : r.ex, py = main && +main[2] ? Math.floor(+main[2] / PY) : null;
        out.push({ dn: (c.x && c.x.dn) || c.q.dn || '', nm: (c.x && c.x.nm) || c.q.nm || '', hh: (c.x && c.x.hh) || c.q.hh || null, yr: +String((c.x && c.x.ua) || '').slice(0, 4) || +c.q.yr || null,
          sup: py ? +(py * PY).toFixed(2) : null, py, ex, uh: sum(r.ps.map(p => +p[4] || null)), rm: slash(r.ps.map(p => +p[5])), bt: slash(r.ps.map(p => +p[6])), st: st.t,
          s, j, jReal: !!rt, jn: sum(r.q.map(q => q.rn)) || 0, sn: sum(r.q.map(q => q.sn)) || 0, ls: min(r.q.map(q => q.ls)),
          hi: pt.peak ? pt.peak.price : null, him: pt.peak ? ymTxt(pt.peak.ym) : '', lo: pt.trough ? pt.trough.price : null, lom: pt.trough ? ymTxt(pt.trough.ym) : '',
          last: last ? last.price : null, ld: last ? dFull(last.d) : '', memo: memo.join(' · ') });
      }
    }
    return out.sort((a, b) => KO(a.dn, b.dn) || KO(a.nm, b.nm) || a.ex - b.ex);
  }
  /** 이 지역 자료가 바뀌었는지 가볍게 보는 표시 */
  const sigOf = (src, code) => { const o = idx(src).get(code); return o ? `${o.n}|${o.at}` : ''; };
  const rowsOf = (src, code) => { const m = made.get(`${src}|${code}`); return m && m.sig === sigOf(src, code) ? m.rows : null; };
  function make(src, code) {
    const k = `${src}|${code}`, have = rowsOf(src, code); if (have) return Promise.resolve(have);
    if (!jobs.has(k)) { fails.delete(k); const sig = sigOf(src, code); jobs.set(k, build(src, code).then(rows => { made.set(k, { sig, rows }); return rows; }).catch(e => { console.error('[시세엑셀]', code, e); fails.set(k, String((e && e.message) || e)); throw e; }).finally(() => jobs.delete(k))); }
    return jobs.get(k);
  }
  /** 지금 보는 지역의 줄을 만들고 화면 갱신 */
  async function ensure() {
    const src = S.src, c = S.view; if (!c || rowsOf(src, c)) return;
    try { await make(src, c); } catch (e) { /* 화면에 표시 */ }
    if (S.src === src && S.view === c) draw();
  }
  const pass = (r) => S.sizes.has(sizeOf(r.ex)) && !(S.hh && !(r.hh >= S.hh)) && !(S.age && !(r.yr && new Date().getFullYear() - r.yr < S.age));
  const isBlank = (r) => r.s == null || r.j == null || r.hi == null || r.lo == null || !r.st || r.rm === '' || r.py == null;

  /* ═════════ 엑셀 만들기 (양식 그대로) ═════════ */
  const HEAD = ['시/군/구', '읍/면/동', '생활권', '단지명', '세대수', '연식', '연차', '공급면적(㎡)', '공급면적(평)', '전용면적(㎡)', '유닛 세대수', '방', '화장실', '구조', '매매가', '전세가', '전세개수', '투자금', '전세가율', '전고점', '전고대비매매가', '전저점', '전저대비\n매매가', '매매개수', '세낀최저', '최근 실거래가', '실거래일', '전고점 시점', '전저점 시점', '비고'];
  const COL = (i) => (i < 26 ? String.fromCharCode(65 + i) : 'A' + String.fromCharCode(39 + i));
  const x1 = (t) => String(t).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  function sheet1(code, rows) {
    const Y = new Date().getFullYear(), rg = regName(code), L = [];
    const c = (col, r, s, v) => { const a = `<c r="${col}${r}" s="${s}"`; return v == null || v === '' ? a + '/>' : typeof v === 'number' ? `${a}><v>${v}</v></c>` : `${a} t="inlineStr"><is><t xml:space="preserve">${x1(v)}</t></is></c>`; };
    const f = (col, r, s, fx, v) => (v == null ? `<c r="${col}${r}" s="${s}" t="str"><f>${fx}</f><v></v></c>` : `<c r="${col}${r}" s="${s}"><f>${fx}</f><v>${v}</v></c>`);
    L.push('<row r="1" ht="32.1" customHeight="1">' + HEAD.map((h, i) => c(COL(i), 1, i < 22 ? 1 : 11, h)).join('') + '</row>');
    rows.forEach((d, i) => {
      const r = i + 2, both = d.s != null && d.j != null, iff = (a, b, x) => `IF(OR(${a}${r}="",${b}${r}=""),"",${x})`;
      L.push(`<row r="${r}">` + c('A', r, 2, rg) + c('B', r, 2, d.dn) + c('C', r, 2, d.dn) + c('D', r, 2, d.nm) + c('E', r, 2, d.hh) + c('F', r, 2, d.yr) +
        (d.yr ? f('G', r, 8, `${Y}-F${r}+1`, Y - d.yr + 1) : c('G', r, 8)) + c('H', r, 2, d.sup) + (d.sup ? f('I', r, 10, `H${r}/3.33`, d.sup / 3.33) : c('I', r, 10)) +
        c('J', r, 10, d.ex) + c('K', r, 2, d.uh) + c('L', r, 2, d.rm) + c('M', r, 2, d.bt) + c('N', r, 8, d.st) +
        c('O', r, 6, d.s) + c('P', r, d.jReal ? 12 : 6, d.j) + c('Q', r, 7, d.jn) +
        f('R', r, 3, iff('O', 'P', `O${r}-P${r}`), both ? d.s - d.j : null) + f('S', r, 4, iff('O', 'P', `P${r}/O${r}`), both ? d.j / d.s : null) +
        c('T', r, 3, d.hi) + f('U', r, 4, iff('O', 'T', `(O${r}-T${r})/T${r}`), d.s != null && d.hi ? (d.s - d.hi) / d.hi : null) +
        c('V', r, 3, d.lo) + f('W', r, 5, iff('O', 'V', `(O${r}-V${r})/V${r}`), d.s != null && d.lo ? (d.s - d.lo) / d.lo : null) +
        c('X', r, 8, d.sn) + c('Y', r, 3, d.ls) + c('Z', r, 3, d.last) + c('AA', r, 8, d.ld) + c('AB', r, 8, d.him) + c('AC', r, 8, d.lom) + c('AD', r, 2, d.memo) + '</row>');
    });
    return T.s1a.replace('{REF}', `A1:AD${rows.length + 1}`) + L.join('') + T.s1b;
  }
  function sheet2(src, code, n, total) {
    const at = (idx(src).get(code) || {}).at || '', d = new Date(), today = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const G = ['입력 칸(노란색): 매매가, 전세가, 전세개수 — 투자금·전세가율·전고/전저 대비는 수식으로 자동 계산 (가격 없으면 빈칸)',
      `매매가·전세가·전세개수·매매개수·세낀최저: 네이버 호가 ${src === 'op' ? '한판정리' : '수집 파일'}(${(regMap.get(code) || [])[2] || code}, ${at || '수집일 모름'} 수집) 값 그대로 · 금액 단위는 만원`,
      '전세가 중 빨간색 글씨 = 전세 호가가 없어 최근 1년 안의 전세 실거래가로 채운 값 (거래일은 비고, 신규 계약을 먼저 쓰고 갱신 계약이면 "갱신"으로 표시)',
      '전고점: 2021~2022년 중 월평균 매매 실거래가가 가장 높은 달의 평균 (시점은 "전고점 시점" 칸, 직거래 제외)',
      '전저점: 전고점 이후 ~ 2024년 중 월평균 매매 실거래가가 가장 낮은 달의 평균 (시점은 "전저점 시점" 칸), 그 기간 거래 없으면 빈칸',
      '최근 실거래가: 국토교통부 매매 실거래 중 가장 최근 거래 (2020년 이후, 직거래·취소 거래 제외)',
      '공급면적(평)·전용면적·유닛 세대수·방·화장실·구조: 네이버 단지 목록 기준 / 타입별로 다르면 "2/3"처럼 함께 표시 / 공급면적(㎡)은 공급평×3.3058 환산값',
      '구조: 계단식·복도식·복합식(계단+복도) / 비고에 "구조 확인"이 있으면 K-apt 정보와 달라 직접 확인이 필요한 단지',
      '묶음 기준: 같은 단지·같은 공급평에서 전용면적 차이 2㎡ 이하인 행을 한 행으로 합침 (매매·전세는 낮은 호가, 개수는 합계) / 생활권: 읍·면·동 이름',
      `단지 아틀라스 시세엑셀 탭에서 ${today} 만듦 · ${n}행${n < total ? ` (전체 ${total}행 중 거르기 적용)` : ''}`];
    return T.s2a + G.map((t, i) => `<row r="${i + 1}"><c r="A${i + 1}" t="inlineStr"><is><t xml:space="preserve">${x1(t)}</t></is></c></row>`).join('') + T.s2b;
  }
  /* 작은 zip 만들기 (엑셀 파일 = zip). 브라우저가 압축을 지원하면 압축 */
  const CRC = (() => { const t = new Uint32Array(256); for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[i] = c >>> 0; } return t; })();
  const crc = (b) => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  async function zip(files) {
    const te = new TextEncoder(), parts = [], cen = []; let off = 0;
    const d = new Date(), tm = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), dt = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    for (const [name, text] of files) {
      const nb = te.encode(name), raw = te.encode(text); let body = raw, m = 0;
      if (typeof CompressionStream !== 'undefined') { try { body = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()); m = 8; } catch (e) { body = raw; m = 0; } }
      const h = new DataView(new ArrayBuffer(26)); h.setUint16(0, 20, true); h.setUint16(2, 0x0800, true); h.setUint16(4, m, true); h.setUint16(6, tm, true); h.setUint16(8, dt, true);
      h.setUint32(10, crc(raw), true); h.setUint32(14, body.length, true); h.setUint32(18, raw.length, true); h.setUint16(22, nb.length, true);
      const hb = new Uint8Array(h.buffer), c = new DataView(new ArrayBuffer(16)); c.setUint32(12, off, true);
      parts.push(new Uint8Array([80, 75, 3, 4]), hb, nb, body); cen.push(new Uint8Array([80, 75, 1, 2, 20, 0]), hb, new Uint8Array(c.buffer).subarray(2 + 0, 16), nb);
      off += 30 + nb.length + body.length;
    }
    const size = cen.reduce((a, b) => a + b.length, 0), e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, off, true);
    return new Blob([...parts, ...cen, new Uint8Array(e.buffer)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }
  const book = (src, code, rows, total) => zip([['[Content_Types].xml', T.ct], ['_rels/.rels', T.rels], ['xl/workbook.xml', T.wb.replace('{REF}', `$A$1:$AD$${rows.length + 1}`)], ['xl/_rels/workbook.xml.rels', T.wbr],
    ['xl/styles.xml', T.styles], ['xl/theme/theme1.xml', T.theme], ['xl/worksheets/sheet1.xml', sheet1(code, rows)], ['xl/worksheets/sheet2.xml', sheet2(src, code, rows.length, total)]]);
  const fileName = (code) => { const r = regMap.get(code) || ['', '', code], d = new Date(); return `${r[1]}_${String(r[2]).replace(/\s+/g, '_')}_시세_${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}.xlsx`; };
  function save(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 20000); }
  async function download() {
    const src = S.src, list = S.pick[src].slice(); if (!list.length || S.busy) return;
    S.busy = true; draw(); let ok = 0; const bad = [], none = [];
    for (const c of list) {
      try { const all = await make(src, c), rows = all.filter(pass); if (!rows.length) { none.push(regShort(c)); continue; }
        if (ok) await new Promise(r => setTimeout(r, 500));                                          // 여러 파일을 잇달아 받을 때 브라우저가 놓치지 않게
        save(await book(src, c, rows, all.length), fileName(c)); ok++; }
      catch (e) { console.error('[시세엑셀] 내려받기', c, e); bad.push(regShort(c)); }
    }
    S.busy = false; draw();
    U.toast([ok ? `엑셀 ${ok}개를 받았어요.` : '', none.length ? `${none.join(', ')}: 거르기에 맞는 단지가 없어요.` : '', bad.length ? `${bad.join(', ')}: 자료를 불러오지 못했어요. 다시 눌러 주세요.` : ''].filter(Boolean).join(' '));
  }

  /* ═════════ 화면 ═════════ */
  const root = () => $('tab-sisexcel');
  function css() {
    if ($('sxCss')) return; const e = document.createElement('style'); e.id = 'sxCss';
    e.textContent = `#tab-sisexcel .sxl{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:10px}#tab-sisexcel .sxk{width:48px;color:var(--sub);flex:none}
#tab-sisexcel .sxc{border-radius:999px;font-weight:600;min-height:36px;padding:5px 14px}#tab-sisexcel .sxc.on{border-color:var(--accent);background:var(--sel)}#tab-sisexcel .sxc.add{border-style:dashed;background:transparent}#tab-sisexcel .sxc small{color:var(--sub);font-weight:400;margin-left:4px}
#tab-sisexcel .sxc[disabled]{opacity:.5;cursor:default}#tab-sisexcel .sxc.view{box-shadow:0 0 0 2px var(--accent) inset}#tab-sisexcel .sxpick{display:inline-flex}#tab-sisexcel .sxpick .sxc{border-radius:999px 0 0 999px;border-right:0}#tab-sisexcel .sxpick .x{border-radius:0 999px 999px 0;border-color:var(--accent);background:var(--sel);color:var(--sub);padding:5px 12px}
#tab-sisexcel #sxQ{width:260px;border-color:var(--in-border)}#tab-sisexcel .sxdrop{margin-top:10px;padding:16px;border:1px dashed var(--in-border);border-radius:10px;text-align:center;color:var(--sub)}#tab-sisexcel .sxdrop.over{border-color:var(--accent);background:var(--sel);color:var(--text)}
#tab-sisexcel .sxf{margin:8px 0 0;padding:0;list-style:none;font-size:13px;color:var(--sub)}#tab-sisexcel .sxf .err{color:var(--danger)}#tab-sisexcel .sxt th{line-height:1.35;vertical-align:bottom;white-space:nowrap}#tab-sisexcel .sxt{font-size:13px}#tab-sisexcel .sxt td,#tab-sisexcel .sxt th{padding:6px 6px}
#tab-sisexcel .sxt td.q{background:color-mix(in srgb,var(--rent) 9%,transparent)}#tab-sisexcel .sxt td.real{color:var(--up);font-weight:700}#tab-sisexcel .sxt th.nm{position:sticky;left:0;z-index:2;background:var(--panel2)}#tab-sisexcel .sxt td.nm{position:sticky;left:0;background:var(--panel);font-weight:600}
#tab-sisexcel .sxrun{margin-left:auto}#tab-sisexcel .sxred{color:var(--up)}`;
    document.head.appendChild(e);
  }
  const n1 = (v) => (v == null || v === '' ? '' : (+v).toLocaleString('en-US')), pc = (v) => `${(v * 100).toFixed(1)}%`;
  function skeleton() {
    root().innerHTML = `<div class="panel"><div class="bar"><strong>시세엑셀</strong><span class="hint" style="margin:0">지역을 고르면 시세 엑셀 양식으로 내려받아요. 다른 탭의 기록은 읽기만 하고 바꾸지 않아요.</span>
      <button type="button" class="primary sxrun" id="sxDl"></button></div>
      <div class="sxl"><span class="sxk">호가</span><button type="button" class="sxc" data-src="op">한판정리에서 가져오기</button><button type="button" class="sxc" data-src="file">수집 파일 올리기</button></div>
      <div id="sxUp" hidden><div class="sxdrop" id="sxDrop">아틀라스 수집 결과 파일(.xlsx · .json)을 여기에 끌어다 놓거나 <button type="button" id="sxPick">파일 고르기</button><input type="file" id="sxFile" accept=".xlsx,.json" multiple hidden>
        <br><span class="hint">여러 개를 한꺼번에 올려도 돼요. 이 탭에서만 잠깐 쓰고 저장하지 않아서, 새로고침하면 사라져요.</span></div><ul class="sxf" id="sxFiles"></ul></div>
      <div class="sxl"><span class="sxk">지역</span><input type="search" id="sxQ" autocomplete="off" placeholder="지역 이름 검색 (예: 연제, 수성구)" aria-label="지역 검색"><span id="sxPicked" style="display:contents"></span></div>
      <div class="sxl"><span class="sxk">결과</span><span id="sxFound" style="display:contents"></span></div>
      <div class="sxl"><span class="sxk">거르기</span><select id="sxHh" aria-label="세대수"><option value="0">세대수 전체</option><option value="200">200세대 이상</option><option value="300">300세대 이상</option><option value="500">500세대 이상</option><option value="1000">1,000세대 이상</option></select>
        <select id="sxAge" aria-label="연식"><option value="0">연식 전체</option><option value="5">5년 이내</option><option value="10">10년 이내</option><option value="20">20년 이내</option><option value="30">30년 이내</option></select>
        ${SIZES.map(s => `<button type="button" class="sxc" data-size="${s[0]}" title="전용 ${s[1] ? s[1] + '㎡ 이상' : ''}${s[1] && s[2] < 1e9 ? ' ' : ''}${s[2] < 1e9 ? s[2] + '㎡ 미만' : ''}">${s[0]}</button>`).join('')}
        <span class="hint" style="margin:0">거른 결과 그대로 엑셀에 담겨요</span></div></div>
      <div id="sxOut"></div>`;
    const R = root();
    R.onclick = (e) => {
      const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
      if (b.id === 'sxDl') return download();
      if (b.id === 'sxPick') return $('sxFile').click();
      if (d.src) { S.src = d.src; S.view = S.pick[S.src][0] || ''; draw(); return ensure(); }
      if (d.add) { if (!S.pick[S.src].includes(d.add)) S.pick[S.src].push(d.add); S.view = d.add; draw(); return ensure(); }
      if (d.drop) { S.pick[S.src] = S.pick[S.src].filter(c => c !== d.drop); if (S.view === d.drop) S.view = S.pick[S.src][0] || ''; draw(); return ensure(); }
      if (d.view) { S.view = d.view; draw(); return ensure(); }
      if (d.size) { if (S.sizes.has(d.size)) S.sizes.delete(d.size); else S.sizes.add(d.size); return draw(); }
      if (d.blank != null) { S.blank = !S.blank; return draw(); }
      if (d.retry != null) { fails.clear(); draw(); return ensure(); }
      if (d.clear != null) { S.files = []; S.quotes.clear(); S.pick.file = []; if (S.src === 'file') S.view = ''; [...made.keys()].forEach(k => k.startsWith('file|') && made.delete(k)); return draw(); }
    };
    $('sxQ').oninput = (e) => { S.q = e.target.value; drawFound(); };
    $('sxQ').onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) { const b = $('sxFound').querySelector('[data-add]'); if (b) b.click(); } };
    $('sxHh').onchange = (e) => { S.hh = +e.target.value; draw(); }; $('sxAge').onchange = (e) => { S.age = +e.target.value; draw(); };
    $('sxFile').onchange = (e) => { const f = [...e.target.files]; e.target.value = ''; if (f.length) addFiles(f); };
    const z = $('sxUp'), over = (on) => $('sxDrop').classList.toggle('over', on);
    z.ondragenter = (e) => { e.preventDefault(); drag++; over(true); }; z.ondragover = (e) => e.preventDefault(); z.ondragleave = () => { if (--drag <= 0) { drag = 0; over(false); } };
    z.ondrop = (e) => { e.preventDefault(); drag = 0; over(false); if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files); };
  }
  function drawFound() {
    const ix = idx(S.src), q = S.q.replace(/\s/g, ''), pk = S.pick[S.src], box = $('sxFound');
    const hit = (r) => !q || `${r[1]}${r[2]}`.replace(/\s/g, '').includes(q) || regShort(r[0]).replace(/\s/g, '').includes(q);
    const M = regs.filter(hit), yes = M.filter(r => ix.has(r[0]) && !pk.includes(r[0])), no = q ? M.filter(r => !ix.has(r[0])) : [], N = 14;
    const h = yes.slice(0, N).map(r => `<button type="button" class="sxc add" data-add="${r[0]}">+ ${esc(regShort(r[0]))}<small>${ix.get(r[0]).n}</small></button>`);
    if (yes.length > N) h.push(`<span class="hint" style="margin:0">외 ${yes.length - N}곳 — 이름을 검색해 보세요</span>`);
    no.slice(0, Math.max(0, 8 - h.length)).forEach(r => h.push(`<button type="button" class="sxc add" disabled>${esc(regShort(r[0]))}<small>호가 없음</small></button>`));
    if (no.length && !yes.length) h.push(`<span class="hint" style="margin:0">${S.src === 'op' ? '한판정리에 호가를 올리거나, 위의 [수집 파일 올리기]로 바로 만들 수 있어요' : '올린 파일에 없는 지역이에요'}</span>`);
    if (!h.length) h.push(`<span class="hint" style="margin:0">${q ? (M.length ? '이미 고른 지역이에요' : '맞는 지역이 없어요') : ix.size ? '모든 지역을 골랐어요' : S.src === 'op' ? '한판정리에 올린 호가가 아직 없어요. [수집 파일 올리기]로도 만들 수 있어요' : '수집 결과 파일을 올리면 지역이 자동으로 골라져요'}</span>`);
    box.innerHTML = h.join('');
  }
  function draw() {
    if (!inited) return; const src = S.src, pk = S.pick[src], ix = idx(src);
    root().querySelectorAll('[data-src]').forEach(b => { const on = b.dataset.src === src; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); if (b.dataset.src === 'file') b.hidden = !canUp(); });
    root().querySelectorAll('[data-size]').forEach(b => { const on = S.sizes.has(b.dataset.size); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    const dl = $('sxDl'); dl.disabled = !pk.length || S.busy; dl.textContent = S.busy ? '만드는 중…' : pk.length ? `엑셀 내려받기 (${pk.length}개 지역)` : '엑셀 내려받기';
    $('sxUp').hidden = src !== 'file';
    $('sxFiles').innerHTML = S.files.map(f => (f.err ? `<li class="err">${esc(f.name)} — ${esc(f.err)}</li>` : `<li>${esc(f.name)} — ${f.kind} ${f.n}줄 · ${esc(f.codes.map(regShort).join(', '))}</li>`)).join('') + (S.files.length ? '<li><button type="button" class="mini" data-clear>올린 파일 비우기</button></li>' : '');
    $('sxPicked').innerHTML = pk.map(c => `<span class="sxpick"><button type="button" class="sxc on${c === S.view ? ' view' : ''}" data-view="${c}" title="눌러서 미리보기">${esc(regShort(c))}<small>${(ix.get(c) || {}).n || 0}</small></button><button type="button" class="x" data-drop="${c}" aria-label="${esc(regShort(c))} 빼기">✕</button></span>`).join('') +
      (pk.length ? `<span class="hint" style="margin:0">지역마다 엑셀 파일 하나</span>` : '');
    drawFound(); drawOut();
  }
  function drawOut() {
    const box = $('sxOut'), c = S.view, src = S.src;
    if (!c) { box.innerHTML = '<div class="panel empty">지역을 고르면 여기에 미리보기가 나와요.</div>'; return; }
    const all = rowsOf(src, c), er = fails.get(`${src}|${c}`);
    if (!all) { box.innerHTML = er ? `<div class="panel empty">${esc(regShort(c))} 자료를 불러오지 못했어요. <button type="button" data-retry>다시 시도</button></div>` : `<div class="panel empty">${esc(regShort(c))} 실거래와 단지 정보를 불러오는 중…</div>`; return; }
    const R = all.filter(pass), cnt = (f) => R.filter(f).length, card = (k, v, s, cl) => `<div class="card"><div class="k">${k}</div><div class="v${cl ? ' ' + cl : ''}">${v}행</div><div class="s">${s}</div></div>`;
    const jq = cnt(r => r.j != null && !r.jReal), jr = cnt(r => r.jReal), show = S.blank ? R.filter(isBlank) : R, at = (idx(src).get(c) || {}).at, lim = show.slice(0, 400);
    const tr = lim.map(d => { const both = d.s != null && d.j != null, up = d.s != null && d.hi ? (d.s - d.hi) / d.hi : null;
      return `<tr><td class="l">${esc(d.dn)}</td><td class="l nm">${esc(d.nm)}</td><td>${n1(d.hh)}</td><td>${d.yr || ''}</td><td>${d.py ?? ''}</td><td title="${d.ex}㎡">${Math.round(d.ex)}</td><td class="c">${d.rm}</td><td class="c">${d.bt}</td><td class="c">${d.st}</td><td class="q">${n1(d.s)}</td><td class="q${d.jReal ? ' real' : ''}">${n1(d.j)}</td><td class="q">${d.jn}</td><td>${both ? n1(d.s - d.j) : ''}</td><td>${both ? pc(d.j / d.s) : ''}</td><td>${n1(d.hi)}</td><td class="${up == null ? '' : up > 0 ? 'up' : 'down'}">${up == null ? '' : pc(up)}</td><td>${n1(d.lo)}</td><td>${d.s != null && d.lo ? pc((d.s - d.lo) / d.lo) : ''}</td><td>${d.sn}</td><td>${n1(d.ls)}</td><td>${n1(d.last)}</td><td>${d.ld}</td><td>${d.him}</td><td>${d.lom}</td><td class="l">${esc(d.memo)}</td></tr>`; }).join('');
    const keep = box.querySelector('.tablewrap'), sl = keep ? keep.scrollLeft : 0;
    box.innerHTML = `<div class="cards">${card('매매 호가', cnt(r => r.s != null), `빈칸 ${cnt(r => r.s == null)}행 (매물 없음)`)}${card('전세 호가', jq, '수집한 값 그대로')}${card('전세 실거래로 채움', jr, `최근 1년 거래도 없는 ${R.length - jq - jr}행은 빈칸`, 'sxred')}${card('전고점', cnt(r => r.hi != null), `2021~2022년 거래 없는 ${cnt(r => r.hi == null)}행은 빈칸`)}</div>
      <div class="panel"><div class="bar"><strong>미리보기 · ${esc(regShort(c))}</strong><span class="hint" style="margin:0">${R.length}행${R.length < all.length ? ` (전체 ${all.length}행)` : ''}${at ? ` · 호가 ${esc(dayOf(at) || at)} 수집` : ''} · 단위 만원</span>
        <button type="button" class="sxc${S.blank ? ' on' : ''}" data-blank aria-pressed="${S.blank}" title="보기만 바뀌고, 엑셀에는 모두 담겨요">빈칸 있는 행만 보기 (${cnt(isBlank)})</button>
        <span class="hint" style="margin:0 0 0 auto">전세가 검정·흰색 = 호가 · <b class="sxred">빨간색 = 실거래</b></span></div>
        <div class="tablewrap"><table class="sxt"><thead><tr><th class="l">동</th><th class="l nm">단지명</th><th>세대수</th><th>연식</th><th>공급<br>(평)</th><th>전용<br>(㎡)</th><th class="c">방</th><th class="c">화장실</th><th class="c">구조</th><th>매매가</th><th>전세가</th><th>전세<br>개수</th><th>투자금</th><th>전세<br>가율</th><th>전고점</th><th>전고대비</th><th>전저점</th><th>전저대비</th><th>매매<br>개수</th><th>세낀<br>최저</th><th>최근<br>실거래가</th><th>실거래일</th><th>전고점<br>시점</th><th>전저점<br>시점</th><th class="l">비고</th></tr></thead><tbody>${tr || '<tr><td colspan="25" class="c">맞는 단지가 없어요</td></tr>'}</tbody></table></div>
        ${show.length > lim.length ? `<p class="hint">미리보기는 ${lim.length}행까지만 보여요. 엑셀에는 모두 담겨요.</p>` : ''}</div>`;
    if (sl) box.querySelector('.tablewrap').scrollLeft = sl;
  }
  async function open() {
    if (!root()) return; css();
    if (!inited) {
      skeleton(); inited = true;
      regs = (await Data.regions()) || []; regMap = new Map(regs.map(r => [r[0], r]));
      if (typeof Access !== 'undefined' && Access.onChange) Access.onChange(() => { if (!root().hidden) draw(); });      // 로그인이 늦게 확인돼도 [수집 파일 올리기]가 나타나게
      const lr = Store.get('apt.lastRegion', null), ix = opIndex(); if (lr && lr.code && ix.has(lr.code)) { S.pick.op = [lr.code]; S.view = lr.code; }      // 다른 탭에서 보던 지역에 호가가 있으면 먼저 골라 둠 (읽기만)
    }
    const ix = idx('op'); S.pick.op = S.pick.op.filter(c => ix.has(c)); if (S.src === 'op' && !S.pick.op.includes(S.view)) S.view = S.pick.op[0] || '';
    draw(); ensure();
  }

  /* 엑셀 양식 (보내 주신 "시세" 양식의 서식 부분만 — 값은 들어 있지 않음) */
  const T = {
    ct: "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n<Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\"><Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/><Default Extension=\"xml\" ContentType=\"application/xml\"/><Override PartName=\"/xl/workbook.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml\"/><Override PartName=\"/xl/worksheets/sheet1.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml\"/><Override PartName=\"/xl/worksheets/sheet2.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml\"/><Override PartName=\"/xl/theme/theme1.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.theme+xml\"/><Override PartName=\"/xl/styles.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml\"/></Types>",
    rels: "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n<Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\"><Relationship Id=\"rId1\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument\" Target=\"xl/workbook.xml\"/></Relationships>",
    wb: "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n<workbook xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\" xmlns:r=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships\"><bookViews><workbookView xWindow=\"0\" yWindow=\"0\" windowWidth=\"28800\" windowHeight=\"15000\"/></bookViews><sheets><sheet name=\"시세\" sheetId=\"1\" r:id=\"rId1\"/><sheet name=\"안내\" sheetId=\"2\" r:id=\"rId2\"/></sheets><definedNames><definedName name=\"_xlnm._FilterDatabase\" localSheetId=\"0\" hidden=\"1\">시세!{REF}</definedName></definedNames><calcPr calcId=\"191029\"/></workbook>",
    wbr: "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n<Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\"><Relationship Id=\"rId1\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet\" Target=\"worksheets/sheet1.xml\"/><Relationship Id=\"rId2\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet\" Target=\"worksheets/sheet2.xml\"/><Relationship Id=\"rId3\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme\" Target=\"theme/theme1.xml\"/><Relationship Id=\"rId4\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles\" Target=\"styles.xml\"/></Relationships>",
    styles: "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n<styleSheet xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\"><numFmts count=\"1\"><numFmt numFmtId=\"176\" formatCode=\"0.0%\"/></numFmts><fonts count=\"6\"><font><sz val=\"11\"/><color theme=\"1\"/><name val=\"맑은 고딕\"/><family val=\"2\"/><scheme val=\"minor\"/></font><font><b/><sz val=\"10\"/><name val=\"Arial\"/></font><font><sz val=\"10\"/><name val=\"Arial\"/></font><font><sz val=\"8\"/><name val=\"맑은 고딕\"/><family val=\"3\"/><charset val=\"129\"/><scheme val=\"minor\"/></font><font><b/><sz val=\"10\"/><color rgb=\"FFFF0000\"/><name val=\"맑은 고딕\"/><family val=\"3\"/><charset val=\"129\"/></font><font><sz val=\"10\"/><color rgb=\"FFFF0000\"/><name val=\"Arial\"/></font></fonts><fills count=\"4\"><fill><patternFill patternType=\"none\"/></fill><fill><patternFill patternType=\"gray125\"/></fill><fill><patternFill patternType=\"solid\"><fgColor rgb=\"FFD9E1F2\"/></patternFill></fill><fill><patternFill patternType=\"solid\"><fgColor rgb=\"FFFFFBEF\"/><bgColor indexed=\"64\"/></patternFill></fill></fills><borders count=\"2\"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style=\"thin\"><color rgb=\"FFBFBFBF\"/></left><right style=\"thin\"><color rgb=\"FFBFBFBF\"/></right><top style=\"thin\"><color rgb=\"FFBFBFBF\"/></top><bottom style=\"thin\"><color rgb=\"FFBFBFBF\"/></bottom><diagonal/></border></borders><cellStyleXfs count=\"1\"><xf numFmtId=\"0\" fontId=\"0\" fillId=\"0\" borderId=\"0\"/></cellStyleXfs><cellXfs count=\"13\"><xf numFmtId=\"0\" fontId=\"0\" fillId=\"0\" borderId=\"0\" xfId=\"0\"/><xf numFmtId=\"0\" fontId=\"1\" fillId=\"2\" borderId=\"1\" xfId=\"0\" applyFont=\"1\" applyFill=\"1\" applyBorder=\"1\" applyAlignment=\"1\"><alignment horizontal=\"center\" vertical=\"center\" wrapText=\"1\"/></xf><xf numFmtId=\"0\" fontId=\"2\" fillId=\"0\" borderId=\"1\" xfId=\"0\" applyFont=\"1\" applyBorder=\"1\"/><xf numFmtId=\"3\" fontId=\"2\" fillId=\"0\" borderId=\"1\" xfId=\"0\" applyNumberFormat=\"1\" applyFont=\"1\" applyBorder=\"1\"/><xf numFmtId=\"176\" fontId=\"2\" fillId=\"0\" borderId=\"1\" xfId=\"0\" applyNumberFormat=\"1\" applyFont=\"1\" applyBorder=\"1\"/><xf numFmtId=\"10\" fontId=\"2\" fillId=\"0\" borderId=\"1\" xfId=\"0\" applyNumberFormat=\"1\" applyFont=\"1\" applyBorder=\"1\"/><xf numFmtId=\"3\" fontId=\"2\" fillId=\"3\" borderId=\"1\" xfId=\"0\" applyNumberFormat=\"1\" applyFont=\"1\" applyFill=\"1\" applyBorder=\"1\"/><xf numFmtId=\"0\" fontId=\"2\" fillId=\"3\" borderId=\"1\" xfId=\"0\" applyFont=\"1\" applyFill=\"1\" applyBorder=\"1\"/><xf numFmtId=\"0\" fontId=\"2\" fillId=\"0\" borderId=\"1\" xfId=\"0\" applyFont=\"1\" applyBorder=\"1\" applyAlignment=\"1\"><alignment horizontal=\"center\"/></xf><xf numFmtId=\"0\" fontId=\"0\" fillId=\"0\" borderId=\"0\" xfId=\"0\" applyAlignment=\"1\"><alignment horizontal=\"center\"/></xf><xf numFmtId=\"1\" fontId=\"2\" fillId=\"0\" borderId=\"1\" xfId=\"0\" applyNumberFormat=\"1\" applyFont=\"1\" applyBorder=\"1\" applyAlignment=\"1\"><alignment horizontal=\"center\"/></xf><xf numFmtId=\"0\" fontId=\"4\" fillId=\"2\" borderId=\"1\" xfId=\"0\" applyFont=\"1\" applyFill=\"1\" applyBorder=\"1\" applyAlignment=\"1\"><alignment horizontal=\"center\" vertical=\"center\" wrapText=\"1\"/></xf><xf numFmtId=\"3\" fontId=\"5\" fillId=\"3\" borderId=\"1\" xfId=\"0\" applyNumberFormat=\"1\" applyFont=\"1\" applyFill=\"1\" applyBorder=\"1\"/></cellXfs><cellStyles count=\"1\"><cellStyle name=\"표준\" xfId=\"0\" builtinId=\"0\"/></cellStyles><dxfs count=\"8\"><dxf><fill><patternFill><bgColor theme=\"5\" tint=\"0.79998168889431442\"/></patternFill></fill></dxf><dxf><fill><patternFill><bgColor theme=\"8\" tint=\"0.79998168889431442\"/></patternFill></fill></dxf><dxf><font><color rgb=\"FFFF0000\"/></font></dxf><dxf><font><color rgb=\"FF0070C0\"/></font></dxf><dxf><font><b/></font><fill><patternFill><bgColor theme=\"6\" tint=\"0.79998168889431442\"/></patternFill></fill></dxf><dxf><fill><patternFill><bgColor rgb=\"FFEBEBFF\"/></patternFill></fill></dxf><dxf><fill><patternFill><bgColor theme=\"9\" tint=\"0.79998168889431442\"/></patternFill></fill></dxf><dxf><fill><patternFill><bgColor theme=\"0\" tint=\"-4.9989318521683403E-2\"/></patternFill></fill></dxf></dxfs><tableStyles count=\"0\" defaultTableStyle=\"TableStyleMedium9\" defaultPivotStyle=\"PivotStyleLight16\"/></styleSheet>",
    theme: "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n<a:theme xmlns:a=\"http://schemas.openxmlformats.org/drawingml/2006/main\" name=\"Office Theme\"><a:themeElements><a:clrScheme name=\"Office\"><a:dk1><a:sysClr val=\"windowText\" lastClr=\"000000\"/></a:dk1><a:lt1><a:sysClr val=\"window\" lastClr=\"FFFFFF\"/></a:lt1><a:dk2><a:srgbClr val=\"1F497D\"/></a:dk2><a:lt2><a:srgbClr val=\"EEECE1\"/></a:lt2><a:accent1><a:srgbClr val=\"4F81BD\"/></a:accent1><a:accent2><a:srgbClr val=\"C0504D\"/></a:accent2><a:accent3><a:srgbClr val=\"9BBB59\"/></a:accent3><a:accent4><a:srgbClr val=\"8064A2\"/></a:accent4><a:accent5><a:srgbClr val=\"4BACC6\"/></a:accent5><a:accent6><a:srgbClr val=\"F79646\"/></a:accent6><a:hlink><a:srgbClr val=\"0000FF\"/></a:hlink><a:folHlink><a:srgbClr val=\"800080\"/></a:folHlink></a:clrScheme><a:fontScheme name=\"Office\"><a:majorFont><a:latin typeface=\"Cambria\"/><a:ea typeface=\"\"/><a:cs typeface=\"\"/></a:majorFont><a:minorFont><a:latin typeface=\"Calibri\"/><a:ea typeface=\"\"/><a:cs typeface=\"\"/></a:minorFont></a:fontScheme><a:fmtScheme name=\"Office\"><a:fillStyleLst><a:solidFill><a:schemeClr val=\"phClr\"/></a:solidFill><a:gradFill rotWithShape=\"1\"><a:gsLst><a:gs pos=\"0\"><a:schemeClr val=\"phClr\"><a:tint val=\"50000\"/><a:satMod val=\"300000\"/></a:schemeClr></a:gs><a:gs pos=\"35000\"><a:schemeClr val=\"phClr\"><a:tint val=\"37000\"/><a:satMod val=\"300000\"/></a:schemeClr></a:gs><a:gs pos=\"100000\"><a:schemeClr val=\"phClr\"><a:tint val=\"15000\"/><a:satMod val=\"350000\"/></a:schemeClr></a:gs></a:gsLst><a:lin ang=\"16200000\" scaled=\"1\"/></a:gradFill><a:gradFill rotWithShape=\"1\"><a:gsLst><a:gs pos=\"0\"><a:schemeClr val=\"phClr\"><a:shade val=\"51000\"/><a:satMod val=\"130000\"/></a:schemeClr></a:gs><a:gs pos=\"80000\"><a:schemeClr val=\"phClr\"><a:shade val=\"93000\"/><a:satMod val=\"130000\"/></a:schemeClr></a:gs><a:gs pos=\"100000\"><a:schemeClr val=\"phClr\"><a:shade val=\"94000\"/><a:satMod val=\"135000\"/></a:schemeClr></a:gs></a:gsLst><a:lin ang=\"16200000\" scaled=\"0\"/></a:gradFill></a:fillStyleLst><a:lnStyleLst><a:ln w=\"9525\" cap=\"flat\" cmpd=\"sng\" algn=\"ctr\"><a:solidFill><a:schemeClr val=\"phClr\"><a:shade val=\"95000\"/><a:satMod val=\"105000\"/></a:schemeClr></a:solidFill><a:prstDash val=\"solid\"/></a:ln><a:ln w=\"25400\" cap=\"flat\" cmpd=\"sng\" algn=\"ctr\"><a:solidFill><a:schemeClr val=\"phClr\"/></a:solidFill><a:prstDash val=\"solid\"/></a:ln><a:ln w=\"38100\" cap=\"flat\" cmpd=\"sng\" algn=\"ctr\"><a:solidFill><a:schemeClr val=\"phClr\"/></a:solidFill><a:prstDash val=\"solid\"/></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst><a:outerShdw blurRad=\"40000\" dist=\"20000\" dir=\"5400000\" rotWithShape=\"0\"><a:srgbClr val=\"000000\"><a:alpha val=\"38000\"/></a:srgbClr></a:outerShdw></a:effectLst></a:effectStyle><a:effectStyle><a:effectLst><a:outerShdw blurRad=\"40000\" dist=\"23000\" dir=\"5400000\" rotWithShape=\"0\"><a:srgbClr val=\"000000\"><a:alpha val=\"35000\"/></a:srgbClr></a:outerShdw></a:effectLst></a:effectStyle><a:effectStyle><a:effectLst><a:outerShdw blurRad=\"40000\" dist=\"23000\" dir=\"5400000\" rotWithShape=\"0\"><a:srgbClr val=\"000000\"><a:alpha val=\"35000\"/></a:srgbClr></a:outerShdw></a:effectLst><a:scene3d><a:camera prst=\"orthographicFront\"><a:rot lat=\"0\" lon=\"0\" rev=\"0\"/></a:camera><a:lightRig rig=\"threePt\" dir=\"t\"><a:rot lat=\"0\" lon=\"0\" rev=\"1200000\"/></a:lightRig></a:scene3d><a:sp3d><a:bevelT w=\"63500\" h=\"25400\"/></a:sp3d></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val=\"phClr\"/></a:solidFill><a:gradFill rotWithShape=\"1\"><a:gsLst><a:gs pos=\"0\"><a:schemeClr val=\"phClr\"><a:tint val=\"40000\"/><a:satMod val=\"350000\"/></a:schemeClr></a:gs><a:gs pos=\"40000\"><a:schemeClr val=\"phClr\"><a:tint val=\"45000\"/><a:shade val=\"99000\"/><a:satMod val=\"350000\"/></a:schemeClr></a:gs><a:gs pos=\"100000\"><a:schemeClr val=\"phClr\"><a:shade val=\"20000\"/><a:satMod val=\"255000\"/></a:schemeClr></a:gs></a:gsLst><a:path path=\"circle\"><a:fillToRect l=\"50000\" t=\"-80000\" r=\"50000\" b=\"180000\"/></a:path></a:gradFill><a:gradFill rotWithShape=\"1\"><a:gsLst><a:gs pos=\"0\"><a:schemeClr val=\"phClr\"><a:tint val=\"80000\"/><a:satMod val=\"300000\"/></a:schemeClr></a:gs><a:gs pos=\"100000\"><a:schemeClr val=\"phClr\"><a:shade val=\"30000\"/><a:satMod val=\"200000\"/></a:schemeClr></a:gs></a:gsLst><a:path path=\"circle\"><a:fillToRect l=\"50000\" t=\"50000\" r=\"50000\" b=\"50000\"/></a:path></a:gradFill></a:bgFillStyleLst></a:fmtScheme></a:themeElements><a:objectDefaults/><a:extraClrSchemeLst/></a:theme>",
    s1a: "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n<worksheet xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\"><dimension ref=\"{REF}\"/><sheetViews><sheetView tabSelected=\"1\" workbookViewId=\"0\"><pane xSplit=\"4\" ySplit=\"1\" topLeftCell=\"E2\" activePane=\"bottomRight\" state=\"frozen\"/><selection pane=\"topRight\"/><selection pane=\"bottomLeft\"/><selection pane=\"bottomRight\" activeCell=\"E2\" sqref=\"E2\"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight=\"16.5\"/><cols><col min=\"1\" max=\"1\" width=\"13\" customWidth=\"1\"/><col min=\"2\" max=\"3\" width=\"8\" customWidth=\"1\"/><col min=\"4\" max=\"4\" width=\"26.5\" customWidth=\"1\"/><col min=\"5\" max=\"5\" width=\"7\" customWidth=\"1\"/><col min=\"6\" max=\"6\" width=\"6\" customWidth=\"1\"/><col min=\"7\" max=\"7\" width=\"7\" style=\"9\" hidden=\"1\" customWidth=\"1\"/><col min=\"8\" max=\"8\" width=\"10\" hidden=\"1\" customWidth=\"1\"/><col min=\"9\" max=\"9\" width=\"8\" customWidth=\"1\"/><col min=\"10\" max=\"10\" width=\"9\" customWidth=\"1\"/><col min=\"11\" max=\"11\" width=\"9\" hidden=\"1\" customWidth=\"1\"/><col min=\"12\" max=\"13\" width=\"6\" customWidth=\"1\"/><col min=\"14\" max=\"14\" width=\"8\" style=\"9\" customWidth=\"1\"/><col min=\"15\" max=\"16\" width=\"10\" customWidth=\"1\"/><col min=\"17\" max=\"17\" width=\"8\" customWidth=\"1\"/><col min=\"18\" max=\"18\" width=\"10\" customWidth=\"1\"/><col min=\"19\" max=\"19\" width=\"8\" customWidth=\"1\"/><col min=\"20\" max=\"23\" width=\"10\" customWidth=\"1\"/><col min=\"24\" max=\"24\" width=\"8\" customWidth=\"1\"/><col min=\"25\" max=\"25\" width=\"10\" customWidth=\"1\"/><col min=\"26\" max=\"29\" width=\"11\" customWidth=\"1\"/><col min=\"30\" max=\"30\" width=\"30\" customWidth=\"1\"/></cols><sheetData>",
    s1b: "</sheetData><conditionalFormatting sqref=\"J1:J1048576\"><cfRule type=\"cellIs\" dxfId=\"7\" priority=\"2\" operator=\"between\"><formula>70</formula><formula>74</formula></cfRule><cfRule type=\"cellIs\" dxfId=\"6\" priority=\"3\" operator=\"between\"><formula>58</formula><formula>60</formula></cfRule><cfRule type=\"cellIs\" dxfId=\"5\" priority=\"4\" operator=\"between\"><formula>83</formula><formula>85</formula></cfRule></conditionalFormatting><conditionalFormatting sqref=\"N1:N1048576\"><cfRule type=\"containsText\" dxfId=\"4\" priority=\"1\" operator=\"containsText\" text=\"계단\"><formula>NOT(ISERROR(SEARCH(\"계단\",N1)))</formula></cfRule></conditionalFormatting><conditionalFormatting sqref=\"U2:U1048576\"><cfRule type=\"cellIs\" dxfId=\"3\" priority=\"7\" operator=\"lessThan\"><formula>0</formula></cfRule><cfRule type=\"cellIs\" dxfId=\"2\" priority=\"8\" operator=\"greaterThan\"><formula>0</formula></cfRule></conditionalFormatting><conditionalFormatting sqref=\"W1:W1048576\"><cfRule type=\"cellIs\" dxfId=\"1\" priority=\"5\" operator=\"between\"><formula>0.5</formula><formula>0.699</formula></cfRule></conditionalFormatting><conditionalFormatting sqref=\"W2:W1048576\"><cfRule type=\"cellIs\" dxfId=\"0\" priority=\"6\" operator=\"greaterThanOrEqual\"><formula>0.7</formula></cfRule></conditionalFormatting><pageMargins left=\"0.75\" right=\"0.75\" top=\"1\" bottom=\"1\" header=\"0.5\" footer=\"0.5\"/><pageSetup paperSize=\"9\" orientation=\"portrait\"/></worksheet>",
    s2a: "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n<worksheet xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\"><sheetViews><sheetView workbookViewId=\"0\"/></sheetViews><sheetFormatPr defaultRowHeight=\"16.5\"/><cols><col min=\"1\" max=\"1\" width=\"110\" customWidth=\"1\"/></cols><sheetData>",
    s2b: "</sheetData><pageMargins left=\"0.75\" right=\"0.75\" top=\"1\" bottom=\"1\" header=\"0.5\" footer=\"0.5\"/></worksheet>" };
  return { open, addFiles, _t: { build, book, S, make } };
})();
