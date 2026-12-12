/* ─────────────────────────────────────────────────────────
   landbase.js — 기본 랜드마크 목록 (주인이 공개 → 다른 사용자에게 기본 탑재)   2026.12
   PC 화면과 휴대폰 화면이 같이 씁니다.

   · 주인: [랜드마크] 탭 📤 기본 목록으로 공개 → landmarks.json 을 받아 자료 저장소(apt-data)의 data/shared/ 에 올림
           (단지 · 등급만 담고, 랜드마크에 적은 호가 기록은 담지 않음)
   · 다른 사용자: 랜드마크가 비어 있는 처음 한 번은 기본 목록이 저절로 들어감
           → 그 뒤 고친 등급·추가·빼기는 자기 브라우저(자기 계정 동기화)에만 저장
           → 주인이 목록을 새로 올리면 "새 기본 랜드마크가 있어요 [반영하기]" — 새 단지만 넣고,
             직접 고친 등급과 직접 뺀 단지는 그대로 지켜 줌
   · 기록: apt.landBase.v1 = { asOf: 마지막으로 반영(또는 '나중에')한 목록 날짜, seen: [본 적 있는 단지], del: [기본 목록에서 직접 뺀 단지] }
           랜드마크 단지마다 bg = 기본 목록에서 들어올 때의 등급 (지금 등급이 bg 와 같으면 "안 고친 것"으로 봄)
   ───────────────────────────────────────────────────────── */
const LandBase = (() => {
  const KEY = 'apt.land.v1', BK = 'apt.landBase.v1';
  let base = null, loadP = null;
  const st = () => Store.get(BK, {}) || {};
  const isOwner = () => typeof Access === 'undefined' || Access.isOwner();

  function fetchBase(fresh) {
    if (loadP && !fresh) return loadP;
    const u = `${CONFIG.DATA_URL}/shared/landmarks.json?t=${Math.floor(Date.now() / 36e5)}`;      // 한 시간마다 새로 확인
    loadP = fetch(u, { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).catch(() => null)
      .then(j => (base = j && j.items && typeof j.items === 'object' ? j : null));
    return loadP;
  }

  /** 지금 기본 목록과 내 랜드마크를 견줘 봄 → { asOf, add:[새로 넣을 단지], up:[등급만 바뀐 단지], newer } */
  function plan() {
    if (!base) return null;
    const s = st(), map = Store.get(KEY, {}) || {}, seen = new Set(s.seen || []), del = new Set(s.del || []), add = [], up = [];
    for (const [id, b] of Object.entries(base.items)) {
      if (del.has(id)) continue;
      const m = map[id];
      if (!m) { if (!seen.has(id)) add.push(id); continue; }
      if (m.bg && m.grade === m.bg && b.grade && b.grade !== m.bg) up.push(id);
    }
    return { asOf: base.asOf || '', n: Object.keys(base.items).length, add, up, newer: (base.asOf || '') !== (s.asOf || '') };
  }
  /** [반영하기] — 반환: 바뀐 단지 수 */
  function apply() {
    const p = plan(); if (!p) return 0;
    const map = Store.get(KEY, {}) || {}, s = st(), seen = new Set(s.seen || []);
    p.add.forEach(id => { const b = base.items[id]; map[id] = { grade: b.grade, name: b.name || '', sido: b.sido || '', sgg: b.sgg || '', dong: b.dong || '', jibun: b.jibun || '', t: Date.now(), bg: b.grade, quotes: {} }; });
    p.up.forEach(id => { map[id].grade = base.items[id].grade; map[id].bg = base.items[id].grade; });
    Object.keys(base.items).forEach(id => seen.add(id));
    Store.set(KEY, map); Store.set(BK, { asOf: p.asOf, seen: [...seen], del: s.del || [] });
    refresh();
    return p.add.length + p.up.length;
  }
  /** [나중에] — 이번 목록은 다시 묻지 않음 (다음에 새로 올라오면 다시 물음) */
  function later() { const s = st(); if (base) { s.asOf = base.asOf || ''; Store.set(BK, s); } }
  /** 랜드마크에서 단지를 뺄 때 — 기본 목록에서 온 단지면 다시 넣지 않게 기억 */
  function noteDelete(id) {
    const s = st();
    if ((base && base.items[id]) || (s.seen || []).includes(id)) { s.del = [...new Set([...(s.del || []), id])]; Store.set(BK, s); }
  }
  /** 다른 사용자에게 보여 줄 안내가 있는지 → plan 또는 null */
  function pending() {
    if (isOwner() || !base) return null;
    const p = plan();
    return p && p.newer && (p.add.length || p.up.length) ? p : null;
  }
  /** 주인: 공개할 파일 내용 (단지·등급만) */
  function publishJson() {
    const map = Store.get(KEY, {}) || {}, items = {};
    Object.entries(map).forEach(([id, v]) => { if (v && v.grade) items[id] = { grade: v.grade, name: v.name || '', sido: v.sido || '', sgg: v.sgg || '', dong: v.dong || '', jibun: v.jibun || '' }; });
    const d = new Date(), asOf = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    return { v: 1, asOf, n: Object.keys(items).length, note: '단지 아틀라스 기본 랜드마크 (단지·등급만 · 호가 기록 없음)', items };
  }
  function refresh() {
    try { if (typeof Land !== 'undefined' && Land.reload) Land.reload(); } catch (e) { console.error(e); }
    try { if (typeof M !== 'undefined' && M.refresh) M.refresh(); } catch (e) { /* 휴대폰 화면 다시 그리기 실패는 무시 */ }
  }
  /** 처음 온 사람: 랜드마크가 비어 있으면 기본 목록을 저절로 넣음 */
  async function auto() {
    if (isOwner()) return 0;
    await fetchBase(); if (!base) return 0;
    const s = st(), map = Store.get(KEY, {}) || {};
    if (!s.asOf && !Object.keys(map).length) return apply();
    return 0;
  }
  function start() {
    const go = () => setTimeout(() => auto().catch(() => {}), 3000);      // 권한 확인·동기화가 먼저 끝나게 조금 기다림
    if (typeof Store !== 'undefined' && Store.ready) Store.ready().then(go); else go();
  }
  if (typeof document !== 'undefined') { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else setTimeout(start, 0); }
  return { fetchBase, plan, apply, later, noteDelete, pending, publishJson, auto, base: () => base };
})();
