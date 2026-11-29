/* ─────────────────────────────────────────────────────────
   transit.js — 강남역 대중교통 시간·환승 자동 계산 (카카오 대중교통 길찾기, 중계 서버 경유)
   · 서울·경기·인천 단지만 계산합니다. 그 밖의 지역은 "직접 입력"으로 넘깁니다.
   · 브라우저는 카카오를 직접 부를 수 없어서, Cloudflare 중계 서버(kakao-route)를 거칩니다. 카카오 키는 그 서버 안에만 있습니다.
   · 계산 결과는 메모리(R)에만 둡니다. 저장·동기화·PPT·내보내기에 넣지 않습니다. (새로고침하면 사라짐)
     카카오 이용 정책상 응답을 저장하거나 캐싱하지 않기 위한 약속입니다.
   · 하루 호출 상한 900건 (카카오 무료 1,000건 안쪽). 한국시간 날짜 기준, 호출 직전에 1건을 먼저 셉니다.
     세는 곳: Google 로그인 상태면 Firestore(users/내id/autosync/kakaoUsage, 기기 사이 합산) / 아니면 이 기기(localStorage)
   · 카카오가 한도 오류(400, code -10)를 알려 오면 이번 화면에서는 더 부르지 않습니다.
   ───────────────────────────────────────────────────────── */
