/* ─────────────────────────────────────────────────────────
   mobilenav.js — 휴대폰 메뉴: 하단 탭바 + 모드(기본·분석·임장) + ☰ 전체 메뉴
   · 휴대폰(너비 760px 이하)에서만 동작합니다. PC·태블릿은 아무것도 바뀌지 않습니다.
   · 위쪽 탭 줄(30개) 대신: 제목 아래 [기본|분석|임장] 3버튼 + 화면 아래 4칸 + [☰ 전체].
     모드는 "아래 4칸에 무엇을 둘지"를 한 번에 바꾸는 묶음일 뿐, 모든 탭은 ☰ 전체 메뉴에서 열 수 있습니다.
   · 기존 탭 버튼(#tabs)은 그대로 두고(숨김), 탭을 열 때는 그 버튼을 대신 눌러 줍니다 → 기존 탭 코드는 건드리지 않음.
   · 제목(단지 아틀라스)을 누르면 홈. ☰ 안에 검색칸 · "하단 칸 바꾸기" · "예전 위쪽 탭으로 되돌리기".
   · 위쪽 모드 버튼은 하단 탭바 스위치도 됩니다: 처음엔 모두 회색 + 하단 탭바 숨김(지도가 넓음) →
     모드 버튼을 누르면 그 버튼이 파랗게 켜지며 하단 4칸이 보이고, 파란 버튼을 다시 누르면 숨김. 다른 모드를 누르면 칸만 바뀜.
   · 저장: apt.mobnav.v1 (이 기기에만 — 자동 동기화 안 함)  { on: 1|0, bar: 1|0(하단 바 보임), auto: 1|0(탭 고르면 자동 접기), mode, slots: { base:[4], analysis:[4], field:[4] } }
   · 되돌리기: ☰ 안의 단추 또는 [가이드·설정] 아래 "폰 하단 메뉴" 체크. 끄면 예전 위쪽 탭 줄이 다시 나옵니다.
   ───────────────────────────────────────────────────────── */
