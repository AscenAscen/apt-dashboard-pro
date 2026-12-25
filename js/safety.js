/* ─────────────────────────────────────────────────────────
   safety.js — 🛟 안전 보관: 기록이 지워져도 되돌릴 수 있게 여러 겹으로 보관합니다.
   ① 지우기 직전 자동 보관   덮어쓰기 불러오기·코드 가져오기·내려받기 같은 "지우는 동작"이 시작되기 직전에 전체 기록을 따로 복사해 둠
   ② 매일 자동 보관 (7일)   앱을 처음 여는 날마다 한 장씩. 기록이 가장 많았던 시점도 따로 지켜 줌
   ③ 급감 경고 + 변경 기록   랜드마크·트래킹 같은 중요한 기록이 갑자기 줄거나 0이 되면 바로 "되돌리기" 띄움. 언제·어떤 기능이 바꿨는지 기록
   ④ PC 폴더 자동 파일 백업   (PC 크롬·엣지) 폴더를 한 번 정해 두면 하루 한 번 전체 백업 파일을 저장, 최근 10개 유지
   ⑤ Google 일별 보관함      Google 로그인 동기화를 쓰는 중이면 하루 한 번 클라우드에도 보관 (최근 7일 + 가장 많았던 날)
   ⑦ 복구 지점 (2026-12)     시세 업로드·네이버 연결 같은 큰 작업 직전에 자동으로, 또는 [📌 지금 상태 저장]으로 직접 만듦 (최근 20개)
                             고르면 그 시점 "그대로"(그 뒤 새로 생긴 기록까지 정리) 되돌림. 되돌리기 직전 상태도 복구 지점으로 남겨서 다시 돌아올 수 있음
                             다른 기능에서 쓰는 법:  await Safety.point('시세트래킹 업로드 직전')
   · ①②③⑦ 은 이 브라우저 안의 별도 보관함(IndexedDB 'apt-safety')에 저장 — 기존 기록(Store)과 따로라서 같이 지워지지 않음
     (단, 브라우저의 "사이트 데이터 삭제"는 둘 다 지우므로 ④⑤ 가 필요)
   · 모든 기록 저장(Store.set/remove)을 지켜보기만 하고 값은 바꾸지 않습니다. 이 파일이 없어도 다른 기능은 그대로 동작합니다.
   · 화면: [가이드·설정] 탭 아래 "🛟 안전 보관" / ☁ 동기화 창의 [🛟 안전 보관] / 급감 경고 배너
   ───────────────────────────────────────────────────────── */
