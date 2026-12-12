/* ─────────────────────────────────────────────────────────
   access.js — 누가 무엇을 쓰는지 (주인 · 수집 버튼 사용자 · 일반 사용자)   2026.12
   PC 화면(index.html)과 휴대폰 화면(m.html)이 같이 씁니다.

   · 주인      : js/owner.js 의 ATLAS_OWNER(주인 Google 계정 번호)와 같은 계정으로 로그인한 사람
                 → 모든 기능 (🔔 알림, 🧰 정기 점검·수집 상태 같은 관리 기능, 👥 사용자 관리)
   · 수집 사용자: 주인이 [👥 수집 버튼 사용자]에 Gmail 을 넣어 준 사람 (Firestore access/{이메일} 문서가 있음)
                 → 🧲 아틀라스 수집 버튼과 수집용 엑셀·결과 올리기
   · 일반 사용자: 그 밖의 모든 사람 → 앞마당·시세트래킹·1등뽑기 등은 각자 자기 기록으로 사용, 호가는 직접 입력
   · js/owner.js 가 아직 없으면(주인을 정하기 전) 지금까지처럼 모두에게 모든 기능이 보입니다.

   화면에는 <html> 에 클래스로 알려 줍니다:  is-owner · can-col · owner-unset
     css: html:not(.is-owner) .own-only {display:none}   html:not(.can-col) .col-only {display:none}   html.can-col .col-no {display:none}
   확인 결과는 이 기기에 기억(localStorage 'atlas.role')해서, 다음에 열 때 기다리지 않고 바로 맞는 화면을 보여 줍니다.
   ※ 화면에서 숨기는 것은 보기 정리일 뿐이고, 실제 보호는 Firebase 보안 규칙(각자 자기 문서만 · 수집 버튼 파일은 명단만)과
     알림 서버의 OWNER_UID 확인이 맡습니다.
   ───────────────────────────────────────────────────────── */
const Access = (() => {
  const LK = 'atlas.role';
  const ownerUid = () => String((typeof window !== 'undefined' && window.ATLAS_OWNER) || '').trim();
  const read = () => { try { return JSON.parse(localStorage.getItem(LK) || 'null') || {}; } catch (e) { return {}; } };
  let st = read();                      // { uid, email, col, at }
  const subs = [];

  const unset = () => !ownerUid();
  const isOwner = () => unset() || (!!st.uid && st.uid === ownerUid());
  const canCollect = () => isOwner() || !!st.col;
  const fbOk = () => typeof FbSync !== 'undefined' && FbSync.configured && FbSync.configured();

  function apply() {
    const h = document.documentElement;
    h.classList.toggle('is-owner', isOwner());
    h.classList.toggle('can-col', canCollect());
    h.classList.toggle('owner-unset', unset());
    subs.slice().forEach(f => { try { f(); } catch (e) { console.error(e); } });
  }
  function save(n) {
    const before = JSON.stringify([isOwner(), canCollect()]);
    st = n;
    try { localStorage.setItem(LK, JSON.stringify(Object.assign({}, n, { owner: isOwner(), can: canCollect() }))); } catch (e) { /* 저장 못 해도 이번엔 그대로 */ }
    if (JSON.stringify([isOwner(), canCollect()]) !== before) apply(); else document.documentElement.classList.toggle('owner-unset', unset());
  }

  /** 이 기기에서 Google 로그인을 쓰는 중인지 (안 쓰면 Firebase 를 일부러 불러오지 않음 → 처음 온 사람은 가볍게) */
  function wantsCheck() {
    if (st.uid) return true;
    try { const c = (typeof Store !== 'undefined' && Store.get('autosync.cfg', {})) || {}; return c.mode === 'google'; } catch (e) { return false; }
  }

  let busy = null;
  /** 로그인 상태를 확인해 권한을 다시 정함. force = 로그인을 안 쓰던 기기라도 확인 (가이드·설정을 열 때, 로그인 직후) */
  function check(force) {
    if (!fbOk()) return Promise.resolve(st);
    if (!force && !wantsCheck()) return Promise.resolve(st);
    if (busy) return busy;
    busy = (async () => {
      try {
        const u = await FbSync.user();
        if (!u) { save({ at: Date.now() }); return st; }
        const email = String(u.email || '').toLowerCase();
        let col = st.uid === u.uid ? !!st.col : false;
        if (ownerUid() && u.uid === ownerUid()) col = true;
        else if (email) {
          try { const d = await firebase.firestore().collection('access').doc(email).get(); col = d.exists; }
          catch (e) { if (e && e.code === 'permission-denied') col = false; }      // 인터넷 문제면 전에 알던 값 그대로
        }
        save({ uid: u.uid, email, col, at: Date.now() });
      } catch (e) { console.warn('권한 확인 실패 (전에 알던 대로 둠)', e); }
      return st;
    })().finally(() => { busy = null; });
    return busy;
  }

  /** 수집 버튼 내용 (Firestore shared/collector) — 주인·수집 사용자만 읽을 수 있음. 없거나 못 읽으면 null */
  async function collector() {
    if (!fbOk()) return null;
    const u = await FbSync.user(); if (!u) return null;
    try {
      const d = await firebase.firestore().collection('shared').doc('collector').get();
      if (!d.exists) return null;
      const c = JSON.parse(d.data().json || 'null');
      return c && c.src ? c : null;
    } catch (e) { return null; }
  }

  function onChange(fn) { subs.push(fn); }
  function init() {
    apply();
    if (typeof FbSync !== 'undefined' && FbSync.listen) FbSync.listen(() => check(true));     // 로그인·로그아웃하면 바로 다시 확인
    setTimeout(() => check(false), 1500);
  }
  if (typeof document !== 'undefined') { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else setTimeout(init, 0); }
  return { isOwner, canCollect, unset, ownerUid, check, collector, onChange, me: () => Object.assign({}, st), apply };
})();