const MobileNav = (() => {
  const KEY = 'apt.mobnav.v1';
  const MQ = window.matchMedia('(max-width: 760px)');
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const MODES = [['base', '기본'], ['analysis', '분석'], ['field', '임장']];
  const DEF_SLOTS = {
    base: ['start', 'yardmap', 'land', 'tracking'],
    analysis: ['cmp2', 'compare', 'eval', 'infra'],
    field: ['imjangmap', 'imjang', 'map', 'search'],
  };
  /* ☰ 전체 메뉴의 그룹 (여기에 없는 새 탭은 "기타"로 나옵니다) */
  const GROUPS = [
    ['시세 · 단지', ['start', 'yardmap', 'yard', 'tracking', 'onepan', 'alerts', 'land', 'survey', 'grouping']],
    ['비교 · 분석', ['onepage', 'cmp2', 'compare', 'eval', 'infra', 'my', 'invest']],
    ['지도 · 현장', ['smap', 'imjangmap', 'imjang', 'cxmap', 'map', 'supplymap', 'sat', 'v3d']],
    ['시장 · 통계', ['home', 'search', 'trends', 'supply', 'migration', 'market', 'count']],
    ['설정', ['guide']],
  ];
  const ICON = { start: '🏠', yardmap: '🌱', onepan: '🧮', smap: '💹', yard: '🏆', tracking: '📈', alerts: '🔔', land: '🏙', onepage: '📄', cmp2: '⚖️', survey: '📋', cxmap: '🗺', map: '💰', supplymap: '🏗', v3d: '🧊', sat: '🛰', count: '🔢', imjang: '📝', imjangmap: '📍', home: '🕒', search: '🔍', compare: '🆚', eval: '✅', infra: '🧭', grouping: '🗂', trends: '📊', supply: '🧱', migration: '🚚', invest: '💵', market: '📡', my: '👤', guide: '⚙️' };
  const SHORT = { tracking: '트래킹', yardmap: '앞마당', onepan: '한판', land: '랜드마크', imjangmap: '임장지도', imjang: '임장', search: '실거래', compare: '단지비교', eval: '비교평가', infra: '입지분석', cmp2: '비교', start: '홈', map: '트래킹지도', smap: '시세지도', cxmap: '단지지도', supplymap: '공급지도', yard: '1등뽑기', onepage: '원페이지', survey: '전수조사', grouping: '그룹핑', home: '최근거래', trends: '지역동향', migration: '인구이동', market: '시장신호', invest: '투자금', my: '내분석', guide: '설정', alerts: '알림', sat: '위성', v3d: '3D', count: '단지수', supply: '공급' };

  let st = null, view = 'menu', q = '', inited = false;
  const nav = () => $('tabs');
  const load = () => {
    const v = Store.get(KEY, {}) || {};
    const slots = {};
    MODES.forEach(([m]) => { slots[m] = Array.isArray(v.slots && v.slots[m]) && v.slots[m].length ? v.slots[m].slice(0, 4) : DEF_SLOTS[m].slice(); });
    st = { on: v.on === 0 ? 0 : 1, bar: v.bar === 1 ? 1 : 0, auto: v.auto === 1 ? 1 : 0, mode: MODES.some(x => x[0] === v.mode) ? v.mode : 'base', slots };
  };
  const save = () => Store.set(KEY, st);

  /* ── 탭 정보 (기존 탭 버튼에서 읽음) ── */
  const nameOf = (btn) => { const t = [...btn.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim(); return (t || btn.dataset.tab).replace(/^[^\p{L}\p{N}]+/u, ''); };      // 이름 앞의 이모지(🔔 알림 등)는 뺌 — 아이콘은 따로 붙임
  const tabs = () => { const m = new Map(); if (nav()) nav().querySelectorAll('button[data-tab]').forEach(b => m.set(b.dataset.tab, nameOf(b))); return m; };
  const cur = () => { const b = nav() && nav().querySelector('button[data-tab].on'); return b ? b.dataset.tab : ''; };
  const short = (id, nm) => SHORT[id] || String(nm || id).slice(0, 5);
  const icon = (id) => ICON[id] || '•';
  const active = () => st.on && MQ.matches;
  const barOn = () => active() && !!st.bar;                 // 하단 탭바가 실제로 보이는 상태
  /** 하단 바가 켜지고 꺼지면 지도 높이를 다시 맞춤 (지도 탭들이 resize를 듣고 있음) */
  function refit() { try { window.dispatchEvent(new Event('resize')); } catch (e) { /* 무시 */ } }
  function setBar(v) {
    st.bar = v ? 1 : 0; save();
    document.body.classList.toggle('mnav-open', barOn());
    drawModes(); if (st.bar) drawBar();
    refit(); setTimeout(refit, 80);
  }

  function go(id) {
    const b = nav() && nav().querySelector(`button[data-tab="${CSS.escape(id)}"]`);
    if (!b) return;
    closeSheet();
    b.click();
    if (st.auto && st.bar) setBar(false);                    // 옵션: 탭을 고르면 하단 바를 접음
    try { window.scrollTo(0, 0); } catch (e) { /* 무시 */ }
  }

  /* ── 하단 탭바 ── */
  function bar() {
    let b = $('mnavBar');
    if (!b) {
      b = document.createElement('nav'); b.id = 'mnavBar'; b.className = 'mnav-bar'; b.setAttribute('aria-label', '하단 메뉴');
      b.addEventListener('click', (e) => {
        const t = e.target.closest('button'); if (!t) return;
        if (t.dataset.go) go(t.dataset.go);
        else if (t.dataset.menu != null) openSheet();
      });
      document.body.appendChild(b);
    }
    return b;
  }
  function drawBar() {
    const b = bar(), nm = tabs(), c = cur();
    const ids = [...new Set(st.slots[st.mode])].filter(id => nm.has(id));
    const tc = $('trackCount'), cnt = tc ? (tc.textContent || '').trim() : '';
    const inSlots = ids.includes(c);
    b.innerHTML = ids.map(id => `<button type="button" data-go="${esc(id)}" class="${id === c ? 'on' : ''}"><i>${icon(id)}</i><span>${esc(short(id, nm.get(id)))}</span>${id === 'tracking' && cnt && cnt !== '0' ? `<em>${esc(cnt)}</em>` : ''}</button>`).join('') +
      `<button type="button" data-menu class="${c && !inSlots ? 'on' : ''}"><i>${c && !inSlots ? icon(c) : '☰'}</i><span>${c && !inSlots ? esc(short(c, nm.get(c))) : '전체'}</span></button>`;
    b.style.setProperty('--mn', ids.length + 1);
  }

  /* ── 위쪽 모드 3버튼 ── */
  function modes() {
    let m = $('mnavModes');
    if (!m) {
      m = document.createElement('div'); m.id = 'mnavModes'; m.className = 'mnav-modes'; m.setAttribute('role', 'tablist');
      m.innerHTML = MODES.map(([k, t]) => `<button type="button" role="tab" data-m="${k}">${t}</button>`).join('');
      m.addEventListener('click', (e) => {
        const t = e.target.closest('button[data-m]'); if (!t) return;
        const k = t.dataset.m;
        if (!st.bar) { st.mode = k; drawBar(); setBar(true); }                // 숨겨진 상태: 누른 모드로 하단 바를 보임
        else if (st.mode === k) setBar(false);                                // 켜진 모드를 다시 누름: 하단 바 숨김
        else { st.mode = k; save(); drawModes(); drawBar(); }                 // 다른 모드: 칸만 바꿈
      });
      const top = document.querySelector('header.top'); if (top && nav()) nav().after(m); else if (top) top.appendChild(m);
    }
    return m;
  }
  function drawModes() { modes().querySelectorAll('button[data-m]').forEach(b => { const on = !!st.bar && b.dataset.m === st.mode; b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); }); }

  /* ── ☰ 전체 메뉴 시트 ── */
  function sheet() {
    let s = $('mnavSheet');
    if (!s) {
      s = document.createElement('div'); s.id = 'mnavSheet'; s.className = 'mnav-sheet'; s.hidden = true;
      s.innerHTML = '<div class="mnav-back" data-close></div><div class="mnav-panel"><div class="mnav-head"><b id="mnavTitle">전체 메뉴</b><span class="grow"></span><button type="button" data-close aria-label="닫기">✕</button></div><div class="mnav-body" id="mnavBody"></div></div>';
      s.addEventListener('click', (e) => {
        const t = e.target.closest('[data-close],[data-go],[data-edit],[data-back],[data-reset],[data-off]'); if (!t) return;
        if (t.hasAttribute('data-close')) return closeSheet();
        if (t.dataset.go) return go(t.dataset.go);
        if (t.hasAttribute('data-edit')) { view = 'edit'; return drawSheet(); }
        if (t.hasAttribute('data-back')) { view = 'menu'; return drawSheet(); }
        if (t.hasAttribute('data-reset')) { MODES.forEach(([m]) => { st.slots[m] = DEF_SLOTS[m].slice(); }); save(); drawBar(); return drawSheet(); }
        if (t.hasAttribute('data-off')) { setOn(false); return closeSheet(); }
      });
      s.addEventListener('input', (e) => { if (e.target.id === 'mnavQ') { q = e.target.value; drawList(); } });
      s.addEventListener('change', (e) => {
        const t = e.target;
        if (t.id === 'mnavAuto') { st.auto = t.checked ? 1 : 0; save(); return; }
        if (!t.dataset.slot) return;
        const [m, i] = t.dataset.slot.split(':'); st.slots[m][+i] = t.value; save(); drawBar();
      });
      document.body.appendChild(s);
    }
    return s;
  }
  const norm = (x) => String(x || '').toLowerCase().replace(/\s+/g, '');
  function drawList() {
    const box = $('mnavList'); if (!box) return;
    const nm = tabs(), c = cur(), used = new Set(), nq = norm(q);
    const secs = GROUPS.map(([g, ids]) => [g, ids.filter(id => nm.has(id))]);
    secs.forEach(([, ids]) => ids.forEach(id => used.add(id)));
    const rest = [...nm.keys()].filter(id => !used.has(id));
    if (rest.length) secs.push(['기타', rest]);
    const tc = $('trackCount'), cnt = tc ? (tc.textContent || '').trim() : '';
    const html = secs.map(([g, ids]) => {
      const list = ids.filter(id => !nq || norm(nm.get(id)).includes(nq) || norm(short(id, nm.get(id))).includes(nq));
      if (!list.length) return '';
      return `<div class="mnav-grp"><div class="mnav-gh">${esc(g)}</div><div class="mnav-grid">${list.map(id => `<button type="button" data-go="${esc(id)}" class="${id === c ? 'on' : ''}"><i>${icon(id)}</i><span>${esc(nm.get(id))}</span>${id === 'tracking' && cnt && cnt !== '0' ? `<em>${esc(cnt)}</em>` : ''}</button>`).join('')}</div></div>`;
    }).join('');
    box.innerHTML = html || '<p class="hint" style="margin:12px 4px">찾는 메뉴가 없습니다.</p>';
  }
  function drawSheet() {
    const body = $('mnavBody'); if (!body) return;
    $('mnavTitle').textContent = view === 'edit' ? '하단 칸 바꾸기' : '전체 메뉴';
    if (view === 'edit') {
      const nm = tabs(), opts = (v) => [...nm.entries()].map(([id, n]) => `<option value="${esc(id)}" ${id === v ? 'selected' : ''}>${esc(n)}</option>`).join('');
      body.innerHTML = '<p class="hint" style="margin:2px 2px 10px">모드마다 화면 아래에 보일 4칸을 고릅니다. 나머지 탭은 ☰ 전체 메뉴에서 열 수 있어요.</p>' +
        MODES.map(([m, t]) => `<div class="mnav-ed"><b>${t} 모드</b>${[0, 1, 2, 3].map(i => `<label><span>${i + 1}번 칸</span><select data-slot="${m}:${i}">${opts(st.slots[m][i])}</select></label>`).join('')}</div>`).join('') +
        '<div class="mnav-acts"><button type="button" data-reset>기본값으로 되돌리기</button><button type="button" data-back class="primary">← 전체 메뉴</button></div>';
      return;
    }
    body.innerHTML = `<input type="search" id="mnavQ" class="mnav-q" placeholder="메뉴 검색 (예: 임장, 비교, 공급)" autocomplete="off" value="${esc(q)}"><div id="mnavList"></div>` +
      `<label class="inline mnav-auto"><input type="checkbox" id="mnavAuto"${st.auto ? ' checked' : ''}> 메뉴를 고르면 하단 바를 자동으로 접기</label>` +
      '<div class="mnav-acts"><button type="button" data-edit>⚙ 하단 칸 바꾸기</button><button type="button" data-off>예전 위쪽 탭으로 되돌리기</button></div>';
    drawList();
  }
  function openSheet() { view = 'menu'; q = ''; const s = sheet(); drawSheet(); s.hidden = false; document.body.classList.add('mnav-lock'); }
  function closeSheet() { const s = $('mnavSheet'); if (s) s.hidden = true; document.body.classList.remove('mnav-lock'); }

  /* ── 켜기/끄기 · 적용 ── */
  function chip() {                                          // 꺼져 있을 때 다시 켜는 작은 단추 (폰에서만 보임)
    let c = $('mnavOnChip');
    if (!c) {
      c = document.createElement('button'); c.id = 'mnavOnChip'; c.type = 'button'; c.className = 'mnav-onchip'; c.textContent = '📱 하단 메뉴 켜기';
      c.addEventListener('click', () => setOn(true));
      const top = document.querySelector('header.top'); if (top) top.appendChild(c);
    }
    return c;
  }
  function setOn(v) { st.on = v ? 1 : 0; save(); apply(); const g = $('mnavGuideOn'); if (g) g.checked = !!st.on; }
  function apply() {
    const on = active();
    document.body.classList.toggle('mnav-on', on);
    document.body.classList.toggle('mnav-open', barOn());
    chip().hidden = !(MQ.matches && !st.on);
    if (on) { drawModes(); drawBar(); } else closeSheet();
    refit();
  }

  /* ── [가이드·설정] 아래 스위치 ── */
  function guidePanel() {
    const tab = $('tab-guide'); if (!tab || $('mnavGuide')) return;
    const s = document.createElement('section'); s.className = 'panel'; s.id = 'mnavGuide';
    s.innerHTML = '<div class="bar"><strong>📱 휴대폰 하단 메뉴</strong></div>' +
      '<label class="inline"><input type="checkbox" id="mnavGuideOn"> 휴대폰에서 하단 탭바 + 모드(기본·분석·임장) 사용</label>' +
      '<p class="hint" style="margin:6px 0 0">끄면 휴대폰에서도 예전처럼 위쪽에 탭 줄이 나옵니다. PC·태블릿은 상관없습니다. 이 설정은 이 기기에만 저장됩니다. 하단 칸은 ☰ 전체 메뉴 → ⚙ 하단 칸 바꾸기에서 바꿉니다.</p>';
    tab.appendChild(s);
    const cb = $('mnavGuideOn'); cb.checked = !!st.on;
    cb.onchange = () => setOn(cb.checked);
  }

  function init() {
    if (inited) return; inited = true;
    load();
    const h1 = document.querySelector('header.top h1');
    if (h1) h1.addEventListener('click', () => { if (document.body.classList.contains('mnav-on')) go('start'); });
    const n = nav();
    if (n) new MutationObserver(() => { if (document.body.classList.contains('mnav-on')) drawBar(); }).observe(n, { subtree: true, attributes: true, attributeFilter: ['class'] });      // 탭이 바뀌면 강조 갱신
    const tc = $('trackCount');
    if (tc) new MutationObserver(() => { if (document.body.classList.contains('mnav-on')) drawBar(); }).observe(tc, { childList: true, characterData: true, subtree: true });
    /* 키보드가 올라오면 하단 바를 숨김 */
    let kbT = null;
    document.addEventListener('focusin', (e) => { if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && !e.target.closest('#mnavSheet')) { clearTimeout(kbT); document.body.classList.add('mnav-kb'); } });
    document.addEventListener('focusout', () => { clearTimeout(kbT); kbT = setTimeout(() => document.body.classList.remove('mnav-kb'), 150); });
    if (MQ.addEventListener) MQ.addEventListener('change', apply); else if (MQ.addListener) MQ.addListener(apply);
    guidePanel();
    apply();
  }

  init();
  return { init, open: openSheet, apply, setBar };
})();