const Transit = (() => {
  const WORKER = 'https://kakao-route.lds1414.workers.dev';
  const CAP = 900, WARN = 800, USAGE_DOC = 'kakaoUsage', LKEY = 'apt.transitUsage.v1';
  const SIDO_CODE = ['11', '41', '28'], SIDO_NAME = ['서울', '경기', '인천'];

  const R = new Map();                 // 단지(code|key) → 결과. 메모리에만 있음
  const busy = new Map();              // 단지 → 계산 중인 약속(Promise). 같은 단지를 동시에 두 번 부르지 않게
  let stopped = false;                 // 카카오가 한도를 알려 오면 true (새로고침 전까지)
  let onChange0 = () => {};            // 비교 탭이 쓰는 알림 (setOnChange)
  const listeners = new Set();         // 다른 탭(입지 표 · 비교 평가)이 추가로 받는 알림 (listen)
  const onChange = () => { try { onChange0(); } catch (e) { /* 화면 갱신 실패는 무시 */ } listeners.forEach(f => { try { f(); } catch (e) { /* 화면 갱신 실패는 무시 */ } }); };
  let usage = null;                    // { n: 오늘 센 호출 수, where: 'cloud' | 'device' }

  const today = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);   // 한국시간 날짜
  const keyOf = (c) => `${c.code}|${c.key}`;                                          // 평형이 달라도 같은 단지면 같은 결과
  const supported = (c) => {
    const code = String((c && c.code) || '');
    if (/^\d{2}/.test(code)) return SIDO_CODE.includes(code.slice(0, 2));
    return SIDO_NAME.includes(String((c && c.sido) || '').slice(0, 2));
  };
  const setOnChange = (fn) => { onChange0 = fn || (() => {}); };
  const listen = (fn) => { if (typeof fn === 'function') listeners.add(fn); };
  const get = (c) => R.get(keyOf(c));

  /* ═════════ 하루 호출 수 세기 ═════════ */
  async function cloudDoc() {
    try {
      if (typeof FbSync === 'undefined' || !FbSync.configured()) return null;
      const u = await FbSync.user();                      // 로그인하지 않았으면 null
      if (!u || typeof firebase === 'undefined') return null;
      return firebase.firestore().collection('users').doc(u.uid).collection('autosync').doc(USAGE_DOC);
    } catch (e) { return null; }
  }
  const readLocal = () => {
    let d = null;
    try { d = JSON.parse(localStorage.getItem(LKEY) || 'null'); } catch (e) { d = null; }
    return d && d.day === today() ? (+d.n || 0) : 0;
  };
  /** 오늘 몇 건 썼는지 (센 값은 올리지 않음) */
  async function peek() {
    const day = today();
    try {
      const ref = await cloudDoc();
      if (ref) {
        const s = await ref.get(), d = s.exists ? s.data() : {};
        usage = { n: d.day === day ? (+d.n || 0) : 0, where: 'cloud' };
        return usage;
      }
    } catch (e) { /* 아래 이 기기 기준으로 */ }
    usage = { n: readLocal(), where: 'device' };
    return usage;
  }
  /** 호출 직전에 1건을 먼저 셈. 상한이면 { ok:false } */
  async function reserve() {
    const day = today();
    try {
      const ref = await cloudDoc();
      if (ref) {
        const r = await ref.firestore.runTransaction(async (tx) => {
          const s = await tx.get(ref), d = s.exists ? s.data() : {};
          const n = d.day === day ? (+d.n || 0) : 0;
          if (n >= CAP) return { ok: false, n };
          tx.set(ref, { day, n: n + 1, at: new Date().toISOString() });
          return { ok: true, n: n + 1 };
        });
        usage = { n: r.n, where: 'cloud' };
        return r;
      }
    } catch (e) { /* 로그인 안 함·규칙 막힘·오프라인이면 이 기기 기준으로 */ }
    const n = readLocal();
    if (n >= CAP) { usage = { n, where: 'device' }; return { ok: false, n }; }
    try { localStorage.setItem(LKEY, JSON.stringify({ day, n: n + 1 })); } catch (e) { /* 저장이 막혀도 계산은 진행 */ }
    usage = { n: n + 1, where: 'device' };
    return { ok: true, n: n + 1 };
  }

  /* ═════════ 카카오 응답 읽기 (값은 properties 안쪽에 들어 있음) ═════════ */
  const P = (o) => ((o && typeof o.properties === 'object' && o.properties) ? o.properties : (o || {}));
  function summarize(rt) {
    const rp = P(rt), steps = Array.isArray(rt.steps) ? rt.steps : (Array.isArray(rp.steps) ? rp.steps : []);
    const parts = [];
    steps.forEach((s) => {
      const sp = P(s), t = sp.type;
      if (t !== 'SUBWAY' && t !== 'BUS') return;           // 도보·환승 걸음은 건너뜀
      const vs = Array.isArray(sp.vehicles) ? sp.vehicles : (Array.isArray(s.vehicles) ? s.vehicles : []);
      const names = [];
      vs.forEach((v) => { const n = v && v.name ? String(v.name) : ''; if (n && !names.includes(n)) names.push(n); });   // 같은 이름 중복 제거
      parts.push(t === 'SUBWAY' ? (names.join('/') || '지하철') : `버스 ${names.join('/')}`.trim());
    });
    return { sec: +rp.totalTime || 0, min: Math.round((+rp.totalTime || 0) / 60), tr: typeof rp.transfers === 'number' ? rp.transfers : null, type: rp.type || '', parts };
  }
  /** 가장 빠른 경로(같은 시간이면 환승 적은 쪽)와, 지하철만 이용하는 경로 중 가장 빠른 것 */
  function parse(j) {
    const routes = j && Array.isArray(j.routes) ? j.routes : [];
    const list = routes.map(summarize).filter((s) => s.sec > 0);
    if (!list.length) return null;
    const cmp = (a, b) => (a.sec - b.sec) || ((a.tr == null ? 99 : a.tr) - (b.tr == null ? 99 : b.tr));
    list.sort(cmp);
    return { best: list[0], sub: list.find((s) => s.type === 'SUBWAY') || null };
  }
  const fmt = (s) => (s ? `${s.min}분 (환승 ${s.tr == null ? '?' : s.tr}회)` : '');

  /* ═════════ 호출 ═════════ */
  async function fetchRoute(o, d) {
    const url = `${WORKER}/route?start_x=${o.lng}&start_y=${o.lat}&end_x=${d.lng}&end_y=${d.lat}`;
    const ac = new AbortController(), t = setTimeout(() => ac.abort(), 15000);
    try {
      const res = await fetch(url, { signal: ac.signal });            // 따로 붙이는 머리말이 없어서 브라우저의 사전 확인이 필요 없음
      const text = await res.text();
      let json = null;
      try { json = JSON.parse(text); } catch (e) { json = null; }
      return { http: res.status, json };
    } finally { clearTimeout(t); }
  }
  /** from/to = { lat, lng }. force: 이미 값이 있어도 다시 계산 ([🔄] 누를 때) */
  function calc(c, from, to, opt = {}) {
    const key = keyOf(c);
    if (busy.has(key)) return busy.get(key);
    const prev = R.get(key);
    if (!opt.force && prev && (prev.st === 'ok' || prev.st === 'none')) return Promise.resolve(prev);     // 이번 화면에서 이미 계산함 → 다시 부르지 않음
    const p = (async () => {
      if (!supported(c)) { R.set(key, { st: 'out' }); return R.get(key); }
      if (stopped) { R.set(key, { st: 'limit', msg: '카카오 한도에 도달해 이번 화면에서는 멈췄습니다. 새로고침 후 다시 시도하세요.' }); return R.get(key); }
      if (!from || !to) { R.set(key, { st: 'fail', msg: '단지 또는 기준점 위치를 아직 찾지 못했습니다.' }); return R.get(key); }
      R.set(key, { st: 'loading' }); onChange();
      const rs = await reserve();
      if (!rs.ok) { R.set(key, { st: 'limit', msg: `오늘 호출 한도(${CAP}건)에 도달해 멈췄습니다.` }); return R.get(key); }
      try {
        const r = await fetchRoute(from, to), j = r.json;
        if (r.http === 400 && j && j.code === -10) { stopped = true; R.set(key, { st: 'limit', msg: '카카오 무료 한도를 넘었습니다. 내일 다시 시도하세요.' }); return R.get(key); }
        if (r.http === 403) { R.set(key, { st: 'fail', msg: '이 주소에서는 계산할 수 없습니다. (허용된 사이트가 아님)' }); return R.get(key); }
        if (r.http !== 200 || !j) { R.set(key, { st: 'fail', msg: `계산하지 못했습니다. (응답 ${r.http})` }); return R.get(key); }
        const info = j.status === 'OK' || j.status === undefined ? parse(j) : null;
        R.set(key, info ? { st: 'ok', ...info } : { st: 'none' });
      } catch (e) {
        R.set(key, { st: 'fail', msg: e && e.name === 'AbortError' ? '카카오 응답이 늦어 중단했습니다.' : '중계 서버에 연결하지 못했습니다. 인터넷을 확인하세요.' });
      }
      return R.get(key);
    })().finally(() => { busy.delete(key); try { onChange(); } catch (e) { /* 화면 갱신 실패는 무시 */ } });
    busy.set(key, p);
    return p;
  }

  return { calc, get, keyOf, supported, fmt, peek, setOnChange, listen, usage: () => usage, CAP, WARN, _parse: parse };
})();
