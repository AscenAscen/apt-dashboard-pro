/* ─────────────────────────────────────────────────────────
   fbsync.js — Google 로그인 + Firebase(Firestore) 저장소  (js/autosync.js 가 씀)
   · 한 번 Google 로 로그인하면 그 기기에서는 계속 유지됩니다. QR·GitHub 토큰이 필요 없습니다.
   · 저장 위치: users/{내 계정 id}/autosync/  (meta 1개 + 조각 문서 c0, c1, …)
     - 기록 전체를 JSON 글자로 만든 뒤 25만 글자씩 잘라 조각 문서에 담음 (문서 1개 용량 한계 1MB 때문)
     - meta 의 ver(올릴 때마다 +1)로 "다른 기기가 방금 올렸는지" 확인 (트랜잭션)
   · 새 저장 방식 (2026.12.24 2차 · 한판정리를 지역별·달별 조각으로):
     - m2 (목차: ver·dv·dn·ov) + d0, d1, … (한판정리를 뺀 나머지 기록) + opx (한판정리 조각 목록) + op… (조각 문서)
     - 조각은 늘 새 이름으로 먼저 올리고, 목차를 한 번에 바꾼 뒤 옛 조각을 지움 → 올리다 끊겨도 예전 저장본이 그대로 남음
     - 옮긴 뒤 예전 meta 는 ver:'moved' 로 바꿔 둠 → 옛 버전 화면은 받기에서 멈춰서 올리지 못함 (c0… 덩어리는 지우지 않고 남겨 둠)
     - m2.off = 예전 방식으로 되돌린 상태
   · 일별 보관함(js/safety.js)도 같은 autosync 폴더 안에 둠: bkindex(목록) + bk날짜c번호(조각) — 보안 규칙을 따로 고칠 필요 없음
   · Firebase 라이브러리는 Google 로그인 동기화를 쓸 때만 그때 내려받습니다 (다른 때는 느려지지 않음).
   ───────────────────────────────────────────────────────── */