const Safety = (() => {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const SKIP = new Set(['apt.lastBackup', 'apt.lock', 'apt.saves.fallback', 'apt.sync.v1']);                 // 백업에 안 넣는 값 (vault.js 와 같음)
  const NAMES = {
    'apt.tracking.v1': ['시세트래킹 단지', '개'], 'apt.folders.v1': ['트래킹 폴더', '개'], 'apt.survey.v1': ['전수조사 값', '개'], 'apt.trkPins.v1': ['고정한 폴더', '개'],
    'apt.land.v1': ['랜드마크 단지', '개'], 'apt.landMonths.v1': ['랜드마크 시세 달', '개'], 'apt.landboard.v1': ['랜드마크 판 설정', '개'],
    'apt.hold.v1': ['보유 단지 장부', '개'], 'apt.opDay.v1': ['호가 하루 기록', '개'],
    'apt.yard.v1': ['1등뽑기 기록', '개'], 'apt.yardSurveys.v1': ['1등뽑기 조사', '개'], 'apt.yardPicks.v1': ['1등뽑기 선택', '개'], 'apt.yardRank.v1': ['1등뽑기 5분위 순위', '개'], 'apt.yardmap.v1': ['앞마당 지역 판', '개'], 'apt.onepan.v1': ['한판정리 단지', '개'], 'apt.smap.v1': ['시세지도 호가 단지', '개'], 'apt.smapAdd.v1': ['시세지도 직접 추가 단지', '개'],
    'apt.onepage.v1': ['원페이지 글', '개'], 'apt.cmp2.v1': ['비교 탭 기록', '개'], 'apt.labelEdits.v1': ['라벨 고친 이름', '개'], 'apt.labelPresets.v1': ['라벨 프리셋', '개'], 'apt.olFix.v1': ['단지 경계 고친 필지', '개'],
    'apt.grouping.v1': ['시세그룹핑 표', '개'], 'apt.loc.v1': ['입지 메모', '개'], 'apt.imjang.v1': ['임장 기록', '개'], 'apt.my.v1': ['내 분석', '개'], 'apt.eval.v1': ['비교평가 기록', '개'], 'apt.evalTables.v1': ['비교평가 표', '개'],
    'apt.alias.v1': ['단지 별칭', '개'], 'apt.pins.v1': ['고정 핀', '개'], 'apt.surveyMeta.v1': ['조사 이름·메모', '개'], 'apt.imjangMap.v1': ['임장지도 설정·선', '개'], 'apt.homePresets.v1': ['홈 프리셋', '개'], 'apt.naverLink.v1': ['네이버 연결 직접 정한 것', '개'],
  };
  const WATCH = new Set(Object.keys(NAMES));                                                               // 급감을 지켜볼 중요한 기록
  const nm = (k) => (NAMES[k] ? NAMES[k][0] : k);
  const unit = (k) => (NAMES[k] ? NAMES[k][1] : '개');
  const cnt = (v) => (v == null ? 0 : Array.isArray(v) ? v.length : (typeof v === 'object') ? Object.keys(v).length : 1);
  const day = (t) => { const d = new Date(t || Date.now()); return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`; };
  const when = (t) => new Date(t).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  const DAILY_KEEP = 7, EVENT_KEEP = 10, POINT_KEEP = 20, FILE_KEEP = 10, LOG_KEEP = 40, SHRINK = 0.5;
  const FILE_RE = /^apt-atlas-autobackup_(\d{8})\.json$/;      // 파일 이름은 영문으로 (브라우저·운영체제에 따라 한글 이름이 막히는 경우 대비)
  let quietN = 0, started = false, busyDaily = false, lastPre = 0, lastDropKey = '', lastDropAt = 0;

  /* ═════════ 별도 보관함 (IndexedDB 'apt-safety') ═════════ */
  let dbp = null;
  function sdb() {
    if (dbp) return dbp;
    dbp = new Promise((res, rej) => {
      try {
        const r = indexedDB.open('apt-safety', 1);
        r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('snap', { keyPath: 'id' }); d.createObjectStore('kv'); d.createObjectStore('log', { keyPath: 'id', autoIncrement: true }); };
        r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); r.onblocked = () => rej(new Error('blocked'));
      } catch (e) { rej(e); }
    });
    dbp.catch(() => { dbp = null; });
    return dbp;
  }
  const rq = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  /** fn(store) 는 rq(...) 같은 약속을 돌려줘야 함. 쓰기가 끝날 때까지 기다림 */
  function tx(name, mode, fn) {
    return sdb().then(d => new Promise((res, rej) => {
      const t = d.transaction(name, mode); let out;
      t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
      Promise.resolve(fn(t.objectStore(name))).then(v => { out = v; }, rej);
    }));
  }
  const kvGet = (k, d) => tx('kv', 'readonly', s => rq(s.get(k))).then(v => (v === undefined ? d : v)).catch(() => d);
  const kvSet = (k, v) => tx('kv', 'readwrite', s => rq(s.put(v, k))).catch(e => console.warn('안전 보관 저장 실패', e));

  /* ═════════ 지금 기록을 한 벌로 모으기 ═════════
     2026.12.25 속도: 기록을 풀지 않고 "저장된 글자 그대로" 모아서 보관합니다 (예전에는 접속할 때·창으로 돌아올 때·30분마다·저장할 때마다
     전체 기록 수 MB 를 풀었다가 다시 복사해, 기록이 많을수록 그때마다 화면이 멈췄음).
     · 개수는 글자를 한 번 훑어 세고, 글자가 그대로면 다시 세지 않음
     · 보관본은 { raw: { 이름: 글자 } } 로 저장. 예전 모양({ store: { 이름: 값 } })으로 보관해 둔 것도 그대로 읽고 되돌릴 수 있음 */
  /** 온전한 JSON 글자인지 (짧은 것은 풀어 보고, 긴 것은 앞뒤 짝만 — Store.set 이 만든 글자라 사실상 늘 온전함) */
  function fine(r) {
    if (!r) return false;
    if (r.length > 3000) { const a = r[0], b = r[r.length - 1]; return (a === '{' && b === '}') || (a === '[' && b === ']') || (a === '"' && b === '"'); }
    try { JSON.parse(r); return true; } catch (e) { return false; }
  }
  /** 지금 기록 전체 → { 이름: 저장된 글자 } */
  function texts() { const o = {}; Store.keys().forEach(k => { if (SKIP.has(k)) return; const r = Store.raw(k); if (fine(r)) o[k] = r; }); return o; }
  const parseAll = (raw) => { const o = {}; Object.keys(raw || {}).forEach(k => { try { o[k] = JSON.parse(raw[k]); } catch (e) { /* 깨진 값은 건너뜀 */ } }); return o; };
  const gather = () => parseAll(texts());
  /** 글자에서 맨 바깥 항목 개수 세기: {…} 는 칸 수, […] 는 개수, 없음·null 은 0, 그 밖은 1 (= cnt 를 풀지 않고) */
  function count(s) {
    if (!s || s === 'null') return 0;
    const c0 = s.charCodeAt(0); if (c0 !== 123 && c0 !== 91) return 1;
    let d = 0, n = 0, q = false, any = false;
    for (let i = 1, L = s.length - 1; i < L; i++) {
      const c = s.charCodeAt(i);
      if (q) { if (c === 92) i++; else if (c === 34) q = false; continue; }
      if (c === 34) { q = true; any = true; } else if (c === 123 || c === 91) { d++; any = true; } else if (c === 125 || c === 93) d--; else if (c === 44) { if (!d) n++; } else if (c > 32) any = true;
    }
    return any ? n + 1 : 0;
  }
  const CM = new Map();                                  // 이름 → { r: 글자, n: 개수 }
  function cntOf(k) { const r = Store.raw(k), m = CM.get(k); if (m && m.r === r) return m.n; const n = fine(r) ? count(r) : 0; CM.set(k, { r, n }); return n; }
  const cntIn = (T, k) => (T[k] === undefined ? 0 : T[k] === Store.raw(k) ? cntOf(k) : count(T[k]));
  const countsIn = (T) => { const o = {}; WATCH.forEach(k => { if (T[k] !== undefined) o[k] = cntIn(T, k); }); return o; };
  const countsNow = () => { const o = {}; WATCH.forEach(k => { if (Store.raw(k) != null) o[k] = cntOf(k); }); return o; };
  const scoreIn = (T) => { let n = 0; WATCH.forEach(k => { n += cntIn(T, k); }); return n; };
  const countsOf = (store) => { const o = {}; WATCH.forEach(k => { if (store[k] !== undefined) o[k] = cnt(store[k]); }); return o; };
  /** { 이름: 글자 } → 한 덩어리 JSON 글자 (풀지 않고 이어 붙임) */
  const joinT = (T) => '{' + Object.keys(T).map(k => JSON.stringify(k) + ':' + T[k]).join(',') + '}';

  /* 매일 보관 · 큰 보관본 압축 · 백업 파일 만들기는 화면과 따로(Worker) — 그쪽에서 저장소(IndexedDB)를 직접 읽고 쓰므로 화면은 멈추지 않습니다.
     ※ 글자로 바꿔 따로 돌리는 함수라 바깥 이름을 쓰지 않습니다 (count·fine 은 위와 같은 내용)
     op: 'count' 개수만 · 'daily' 개수 + 오늘 보관본 저장 · 'zip' 보관본 하나 압축 · 'pack' 전체 기록을 머리말·꼬리말과 이어 한 덩어리로 (how: gz 압축 / blob 파일) */
  async function core(a) {
    const rq = (r) => new Promise((s, j) => { r.onsuccess = () => s(r.result); r.onerror = () => j(r.error); });
    const open = (n) => new Promise((s, j) => { const r = indexedDB.open(n); r.onsuccess = () => s(r.result); r.onerror = () => j(r.error); r.onupgradeneeded = () => { r.transaction.abort(); }; });
    const fine = (r) => { if (typeof r !== 'string' || !r) return false; if (r.length > 3000) { const x = r[0], y = r[r.length - 1]; return (x === '{' && y === '}') || (x === '[' && y === ']') || (x === '"' && y === '"'); } try { JSON.parse(r); return true; } catch (e) { return false; } };
    const count = (s) => {
      if (!s || s === 'null') return 0; const c0 = s.charCodeAt(0); if (c0 !== 123 && c0 !== 91) return 1;
      let d = 0, n = 0, q = false, any = false;
      for (let i = 1, L = s.length - 1; i < L; i++) {
        const c = s.charCodeAt(i); if (q) { if (c === 92) i++; else if (c === 34) q = false; continue; }
        if (c === 34) { q = true; any = true; } else if (c === 123 || c === 91) { d++; any = true; } else if (c === 125 || c === 93) d--; else if (c === 44) { if (!d) n++; } else if (c > 32) any = true;
      }
      return any ? n + 1 : 0;
    };
    const join = (T) => '{' + Object.keys(T).map(k => JSON.stringify(k) + ':' + T[k]).join(',') + '}';
    const pipe = async (C, u8) => { const c = new C('gzip'), out = new Response(c.readable).arrayBuffer(), w = c.writable.getWriter(); await Promise.all([w.write(u8), w.close()]); return out; };
    const canZip = typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined';
    const zip = async (text) => {                          // 압축 → 다시 풀어 글자가 똑같은지 확인
      JSON.parse(text); const buf = await pipe(CompressionStream, new TextEncoder().encode(text));
      if (new TextDecoder().decode(await pipe(DecompressionStream, new Uint8Array(buf))) !== text) throw new Error('압축 확인 실패');
      return buf;
    };
    if (a.op === 'zip') {
      if (!canZip) return { ok: 0 }; const d = await open('apt-safety');
      try {
        const s = await rq(d.transaction('snap').objectStore('snap').get(a.id)); if (!s || !s.raw || s.t !== a.t) return { ok: 0 };
        const z = await zip(join(s.raw)), st = d.transaction('snap', 'readwrite').objectStore('snap'), c = await rq(st.get(a.id)); if (!c || c.t !== a.t || !c.raw) return { ok: 0 };
        delete c.raw; c.z = z; await rq(st.put(c)); return { ok: 1 };
      } finally { d.close(); }
    }
    const T = {}, d = await open('apt-dashboard');
    try { const os = d.transaction('kv').objectStore('kv'), [k, v] = await Promise.all([rq(os.getAllKeys()), rq(os.getAll())]); k.forEach((x, i) => { if (String(x).startsWith('apt.') && !a.skip.includes(x) && fine(v[i])) T[x] = v[i]; }); } finally { d.close(); }
    if (a.op === 'pack') { const text = a.head + join(T) + a.tail; return a.how === 'blob' ? { blob: new Blob([text], { type: 'application/json' }) } : { gz: 1, buf: await pipe(CompressionStream, new TextEncoder().encode(text)) }; }
    const counts = {}, len = {}; let score = 0; a.watch.forEach(k => { if (T[k] !== undefined) { score += counts[k] = count(T[k]); len[k] = T[k].length; } });
    const out = { counts, len, score, n: Object.keys(T).length, saved: 0 };
    if (a.op === 'daily' && out.n && score >= a.min) {
      const rec = { ...a.rec, score }; if (canZip) try { rec.z = await zip(join(T)); } catch (e) { /* 아래에서 그대로 */ } if (!rec.z) rec.raw = T;
      const s = await open('apt-safety'); try { await rq(s.transaction('snap', 'readwrite').objectStore('snap').put(rec)); } finally { s.close(); }
      out.saved = 1;
    }
    return out;
  }
  const bg = (o) => Bg.run('safety', core, { skip: [...SKIP], watch: [...WATCH], ...o });
  const canBg = () => typeof Bg !== 'undefined' && typeof Worker !== 'undefined' && Store.usage().big;      // 큰 저장소(IndexedDB)를 쓰는 중일 때만
  /** 지금 기록 전체를 한 덩어리로 (head + { 이름: 값 } + tail). how: 'gz' → { gz, buf } · 'blob' → { blob } */
  async function pack(how, head, tail) {
    if (canBg() && (how === 'blob' || window.CompressionStream)) try { return await bg({ op: 'pack', how, head, tail }); } catch (e) { console.warn('따로 만들기 실패 → 화면에서', e); }
    const text = head + joinT(texts()) + tail; return how === 'blob' ? { blob: new Blob([text], { type: 'application/json' }) } : Bg.gzip(text);
  }
  const HEAD = () => `{"type":"apt-safety","v":1,"savedAt":"${new Date().toISOString()}","store":`;
  const TAIL = (sv) => (sv ? ',"saves":' + JSON.stringify(sv) : '') + '}';
  /** 가져올 내용(inc)으로 바꾸면 줄어드는 중요 항목 목록. wipe=true 면 inc 에 없는 항목은 0개가 되는 것으로 봄 (vault.js 확인창이 사용) */
  function loss(inc, wipe) {
    const out = [];
    WATCH.forEach(k => {
      const cur = cntOf(k); if (!cur) return;
      const has = inc && inc[k] !== undefined; if (!has && !wipe) return;
      const n = has ? cnt(inc[k]) : 0; if (n < cur) out.push({ k, name: nm(k), unit: unit(k), cur, n });
    });
    return out.sort((a, b) => (b.cur - b.n) - (a.cur - a.n));
  }

  /* ═════════ 변경 기록 ═════════ */
  async function log(type, text, key) {
    try {
      await tx('log', 'readwrite', s => rq(s.add({ t: Date.now(), type, key: key || '', text })));
      const keys = await tx('log', 'readonly', s => rq(s.getAllKeys()));
      if (keys.length > LOG_KEEP) await tx('log', 'readwrite', s => Promise.all(keys.slice(0, keys.length - LOG_KEEP).map(k => rq(s.delete(k)))));
    } catch (e) { /* 무시 */ }
  }
  const logs = () => tx('log', 'readonly', s => rq(s.getAll())).then(a => a.sort((x, y) => y.t - x.t)).catch(() => []);
  /** 누가 바꿨는지 — 호출한 파일 이름을 스택에서 읽음 */
  function who() {
    const st = String(new Error().stack || ''), f = [];
    for (const m of st.matchAll(/([\w.-]+\.js):(\d+)/g)) { if (!/^(safety|data)\.js$/.test(m[1]) && !f.includes(m[1])) f.push(m[1]); if (f.length >= 3) break; }
    return f;
  }
  const WHAT = { 'vault.js': '백업·코드 불러오기', 'sync.js': 'GitHub 내려받기', 'autosync.js': '자동 동기화', 'land.js': '랜드마크 탭', 'tracking.js': '시세트래킹', 'landboard.js': '랜드마크 판', 'common.js': '공통 불러오기' };
  const whoText = (f) => (f.length ? f.map(x => WHAT[x] || x).join(' ← ') : '알 수 없음');

  /* ═════════ 보관함 읽고 쓰기 (이 브라우저) ═════════ */
  async function index() { return (await kvGet('snapIndex', [])).slice().sort((a, b) => b.t - a.t); }
  /* 목록(snapIndex)을 고치는 일은 한 번에 하나씩 — 지우기 직전 + 급감처럼 두 보관본이 동시에 만들어질 때 하나가 목록에서 빠지지 않게 */
  let line = Promise.resolve();
  const inLine = (fn) => { const p = line.then(fn, fn); line = p.catch(() => {}); return p; };
  const SQZ = 200000;                                       // 이보다 큰 보관본은 나중에 조용히 압축
  /** T = { 이름: 저장된 글자 } */
  const addSnap = (kind, label, T) => { const t = Date.now(); return inLine(() => addSnap0(kind, label, T, t)); };
  async function addSnap0(kind, label, T, t) {
    const id = kind === 'daily' ? 'd' + day(t) : kind === 'point' ? `rp${t}` : `${kind[0]}${t}`;
    const rec = { id, kind, t, day: day(t), label, raw: T, score: scoreIn(T) };
    const meta = { id, kind, t, label, score: rec.score, n: Object.keys(T).length, counts: countsIn(T) };
    if (Object.values(T).reduce((a, r) => a + r.length, 0) > SQZ) { meta.big = 1; clearTimeout(sqT); sqT = setTimeout(squeeze, 5000); }
    try { await tx('snap', 'readwrite', s => rq(s.put(rec))); return await enlist(meta); } catch (e) { console.warn('안전 보관 실패', e); return null; }
  }
  /** 저장한 보관본을 목록에 올리고 오래된 것을 정리 */
  async function enlist(meta) {
      let idx = (await index()).filter(x => x.id !== meta.id); idx.push(meta);
      /* 오래된 것 정리: 매일 7개 + 기록이 가장 많았던 날 1개 / 사고·수동 보관은 최근 10개 / 복구 지점은 최근 20개 (따로 셈) */
      const daily = idx.filter(x => x.kind === 'daily').sort((a, b) => b.t - a.t), ev = idx.filter(x => x.kind !== 'daily' && x.kind !== 'point').sort((a, b) => b.t - a.t);
      const pts = idx.filter(x => x.kind === 'point').sort((a, b) => b.t - a.t);
      const peak = daily.slice().sort((a, b) => b.score - a.score)[0];
      const dropIds = [...daily.filter((x, i) => i >= DAILY_KEEP && x !== peak).map(x => x.id), ...ev.slice(EVENT_KEEP).map(x => x.id), ...pts.slice(POINT_KEEP).map(x => x.id)];
      if (dropIds.length) { await tx('snap', 'readwrite', s => Promise.all(dropIds.map(i => rq(s.delete(i))))); idx = idx.filter(x => !dropIds.includes(x.id)); }
      await kvSet('snapIndex', idx);
      return meta;
  }
  /** 큰 보관본을 뒤에서 조용히 압축 (약 1/10). 먼저 글자 그대로 저장을 끝낸 뒤에 하므로, 도중에 창을 닫아도 보관본은 남아 있음.
      압축 → 다시 풀어 글자가 똑같은지 확인된 것만 바꿔 넣음 (화면과 따로 계산) */
  let sqT = null, sqBusy = false;
  async function squeeze() {
    if (sqBusy || !canBg() || !window.CompressionStream || !window.DecompressionStream) return; sqBusy = true;
    try {
      for (const { id, t } of (await index()).filter(x => x.big)) {
        try { await bg({ op: 'zip', id, t }); } catch (e) { console.warn('보관본 압축 건너뜀', e); }
        await inLine(async () => { const idx = await index(), m = idx.find(x => x.id === id && x.t === t); if (m) { delete m.big; await kvSet('snapIndex', idx); } });
      }
    } catch (e) { console.warn('보관본 압축', e); } finally { sqBusy = false; }
  }
  /** 보관본 하나 → { …, store: { 이름: 값 } } (글자·압축으로 보관한 것은 여기서 풂, 예전 모양은 그대로) */
  async function getSnap(id) {
    const s = await tx('snap', 'readonly', st => rq(st.get(id))); if (!s || s.store) return s;
    if (s.z) { const ds = new DecompressionStream('gzip'), out = new Response(ds.readable).text(), w = ds.writable.getWriter(); await Promise.all([w.write(new Uint8Array(s.z)), w.close()]); s.store = JSON.parse(await out); }
    else if (s.raw) s.store = parseAll(s.raw);
    return s;
  }

  /* ═════════ ① 지우기 직전 · ③ 급감 감시 (Store 를 지켜봄) ═════════ */
  function preSnap(f) {
    const now = Date.now(); if (now - lastPre < 60000) return;     // 1분에 한 번만 (연속으로 지울 때 첫 순간에 한 번)
    lastPre = now;
    const T = texts(); if (!Object.keys(T).length) return;
    addSnap('pre', `지우기 직전 (${whoText(f)})`, T);
    log('pre', `지우기 동작 직전 전체 보관 — ${whoText(f)}`);
  }
  function onDrop(key, prev, a, b, f) {                     // prev = 줄기 전 값의 저장된 글자
    const now = Date.now();
    if (key === lastDropKey && now - lastDropAt < 4000) return; lastDropKey = key; lastDropAt = now;
    const label = `${nm(key)} ${a}${unit(key)} → ${b}${unit(key)} (${whoText(f)})`;
    addSnap('drop', label, { [key]: prev });
    log('drop', `급감: ${label}`, key);
    if (!quietN) banner(`⚠ <b>${esc(nm(key))}</b>이(가) <b>${a}${unit(key)} → ${b}${unit(key)}</b>로 줄었습니다. <span class="sfsub">(${esc(whoText(f))})</span>`, [['되돌리기', () => restoreKeys(parseAll({ [key]: prev }), [key], '급감 직전 값으로 되돌렸습니다.')], ['그대로 두기', null]]);
  }
  /** 저장될 값의 개수 (값이 없는 칸은 저장될 때 빠지므로 세지 않음) */
  function cntNext(v) { if (!v || typeof v !== 'object' || Array.isArray(v)) return cnt(v); let n = 0; for (const k in v) if (v[k] !== undefined) n++; return n; }
  function check(key, next) {
    const a = cntOf(key), b = cntNext(next);
    if (a >= 5 && (b === 0 || (a >= 10 && b < a * 0.3))) onDrop(key, Store.raw(key), a, b, who());
    return b;
  }
  function install() {
    if (typeof Store === 'undefined' || Store.__safe) return;
    const oSet = Store.set, oRem = Store.remove;
    Store.set = function (key, value) {
      let b = null; try { if (WATCH.has(key)) b = check(key, value); } catch (e) { console.warn(e); }
      const r = oSet.apply(Store, arguments); if (b != null) CM.set(key, { r: Store.raw(key), n: b });      // 방금 센 개수를 기억 → 다음 저장 때 이전 값을 다시 세지 않음
      return r;
    };
    Store.remove = function (key) { try { if (String(key).startsWith('apt.') && !SKIP.has(key)) { const f = who(); preSnap(f); if (WATCH.has(key)) check(key, undefined); } } catch (e) { console.warn(e); } return oRem.apply(Store, arguments); };
    Store.__safe = true;
  }
  /** fn 안에서 일어나는 변경은 경고 배너를 띄우지 않음 (이미 확인을 거친 동기화 등) — 보관·기록은 그대로 함 */
  function quiet(fn) { quietN++; try { return fn(); } finally { quietN--; } }

  /* ═════════ 되돌리기 (선택한 항목만) ═════════ */
  async function restoreKeys(map, keys, msg) {
    try { await addSnap('pre', '되돌리기 직전', texts()); } catch (e) { /* 무시 */ }
    quiet(() => { keys.forEach(k => { if (map[k] === undefined) Store.remove(k); else Store.set(k, map[k]); }); });
    log('restore', `되돌림: ${keys.map(nm).join(', ')}`);
    toast(`${msg || '되돌렸습니다.'} 화면을 새로 고칩니다.`);
    setTimeout(() => location.reload(), 1100);
  }
  const toast = (m) => { try { U.toast(m); } catch (e) { console.log(m); } };

  /* ═════════ ⑦ 복구 지점 ═════════ */
  /** 지금 전체 기록을 복구 지점으로 저장. 업로드·연결처럼 큰 작업을 하기 직전에 부르세요. 성공하면 정보(meta), 실패하면 null */
  async function point(label, memo) {
    const T = texts(); if (!Object.keys(T).length) return null;
    const text = (label || '복구 지점') + (memo ? ` · ${String(memo).slice(0, 60)}` : '');
    const meta = await addSnap('point', text, T);
    if (meta) { await kvSet('lastPoint', meta.t); log('point', `복구 지점 저장: ${text}`); lastPointText(); }
    return meta;
  }
  const points = async () => (await index()).filter(x => x.kind === 'point');
  /** 복구 지점으로 되돌릴 때 건드리지 않는 이 기기 설정 (지도 키·잠금·화면 밝기 등) */
  const DEVICE = new Set(['apt.unlock', 'apt.vworldKey', 'apt.aui.light', 'apt.lock', 'apt.lastBackup']);
  const keepOnRestore = (k) => SKIP.has(k) || DEVICE.has(k);
  /** 그 뒤에 새로 생긴 기록 중 되돌릴 때 정리하는 것 = 중요한 기록(WATCH)만. 설정·임시 값은 그대로 둠 */
  const dropOnRestore = (k) => WATCH.has(k) && !keepOnRestore(k);
  /** 복구 지점과 지금을 견줌: 중요 항목 개수, 값이 달라진 항목 수, 그 뒤 새로 생긴(되돌리면 지워질) 항목 */
  function pointDiff(snap, raw) {                           // raw = 글자로 보관된 것이면 그대로 견줌
    const now = texts(), S = raw || Object.fromEntries(Object.keys(snap).map(k => [k, JSON.stringify(snap[k])]).filter(x => x[1] !== undefined));
    const keys = new Set([...Object.keys(now), ...Object.keys(S)].filter(k => !keepOnRestore(k)));
    let changed = 0; const added = [];
    keys.forEach(k => {
      if (S[k] === undefined) { if (dropOnRestore(k)) added.push(k); return; }
      if (now[k] !== S[k]) changed++;
    });
    const rows = [...WATCH].filter(k => now[k] !== undefined || S[k] !== undefined).map(k => ({ k, cur: cntIn(now, k), snap: cntIn(S, k), same: now[k] === S[k] }));
    return { rows: rows.sort((a, b) => (a.same - b.same) || a.k.localeCompare(b.k)), changed, added };
  }
  /** 복구 지점 그대로 되돌리기: 그때 값으로 바꾸고, 그 뒤에 새로 생긴 기록은 정리. 되돌리기 직전 상태는 새 복구 지점으로 남김 */
  async function restorePoint(id) {
    const s = await getSnap(id); if (!s || !s.store) throw new Error('복구 지점을 찾지 못했습니다.');
    const back = await addSnap('point', `되돌리기 직전 자동 저장 (${when(s.t)} 지점으로 가기 전)`, texts());
    if (!back) throw new Error('지금 상태를 먼저 보관하지 못해서 되돌리지 않았습니다. 잠시 후 다시 해 보세요.');
    const added = Store.keys().filter(k => s.store[k] === undefined && dropOnRestore(k));
    quiet(() => {
      Object.keys(s.store).forEach(k => { if (!keepOnRestore(k)) Store.set(k, s.store[k]); });
      added.forEach(k => Store.remove(k));
    });
    await kvSet('lastPoint', back.t);
    log('restore', `복구 지점으로 되돌림: ${when(s.t)} · ${s.label}`);
    toast(`${when(s.t)} 복구 지점으로 되돌렸습니다. 화면을 새로 고칩니다.`);
    setTimeout(() => location.reload(), 1100);
  }
  async function lastPointText() {
    try { const t = await kvGet('lastPoint', 0); document.querySelectorAll('[data-sflastpoint]').forEach(el => { el.textContent = t ? `마지막 복구 지점: ${when(t)}` : '복구 지점 없음'; }); } catch (e) { /* 무시 */ }
  }
  async function pointNow() {
    const memo = prompt('복구 지점을 저장합니다.\n나중에 알아보기 쉽게 메모를 적어 주세요. (비워도 돼요)', '');
    if (memo === null) return null;
    const meta = await point('직접 저장', memo.trim());
    toast(meta ? '📌 지금 상태를 복구 지점으로 저장했습니다.' : '저장하지 못했습니다. (저장할 기록이 없거나 브라우저 보관함 오류)');
    return meta;
  }

  /* ═════════ 배너 ═════════ */
  function banner(html, actions) {
    let b = $('sfBanner'); if (b) b.remove();
    b = document.createElement('div'); b.id = 'sfBanner'; b.className = 'sf-banner';
    b.innerHTML = `<div class="sf-bt">${html}</div><div class="sf-bb">${(actions || []).map((a, i) => `<button type="button" data-i="${i}" class="${i === 0 ? 'primary' : ''}">${esc(a[0])}</button>`).join('')}<button type="button" data-x aria-label="닫기">✕</button></div>`;
    b.addEventListener('click', (e) => { const t = e.target.closest('button'); if (!t) return; if (t.dataset.i != null) { const f = actions[+t.dataset.i][1]; if (f) f(); } b.remove(); });
    document.body.appendChild(b);
    return b;
  }

  /* ═════════ ② 매일 자동 보관 + ④ 파일 + ⑤ 클라우드 ═════════ */
  const opts = async () => Object.assign({ cloud: 1, file: 1, git: 1, saves: 0 }, await kvGet('opts', {}));
  let counted = false;
  async function dailyJob(force) {
    if (busyDaily) return; busyDaily = true;
    try {
      if (!Store.keys().some(k => !SKIP.has(k))) return;
      const today = day(), base = await kvGet('baseScore', 0), need = !force && !(await index()).some(x => x.kind === 'daily' && x.day === today);
      let done = false;                                                          // 개수 세기 + 오늘 보관을 화면과 따로 (처음 한 번. 그 뒤로는 바뀐 기록만 다시 셈)
      if (canBg() && (need || !counted)) try {
        const t = Date.now(), meta = { id: 'd' + today, kind: 'daily', t, label: '매일 자동 보관' }, w = await bg({ op: need ? 'daily' : 'count', min: base >= 20 ? base * SHRINK : 0, rec: { ...meta, day: today } });
        for (const k in w.counts) { const r = Store.raw(k); if (!CM.has(k) && r && r.length === w.len[k]) CM.set(k, { r, n: w.counts[k] }); }
        counted = true; if (w.saved) { await inLine(() => enlist({ ...meta, score: w.score, n: w.n, counts: w.counts })); done = true; }
      } catch (e) { console.warn('따로 보관하지 못해 화면에서 합니다', e); }
      const sc = Object.values(countsNow()).reduce((a, n) => a + n, 0);
      /* 평소보다 기록이 절반 넘게 줄어 있으면 자동 보관을 건너뜀 (좋은 보관본이 나쁜 것으로 밀려나지 않게) */
      if (!force && base >= 20 && sc < base * SHRINK) {
        if ((await kvGet('skipDay', '')) !== today) { await kvSet('skipDay', today); log('skip', `기록이 평소(${base})보다 크게 줄어(${sc}) 오늘 자동 보관을 건너뜀`); banner(`⚠ 기록이 평소보다 크게 줄어 있어요 (${sc} ← ${base}). 좋은 보관본을 지키려고 오늘 자동 보관은 건너뛰었습니다.`, [['보관본 보기', () => open()], ['닫기', null]]); }
        return;
      }
      const o = await opts();
      if (force || (need && !done)) await addSnap(force ? 'manual' : 'daily', force ? '지금 보관(수동)' : '매일 자동 보관', texts());
      if (o.file && (force || (await kvGet('fileDay', '')) !== today)) { const r = await fileBackup(false).catch(() => null); if (r === true) await kvSet('fileDay', today); }
      if (o.cloud && (force || (await kvGet('cloudDay', '')) !== today)) { const r = await cloudBackup(sc).catch(async e => { console.warn('클라우드 보관', e); await kvSet('errCloud', { t: Date.now(), msg: String((e && e.message) || e).slice(0, 120) }); log('info', `클라우드 보관 실패: ${(e && e.message) || e}`); return null; }); if (r) await kvSet('cloudDay', today); }
      if (o.git && (force || (await kvGet('gitDay', '')) !== today)) { const r = await ghBackup().catch(async e => { console.warn('GitHub 보관', e); await kvSet('errGit', { t: Date.now(), msg: String((e && e.message) || e).slice(0, 120) }); log('info', `GitHub 보관 실패: ${(e && e.message) || e}`); return null; }); if (r) await kvSet('gitDay', today); }
      if (sc !== base) await kvSet('baseScore', sc);
      await kvSet('lastDaily', Date.now());
      await trendJob(today);
    } finally { busyDaily = false; setTimeout(() => { healthChip(); healthWarn(); }, 300); }
  }

  /* ── ④ PC 폴더 파일 백업 (File System Access) ── */
  const fsOk = () => typeof window.showDirectoryPicker === 'function' && !window.MBUILD && !(window.matchMedia && matchMedia('(pointer:coarse)').matches && !matchMedia('(any-pointer:fine)').matches);      // PC에서만 (휴대폰·태블릿에는 PC 폴더 백업 안내를 띄우지 않음)
  async function dirHandle() { return fsOk() ? kvGet('dir', null) : null; }
  async function dirPerm(h, ask) {
    if (!h) return 'none';
    try { let p = await h.queryPermission({ mode: 'readwrite' }); if (p !== 'granted' && ask) p = await h.requestPermission({ mode: 'readwrite' }); return p; } catch (e) { return 'denied'; }
  }
  async function pickDir() {
    if (!fsOk()) return toast('이 브라우저는 폴더 자동 백업을 지원하지 않습니다. (PC 크롬·엣지에서 쓸 수 있어요)');
    try {
      const h = await window.showDirectoryPicker({ id: 'apt-backup', mode: 'readwrite', startIn: 'documents' });
      await kvSet('dir', h); await kvSet('dirName', h.name); await kvSet('fileDay', '');
      toast(`백업 폴더를 '${h.name}'(으)로 정했습니다. 바로 한 번 저장합니다.`);
      await fileBackup(true).then(ok => ok && kvSet('fileDay', day()));
    } catch (e) { if (e && e.name !== 'AbortError') toast('폴더를 정하지 못했습니다: ' + (e.message || e)); }
    render();
  }
  async function clearDir() { await kvSet('dir', null); await kvSet('dirName', ''); render(); }
  /** 오늘 백업 파일 저장. gesture=true(버튼 클릭)이면 권한을 물어볼 수 있음. 성공하면 true */
  async function fileBackup(gesture) {
    const h = await dirHandle(); if (!h) return false;
    try { return await fileBackupIn(h, gesture); } catch (e) { await kvSet('errFile', { t: Date.now(), msg: String((e && e.message) || e).slice(0, 120) }); log('info', `폴더 백업 실패: ${(e && e.message) || e}`); throw e; }
  }
  /** 전체 백업 파일 */
  const fullBlob = async () => (typeof Vault !== 'undefined' && Vault.packBlob ? (await Vault.packBlob()).blob : (await pack('blob', `{"type":"apt-full","v":1,"savedAt":"${new Date().toISOString()}","store":`, '}')).blob);
  async function fileBackupIn(h, gesture) {
    const p = await dirPerm(h, gesture);
    if (p !== 'granted') {
      if (!gesture && (await kvGet('permAsk', '')) !== day()) { await kvSet('permAsk', day()); banner('📁 오늘의 자동 백업을 저장하려면 폴더 접근을 한 번 허용해 주세요.', [['허용하고 저장', async () => { if (await fileBackup(true)) { await kvSet('fileDay', day()); toast('📁 오늘 백업을 폴더에 저장했습니다.'); } render(); }], ['나중에', null]]); }
      return false;
    }
    const body = await fullBlob(), name = `apt-atlas-autobackup_${day()}.json`;
    const fh = await h.getFileHandle(name, { create: true }), w = await fh.createWritable();
    await w.write(body); await w.close();
    const old = []; for await (const [n] of h.entries()) if (FILE_RE.test(n)) old.push(n);        // 오래된 자동 백업 정리 (이 이름 규칙의 파일만)
    old.sort().slice(0, Math.max(0, old.length - FILE_KEEP)).forEach(n => h.removeEntry(n).catch(() => {}));
    await kvSet('lastFile', Date.now()); await kvSet('errFile', null); log('info', `폴더 백업 저장: ${name}`);
    return true;
  }

  /* ── ⑤ Google 일별 보관함 ── */
  const b64 = (buf) => { const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
  async function ungz(t, isGz) {
    if (!isGz) return t;
    const bin = atob(t), u = Uint8Array.from(bin, c => c.charCodeAt(0)), ds = new DecompressionStream('gzip'), w = ds.writable.getWriter(); w.write(u); w.close();
    return await new Response(ds.readable).text();
  }
  const cloudUser = async () => {
    if (typeof FbSync === 'undefined' || !FbSync.configured() || !FbSync.bkList) return null;
    if (!FbSync.current()) { try { await Promise.race([FbSync.load(), new Promise((_, r) => setTimeout(() => r(new Error('t')), 8000))]); } catch (e) { return null; } }
    return FbSync.current() ? FbSync.user() : null;
  };
  async function cloudBackup(score) {
    const u = await cloudUser(); if (!u) return false;
    const items = await FbSync.bkList(u), today = day();
    const sv = (await opts()).saves ? await savesOf() : null;
    const p = await pack('gz', HEAD(), TAIL(sv)), z = p.gz ? { gz: 1, t: b64(p.buf) } : { gz: 0, t: new TextDecoder().decode(p.buf) };
    const entry = { day: today, t: Date.now(), score, saves: sv ? sv.items.length : 0, gz: z.gz, len: z.t.length, device: /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) ? '휴대폰' : 'PC' };
    let next = items.filter(x => x.day !== today).concat([entry]).sort((a, b) => b.day.localeCompare(a.day));
    const peak = next.slice().sort((a, b) => b.score - a.score)[0];
    const keep = next.filter((x, i) => i < DAILY_KEEP || x === peak), drop = items.filter(x => !keep.some(k => k.day === x.day) || x.day === today);
    await FbSync.bkPut(u, today, z.t, keep, drop);
    await kvSet('lastCloud', Date.now()); await kvSet('errCloud', null);
    log('info', `클라우드 보관 완료 (${today}, ${Math.round(z.t.length / 1024)}KB)`);
    return true;
  }
  async function cloudList() { const u = await cloudUser(); return u ? FbSync.bkList(u) : null; }
  async function cloudLoad(dayId, full) {
    const u = await cloudUser(); if (!u) throw new Error('Google 로그인이 필요합니다.');
    const items = await FbSync.bkList(u), it = items.find(x => x.day === dayId); if (!it) throw new Error('그 날짜의 보관본이 없습니다.');
    const t = await FbSync.bkGet(u, dayId, it.len), obj = JSON.parse(await ungz(t, it.gz));
    if (!obj || !obj.store) throw new Error('보관본 형식이 다릅니다.');
    return full ? obj : obj.store;
  }

  /* ── 저장함(큰 저장소)도 함께 보관할지 (설정 opts.saves) ── */
  async function savesOf() {
    try { if (typeof Saves !== 'undefined' && Saves.exportAll) { const v = await Saves.exportAll(); if (v && Array.isArray(v.items) && v.items.length) return v; } } catch (e) { /* 무시 */ }
    return null;
  }
  async function restoreSaves(sv) {
    if (!sv || typeof Saves === 'undefined') return toast('되돌릴 저장함이 없습니다.');
    await Saves.importAll(sv, true);                        // 합치기: 지금 저장함은 그대로 두고 보관본 항목을 더함
    log('restore', `저장함 ${sv.items.length}개 합쳐서 되돌림`);
    toast(`저장함 ${sv.items.length}개를 합쳐서 되돌렸습니다. 화면을 새로 고칩니다.`);
    setTimeout(() => location.reload(), 1100);
  }

  /* ── ⑥ GitHub 비공개 저장소 (Google 과 별개인 세 번째 위치) ──
     저장소 이름·토큰은 이 브라우저의 안전 보관함(kv)에만 있고, 백업 파일·동기화에는 들어가지 않음 */
  const GH_KEEP = 40, GH_DIR = 'daily';
  const ghCfg = () => kvGet('gh', null);
  /** X-GitHub-Api-Version 같은 덧붙임 머리글은 일부 환경에서 브라우저 사전 검사(CORS)에 막힐 수 있어 쓰지 않음 */
  const ghFetch = async (cfg, path, init = {}) => {
    try { return await fetch(`https://api.github.com/repos/${cfg.repo}${path ? '/' + path : ''}`, { ...init, headers: { Authorization: `Bearer ${cfg.token}`, Accept: 'application/vnd.github+json', ...(init.headers || {}) } }); }
    catch (e) { console.warn('GitHub 요청 실패', e); throw new Error(`GitHub에 연결하지 못했어요. 인터넷 연결, 광고·보안 차단 프로그램, 회사/학교 네트워크를 확인해 주세요. (${String((e && e.message) || e).slice(0, 80)})`); }
  };
  /** 연결이 안 될 때 원인을 둘로 가름: ① api.github.com 자체가 막힘 ② 인증이 붙은 요청만 막힘 */
  async function ghDiag(token) {
    const t = (u, init) => fetch(u, init).then(() => true, () => false);
    const plain = await t('https://api.github.com/zen', { cache: 'no-store' });
    if (!plain) return '진단: api.github.com 에 아예 접속이 안 돼요 → 이 PC의 네트워크·보안 프로그램·확장 프로그램이 막고 있어요.';
    const auth = await t('https://api.github.com/rate_limit', { cache: 'no-store', headers: { Authorization: `Bearer ${token}` } });
    if (!auth) return '진단: GitHub 접속은 되는데 "토큰이 붙은 요청"만 막혀요 → 확장 프로그램(사용자 스크립트·보안 도구)이나 보안 프로그램이 헤더를 막는 것 같아요.';
    return '진단: 두 요청 모두 통과했어요. 잠시 후 다시 시도해 보세요.';
  }
  async function ghErr(r) { let m = ''; try { m = (await r.json()).message || ''; } catch (e) { /* 무시 */ } return new Error(`GitHub ${r.status}${m ? ' · ' + m : ''}`); }
  /** 연결 확인: 저장소가 있고, 비공개이고, 쓸 수 있어야 통과 */
  async function ghCheck(cfg) {
    const r = await ghFetch(cfg, ''); if (!r.ok) throw r.status === 404 || r.status === 401 ? new Error('저장소를 찾지 못했어요. 이름(아이디/저장소)과 토큰 권한을 확인하세요.') : await ghErr(r);
    const j = await r.json();
    if (!j.private) throw new Error('이 저장소는 공개(Public)예요. 내 기록이 모두에게 보이니, 비공개(Private) 저장소를 쓰세요.');
    if (j.permissions && j.permissions.push === false) throw new Error('이 토큰으로는 저장할 수 없어요. 토큰 권한에서 Contents 를 Read and write 로 바꿔 주세요.');
    return j;
  }
  const devName = () => (/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) ? 'phone' : 'pc');
  async function ghList(cfg) {
    const r = await ghFetch(cfg, `contents/${GH_DIR}`); if (r.status === 404) return [];
    if (!r.ok) throw await ghErr(r);
    return (await r.json()).filter(f => /^apt-\d{8}-(pc|phone)\.json(\.gz)?$/.test(f.name)).map(f => ({ name: f.name, path: f.path, sha: f.sha, size: f.size })).sort((a, b) => b.name.localeCompare(a.name));
  }
  async function ghBackup() {
    const cfg = await ghCfg(); if (!cfg) return false;
    const sv = (await opts()).saves ? await savesOf() : null;
    const g0 = await pack('gz', HEAD(), TAIL(sv)), z = { ext: g0.gz ? 'json.gz' : 'json', buf: g0.buf };
    const name = `${GH_DIR}/apt-${day()}-${devName()}.${z.ext}`;
    let sha; const g = await ghFetch(cfg, `contents/${name}`); if (g.ok) sha = (await g.json()).sha; else if (g.status !== 404) throw await ghErr(g);
    const p = await ghFetch(cfg, `contents/${name}`, { method: 'PUT', body: JSON.stringify({ message: `자동 보관 ${day()} (${devName()})`, content: b64(z.buf), ...(sha ? { sha } : {}) }) });
    if (!p.ok) throw await ghErr(p);
    try { for (const f of (await ghList(cfg)).slice(GH_KEEP)) await ghFetch(cfg, `contents/${f.path}`, { method: 'DELETE', body: JSON.stringify({ message: '오래된 보관본 정리', sha: f.sha }) }); } catch (e) { /* 정리 실패는 무시 */ }
    await kvSet('lastGit', Date.now()); await kvSet('errGit', null);
    log('info', `GitHub 보관 완료 (${name}, ${Math.round(z.buf.byteLength / 1024)}KB)`);
    return true;
  }
  async function ghLoad(name) {
    const cfg = await ghCfg(); if (!cfg) throw new Error('GitHub 저장소가 연결되어 있지 않습니다.');
    const r = await ghFetch(cfg, `contents/${GH_DIR}/${name}`, { headers: { Accept: 'application/vnd.github.raw+json' } }); if (!r.ok) throw await ghErr(r);
    let buf = await r.arrayBuffer(), text;
    if (/\.gz$/.test(name)) { const ds = new DecompressionStream('gzip'), w = ds.writable.getWriter(); w.write(new Uint8Array(buf)); w.close(); text = await new Response(ds.readable).text(); } else text = new TextDecoder().decode(buf);
    const obj = JSON.parse(text); if (!obj || !obj.store) throw new Error('보관본 형식이 다릅니다.');
    return obj;
  }

  /* ── ④ 폰 보완: 폴더 자동 저장이 안 되는 기기에서 백업 파일을 직접 저장·공유 ── */
  async function phoneFile() {
    const name = `apt-atlas-backup_${day()}.json`, blob = await fullBlob();
    try {
      const file = new File([blob], name, { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: '단지 아틀라스 백업' }); await kvSet('phoneFile', Date.now()); log('info', `백업 파일 공유: ${name}`); return 'share'; }
    } catch (e) { if (e && e.name === 'AbortError') return 'cancel'; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    await kvSet('phoneFile', Date.now()); log('info', `백업 파일 저장: ${name}`);
    return 'download';
  }
  async function askPhoneFileOnce() {
    if (fsOk()) return;
    const [pf, ask] = await Promise.all([kvGet('phoneFile', 0), kvGet('phoneAsk', 0)]);
    if (Date.now() - Math.max(pf, ask) < 14 * 864e5) return;
    await kvSet('phoneAsk', Date.now());
    banner('📱 이 기기는 폴더 자동 백업이 안 돼요. 2주에 한 번 백업 파일을 폰에 저장(또는 구글 드라이브·카톡 등으로 공유)해 두면 가장 안전해요.', [['지금 저장·공유', async () => { const r = await phoneFile(); if (r !== 'cancel') toast(r === 'share' ? '백업 파일을 공유했습니다.' : '백업 파일을 내려받았습니다. (다운로드 폴더 확인)'); healthChip(); }], ['나중에', null]]);
  }

  /* ═════════ 백업 신호등 — 백업이 조용히 멈추지 않았는지 지켜봄 ═════════ */
  const DAY_MS = 864e5, DOT = { ok: '🟢', warn: '🟡', bad: '🔴', off: '⚪' }, RANK = { ok: 0, off: 0, warn: 1, bad: 2 };
  const agoText = (t) => { if (!t) return '아직 없음'; const d = Math.floor((Date.now() - t) / DAY_MS); return d <= 0 ? '오늘' : `${d}일 전`; };
  /** 세 곳(이 브라우저·PC 폴더·Google 클라우드)의 최근 성공 시각으로 상태를 계산. level: ok(🟢) / warn(🟡) / bad(🔴) */
  async function health() {
    const [o, ld, lf, lc, cd, ef, ec, dn, gc, lg, eg, pf] = await Promise.all([opts(), kvGet('lastDaily', 0), kvGet('lastFile', 0), kvGet('lastCloud', 0), kvGet('cloudDay', ''), kvGet('errFile', null), kvGet('errCloud', null), kvGet('dirName', ''), ghCfg(), kvGet('lastGit', 0), kvGet('errGit', null), kvGet('phoneFile', 0)]);
    const now = Date.now(), items = [];
    const lcAt = lc || (/^\d{8}$/.test(cd) ? new Date(+cd.slice(0, 4), +cd.slice(4, 6) - 1, +cd.slice(6, 8), 12).getTime() : 0);
    const timed = (key, name, t, err, okD, badD) => {
      const age = t ? (now - t) / DAY_MS : null;
      if (err && (!t || err.t > t)) return { key, name, level: 'bad', text: `마지막 시도가 실패했어요 (${err.msg || '원인 모름'}) · 마지막 성공 ${agoText(t)}` };
      if (!t) return { key, name, level: 'warn', text: '아직 성공한 적이 없어요' };
      if (age > badD) return { key, name, level: 'bad', text: `${agoText(t)} — 오래 멈춰 있어요`, stale: true };
      if (age > okD) return { key, name, level: 'warn', text: `${agoText(t)} — 며칠째 저장이 안 됐어요`, stale: true };
      return { key, name, level: 'ok', text: agoText(t) };
    };
    items.push(timed('browser', '이 브라우저 보관', ld, null, 2, 5));
    if (fsOk()) {
      const h = await dirHandle();
      if (!h) items.push({ key: 'file', name: 'PC 폴더 백업', level: 'warn', text: '폴더를 아직 정하지 않았어요' });
      else if (!o.file) items.push({ key: 'file', name: 'PC 폴더 백업', level: 'warn', text: '자동 저장이 꺼져 있어요' });
      else {
        const it = timed('file', 'PC 폴더 백업', lf, ef, 3, 7), perm = await dirPerm(h, false);
        if (perm !== 'granted' && it.level === 'ok') { it.level = 'warn'; it.text += ' · 폴더 접근 허용이 필요해요'; }
        else if (perm !== 'granted') it.text += ' · 폴더 접근 허용이 필요해요';
        it.text = `${dn ? '“' + dn + '” ' : ''}${it.text}`; items.push(it);
      }
    }
    else items.push(pf ? timed('pfile', '백업 파일 저장(수동)', pf, null, 30, 90) : { key: 'pfile', name: '백업 파일 저장(수동)', level: 'off', text: '아직 안 해봤어요 (선택) — 2주에 한 번 권장' });
    if (!o.cloud) items.push({ key: 'cloud', name: 'Google 클라우드 보관', level: 'warn', text: '자동 보관이 꺼져 있어요' });
    else {
      const it = timed('cloud', 'Google 클라우드 보관', lcAt, ec, 3, 7), logged = typeof FbSync !== 'undefined' && FbSync.configured && FbSync.configured() && FbSync.current && FbSync.current();
      if (!logged && it.level !== 'bad') { if (it.level === 'ok') it.level = 'warn'; it.text += ' · Google 로그인이 필요해요'; if (!fsOk() && !gc) { it.level = 'bad'; it.text += ' (이 기기엔 브라우저 안 보관뿐이에요)'; } }
      items.push(it);
    }
    items.push(gc && o.git ? timed('git', 'GitHub 비공개 저장소', lg, eg, 3, 7) : { key: 'git', name: 'GitHub 비공개 저장소', level: 'off', text: gc ? '자동 보관이 꺼져 있어요' : '사용 안 함 (선택) — 설정하면 세 번째 안전 위치가 돼요' });
    const level = items.reduce((m, x) => (RANK[x.level] > RANK[m] ? x.level : m), 'ok');
    return { level, dot: DOT[level], items, label: level === 'ok' ? '백업 정상' : level === 'warn' ? '백업 점검 필요' : '백업 멈춤' };
  }
  const chipHtml = (h) => `<span class="sf-chip sf-${h.level}">${h.dot} ${h.label}</span>`;
  async function healthChip() {
    try {
      const h = await health();
      document.querySelectorAll('[data-sfhealth]').forEach(el => { el.innerHTML = chipHtml(h); });
      const b = $('asSafe'); if (b) b.textContent = `${h.dot} 안전 보관 (지워진 기록 되돌리기)`;
    } catch (e) { /* 무시 */ }
  }
  /** 멈췄거나 며칠째 안 되는 곳이 있으면 하루 한 번 알림 */
  async function healthWarn() {
    try {
      const h = await health(), today = day(), bad = h.items.filter(x => x.level === 'bad' || (x.level === 'warn' && x.stale));
      if (!bad.length || !own() || (await kvGet('warnDay', '')) === today || $('sfBanner')) return;
      await kvSet('warnDay', today);
      banner(`⚠ <b>백업이 멈춘 곳이 있어요.</b><br>${bad.map(x => `<span class="sfsub">· ${esc(x.name)}: ${esc(x.text)}</span>`).join('<br>')}`, [['확인하기', () => open()], ['닫기', null]]);
    } catch (e) { /* 무시 */ }
  }

  /* ═════════ 서서히 줄어드는 감소 알림 (어제 대비) ═════════ */
  /** 오늘 이전의 매일 보관본과 지금을 견줌. 기준: 바로 전 보관일 + 그동안 가장 많았을 때 */
  async function trend() {
    const today = day(), cur = countsNow();
    const prev = (await index()).filter(x => x.kind === 'daily' && x.counts && x.day !== today && day(x.t) !== today).sort((a, b) => b.t - a.t);
    if (!prev.length) return { rows: [], baseT: 0 };
    const last = prev[0], keys = new Set([...WATCH].filter(k => cur[k] != null || last.counts[k] != null)), rows = [];
    keys.forEach(k => {
      const c = cur[k] || 0, b = last.counts[k] || 0, peak = Math.max(...prev.map(x => x.counts[k] || 0));
      const dayDown = b - c >= 5 && (b - c) / b >= 0.1, peakDown = peak - c >= 10 && c <= peak * 0.8;
      rows.push({ k, name: nm(k), unit: unit(k), cur: c, base: b, peak, alert: dayDown || peakDown, dayDown, peakDown });
    });
    return { rows: rows.filter(r => r.cur !== r.base || r.alert).sort((a, b) => (b.base - b.cur) - (a.base - a.cur)), baseT: last.t };
  }
  async function trendJob(today) {
    if ((await kvGet('trendDay', '')) === today) return;
    await kvSet('trendDay', today);
    const { rows } = await trend(), hit = rows.filter(r => r.alert);
    if (!hit.length) return;
    const txt = hit.slice(0, 6).map(r => `${r.name} ${r.dayDown ? r.base : r.peak}${r.unit} → ${r.cur}${r.unit}`).join(', ');
    log('drop', `서서히 줄어듦: ${txt}`);
    if (!$('sfBanner')) banner(`⚠ 어제보다 줄어든 기록이 있어요.<br><span class="sfsub">${hit.slice(0, 4).map(r => `${esc(r.name)} ${r.dayDown ? r.base : r.peak}${r.unit} → ${r.cur}${r.unit}`).join('<br>')}${hit.length > 4 ? `<br>외 ${hit.length - 4}가지` : ''}</span>`, [['표 보기', () => open()], ['괜찮아요', null]]);
  }

  /* ═════════ 화면: 🛟 안전 보관 창 ═════════ */
  let view = null;         // 항목별 복구 화면 { title, store, from }
  function css() {
    if ($('sfCss')) return;
    const s = document.createElement('style'); s.id = 'sfCss';
    s.textContent = `
.sf-banner{position:fixed;left:50%;top:10px;transform:translateX(-50%);z-index:6000;max-width:min(94vw,640px);display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding:10px 12px;border-radius:14px;background:#7c2d12;color:#fff;box-shadow:0 8px 28px rgba(0,0,0,.45);font-size:13.5px;line-height:1.45}
.sf-banner .sf-bt{flex:1 1 220px}.sf-banner .sfsub{opacity:.8;font-size:12px}.sf-bb{display:flex;gap:6px;flex:none}
.sf-banner button{min-height:34px;padding:4px 12px;border-radius:999px;border:1px solid rgba(255,255,255,.5);background:transparent;color:#fff;font-weight:700}
.sf-banner button.primary{background:#fff;color:#7c2d12;border-color:#fff}
#sfModal .sfbox{width:min(720px,100%);max-height:92vh;overflow:auto}
#sfModal .sfsec{margin:10px 0;padding:10px 12px;border:1px solid var(--line);border-radius:10px}
#sfModal table{width:100%;border-collapse:collapse;font-size:13px}#sfModal td,#sfModal th{padding:4px 6px;border-bottom:1px solid var(--line);text-align:left}
#sfModal td.n,#sfModal th.n{text-align:right;font-variant-numeric:tabular-nums}
#sfModal .sfrow{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:6px}
#sfModal .down{color:#f87171;font-weight:700}
.sf-chip{display:inline-block;padding:2px 10px;border-radius:999px;font-size:12.5px;font-weight:700;border:1px solid var(--line)}
.sf-chip.sf-ok{background:rgba(34,197,94,.14);color:#16a34a;border-color:rgba(34,197,94,.45)}
.sf-chip.sf-warn{background:rgba(234,179,8,.16);color:#a16207;border-color:rgba(234,179,8,.55)}
.sf-chip.sf-bad{background:rgba(239,68,68,.16);color:#dc2626;border-color:rgba(239,68,68,.55)}
#sfModal .hl{background:rgba(239,68,68,.08)}
`;
    document.head.appendChild(s);
  }
  function modal() {
    let m = $('sfModal'); if (m) return m;
    css();
    m = document.createElement('div'); m.className = 'modal'; m.id = 'sfModal'; m.hidden = true;
    m.addEventListener('click', onClick);
    document.body.appendChild(m);
    return m;
  }
  async function open() { const m = modal(); m.hidden = false; view = null; await render(); }
  async function render() {
    const m = $('sfModal'); if (!m || m.hidden) return;
    if (view) return renderView(m);
    const [idx, lg, o, dn, lf, ld, lc] = await Promise.all([index(), logs(), opts(), kvGet('dirName', ''), kvGet('lastFile', 0), kvGet('lastDaily', 0), kvGet('cloudDay', '')]);
    const h = await dirHandle(), perm = h ? await dirPerm(h, false) : 'none';
    const cur = countsNow(), hl = await health(), tr = await trend(), gc = await ghCfg(), pf = await kvGet('phoneFile', 0), lgit = await kvGet('lastGit', 0);
    let savesN = 0; try { savesN = (await Store.saves.all()).length; } catch (e) { /* 무시 */ }
    const snapRows = (list) => list.map(x => `<tr><td>${esc(when(x.t))}</td><td>${esc(x.label)}</td><td class="n">${x.counts && x.counts['apt.land.v1'] != null ? '랜드마크 ' + x.counts['apt.land.v1'] : ''}${x.counts && x.counts['apt.tracking.v1'] != null ? ' · 트래킹 ' + x.counts['apt.tracking.v1'] : ''}</td><td><button class="mini" data-open-local="${esc(x.id)}">열기</button></td></tr>`).join('');
    const ev = idx.filter(x => x.kind !== 'daily' && x.kind !== 'point'), dl = idx.filter(x => x.kind === 'daily'), pts = idx.filter(x => x.kind === 'point');
    m.innerHTML = `<div class="modalbox sfbox">
      <div class="bar"><strong>🛟 안전 보관</strong><span class="grow"></span><button data-close>닫기</button></div>
      <p class="hint" style="margin:6px 0">기록이 지워져도 되돌릴 수 있게 여러 겹으로 보관합니다. 마지막 자동 보관: <b>${ld ? esc(when(ld)) : '아직 없음'}</b> · 지금 랜드마크 <b>${cur['apt.land.v1'] ?? 0}</b>개 · 트래킹 <b>${cur['apt.tracking.v1'] ?? 0}</b>개</p>
      <div class="sfsec sfpoint"><b>⏪ 복구 지점</b> <span class="hint" style="margin:0">— 시세 업로드·네이버 연결 같은 큰 작업 직전에 자동으로 생기고, 원할 때 직접 만들 수 있어요. 고르면 <b>그 시점 그대로</b> 되돌려요 (최근 ${POINT_KEEP}개)</span>
        <div class="sfrow"><button class="primary" data-pointnow>📌 지금 상태 저장</button><span class="hint" style="margin:0">큰 작업을 하기 전에 한 번 눌러 두면 안심이에요</span></div>
        ${pts.length ? `<table>${pts.map(x => `<tr><td>${esc(when(x.t))}</td><td>${esc(x.label)}</td><td class="n">${x.counts && x.counts['apt.tracking.v1'] != null ? '트래킹 ' + x.counts['apt.tracking.v1'] : ''}${x.counts && x.counts['apt.land.v1'] != null ? ' · 랜드마크 ' + x.counts['apt.land.v1'] : ''}</td><td><button class="mini" data-open-point="${esc(x.id)}">미리보기·복구</button></td></tr>`).join('')}</table>` : '<p class="hint" style="margin:6px 0 0">아직 복구 지점이 없어요. [📌 지금 상태 저장]을 누르면 첫 지점이 생겨요.</p>'}
        <p class="hint" style="margin:6px 0 0">※ 코드 파일을 올렸다가 사이트가 고장 난 경우와 GitHub에 올린 자료 파일(예: 네이버 단지 목록)은 여기가 아니라 GitHub 기록에서 되돌려요.</p>
      </div>
      <div class="sfsec"><b>🚦 백업 신호등</b> ${chipHtml(hl)} <span class="hint" style="margin:0">— 3일 넘게 저장이 안 되거나 실패하면 알려요</span>
        <table>${hl.items.map(x => `<tr><td>${DOT[x.level]}</td><td>${esc(x.name)}</td><td>${esc(x.text)}</td></tr>`).join('')}</table>
      </div>
      <div class="sfsec"><b>📉 어제 대비 변화</b> <span class="hint" style="margin:0">— ${tr.baseT ? esc(when(tr.baseT)) + ' 보관본과 지금을 견줬어요 (줄어든 칸은 빨강)' : '비교할 이전 보관일이 아직 없어요. 내일부터 보여요.'}</span>
        ${tr.baseT ? (tr.rows.length ? `<table><tr><th>항목</th><th class="n">이전</th><th class="n">지금</th><th class="n">변화</th><th class="n">최근 최고</th></tr>${tr.rows.slice(0, 15).map(r => `<tr class="${r.alert ? 'hl' : ''}"><td>${esc(r.name)}</td><td class="n">${r.base}</td><td class="n">${r.cur}</td><td class="n ${r.cur < r.base ? 'down' : ''}">${r.cur - r.base > 0 ? '+' : ''}${r.cur - r.base}</td><td class="n">${r.peak}</td></tr>`).join('')}</table>` : '<p class="hint" style="margin:6px 0 0">줄어든 항목이 없어요. 👍</p>') : ''}
      </div>
      <div class="sfrow"><button class="primary" data-now>지금 보관하기</button><span class="hint" style="margin:0">(오늘 자동 보관과 별개로, 지금 상태를 기준으로 다시 저장 — 폴더·클라우드에도 올림)</span></div>

      <div class="sfsec"><b>① 이 브라우저 안 보관본</b> <span class="hint" style="margin:0">— 매일 자동 ${DAILY_KEEP}일 + 가장 기록이 많았던 날 / 지우기 직전·급감 때 자동</span>
        ${ev.length ? `<div class="hint" style="margin:8px 0 2px"><b>사고 직전 · 급감 · 수동</b></div><table>${snapRows(ev)}</table>` : ''}
        ${dl.length ? `<div class="hint" style="margin:8px 0 2px"><b>매일 자동</b></div><table>${snapRows(dl)}</table>` : '<p class="hint">아직 보관본이 없습니다. 오늘 안에 자동으로 만들어져요.</p>'}
      </div>

      <div class="sfsec"><b>② PC 폴더에 자동 파일 백업</b> <span class="hint" style="margin:0">— 브라우저 밖이라 "사이트 데이터 삭제"에도 안전</span>
        ${fsOk() ? `<p class="hint" style="margin:6px 0">${h ? `백업 폴더: <b>${esc(dn || h.name)}</b> · ${perm === 'granted' ? '접근 허용됨' : '<span class="warn">접근 허용이 필요합니다</span>'} · 마지막 저장 ${lf ? esc(when(lf)) : '아직 없음'}` : '아직 폴더를 정하지 않았습니다. 폴더를 한 번 정하면 하루 한 번 자동으로 저장합니다. (최근 ' + FILE_KEEP + '개만 남김)'}</p>
          <div class="sfrow"><button class="primary" data-pick>${h ? '폴더 바꾸기' : '폴더 정하기'}</button>${h ? '<button data-filenow>지금 저장</button><button data-cleardir>해제</button>' : ''}<label class="inline"><input type="checkbox" data-opt="file" ${o.file ? 'checked' : ''}> 자동 저장 켜기</label></div>`
        : `<p class="hint" style="margin:6px 0">이 기기(브라우저)는 폴더 자동 저장을 지원하지 않습니다. (PC 크롬·엣지에서 쓸 수 있어요) 대신 ③ 클라우드 · ④ GitHub 보관을 쓰고, 가끔 아래 버튼으로 <b>백업 파일</b>을 직접 저장해 두세요. 마지막 저장: ${pf ? esc(when(pf)) : '아직 없음'}</p>
          <div class="sfrow"><button class="primary" data-phonefile>📱 백업 파일 저장·공유</button><span class="hint" style="margin:0">폰은 공유창에서 구글 드라이브·카톡·파일 앱을 고르면 돼요</span></div>`}
      </div>

      <div class="sfsec"><b>③ Google 클라우드 일별 보관</b> <span class="hint" style="margin:0">— PC·폰이 둘 다 지워져도 되살릴 수 있음 (최근 ${DAILY_KEEP}일 + 가장 많았던 날)</span>
        <div class="sfrow"><label class="inline"><input type="checkbox" data-opt="cloud" ${o.cloud ? 'checked' : ''}> 자동 보관 켜기</label><label class="inline"><input type="checkbox" data-opt="saves" ${o.saves ? 'checked' : ''}> 저장함도 함께 올리기 <span class="hint" style="margin:0">(지금 ${savesN}개 · 용량이 커질 수 있어요 · ④ GitHub 에도 같이 적용)</span></label><button data-cloudlist>보관본 보기</button><span class="hint" style="margin:0">마지막 업로드: ${lc ? esc(lc) : '아직 없음'}</span></div>
        <div id="sfCloud"></div>
        <p class="hint" style="margin:6px 0 0">Google 로그인 동기화를 쓰는 기기에서만 올라가요. (☁ 단추 → Google로 로그인)</p>
      </div>

      <div class="sfsec"><b>④ GitHub 비공개 저장소</b> <span class="hint" style="margin:0">— Google 과 별개인 세 번째 위치 (매일 1회, 최근 ${GH_KEEP}개 파일 · 다른 회사 서버라 구글에 문제가 생겨도 안전)</span>
        ${gc ? `<p class="hint" style="margin:6px 0">연결됨: <b>${esc(gc.repo)}</b> · 마지막 업로드 ${lgit ? esc(when(lgit)) : '아직 없음'} · 토큰은 저장돼 있어요(화면엔 안 보임)</p>` : '<p class="hint" style="margin:6px 0">아직 연결하지 않았어요. 아래 방법대로 만든 뒤 이름과 토큰을 넣어 주세요. (선택 사항)</p>'}
        <div class="sfrow"><input id="sfGhRepo" placeholder="아이디/저장소이름" value="${esc(gc ? gc.repo : '')}" style="width:190px"><input id="sfGhToken" type="password" placeholder="${gc ? '토큰(바꿀 때만 입력)' : 'github_pat_…'}" autocomplete="off" style="width:190px"><button class="primary" data-ghsave>연결 확인하고 저장</button></div>
        ${gc ? `<div class="sfrow"><label class="inline"><input type="checkbox" data-opt="git" ${o.git ? 'checked' : ''}> 자동 보관 켜기</label><button data-ghnow>지금 올리기</button><button data-ghlist>보관본 보기</button><button data-ghclear>연결 해제</button></div>` : ''}
        <div id="sfGit"></div>
        <details style="margin-top:6px"><summary class="hint" style="margin:0;cursor:pointer">처음 만드는 방법 (쉬운 순서)</summary>
          <ol class="hint" style="margin:6px 0 0 18px;padding:0;line-height:1.6">
            <li>github.com 로그인 → 오른쪽 위 <b>+</b> → <b>New repository</b></li>
            <li>이름 예: <b>apt-backup</b> · <b>Private(비공개)</b> 선택 → <b>Create repository</b></li>
            <li>오른쪽 위 프로필 → <b>Settings</b> → 맨 아래 <b>Developer settings</b> → <b>Personal access tokens</b> → <b>Fine-grained tokens</b> → <b>Generate new token</b></li>
            <li>Repository access: <b>Only select repositories</b> → 방금 만든 apt-backup 선택</li>
            <li>Permissions → Repository permissions → <b>Contents: Read and write</b> → Generate token → 나온 <b>github_pat_…</b> 복사</li>
            <li>위 칸에 <b>내아이디/apt-backup</b> 과 토큰을 붙여 넣고 [연결 확인하고 저장]</li>
          </ol>
          <p class="hint" style="margin:6px 0 0">⚠ 공개(Public) 저장소는 연결되지 않아요. 토큰은 이 브라우저에만 저장되며, 한 저장소에만 쓸 수 있는 토큰이라 새어 나가도 피해가 작아요.</p>
        </details>
      </div>

      <div class="sfsec"><b>⑤ 변경 기록</b> <span class="hint" style="margin:0">— 중요한 기록이 줄어든 일과 자동 보관 내역 (최근 ${LOG_KEEP}건)</span>
        ${lg.length ? `<table>${lg.slice(0, 20).map(x => `<tr><td>${esc(when(x.t))}</td><td>${x.type === 'drop' ? '<span class="down">급감</span>' : x.type === 'skip' ? '건너뜀' : x.type === 'restore' ? '되돌림' : x.type === 'pre' ? '직전보관' : x.type === 'point' ? '복구지점' : '기록'}</td><td>${esc(x.text)}</td></tr>`).join('')}</table>` : '<p class="hint">아직 없습니다.</p>'}
      </div>
    </div>`;
  }
  function rowsFor(store) {
    const cur = countsNow(), snap = countsOf(store), keys = [...new Set([...WATCH].filter(k => cur[k] != null || snap[k] != null))];
    return keys.map(k => ({ k, cur: cur[k] ?? 0, snap: snap[k] ?? 0 })).sort((a, b) => (b.snap - b.cur) - (a.snap - a.cur) || a.k.localeCompare(b.k));
  }
  function renderPoint(m) {
    const s = view.point, d = pointDiff(s.store, s.raw);
    m.innerHTML = `<div class="modalbox sfbox">
      <div class="bar"><strong>⏪ 복구 지점 미리보기</strong><span class="grow"></span><button data-back>← 목록</button><button data-close>닫기</button></div>
      <p style="margin:6px 0"><b>${esc(when(s.t))}</b> · ${esc(s.label)}</p>
      <p class="hint" style="margin:6px 0">이 시점으로 되돌리면 아래처럼 바뀌어요. 바뀌는 줄은 빨갛게 표시돼요.</p>
      <table><tr><th>항목</th><th class="n">지금</th><th class="n">되돌린 뒤</th></tr>
        ${d.rows.map(r => `<tr class="${r.same ? '' : 'hl'}"><td>${esc(nm(r.k))}</td><td class="n">${r.cur}</td><td class="n">${r.snap}${r.same ? '' : (r.cur === r.snap ? ' (내용 다름)' : '')}</td></tr>`).join('')}</table>
      <p class="hint" style="margin:8px 0 0">값이 달라지는 기록: <b>${d.changed}</b>가지 · 그 뒤에 새로 생겨서 정리되는 기록: <b>${d.added.length}</b>가지${d.added.length ? ` <span class="sfsub">(${esc(d.added.slice(0, 6).map(nm).join(', '))}${d.added.length > 6 ? ' 외' : ''})</span>` : ''}</p>
      <p class="hint" style="margin:6px 0 0">되돌리기 직전의 지금 상태도 <b>복구 지점으로 자동 저장</b>되니, 잘못 되돌려도 다시 돌아올 수 있어요. Google 동기화를 쓰면 휴대폰에도 함께 반영돼요.</p>
      <div class="sfrow"><button class="primary" data-pointrestore ${d.changed || d.added.length ? '' : 'disabled'}>이 시점으로 되돌리기</button><button data-pointpick>항목만 골라서 되돌리기</button></div>
    </div>`;
  }
  function renderView(m) {
    if (view.point) return renderPoint(m);
    const rows = rowsFor(view.store);
    m.innerHTML = `<div class="modalbox sfbox">
      <div class="bar"><strong>🛟 ${esc(view.title)}</strong><span class="grow"></span><button data-back>← 목록</button><button data-close>닫기</button></div>
      <p class="hint" style="margin:6px 0">되돌릴 항목을 고르세요. 처음엔 "보관본이 지금보다 많은 항목"에 체크되어 있어요. 되돌리면 <b>선택한 항목만</b> 보관본 값으로 바뀌고(그 항목의 지금 값은 사라지니 먼저 자동으로 보관해 둡니다) 화면이 새로 고쳐집니다.</p>
      <table><tr><th></th><th>항목</th><th class="n">지금</th><th class="n">보관본</th></tr>
        ${rows.map(r => `<tr><td><input type="checkbox" data-k="${esc(r.k)}" ${r.snap > r.cur ? 'checked' : ''}></td><td>${esc(nm(r.k))}</td><td class="n">${r.cur}</td><td class="n ${r.snap > r.cur ? 'down' : ''}">${r.snap}</td></tr>`).join('')}</table>
      ${view.saves && view.saves.items && view.saves.items.length ? `<div class="sfrow"><button data-restoresaves>🗂 저장함 ${view.saves.items.length}개 합쳐서 되돌리기</button><span class="hint" style="margin:0">지금 저장함은 그대로 두고, 이 보관본의 저장함을 더해요</span></div>` : ''}
      <div class="sfrow"><button class="primary" data-restore>체크한 항목 되돌리기</button><button data-restoreall>이 시점의 모든 항목으로 되돌리기(통째로)</button></div>
    </div>`;
  }
  async function onClick(e) {
    const m = $('sfModal'), t = e.target;
    if (t === m || t.closest('[data-close]')) { m.hidden = true; return; }
    const b = t.closest('button, input'); if (!b) return;
    const d = b.dataset;
    try {
      if ('back' in d) { view = null; return render(); }
      if ('pointnow' in d) { b.disabled = true; await pointNow(); return render(); }
      if (d.openPoint) { const s = await getSnap(d.openPoint); if (!s) return toast('복구 지점을 찾지 못했습니다.'); view = { point: s }; return render(); }
      if ('pointpick' in d) { const s = view.point; view = { title: `${when(s.t)} · ${s.label}`, store: s.store }; return render(); }
      if ('pointrestore' in d) {
        const s = view.point;
        if (!confirm(`${when(s.t)} · ${s.label}\n\n이 복구 지점으로 되돌릴까요?\n지금 상태는 먼저 복구 지점으로 저장되고, 화면이 새로 고쳐집니다.`)) return;
        b.disabled = true; return restorePoint(s.id);
      }
      if (d.openLocal) { const s = await getSnap(d.openLocal); if (!s) return toast('보관본을 찾지 못했습니다.'); view = { title: `${when(s.t)} · ${s.label}`, store: s.store }; return render(); }
      if (d.openCloud) { toast('클라우드에서 불러오는 중…'); const ob = await cloudLoad(d.openCloud, true); view = { title: `클라우드 ${d.openCloud}`, store: ob.store, saves: ob.saves }; return render(); }
      if (d.openGit) { toast('GitHub에서 불러오는 중…'); const ob = await ghLoad(d.openGit); view = { title: `GitHub ${d.openGit.replace(/^apt-(\d{4})(\d\d)(\d\d)-(\w+).*$/, '$1-$2-$3 ($4)')}`, store: ob.store, saves: ob.saves }; return render(); }
      if ('restoresaves' in d) { if (!confirm(`저장함 ${view.saves.items.length}개를 지금 저장함에 합쳐서 되돌릴까요?\n(지금 저장함은 지워지지 않아요)`)) return; return restoreSaves(view.saves); }
      if ('phonefile' in d) { const r = await phoneFile(); if (r !== 'cancel') toast(r === 'share' ? '백업 파일을 공유했습니다.' : '백업 파일을 내려받았습니다. (다운로드 폴더 확인)'); return render(); }
      if ('ghsave' in d) {
        const old = await ghCfg(), repo = ($('sfGhRepo').value || '').trim().replace(/^https?:\/\/github\.com\//, '').replace(/\.git$/, '').replace(/\/$/, ''), token = ($('sfGhToken').value || '').trim() || (old && old.token) || '';
        if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) return toast('저장소 이름은 "아이디/저장소이름" 모양으로 적어 주세요. 예: myid/apt-backup');
        if (!token) return toast('토큰을 붙여 넣어 주세요.');
        if (!/^[A-Za-z0-9_]{20,}$/.test(token)) return toast('토큰 모양이 달라요. 영문·숫자로만 된 긴 글자(github_pat_…)를 GitHub 화면에서 복사해 붙여 넣어 주세요. (점이나 공백, 한글이 섞이면 안 돼요)');
        b.disabled = true; toast('연결을 확인하는 중…');
        try { await ghCheck({ repo, token }); } catch (err) {
          b.disabled = false; let msg = '연결 실패: ' + (err.message || err);
          if (/연결하지 못했어요/.test(msg)) { try { msg += '\n' + await ghDiag(token); } catch (e2) { /* 무시 */ } }
          alert(msg); return;
        }
        await kvSet('gh', { repo, token }); await kvSet('gitDay', ''); await kvSet('errGit', null);
        try { await ghBackup(); await kvSet('gitDay', day()); toast('✅ GitHub 연결 완료 · 첫 보관을 올렸습니다.'); } catch (err) { await kvSet('errGit', { t: Date.now(), msg: String(err.message || err).slice(0, 120) }); toast('연결은 됐지만 올리지 못했습니다: ' + (err.message || err)); }
        healthChip(); return render();
      }
      if ('ghnow' in d) { b.disabled = true; try { await ghBackup(); await kvSet('gitDay', day()); toast('✅ GitHub에 올렸습니다.'); } catch (err) { await kvSet('errGit', { t: Date.now(), msg: String(err.message || err).slice(0, 120) }); toast('올리지 못했습니다: ' + (err.message || err)); } healthChip(); return render(); }
      if ('ghclear' in d) { if (!confirm('GitHub 연결을 해제할까요? (저장소에 올라간 파일은 그대로 남아요)')) return; await kvSet('gh', null); healthChip(); return render(); }
      if ('ghlist' in d) {
        const box = $('sfGit'); box.innerHTML = '<p class="hint">불러오는 중…</p>';
        const cfg = await ghCfg(), items = await ghList(cfg);
        box.innerHTML = !items.length ? '<p class="hint">아직 올라간 보관본이 없습니다.</p>' : `<table>${items.slice(0, 20).map(x => `<tr><td>${esc(x.name.replace(/^apt-(\d{4})(\d\d)(\d\d)-(\w+).*$/, '$1-$2-$3'))}</td><td>${x.name.includes('-phone') ? '휴대폰' : 'PC'}</td><td class="n">${Math.round((x.size || 0) / 1024)}KB</td><td><button class="mini" data-open-git="${esc(x.name)}">열기</button></td></tr>`).join('')}</table>`;
        return;
      }
      if ('now' in d) { b.disabled = true; await dailyJob(true); toast('🛟 지금 상태를 보관했습니다.'); return render(); }
      if ('pick' in d) return pickDir();
      if ('filenow' in d) { const ok = await fileBackup(true); toast(ok ? '📁 폴더에 저장했습니다.' : '저장하지 못했습니다. 폴더 접근을 허용했는지 확인하세요.'); return render(); }
      if ('cleardir' in d) return clearDir();
      if (d.opt) { const o = await opts(); o[d.opt] = b.checked ? 1 : 0; await kvSet('opts', o); return; }
      if ('cloudlist' in d) {
        const box = $('sfCloud'); box.innerHTML = '<p class="hint">불러오는 중…</p>';
        const items = await cloudList();
        box.innerHTML = items == null ? '<p class="hint warn">Google 로그인이 필요합니다. (☁ 단추 → Google로 로그인)</p>'
          : !items.length ? '<p class="hint">아직 올라간 보관본이 없습니다. [지금 보관하기]를 눌러 보세요.</p>'
          : `<table>${items.map(x => `<tr><td>${esc(x.day.replace(/(\d{4})(\d\d)(\d\d)/, '$1-$2-$3'))}</td><td>${esc(x.device || '')}</td><td class="n">기록 ${x.score}${x.saves ? ' · 저장함 ' + x.saves : ''}</td><td class="n">${Math.round((x.len || 0) / 1024)}KB</td><td><button class="mini" data-open-cloud="${esc(x.day)}">열기</button></td></tr>`).join('')}</table>`;
        return;
      }
      if ('restore' in d) {
        const keys = [...m.querySelectorAll('input[data-k]:checked')].map(x => x.dataset.k);
        if (!keys.length) return toast('되돌릴 항목을 체크해 주세요.');
        if (!confirm(`${keys.map(nm).join(', ')}\n\n선택한 ${keys.length}개 항목을 이 보관본 값으로 되돌릴까요?\n(지금 값은 먼저 자동 보관됩니다)`)) return;
        return restoreKeys(view.store, keys, '선택한 항목을 되돌렸습니다.');
      }
      if ('restoreall' in d) {
        const keys = Object.keys(view.store).filter(k => !SKIP.has(k));
        if (!confirm(`이 시점의 모든 항목(${keys.length}개)을 보관본 값으로 되돌릴까요?\n보관본에 없는 항목은 그대로 두고, 지금 값은 먼저 자동 보관됩니다.`)) return;
        return restoreKeys(view.store, keys, '이 시점으로 되돌렸습니다.');
      }
    } catch (err) { console.error(err); toast('실패: ' + (err.message || err)); }
  }

  /* ═════════ [가이드·설정] 탭 패널 ═════════ */
  function guidePanel() {
    const tab = $('tab-guide'); if (!tab || $('sfGuide')) return;
    const s = document.createElement('section'); s.className = 'panel'; s.id = 'sfGuide';
    s.innerHTML = '<div class="bar"><strong>🛟 안전 보관</strong> <span data-sfhealth style="margin-left:8px"></span><span class="grow"></span><button id="sfPoint">📌 지금 상태 저장</button><button id="sfOpen" class="primary">열기</button></div>' +
      '<p class="hint" style="margin:6px 0 0"><span data-sflastpoint></span> · 기록이 지워져도 되돌릴 수 있게 자동으로 보관합니다 — 복구 지점(큰 작업 직전 자동 + 직접 저장) · 지우기 직전 · 매일 7일 · 중요한 기록이 갑자기 줄면 경고 · PC 폴더 파일 백업 · Google 일별 보관 · GitHub 비공개 저장소(선택) · 폰 백업 파일 저장. [열기]에서 <b>그 시점 그대로</b> 또는 <b>항목별로</b> 되돌릴 수 있어요.</p>';
    tab.appendChild(s); $('sfOpen').onclick = open; s.querySelector('[data-sfhealth]').onclick = open; healthChip(); lastPointText();
    $('sfPoint').onclick = async () => { await pointNow(); render(); };
  }

  /* ═════════ 시작 ═════════ */
  /** 직접 적은 기록이 있는지 (처음 온 사람·예시만 보는 사람에게는 백업 안내를 하지 않음) */
  const own = () => { const n = cntOf; return (typeof Tracking !== 'undefined' ? Tracking.all().filter(x => !(typeof Welcome !== 'undefined' && Welcome.isEx(x))).length : 0) + n('apt.yard.v1') + n('apt.hold.v1') + n('apt.yardmap.v1') + n('apt.smap.v1') >= 3 || (typeof AutoSync !== 'undefined' && AutoSync.state && !!AutoSync.state().on); };
  async function askFolderOnce() {
    if (!fsOk() || await dirHandle() || !own()) return;
    const last = await kvGet('dirAsk', 0); if (Date.now() - last < 3 * 864e5) return;
    await kvSet('dirAsk', Date.now());
    banner('📁 PC 폴더에 매일 자동 백업을 만들어 두면 훨씬 안전해요. 폴더를 한 번만 정해 주세요.', [['폴더 정하기', () => pickDir()], ['나중에', null]]);
  }
  async function init() {
    if (started) return; started = true;
    css(); guidePanel();
    const run = async () => { try { await dailyJob(false); } catch (e) { console.warn('안전 보관', e); } };
    setTimeout(async () => { await run(); if (!(await index()).some(x => x.kind === 'daily') ) return; setTimeout(askFolderOnce, 4000); setTimeout(askPhoneFileOnce, 4500); }, 6000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') setTimeout(run, 1500); });
    setInterval(() => { if (document.visibilityState === 'visible') run(); }, 30 * 60000);
    setTimeout(() => { healthChip(); healthWarn(); }, 9000); setTimeout(squeeze, 20000);      // 지난번에 못 끝낸 압축 마저
  }

  install();                        // 이 파일이 읽히는 순간부터 지켜보기 시작
  if (typeof document !== 'undefined') { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else setTimeout(init, 0); }
  return { open, init, quiet, quietNow: () => quietN > 0, loss, health, trend, chip: healthChip, point, points, restorePoint, pointNow, _pointDiff: pointDiff, _ghBackup: ghBackup, _ghList: async () => ghList(await ghCfg()), _ghLoad: ghLoad, _ghCheck: ghCheck, _phoneFile: phoneFile, _savesOf: savesOf, snapshot: () => dailyJob(true), _check: check, _gather: gather, _texts: texts, _count: count, _squeeze: squeeze, _pack: pack, _index: index, _getSnap: getSnap, _logs: logs, _restoreKeys: restoreKeys, _cloudBackup: cloudBackup, _cloudLoad: cloudLoad, _cloudList: cloudList, _fileBackup: fileBackup, _ungz: ungz };
})();
