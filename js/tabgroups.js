/* ─────────────────────────────────────────────────────────
   tabgroups.js — 탭 묶음 (2026.12 메뉴 개편)
   · 여러 탭을 "한 탭" 처럼 묶습니다. 메뉴에는 대표 탭(host) 하나만 보이고,
     탭을 열면 맨 위에 [화면 고르기] 줄이 생겨 묶인 화면끼리 오갑니다.
   · 화면(섹션)·코드·저장값은 그대로 두고 메뉴와 전환만 바꾸므로, 적어 둔 기록은 전부 그대로입니다.
   · 대표 탭을 누르면 마지막으로 본 화면부터 열립니다 (apt.subTab.v1 — 이 기기에만).
   · 예전 탭 이름(다른 탭의 버튼, 휴대폰 홈 카드·☰, 저장해 둔 탭 순서)으로 열어도 알맞은 곳으로 갑니다.
   · 메뉴 그룹(MENU): PC [더보기] 와 휴대폰 ☰ 메뉴가 같이 씁니다.
   ───────────────────────────────────────────────────────── */
const TabGroups = (() => {
  /* 묶음: 대표 탭 id → 화면 목록 [{ id: 보여 줄 섹션, label, anchor?: 그 섹션 안에서 바로 내려갈 곳 }] (첫 줄이 대표 탭 자신) */
  const GROUPS = {
    sat:     [{ id: 'sat', label: '🛰 위성' }, { id: 'v3d', label: '🏙 3D' }],
    supply:  [{ id: 'supply', label: '입주 물량 (자동)' }, { id: 'supplymap', label: '부동산지인 (엑셀)' },
              { id: 'supplymap', label: '분양가 vs 시세', anchor: 'bcPanel' }, { id: 'migration', label: '수요 (인구이동)' }],
    yardmap: [{ id: 'yardmap', label: '🗺 지역 판' }, { id: 'count', label: '🔢 단지 수' }],
    alerts:  [{ id: 'alerts', label: '🏠 보유 단지' }, { id: 'alerts2', label: '📈 트래킹 단지' }, { id: 'alerts3', label: '🎯 목표가·주간 요약' }],
    /* 2단계 */
    search:  [{ id: 'search', label: '🔎 단지 시세' }, { id: 'find', label: '🧭 조건으로 찾기' }, { id: 'home', label: '🕒 최근 거래' }],
    market:  [{ id: 'market', label: '📡 시장 신호' }, { id: 'trends', label: '📈 지역 동향' }, { id: 'invest', label: '💰 투자금' }],
    cmp2:    [{ id: 'cmp2', label: '📋 비교표' }, { id: 'compare', label: '📈 그래프 비교' }, { id: 'infra', label: '📍 한 단지 입지' }],
    my:      [{ id: 'my', label: '📊 내 분석' }, { id: 'hold', label: '🏡 보유 장부 <span class="badge" data-holdn hidden></span>' }],
    /* 3단계 — 홈은 화면 전체가 지도라 위 줄을 그리지 않음(nobar): 단지 지도는 홈 [🔧 필터] 맨 아래 접힌 칸에서 엶 */
    start:   [{ id: 'start', label: '🏠 홈 지도', nobar: 1 }, { id: 'cxmap', label: '🗺 단지 지도' }],
    smap:    [{ id: 'smap', label: '💹 내 시세지도' }, { id: 'map', label: '📈 시세트래킹' }],
  };
  const NOMEM = new Set(['start']);                    // 대표 탭을 누르면 늘 대표 화면 (홈은 늘 홈 지도부터)
  /* 없앤 탭 → 대신 열 탭 */
  const REMOVED = { imjang: 'imjangmap', eval: 'cmp2' };      // 비교 평가 → [비교표]의 '비교평가 · 수도권/지방' 양식
  /* 메뉴 그룹 (PC [더보기] · 휴대폰 ☰) — 아직 합치지 않은 탭도 들어 있음 (2·3단계에서 합치면 빠짐) */
  const MENU = [
    ['🗺 지도', ['today', 'start', 'cxmap', 'smap', 'map', 'imjangmap', 'sat']],
    ['📒 내 시세 기록', ['yardmap', 'yard', 'tracking', 'onepan', 'sisexcel', 'land', 'survey', 'grouping']],
    ['📊 실거래·시장', ['search', 'find', 'home', 'market', 'trends', 'invest', 'supply']],
    ['⚖️ 비교·보고서', ['cmp2', 'compare', 'eval', 'infra', 'my', 'hold', 'onepage']],
    ['🔔 관리', ['alerts', 'guide']],
  ];
  const SK = 'apt.subTab.v1';

  const hostOfMap = {};
  Object.entries(GROUPS).forEach(([h, subs]) => subs.forEach(s => { if (!hostOfMap[s.id]) hostOfMap[s.id] = h; }));
  const hostOf = (id) => hostOfMap[id] || REMOVED[id] || id;              // 섹션 id → 메뉴에 보이는 대표 탭
  const isHost = (id) => !!GROUPS[id];
  const isMember = (id) => !!hostOfMap[id] && hostOfMap[id] !== id;       // 메뉴에는 안 보이는 묶인 화면
  const subsOf = (host) => GROUPS[host] || null;
  const lastKey = (host) => { try { return (Store.get(SK, {}) || {})[host] || ''; } catch (e) { return ''; } };
  /** 대표 탭을 열 때 실제로 보여 줄 섹션 (마지막으로 본 화면) */
  function entry(id) {
    if (REMOVED[id]) return REMOVED[id];
    const subs = GROUPS[id]; if (!subs || NOMEM.has(id)) return id;
    const k = lastKey(id), s = subs.find(x => (x.anchor ? `${x.id}#${x.anchor}` : x.id) === k);
    return s ? s.id : id;
  }
  /** 섹션을 보였을 때: 마지막 화면 기억 + 맨 위 [화면 고르기] 줄 그리기 */
  let curKey = {};                                                        // 대표 탭마다 지금 고른 줄 (같은 섹션을 두 줄이 쓸 때 구분)
  function shown(id, anchor) {
    const host = hostOfMap[id]; if (!host) return;
    const subs = GROUPS[host], key = anchor ? `${id}#${anchor}` : (curKey[host] && curKey[host].split('#')[0] === id ? curKey[host] : id);
    curKey[host] = key;
    try { const m = Store.get(SK, {}) || {}; if (m[host] !== key) { m[host] = key; Store.set(SK, m); } } catch (e) { /* 무시 */ }
    const main = document.getElementById('tab-' + id); if (!main) return;
    if ((subs.find(s => s.id === id) || {}).nobar) { const old = main.querySelector(':scope > .subtabs'); if (old) old.remove(); main._subBar = null; return; }
    let bar = main.querySelector(':scope > .subtabs');
    if (!bar) { bar = document.createElement('div'); bar.className = 'subtabs'; main.prepend(bar); }
    else if (main.firstElementChild !== bar) main.prepend(bar);
    if (!main._subObs) {                                          // 탭이 자기 내용을 통째로 다시 그리면(innerHTML) 줄이 지워짐 → 다시 맨 위에 붙임
      main._subObs = new MutationObserver(() => { if (!main.hidden && main._subBar && main.firstElementChild !== main._subBar) main.prepend(main._subBar); });
      main._subObs.observe(main, { childList: true });
    }
    main._subBar = bar;
    bar.innerHTML = subs.map(s => { const k = s.anchor ? `${s.id}#${s.anchor}` : s.id;
      return `<button type="button" data-sub="${s.id}"${s.anchor ? ` data-anchor="${s.anchor}"` : ''} class="${k === key ? 'on' : ''}">${s.label}</button>`; }).join('');
    if (typeof Hold !== 'undefined' && bar.querySelector('[data-holdn]')) Hold.badge();      // 보유 장부 옆에 곧 만기 수
    bar.onclick = (e) => {
      const b = e.target.closest('[data-sub]'); if (!b) return;
      const to = b.dataset.sub, an = b.dataset.anchor || '';
      if (to === id) { shown(id, an); jump(id, an); return; }             // 같은 섹션 안 이동(예: 분양가 vs 시세)
      if (typeof App !== 'undefined') App.showTab(to, { exact: true, anchor: an });
    };
  }
  function jump(id, anchor) {
    const main = document.getElementById('tab-' + id);
    if (anchor) { const el = document.getElementById(anchor); if (el) setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60); }
    else if (main) { try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) { /* 무시 */ } }
  }
  /** 메뉴 그룹 — 실제로 있는 탭만 (names: Map id→이름) */
  function menu(names) {
    if (typeof Access !== 'undefined' && !Access.isOwner()) { names = new Map(names); names.delete('alerts'); names.delete('alerts2'); names.delete('alerts3'); }   // 🔔 알림은 주인만 (js/access.js)
    const used = new Set(), out = MENU.map(([g, ids]) => [g, ids.filter(id => names.has(id) && !isMember(id) && !used.has(id) && used.add(id))]);
    const rest = [...names.keys()].filter(id => !used.has(id) && !isMember(id) && !REMOVED[id]);
    if (rest.length) out.push(['기타', rest]);
    return out.filter(([, ids]) => ids.length);
  }
  return { hostOf, isHost, isMember, subsOf, entry, shown, jump, menu, REMOVED };
})();