const FbSync = (() => {
  const VER = '10.14.1', BASE = `https://www.gstatic.com/firebasejs/${VER}/`, CHUNK = 250000;
  let loadP = null, app = null, auth = null, db = null, authReady = null, onChange = () => {};
  const extra = [];                    // 다른 파일이 더 듣는 곳 (access.js 권한 확인 등) — listen(fn)

  const cfg = () => window.FIREBASE_CONFIG || {};
  const configured = () => { const c = cfg(); return !!(c.apiKey && c.projectId); };
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));

  function script(src) {
    return new Promise((res, rej) => {
      const s = document.createElement('script'); s.src = src; s.async = false;
      s.onload = res; s.onerror = () => rej(new Error('Google(Firebase) 도구를 내려받지 못했습니다. 인터넷 연결을 확인하세요.'));
      document.head.appendChild(s);
    });
  }

  /** Firebase 준비 (처음 한 번만). 로그인 상태가 확인될 때까지 기다림 */
  function load() {
    if (!configured()) return Promise.reject(new Error('Firebase 설정값이 비어 있습니다. js/fbconfig.js 를 채워 주세요.'));
    if (loadP) return loadP;
    loadP = (async () => {
      await script(BASE + 'firebase-app-compat.js');
      await Promise.all([script(BASE + 'firebase-auth-compat.js'), script(BASE + 'firebase-firestore-compat.js')]);
      const c = cfg();
      app = firebase.apps.length ? firebase.app() : firebase.initializeApp({ apiKey: c.apiKey, authDomain: c.authDomain || `${c.projectId}.firebaseapp.com`, projectId: c.projectId, appId: c.appId || undefined });
      auth = firebase.auth(app); db = firebase.firestore(app);
      authReady = new Promise((res) => { let first = true; auth.onAuthStateChanged((u) => { if (first) { first = false; res(u); } try { onChange(u); } catch (e) { console.error(e); } extra.forEach(f => { try { f(u); } catch (e) { console.error(e); } }); }); });
      auth.getRedirectResult().catch((e) => console.warn('Google 로그인(이동 방식) 결과', e));
      await authReady;
    })().catch((e) => { loadP = null; throw e; });
    return loadP;
  }

  const user = async () => { await load(); await authReady; return auth.currentUser; };
  const current = () => (auth ? auth.currentUser : null);          // 이미 준비됐을 때만 (화면 표시용)
  const setOnChange = (fn) => { onChange = fn || (() => {}); };

  /** Google 로그인. 팝업이 막히는 환경이면 화면 이동 방식으로 */
  async function signIn() {
    await load();
    const p = new firebase.auth.GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' });
    try { const r = await auth.signInWithPopup(p); return r.user; }
    catch (e) {
      if (['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment', 'auth/web-storage-unsupported'].includes(e.code)) { await auth.signInWithRedirect(p); return null; }
      if (e.code === 'auth/popup-closed-by-user' || e.code === 'auth/cancelled-popup-request') throw new Error('로그인 창이 닫혔습니다. 다시 눌러 주세요.');
      if (e.code === 'auth/unauthorized-domain') throw new Error('이 사이트 주소가 Firebase 의 "승인된 도메인"에 없습니다. 안내의 도메인 추가 단계를 확인하세요.');
      throw e;
    }
  }
  async function signOut() { if (auth) await auth.signOut(); }

  const why = (e) => {
    const c = e && e.code;
    if (c === 'permission-denied') return 'Firestore 보안 규칙이 막고 있습니다. 규칙을 안내대로 붙여 넣었는지 확인하세요.';
    if (c === 'unavailable') return '인터넷 연결이 불안정합니다. 잠시 뒤 다시 시도합니다.';
    if (c === 'failed-precondition' || c === 'not-found') return 'Firestore 데이터베이스가 아직 만들어지지 않았을 수 있습니다. 안내의 데이터베이스 만들기 단계를 확인하세요.';
    return e && e.message ? e.message : String(e);
  };
  const wrap = async (fn) => { try { return await fn(); } catch (e) { if (e && e.conflict) throw e; const n = new Error(why(e)); n.transient = !!e.transient; throw n; } };
  const col = (u) => db.collection('users').doc(u.uid).collection('autosync');

  /** 목차(meta)만 읽기 → 저장본의 꼬리표 글자 "버전|저장시각" 또는 null (기록 전체를 받지 않고 "바뀌었나?"만 확인할 때) */
  const tagOf = (ver, savedAt) => `${ver}|${savedAt || ''}`;
  function head(u) {
    return wrap(async () => {
      const m2 = await col(u).doc('m2').get();
      if (m2.exists && !m2.data().off) return '2:' + tagOf(m2.data().ver, m2.data().savedAt);
      const m = await col(u).doc('meta').get(); return m.exists ? tagOf(m.data().ver, m.data().savedAt) : null;
    });
  }

  /** 받기 → { sha: 버전(숫자) 또는 null, doc: 저장된 기록 또는 null } */
  function get(u) {
    return wrap(async () => {
      const base = col(u), m = await base.doc('meta').get();
      if (!m.exists) return { sha: null, doc: null, tag: null };
      const { ver, n, savedAt } = m.data().prev || m.data();          // prev = 새 방식으로 옮기기 직전 저장본
      const snaps = await Promise.all(Array.from({ length: n }, (_, i) => base.doc('c' + i).get()));
      if (snaps.some(s => !s.exists || s.data().v !== ver)) { const e = new Error('다른 기기가 올리는 중입니다. 잠시 뒤 다시 시도합니다.'); e.transient = true; throw e; }
      const doc = JSON.parse(snaps.map(s => s.data().t).join(''));
      if (!doc || doc.type !== 'apt-autosync' || !doc.data || typeof doc.data !== 'object') throw new Error('저장된 동기화 기록의 형식이 다릅니다.');
      return { sha: ver, doc, tag: tagOf(ver, savedAt) };
    });
  }

  /** 올리기 → 올린 저장본의 꼬리표 (expVer = 받을 때의 버전. 그 사이 다른 기기가 올렸으면 conflict) */
  function put(u, data, expVer, device, extra) {       // extra: 기록 파일에 같이 적을 꼬리표 (예: 이 기기가 맡는 항목 목록·버전)
    return wrap(async () => {
      const doc = { type: 'apt-autosync', v: 1, savedAt: new Date().toISOString(), device, data, ...(extra || {}) };
      const text = JSON.stringify(doc), parts = [];
      for (let i = 0; i < text.length; i += CHUNK) parts.push(text.slice(i, i + CHUNK));
      const base = col(u), meta = base.doc('meta');
      return db.runTransaction(async (tx) => {
        const m = await tx.get(meta), cur = m.exists ? m.data().ver : null, oldN = m.exists ? m.data().n : 0;
        if ((cur == null ? null : cur) !== (expVer == null ? null : expVer)) { const e = new Error('다른 기기가 방금 올렸습니다.'); e.conflict = true; throw e; }
        const ver = (cur || 0) + 1;
        parts.forEach((t, i) => tx.set(base.doc('c' + i), { v: ver, t }));
        for (let i = parts.length; i < oldN; i++) tx.delete(base.doc('c' + i));
        tx.set(meta, { ver, n: parts.length, savedAt: doc.savedAt, device });
        return tagOf(ver, doc.savedAt);
      });
    });
  }

  /* ── 새 저장 방식 (m2 · d… · opx · op…) — 무엇을 나누고 합칠지는 js/autosync.js 가 정하고, 여기는 읽고 쓰기만 ── */
  const cut = (text) => { const a = []; for (let i = 0; i < text.length; i += CHUNK) a.push(text.slice(i, i + CHUNK)); return a.length ? a : ['']; };
  const busyErr = () => { const e = new Error('다른 기기가 올리는 중입니다. 잠시 뒤 다시 시도합니다.'); e.transient = true; return e; };
  const conflictErr = () => { const e = new Error('다른 기기가 방금 올렸습니다.'); e.conflict = true; return e; };
  /** 목차 → { m2, old } (없으면 null) */
  const info2 = (u) => wrap(async () => { const [a, b] = await Promise.all([col(u).doc('m2').get(), col(u).doc('meta').get()]); return { m2: a.exists ? a.data() : null, old: b.exists ? b.data() : null }; });
  /** 한판정리를 뺀 나머지 기록 */
  const main2 = (u, m2) => wrap(async () => {
    const s = await Promise.all(Array.from({ length: m2.dn }, (_, i) => col(u).doc('d' + i).get()));
    if (s.some(x => !x.exists || x.data().v !== m2.dv)) throw busyErr();
    const doc = JSON.parse(s.map(x => x.data().t).join(''));
    if (!doc || doc.type !== 'apt-autosync' || !doc.data || typeof doc.data !== 'object') throw new Error('저장된 동기화 기록의 형식이 다릅니다.');
    return doc;
  });
  /** 한판정리 조각 목록 */
  const index2 = (u, m2) => wrap(async () => { const s = await col(u).doc('opx').get(); if (!s.exists || s.data().v !== m2.ov) throw busyErr(); return JSON.parse(s.data().t); });
  /** 조각 받기: list = [[문서이름, 나뉜 개수], …] → 글자 배열 (같은 순서) */
  const parts2 = (u, list) => wrap(async () => {
    const out = [];
    for (let i = 0; i < list.length; i += 40) out.push(...await Promise.all(list.slice(i, i + 40).map(async ([id, n]) => {
      const s = await Promise.all(Array.from({ length: n }, (_, j) => col(u).doc(id + 'c' + j).get({ source: 'server' })));
      if (s.some(x => !x.exists)) throw busyErr();
      return s.map(x => x.data().t).join('');
    })));
    return out;
  });
  /** 조각 올리기: list = [[문서이름, 글자], …] */
  const putParts2 = (u, list) => wrap(async () => {
    let b = db.batch(), n = 0, size = 0;
    for (const [id, text] of list) for (const [j, t] of cut(text).entries()) {
      if (n && (n >= 100 || size + t.length > 2000000)) { await b.commit(); b = db.batch(); n = 0; size = 0; }
      b.set(col(u).doc(id + 'c' + j), { t }); n++; size += t.length;
    }
    if (n) await b.commit();
  });
  const nParts = (text) => cut(text).length;
  /** 조각 지우기: list = [[문서이름, 나뉜 개수], …] */
  const delParts2 = (u, list) => wrap(async () => {
    const ids = list.flatMap(([id, n]) => Array.from({ length: n }, (_, j) => id + 'c' + j));
    for (let i = 0; i < ids.length; i += 400) { const b = db.batch(); ids.slice(i, i + 400).forEach(id => b.delete(col(u).doc(id))); await b.commit(); }
  });
  /** 목차 바꾸기 (한 번에). o = { expVer, fresh, oldVer, data(null=그대로), extra, index(null=그대로), device } → { tag, dv, ov } */
  const commit2 = (u, o) => wrap(async () => {
    const c = col(u), m2r = c.doc('m2'), oldr = c.doc('meta'), savedAt = new Date().toISOString();
    const parts = o.data ? cut(JSON.stringify({ type: 'apt-autosync', v: 2, savedAt, device: o.device, data: o.data, ...(o.extra || {}) })) : null;
    const idx = o.index ? JSON.stringify(o.index) : null;
    return db.runTransaction(async (tx) => {
      const a = await tx.get(m2r), old = o.fresh ? await tx.get(oldr) : null, m = a.exists ? a.data() : null;
      if (o.fresh ? !!m : (!m || m.off || m.ver !== o.expVer)) throw conflictErr();
      if (o.fresh && (old.exists ? old.data().ver : null) !== (o.oldVer == null ? null : o.oldVer)) throw conflictErr();     // 옮기는 사이 옛 버전 기기가 올렸음 → 처음부터
      const ver = (m ? m.ver : 0) + 1, n = { ver, dv: parts ? ver : m.dv, dn: parts ? parts.length : m.dn, ov: idx ? ver : m.ov, savedAt, device: o.device };
      if (parts) { parts.forEach((t, i) => tx.set(c.doc('d' + i), { v: ver, t })); for (let i = parts.length; i < (m ? m.dn : 0); i++) tx.delete(c.doc('d' + i)); }
      if (idx) tx.set(c.doc('opx'), { v: ver, t: idx });
      if (o.fresh) { const p = old.exists ? (old.data().prev || { ver: old.data().ver, n: old.data().n, savedAt: old.data().savedAt || '' }) : null; tx.set(oldr, { ver: 'moved', n: 1, savedAt, device: o.device, ...(p ? { prev: p } : {}) }); }
      tx.set(m2r, n);
      return { tag: '2:' + tagOf(ver, savedAt), dv: n.dv, ov: n.ov };
    });
  });
  /** 예전 방식(한 덩어리)으로 되돌리기: 덩어리를 다시 쓰고 새 방식은 끔 */
  const off2 = (u, expVer, data, device, extra) => wrap(async () => {
    const c = col(u), savedAt = new Date().toISOString(), parts = cut(JSON.stringify({ type: 'apt-autosync', v: 1, savedAt, device, data, ...(extra || {}) }));
    const m0 = await db.runTransaction(async (tx) => {
      const a = await tx.get(c.doc('m2')), b = await tx.get(c.doc('meta')), m = a.exists ? a.data() : null;
      if (!m || m.off || m.ver !== expVer) throw conflictErr();
      const p = (b.exists && (b.data().prev || b.data())) || {}, ver = (typeof p.ver === 'number' ? p.ver : 0) + 1;
      parts.forEach((t, i) => tx.set(c.doc('c' + i), { v: ver, t }));
      for (let i = parts.length; i < (p.n || 0); i++) tx.delete(c.doc('c' + i));
      tx.set(c.doc('meta'), { ver, n: parts.length, savedAt, device });
      tx.set(c.doc('m2'), { off: 1, ver: m.ver + 1, savedAt, device });
      return m;
    });
    for (let i = 0; i < m0.dn; i++) await c.doc('d' + i).delete();
    await c.doc('opx').delete();
  });
  /** 다시 새 방식으로 (다음 동기화 때 옮김) */
  const on2 = (u) => wrap(async () => { const r = col(u).doc('m2'), s = await r.get(); if (s.exists && s.data().off) await r.delete(); });

  /* ── 시세 일지 (js/opflow.js) — 같은 autosync 폴더 안: flx(목차 { ver, y:{연도: 버전} }) · flx2027(그해 조각 목록) · fl…(조각, putParts2 로 올림) ── */
  const flRoot = (u) => wrap(async () => { const s = await col(u).doc('flx').get({ source: 'server' }); return s.exists ? s.data() : null; });
  const flYears = (u, list) => wrap(() => Promise.all(list.map(async ([y, v]) => { const s = await col(u).doc('flx' + y).get({ source: 'server' }); if (!s.exists || s.data().v !== v) throw busyErr(); return s.data().t; })));
  const flCommit = (u, expVer, years) => wrap(() => db.runTransaction(async (tx) => {
    const r = col(u).doc('flx'), s = await tx.get(r), m = s.exists ? s.data() : null;
    if ((m ? m.ver : null) !== (expVer == null ? null : expVer)) throw conflictErr();
    const ver = (m ? m.ver : 0) + 1, y = { ...((m && m.y) || {}) }, mine = {};
    Object.entries(years).forEach(([k, t]) => { y[k] = mine[k] = ver; tx.set(col(u).doc('flx' + k), { v: ver, t }); });
    tx.set(r, { ver, y, savedAt: new Date().toISOString() });
    return { ver, y: mine };
  }));

  /* ── 일별 보관함 (js/safety.js) — 같은 autosync 폴더 안: bkindex(목록 1개) + bk{날짜}c{번호}(조각 문서) ── */
  const bkId = (day, i) => `bk${day}c${i}`;
  const bkN = (len) => Math.max(1, Math.ceil((len || 0) / CHUNK));
  /** 올라가 있는 보관본 목록 [{ day, t, score, gz, len, device }] */
  function bkList(u) { return wrap(async () => { const s = await col(u).doc('bkindex').get(); return s.exists ? (s.data().items || []) : []; }); }
  /** 한 날짜의 보관본 글자 (len = 목록에 적힌 길이) */
  function bkGet(u, day, len) {
    return wrap(async () => {
      const c = col(u), snaps = await Promise.all(Array.from({ length: bkN(len) }, (_, i) => c.doc(bkId(day, i)).get()));
      if (snaps.some(s => !s.exists)) throw new Error('보관본 조각이 빠져 있습니다.');
      return snaps.map(s => s.data().t).join('');
    });
  }
  /** 보관본 올리기: 새 조각 → 새 목록(items) → 오래된 것(drop) 지우기 순서 (도중에 끊겨도 옛 보관본은 남음) */
  function bkPut(u, day, text, items, drop) {
    return wrap(async () => {
      const c = col(u), parts = [];
      for (let i = 0; i < text.length; i += CHUNK) parts.push(text.slice(i, i + CHUNK));
      for (let i = 0; i < parts.length; i += 20) { const b = db.batch(); parts.slice(i, i + 20).forEach((t, j) => b.set(c.doc(bkId(day, i + j)), { day, i: i + j, t })); await b.commit(); }
      await c.doc('bkindex').set({ items, savedAt: new Date().toISOString() });
      const dels = [];
      (drop || []).forEach(x => { for (let i = x.day === day ? parts.length : 0; i < bkN(x.len); i++) dels.push(c.doc(bkId(x.day, i))); });
      for (let i = 0; i < dels.length; i += 400) { const b = db.batch(); dels.slice(i, i + 400).forEach(r => b.delete(r)); await b.commit(); }
    });
  }

  const listen = (fn) => { if (typeof fn === 'function') extra.push(fn); };
  return { configured, load, user, current, signIn, signOut, head, get, put, info2, main2, index2, parts2, putParts2, nParts, delParts2, commit2, off2, on2, setOnChange, listen, sleep, bkList, bkGet, bkPut, flRoot, flYears, flCommit };
})();
