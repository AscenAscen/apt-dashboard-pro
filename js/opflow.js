/* ─────────────────────────────────────────────────────────
   opflow.js — 시세 일지 (2027.01 · 한판정리 시세 흐름)
   한판정리의 달별 호가는 같은 달에 다시 올리면 덮어써짐 → 카드(단지·평형)마다 "값이 바뀐 때"를 따로 남김
   · 저장: 이 브라우저의 별도 저장소(IndexedDB 'atlas-flow'). 접속할 때 읽지 않고, 한판정리에서 쓸 때만 읽음 → 앱이 무거워지지 않음
       조각 p: '지역코드|달' → { '네이버번호#평형': [[처음, 매매, 전세, 매매 매물, 전세 매물, 마지막], …] }
         처음·마지막 = 그 값을 확인한 때 (그 달 1일 0시부터 몇 분 = 날짜×1440+분). 한 번만 봤으면 마지막은 생략
         같은 값이면 마지막만 늘리고, 같은 값이라도 7일마다 새 줄 (매물 수가 남도록). 같은 날 여러 번이면 그날 마지막 값
       표 m: sync(맞춘 상태) · dirty(아직 안 올린 조각) · seed
   · 동기화: 자동 동기화가 Google 방식일 때만. 같은 users/{나}/autosync 폴더에 flx(목차) · flx연도(조각 목록) · fl…(조각)
       값은 늘어나기만 하므로 두 기기가 같은 조각을 고쳤으면 두 줄을 시각 순서로 합침. 최근 넉 달만 먼저 받고 그 앞은 볼 때 받음
   · 달별 호가(apt.onepan.v1)는 읽지도 고치지도 않음 — 넣을 값은 js/onepan-core.js 가 넘겨줌
   ───────────────────────────────────────────────────────── */
const OpFlow = (() => {
  const DAY = 1440, WEEK = Math.round(6.5 * DAY), RECENT = 4;
  let dbP = null, stamp = 1, last = 0, err = '', busy = null, tm = 0;
  const rq = (r) => new Promise((s, j) => { r.onsuccess = () => s(r.result); r.onerror = () => j(r.error); });
  const done = (t) => new Promise((s, j) => { t.oncomplete = () => s(); t.onerror = t.onabort = () => j(t.error || new Error('저장 실패')); });
  function open() {
    if (!dbP) dbP = new Promise((s, j) => {
      const r = indexedDB.open('atlas-flow', 1);
      r.onupgradeneeded = () => { r.result.createObjectStore('p'); r.result.createObjectStore('m'); };
      r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); dbP = null; }; s(r.result); };
      r.onerror = () => { dbP = null; j(r.error); };
    });
    return dbP;
  }
  const bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('atlas.flow') : null;
  if (bc) bc.onmessage = () => { stamp++; };                       // 다른 창에서 적음 → 다음에 볼 때 다시 읽음
  const touched = () => { stamp++; if (bc) bc.postMessage(1); };

  /* ── 날짜 ── */
  const dn = (y, m, d) => Math.round(Date.UTC(y, m - 1, d) / 864e5);                  // 날짜 → 일련번호
  const ymdOf = (n) => { const t = new Date(n * 864e5); return t.getUTCFullYear() * 10000 + (t.getUTCMonth() + 1) * 100 + t.getUTCDate(); };
  const dayNo = (ymd) => dn(Math.floor(ymd / 10000), Math.floor(ymd / 100) % 100, ymd % 100);
  const ymAdd = (ym, k) => { const i = Math.floor(ym / 100) * 12 + (ym % 100) - 1 + k; return Math.floor(i / 12) * 100 + (i % 12) + 1; };
  /** '2026-12-31 08:30' → { ym, t, day } */
  function atOf(at) {
    const m = /(\d{4})\D{1,3}(\d{1,2})\D{1,3}(\d{1,2})(?:\D+(\d{1,2}):(\d{2}))?/.exec(String(at || '')); if (!m) return null;
    const y = +m[1], mo = +m[2], d = +m[3]; if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    return { ym: y * 100 + mo, t: d * DAY + (+m[4] || 0) * 60 + (+m[5] || 0), day: dn(y, mo, d) };
  }

  /* ── 한 카드의 줄 목록에 값 하나 넣기 (바뀌었으면 true) ── */
  const end = (r) => (r.length > 5 ? r[5] : r[0]), dd = (t) => Math.floor(t / DAY);
  const mk = (t, v) => [t, v.s, v.r, v.sn, v.rn];
  const eq = (r, v) => r[1] === v.s && r[2] === v.r;
  function add(R, t, v) {
    let i = R.length - 1; while (i >= 0 && R[i][0] > t) i--;
    const nx = R[i + 1], c = R[i];
    if (nx && dd(nx[0]) === dd(t)) return false;                                      // 같은 날 더 늦은 값이 이미 있음
    if (!c) {
      if (nx && eq(nx, v) && end(nx) - t < WEEK) { const e = end(nx); nx[0] = t; nx[3] = v.sn; nx[4] = v.rn; nx[5] = e; return true; }
      R.splice(0, 0, mk(t, v)); return true;
    }
    const e = end(c);
    if (t <= e) {                                                                     // 이미 확인한 기간 안
      if (eq(c, v) || t === c[0] || dd(e) === dd(t)) return false;
      const right = [e, c[1], c[2], c[3], c[4]]; c.length = 5; R.splice(i + 1, 0, mk(t, v), right); return true;
    }
    if (eq(c, v) && t - c[0] < WEEK) { c[5] = t; return true; }
    if (dd(c[0]) === dd(t)) {                                                         // 같은 날 다시 올림 → 그날 마지막 값으로
      const p = R[i - 1];
      if (p && eq(p, v) && t - p[0] < WEEK) { p[5] = t; R.splice(i, 1); } else R[i] = mk(t, v);
      return true;
    }
    R.splice(i + 1, 0, mk(t, v)); return true;
  }
  /** 두 조각 합치기: b 의 줄을 시각 순서로 a 에 넣음 */
  function merge(a, b) {
    const o = a || {};
    for (const k in b) {
      if (!o[k]) { o[k] = b[k]; continue; }
      for (const r of b[k]) { const v = { s: r[1], r: r[2], sn: r[3], rn: r[4] }; add(o[k], r[0], v); if (end(r) !== r[0]) add(o[k], end(r), v); }
    }
    return o;
  }

  /* ── 적기: list = [{ code, n, g, at, s, r, sn, rn }] → 새로 적힌 카드 수 ── */
  const nul = (v) => (v == null || !isFinite(v) ? null : +v);
  async function put(list, onStep) {
    const by = new Map();
    for (const x of list) {
      const a = atOf(x.at), code = String(x.code || ''); if (!a || !/^\d{5}$/.test(code) || !x.n || !x.g) continue;
      const k = `${code}|${a.ym}`; let L = by.get(k); if (!L) by.set(k, L = []); L.push([a.t, x]);
    }
    if (!by.size) return 0;
    const db = await open(), ks = [...by.keys()]; let n = 0, wrote = 0;
    for (let i = 0; i < ks.length; i += 20) {                                         // 한 묶음 안에서 읽고 고쳐 적음 → 다른 창과 겹쳐도 안전
      const t = db.transaction(['p', 'm'], 'readwrite'), P = t.objectStore('p'), M = t.objectStore('m'), fin = done(t), part = ks.slice(i, i + 20);
      const olds = await Promise.all([...part.map(k => rq(P.get(k))), rq(M.get('dirty'))]), D = olds.pop() || {}; let chg = 0;
      part.forEach((k, j) => {
        const o = olds[j] || {}; let c = 0;
        const day = new Map(); by.get(k).sort((a, b) => a[0] - b[0]).forEach(z => day.set(`${z[1].n}#${z[1].g}|${dd(z[0])}`, z));        // 카드마다 하루에 하나(그날 마지막 값)
        [...day.values()].sort((a, b) => a[0] - b[0]).forEach(([tt, x]) => { const id = `${x.n}#${x.g}`; if (add(o[id] || (o[id] = []), tt, { s: nul(x.s), r: nul(x.r), sn: nul(x.sn), rn: nul(x.rn) })) c++; });
        if (c) { P.put(o, k); D[k] = (D[k] || 0) + 1; n += c; chg++; }
      });
      if (chg) { M.put(D, 'dirty'); wrote = 1; }
      await fin; if (onStep) onStep(Math.min(1, (i + 20) / ks.length));
    }
    if (wrote) { touched(); syncSoon(); }
    return n;
  }

  /* ── 읽기 ── */
  async function parts(keys) { const db = await open(), P = db.transaction('p').objectStore('p'), v = await Promise.all(keys.map(k => rq(P.get(k)))); return new Map(keys.map((k, i) => [k, v[i]])); }
  /** 조각들 → 한 카드의 줄 [{ d0, d1, s, r, sn, rn }] (d = 날짜 일련번호, 오래된 것부터) */
  function rowsOf(P, code, yms, id) {
    const out = [];
    for (const ym of yms) {
      const o = P.get(`${code}|${ym}`), R = o && o[id]; if (!R) continue;
      const b = dn(Math.floor(ym / 100), ym % 100, 1) - 1;
      for (const r of R) out.push({ d0: b + dd(r[0]), d1: b + dd(end(r)), s: r[1], r: r[2], sn: r[3], rn: r[4] });
    }
    return out;
  }
  /** target 날의 값: 그날까지 마지막으로 확인한 값. 확인한 날이 tol 일보다 더 앞이면 없음 */
  function valAt(rows, target, tol) {
    let hit = null; for (const x of rows) { if (x.d0 > target) break; hit = x; }
    if (!hit) return null; const d = Math.min(hit.d1, target);
    return target - d > tol ? null : { s: hit.s, r: hit.r, sn: hit.sn, rn: hit.rn, d: ymdOf(d) };
  }
  /* 비교 기준: d7·d14·d28·d90 = 그 카드의 마지막 수집일에서 며칠 전 · D20261215 = 그 날짜 */
  const TOL = { 7: 7, 14: 7, 28: 14, 90: 21 };
  const isBase = (c) => /^d\d+$|^D\d{8}$/.test(String(c || ''));
  const baseName = (c) => { c = String(c); if (c[0] === 'D') return `${+c.slice(3, 5) === 0 ? '' : c.slice(1, 5) + '.'}${+c.slice(5, 7)}.${+c.slice(7, 9)}`; const n = +c.slice(1); return n === 90 ? '3개월 전' : `${n / 7}주 전`; };
  /** 카드들의 비교값. list = [{ code, n, g, at }] · bases = ['d7', …] → { 기준: Map('번호#평형' → { s, r, sn, rn, d }) } */
  async function refs(list, bases) {
    const out = {}; bases.forEach(b => { out[b] = new Map(); }); const need = new Set(), L = [];
    for (const x of list) {
      const a = atOf(x.at); if (!a) continue;
      const T = bases.map(b => { const f = b[0] === 'D', t = f ? dayNo(+b.slice(1)) : a.day - +b.slice(1); return [b, t, f ? 21 : TOL[+b.slice(1)] || 14]; }).filter(z => z[1] < a.day);
      if (!T.length) continue; const yms = new Set();
      T.forEach(([, t, tol]) => { let y = Math.floor(ymdOf(t - tol) / 100); const e = Math.floor(ymdOf(t) / 100); while (y <= e) { yms.add(y); y = ymAdd(y, 1); } });
      yms.forEach(y => need.add(`${x.code}|${y}`)); L.push([x, T, [...yms].sort((p, q) => p - q)]);
    }
    if (!L.length) return out;
    await ensureParts([...need]); const P = await parts([...need]);
    for (const [x, T, yms] of L) { const id = `${x.n}#${x.g}`, rows = rowsOf(P, x.code, yms, id); if (rows.length) for (const [b, t, tol] of T) { const v = valAt(rows, t, tol); if (v) out[b].set(id, v); } }
    return out;
  }
  /** 최근 days 일 동안의 가장 싼·비싼 매매 호가 (급매 후보용) → Map('번호#평형' → { lo, hi, n: 처음 확인한 날부터 며칠 }) · 지금 값은 빼고 셈 */
  async function range(list, days) {
    const L = list.map(x => [x, atOf(x.at)]).filter(z => z[1]), need = new Set(), out = new Map();
    L.forEach(z => { const e = z[1].ym; let y = Math.floor(ymdOf(z[1].day - days) / 100); z[2] = []; while (y <= e) { z[2].push(y); need.add(`${z[0].code}|${y}`); y = ymAdd(y, 1); } });
    await ensureParts([...need]); const P = await parts([...need]);
    for (const [x, a, yms] of L) {
      const id = `${x.n}#${x.g}`, R = rowsOf(P, x.code, yms, id).filter(r => r.s != null && r.d1 >= a.day - days && r.d0 < a.day); if (!R.length) continue;
      out.set(id, { lo: Math.min(...R.map(r => r.s)), hi: Math.max(...R.map(r => r.s)), n: a.day - Math.max(R[0].d0, a.day - days) });
    }
    return out;
  }
  /** 묶음끼리 겹쳐 보기: groups = [{ k, cards: [{ code, n, g }] }] · back = 며칠 전부터 (0 = 전체)
      모든 묶음에 값이 있는 첫날을 100 으로 두고, 그날과 견줄 수 있는 같은 카드끼리 비율의 평균. 10일 넘게 확인하지 않은 값은 쓰지 않음
      → { base: 기준일, days: [날짜], series: [{ k, n: 견준 카드 수, v: [지수|null] }] } */
  async function index(groups, back) {
    const now = new Date(), T = dn(now.getFullYear(), now.getMonth() + 1, now.getDate()), db = await open();
    const S0 = ((await rq(db.transaction('m').objectStore('m').get('sync'))) || {}).idx || {}, ks = new Set([...(await rq(db.transaction('p').objectStore('p').getAllKeys())), ...Object.values(S0).flatMap(o => Object.keys(o))]);
    const lo = back ? Math.floor(ymdOf(T - back - 10) / 100) : 0, codes = new Set(groups.flatMap(g => g.cards.map(c => c.code))), byC = new Map();
    ks.forEach(k => { const [c, y] = k.split('|'); if (codes.has(c) && +y >= lo) { let a = byC.get(c); if (!a) byC.set(c, a = []); a.push(+y); } }); byC.forEach(a => a.sort((x, y) => x - y));
    const need = [...byC].flatMap(([c, a]) => a.map(y => `${c}|${y}`)); if (!need.length) return null;
    await ensureParts(need); const P = await parts(need); let d0 = Infinity, d1 = 0;
    const G = groups.map(g => ({ k: g.k, R: g.cards.map(c => rowsOf(P, c.code, byC.get(c.code) || [], `${c.n}#${c.g}`)).filter(r => r.length) }));
    G.forEach(g => g.R.forEach(r => { d0 = Math.min(d0, r[0].d0); d1 = Math.max(d1, r[r.length - 1].d1); })); if (!d1) return null;
    if (back) d0 = Math.max(d0, d1 - back); const step = d1 - d0 > 120 ? 7 : 1, D = []; for (let d = d1; d >= d0; d -= step) D.unshift(d);
    const W = G.map(g => g.R.map(r => { let i = -1; return D.map(d => { while (i + 1 < r.length && r[i + 1].d0 <= d) i++; const x = r[i]; return x && x.s > 0 && d - Math.min(x.d1, d) <= 10 ? x.s : null; }); }));
    const live = W.map(w => w.length > 0); let b = D.findIndex((_, i) => W.every((w, j) => !live[j] || w.filter(v => v[i] != null).length >= w.length / 2)); if (b < 0) return null;
    return { base: ymdOf(D[b]), days: D.slice(b).map(ymdOf), series: G.map((g, j) => {
      const w = W[j].filter(v => v[b] != null); return { k: g.k, n: w.length, v: D.slice(b).map((_, i) => { let s = 0, n = 0; for (const v of w) { const x = v[b + i]; if (x == null) continue; const q = x / v[b]; if (Math.abs(q - 1) < .5) { s += q; n++; } } return n && n >= w.length / 2 ? Math.round(s / n * 10000) / 100 : null; }) }; }) };
  }
  /** 한 카드의 모든 줄 (그래프·표) */
  async function series(code, n, g) {
    const db = await open(), idx = ((await rq(db.transaction('m').objectStore('m').get('sync'))) || {}).idx || {};
    const far = Object.values(idx).flatMap(o => Object.keys(o)).filter(k => k.startsWith(code + '|'));
    await ensureParts(far);
    const ks = await rq(db.transaction('p').objectStore('p').getAllKeys(IDBKeyRange.bound(code + '|', code + '|~'))), P = await parts(ks);
    return rowsOf(P, code, ks.map(k => +k.split('|')[1]).sort((a, b) => a - b), `${n}#${g}`).map(x => ({ ...x, d0: ymdOf(x.d0), d1: ymdOf(x.d1) }));
  }
  const getM = async (k) => rq((await open()).transaction('m').objectStore('m').get(k));
  const setM = async (k, v) => { const t = (await open()).transaction('m', 'readwrite'); t.objectStore('m').put(v, k); await done(t); };
  /** 일지 현황: { n: 조각 수, from: 첫 달, to: 끝 달, wait: 아직 안 올린 조각 } */
  async function info() {
    const ks = await rq((await open()).transaction('p').objectStore('p').getAllKeys()), y = ks.map(k => +k.split('|')[1]), D = (await getM('dirty')) || {};
    return { n: ks.length, regions: new Set(ks.map(k => k.split('|')[0])).size, from: y.length ? Math.min(...y) : 0, to: y.length ? Math.max(...y) : 0, wait: Object.keys(D).length, last, err, on: canSync() };
  }

  /* ── 동기화 (Google) ── */
  const canSync = () => { try { return typeof AutoSync !== 'undefined' && typeof FbSync !== 'undefined' && !!FbSync.flRoot && AutoSync.state().on && AutoSync.state().mode === 'google'; } catch (e) { return false; } };
  function print(s) {
    let a = 0xdeadbeef, b = 0x41c6ce57;
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return s.length.toString(36) + '.' + (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
  }
  const text = (o) => '{' + Object.keys(o).sort().map(k => JSON.stringify(k) + ':' + JSON.stringify(o[k])).join(',') + '}';
  const yearOf = (k) => k.split('|')[1].slice(0, 4);
  const newSync = (uid) => ({ uid, ver: null, y: {}, idx: {}, h: {} });
  /** 조각 받기: want = 조각 이름들. 이 기기가 안 고친 조각은 그대로 바꾸고, 고친 조각은 합침 */
  async function fetchParts(u, S, want) {
    const inf = want.map(k => (S.idx[yearOf(k)] || {})[k]);
    const got = await FbSync.parts2(u, inf.map(x => [x[0], x[1]]));
    got.forEach((s, i) => { if (print(s) !== inf[i][2]) throw new Error('시세 일지 조각이 온전하지 않습니다. 잠시 뒤 다시 시도합니다.'); });
    const db = await open();
    for (let i = 0; i < want.length; i += 20) {
      const ks = want.slice(i, i + 20), t = db.transaction(['p', 'm'], 'readwrite'), P = t.objectStore('p'), M = t.objectStore('m'), fin = done(t);
      const cur = await Promise.all([...ks.map(k => rq(P.get(k))), rq(M.get('dirty'))]), D = cur.pop() || {};
      ks.forEach((k, j) => { const r = JSON.parse(got[i + j]); P.put(D[k] && cur[j] ? merge(r, cur[j]) : r, k); S.h[k] = inf[i + j][2]; });
      await fin;
    }
    touched();
  }
  /** 볼 조각 중 아직 안 받은 것 받기 (연결이 안 되면 있는 것만으로 봄) */
  async function ensureParts(keys) {
    if (!canSync()) return;
    try {
      const S = await getM('sync'); if (!S) return; const miss = keys.filter(k => { const c = (S.idx[yearOf(k)] || {})[k]; return c && S.h[k] === undefined; }); if (!miss.length) return;
      const u = await FbSync.user(); if (!u || u.uid !== S.uid) return;
      await fetchParts(u, S, miss); const now = await getM('sync'); if (now && now.uid === S.uid) { miss.forEach(k => { now.h[k] = S.h[k]; }); await setM('sync', now); }
    } catch (e) { console.warn('[opflow] 지난 조각 받기', e); }
  }
  async function syncOnce() {
    const u = await FbSync.user(); if (!u) return;
    let S = await getM('sync'); const root = await FbSync.flRoot(u), rv = root ? root.ver : null;
    if (!S || S.uid !== u.uid || (!root && S.ver != null)) {                          // 이 계정과 처음 맞춤 → 이 기기에 있는 것도 모두 올릴 것으로
      S = newSync(u.uid); const t = (await open()).transaction(['p', 'm'], 'readwrite'), fin = done(t), M = t.objectStore('m'), [ks, D] = await Promise.all([rq(t.objectStore('p').getAllKeys()), rq(M.get('dirty'))]), o = D || {};
      ks.forEach(k => { o[k] = (o[k] || 0) + 1; }); M.put(o, 'dirty'); M.put(S, 'sync'); await fin;
    }
    if (rv !== S.ver) {                                                               // 다른 기기가 올림 → 바뀐 연도의 목록만
      const ys = Object.keys((root && root.y) || {}).filter(y => root.y[y] !== S.y[y] || !S.idx[y]);
      const L = await FbSync.flYears(u, ys.map(y => [y, root.y[y]])); ys.forEach((y, i) => { S.idx[y] = JSON.parse(L[i]); S.y[y] = root.y[y]; });
      S.ver = rv;
    }
    const D0 = (await getM('dirty')) || {}, now = new Date(), cut = ymAdd(now.getFullYear() * 100 + now.getMonth() + 1, -(RECENT - 1));
    const want = []; for (const y in S.idx) for (const k in S.idx[y]) if (S.h[k] !== S.idx[y][k][2] && (+k.split('|')[1] >= cut || S.h[k] !== undefined || D0[k])) want.push(k);
    if (want.length) await fetchParts(u, S, want);
    /* 고친 조각 올리기: 새 이름으로 먼저 올리고 목차를 한 번에 바꾼 뒤 옛 조각을 지움 */
    const D = (await getM('dirty')) || {}, ks = Object.keys(D), P = ks.length ? await parts(ks) : new Map(), ups = [], drop = [], idx = {}, st = Date.now().toString(36) + Math.random().toString(36).slice(2, 6); let i = 0;
    for (const k of ks) {
      const o = P.get(k); if (!o) continue; const s = text(o), h = print(s), y = yearOf(k), c = (S.idx[y] || {})[k];
      if (c && c[2] === h) { S.h[k] = h; continue; }
      const id = `fl${st}n${i++}`; ups.push([id, s]); (idx[y] = idx[y] || { ...(S.idx[y] || {}) })[k] = [id, FbSync.nParts(s), h]; S.h[k] = h; if (c) drop.push([c[0], c[1]]);
    }
    if (ups.length) {
      await FbSync.putParts2(u, ups);
      let r; try { r = await FbSync.flCommit(u, S.ver, Object.fromEntries(Object.entries(idx).map(([y, o]) => [y, JSON.stringify(o)]))); }
      catch (e) { FbSync.delParts2(u, ups.map(([id, s]) => [id, FbSync.nParts(s)])).catch(() => {}); throw e; }
      Object.assign(S.idx, idx); S.ver = r.ver; Object.assign(S.y, r.y);
      if (drop.length) FbSync.delParts2(u, drop).catch(e => console.warn('[opflow] 옛 조각 지우기', e));
    }
    const t = (await open()).transaction('m', 'readwrite'), M = t.objectStore('m'), fin = done(t), cur = (await rq(M.get('dirty'))) || {};
    ks.forEach(k => { if (cur[k] === D[k]) delete cur[k]; }); M.put(cur, 'dirty'); M.put(S, 'sync'); await fin;     // 올리는 사이에 또 적힌 조각은 남겨 둠
    if (Object.keys(cur).length) syncSoon();
  }
  function sync() {
    if (!canSync()) return Promise.resolve(false);
    if (busy) return busy;
    const run = async () => {
      for (let i = 0; i < 3; i++) try { await syncOnce(); last = Date.now(); err = ''; return true; }
        catch (e) { err = e.message || String(e); if (!(e.conflict || e.transient) || i === 2) { console.warn('[opflow] 동기화', e); return false; } await new Promise(r => setTimeout(r, 1500 * (i + 1))); }
      return false;
    };
    busy = (navigator.locks && navigator.locks.request ? navigator.locks.request('atlas.flow', run) : run()).finally(() => { busy = null; });
    return busy;
  }
  function syncSoon() { clearTimeout(tm); tm = setTimeout(sync, 40000); }
  /** 한판정리를 볼 때: 10분에 한 번 다른 기기 것을 받아 옴 */
  const fresh = () => (Date.now() - last > 600000 ? sync() : Promise.resolve(false));

  /* ── 전체 백업 파일 (js/vault.js) ── */
  async function exportAll() {
    const ks = await rq((await open()).transaction('p').objectStore('p').getAllKeys()); if (!ks.length) return null;
    const P = await parts(ks), t = JSON.stringify(Object.fromEntries(P));
    if (!window.CompressionStream) return { v: 1, t };
    const u = new Uint8Array(await new Response(new Blob([t]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()); let s = '';
    for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
    return { v: 1, gz: btoa(s) };
  }
  async function importAll(o) {
    if (!o || (!o.gz && !o.t)) return 0;
    const t0 = o.gz ? await new Response(new Blob([Uint8Array.from(atob(o.gz), c => c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('gzip'))).text() : o.t, A = JSON.parse(t0), ks = Object.keys(A).filter(k => /^\d{5}\|\d{6}$/.test(k)), db = await open();
    for (let i = 0; i < ks.length; i += 20) {
      const part = ks.slice(i, i + 20), t = db.transaction(['p', 'm'], 'readwrite'), P = t.objectStore('p'), M = t.objectStore('m'), fin = done(t);
      const cur = await Promise.all([...part.map(k => rq(P.get(k))), rq(M.get('dirty'))]), D = cur.pop() || {};
      part.forEach((k, j) => { P.put(merge(cur[j], A[k]), k); D[k] = (D[k] || 0) + 1; }); M.put(D, 'dirty'); await fin;
    }
    touched(); syncSoon(); return ks.length;
  }
  /* 지난번에 올리기 전에 창을 닫았으면 이어서 올림 */
  if (typeof document !== 'undefined') setTimeout(() => { if (canSync()) getM('dirty').then(D => { if (D && Object.keys(D).length) sync(); }).catch(() => {}); }, 25000);

  return { put, refs, series, range, index, info, sync, fresh, exportAll, importAll, atOf, isBase, baseName, getM, setM, stamp: () => stamp, dayNo, ymdOf, _t: { add, merge, valAt, text, print } };
})();
