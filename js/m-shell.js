/* ─────────────────────────────────────────────────────────
   m-shell.js — 휴대폰 새 화면(m.html)의 틀 (2026.12 · M0 바탕)
   · 하단 메뉴 5칸(홈 · 가운데 3칸 직접 고르기 · 더보기 — 기본: 한판·지도·검색)과 화면 바꾸기(주소 #/home …)
   · 아래에서 올라오는 창(M.sheet) · 단지 검색(M.openSearch) · 단지 상세 창(M.openComplex)
   · 동기화 상태 표시와 Google 로그인 창, 색(그린·블루) 설정, PC 화면으로 가기
   · 기록·동기화·안전 보관은 PC 와 같은 파일(js/m-core.js 로 묶음: tracking·autosync·safety …)을 그대로 씁니다.
     → 휴대폰에서 고친 값은 PC 와 같은 방식으로 저장·동기화되고, 지우기 전 자동 보관도 그대로 동작합니다.
   · 각 화면은 다음 단계에서 M.register('onepan', { mount(el) { … } }) 로 채웁니다. (M1 홈 · M2 한판 · M3 지도 · M4 기록 · M5 더보기)
   ───────────────────────────────────────────────────────── */
const M = (() => {
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (t) => U.esc(t == null ? '' : t);
  const svg = (d, w = 22) => `<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const I = {
    home: svg('<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>'),
    grid: svg('<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>'),
    pin: svg('<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>'),
    pen: svg('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>'),
    menu: svg('<path d="M4 6h16M4 12h16M4 18h16"/>'),
    search: svg('<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>', 18),
    close: svg('<path d="M6 6l12 12M18 6L6 18"/>', 20),
    back: svg('<path d="M15 5l-7 7 7 7"/>', 22),
    shield: svg('<path d="M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7z"/><path d="M8.5 12l2.5 2.5L15.5 10"/>', 18),
    cloud: svg('<path d="M7 18a4.5 4.5 0 0 1-.6-9A6 6 0 0 1 18 8.5a4 4 0 0 1-.5 9.5z"/>', 18),
    gear: svg('<circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14 3h-4l-.5 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6A7 7 0 0 0 5 12c0 .4 0 .8.1 1.2l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2L10 21h4l.5-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z"/>', 18),
    pc: svg('<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>', 18),
    chart: svg('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>', 18),
    doc: svg('<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>', 18),
    bell: svg('<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4"/>', 18),
    ext: svg('<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>', 16),
  };
  const SCREENS = [
    { id: 'home', name: '홈', ic: 'home' },
    { id: 'onepan', name: '한판', ic: 'grid', step: 'M2', pc: 'onepan' },
    { id: 'map', name: '지도', ic: 'pin', full: true, step: 'M3', pc: 'start' },
    { id: 'record', name: '기록', ic: 'pen', step: 'M4', pc: 'tracking' },
    { id: 'more', name: '더보기', ic: 'menu' },
  ];
  const screens = {};
  let cur = null;

  /* ── 작은 도움 함수 ── */
  const ui = () => Store.get('apt.m.ui', {}) || {};
  const setUi = (patch) => Store.set('apt.m.ui', Object.assign({}, ui(), patch));
  const eokN = (v) => (v == null ? '' : String(+(v / 10000).toFixed(2)));                 // 만원 → "9.1"
  const eok = (v) => (v == null ? '-' : eokN(v) + '억');
  const toMan = (t) => { const n = parseFloat(String(t ?? '').replace(/[,억\s]/g, '')); return isNaN(n) || n <= 0 ? null : Math.round(n * 10000); };
  const thisYm = () => { const t = new Date(); return t.getFullYear() * 100 + t.getMonth() + 1; };
  const pct = (v) => (v == null ? '' : `${v > 0 ? '+' : ''}${v.toFixed(1)}%`);
  const cls = (v) => (v == null || Math.abs(v) < 0.05 ? '' : v > 0 ? 'm-up' : 'm-down');
  const toast = (t) => U.toast(t);
  const typing = () => { const a = document.activeElement; return !!a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName); };

  /* ── 색 (그린 · 블루) · 밝기 (어둡게 · 밝게 · 기기 설정 따라) ── */
  const THEME = { green: '#0A0F0C', blue: '#0B0F17' }, LIGHT = { green: '#F3F6F4', blue: '#F3F5F9' };
  const darkMq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  const isLight = () => { const t = ui().theme || 'dark'; return t === 'light' || (t === 'auto' && darkMq && !darkMq.matches); };
  function applyAccent(a) {
    a = THEME[a] ? a : (ui().accent && THEME[ui().accent] ? ui().accent : 'green');
    const light = isLight();
    document.documentElement.setAttribute('data-accent', a);
    document.documentElement.setAttribute('data-theme', light ? 'light' : 'dark');
    const meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.setAttribute('content', (light ? LIGHT : THEME)[a]);
  }
  if (darkMq && darkMq.addEventListener) darkMq.addEventListener('change', () => { if ((ui().theme || 'dark') === 'auto') applyAccent(); });

  /* ── 하단 메뉴 · 화면 바꾸기 ── */
  /** 하단 메뉴 5칸 = [홈] + 가운데 3칸(직접 고르기) + [더보기]. 홈·더보기는 고정 (2026.12.13)
      가운데 칸에 넣을 수 있는 것 (POOL): 화면(한판·지도·기록) 또는 창으로 열리는 것(검색·랜드마크·공급·전수조사·알림)
      고른 값은 apt.m.ui 의 nav.slots (이 기기에만). 하단에 없는 것은 더보기 › 찾아보기에 자동으로 나옴 */
  const MID = ['onepan', 'map', 'record'];        // 화면으로 된 것 (예전 이름 · 호환용)
  const NI = {
    search: svg('<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>'),
    flag: svg('<path d="M5 21V4"/><path d="M5 4h11l-2 4 2 4H5"/>'),
    chart: svg('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'),
    doc: svg('<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>'),
    bell: svg('<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4"/>'),
  };
  Object.assign(I, { nSearch: NI.search, nFlag: NI.flag, nChart: NI.chart, nDoc: NI.doc, nBell: NI.bell });
  const POOL = [
    { id: 'onepan', name: '한판', full: '한판정리', ic: 'grid', sub: '급지 × 억대 판' },
    { id: 'map', name: '지도', full: '지도', ic: 'pin', sub: '단지 지도 · 임장 모드' },
    { id: 'record', name: '기록', full: '기록', ic: 'pen', sub: '호가 적기 · 트래킹 · 1등뽑기' },
    { id: 'search', name: '검색', full: '단지 검색 · 실거래', ic: 'nSearch', act: true, sub: '' },
    { id: 'land', name: '랜드마크', full: '랜드마크', ic: 'nFlag', act: true, sub: '랜드마크 호가 적기' },
    { id: 'supply', name: '공급', full: '공급', ic: 'nChart', act: true, sub: '연도별 입주 물량 · 입주 예정' },
    { id: 'survey', name: '전수조사', full: '전수조사 기록', ic: 'nDoc', act: true, sub: '지역 × 달별 호가' },
    { id: 'alerts', name: '알림', full: '알림', ic: 'nBell', act: true, owner: true, sub: '텔레그램 실거래 알림' },
  ];
  const DEF_SLOTS = ['onepan', 'map', 'search'];
  /** 창으로 열리는 메뉴 (공급·전수조사·알림은 m-more.js 가 채움) */
  const acts = {
    search: () => openSearch(),
    land: () => { Store.set('apt.m.rec', Object.assign({}, Store.get('apt.m.rec', null) || {}, { tab: 'land' })); go('record'); },
  };
  const poolOk = (p) => !p.owner || typeof Access === 'undefined' || Access.isOwner();
  const pool = () => POOL.filter(poolOk);
  const poolItem = (id) => POOL.find(p => p.id === id);
  /** 가운데 3칸 (잘못된 값·겹친 값은 걸러 내고 모자라면 기본값으로 채움) */
  function navSlots() {
    const ok = pool().map(p => p.id), n = ui().nav || {};
    const s = Array.isArray(n.slots) ? n.slots.filter((k, i, a) => ok.includes(k) && a.indexOf(k) === i) : [];
    for (const k of DEF_SLOTS.concat(ok)) { if (s.length >= 3) break; if (!s.includes(k)) s.push(k); }
    return s.slice(0, 3);
  }
  function setNavSlots(s) { setUi({ nav: { slots: s.slice(0, 3) } }); buildNav(); }
  const navList = () => [SCREENS[0], ...navSlots().map(poolItem), SCREENS[SCREENS.length - 1]];
  function runAct(id) { const f = acts[id]; if (f) { try { f(); } catch (e) { console.error(e); toast('열지 못했어요: ' + (e.message || e)); } } else toast('이 메뉴는 아직 준비 중이에요.'); }
  /** 하단 메뉴·더보기 어디서 눌러도 같은 동작: 화면이면 바꾸고, 창이면 엶 */
  function openItem(id) { const p = poolItem(id); if (p && p.act) runAct(id); else go(id); }
  function buildNav() {
    const nav = $('#mNav');
    nav.innerHTML = navList().map(s => `<button type="button" ${s.act ? 'data-act' : 'data-go'}="${s.id}" aria-label="${esc(s.full || s.name)}">${I[s.ic]}<span style="white-space:nowrap">${s.name}</span></button>`).join('');
    nav.onclick = (e) => { const g = e.target.closest('[data-go]'); if (g) return go(g.dataset.go); const a = e.target.closest('[data-act]'); if (a) runAct(a.dataset.act); };
    markNav();
  }
  /** 지금 화면 칸에 불 켜기. 하단에 없는 화면(예: 기록을 뺐을 때)은 [더보기]에 불이 들어옴 */
  function markNav() {
    const nav = $('#mNav'); if (!nav) return;
    nav.querySelectorAll('button').forEach(b => b.classList.toggle('on', !!cur && b.dataset.go === cur));
    if (cur && cur !== 'more' && !nav.querySelector('.on')) { const mb = nav.querySelector('[data-go="more"]'); if (mb) mb.classList.add('on'); }
  }
  /** 화면 바꾸기 — 2026.12 뒤로 가기 정리: 화면을 바꿔도 방문 기록을 쌓지 않음 (주소만 바꿈)
      → 휴대폰 [뒤로]는 ① 열린 창 닫기 ② 홈으로 ③ "한 번 더 누르면 나가요" 순서로만 동작 */
  function go(id) { try { history.replaceState(history.state, '', '#/' + id); } catch (e) { location.hash = '#/' + id; return; } show(id); }
  function show(id, keepScroll) {
    const s = SCREENS.find(x => x.id === id) || SCREENS[0];
    const v = $('#mView'), top = keepScroll ? v.scrollTop : 0;
    if (cur && screens[cur] && screens[cur].leave) { try { screens[cur].leave(); } catch (e) { console.error(e); } }
    cur = s.id;
    document.body.classList.toggle('m-full', !!(s.full && screens[s.id]));
    v.innerHTML = '';
    const host = document.createElement('div'); v.appendChild(host);        // 화면마다 새 칸 (전 화면의 누르기 처리가 남지 않게)
    try { (screens[s.id] || soon(s)).mount(host); } catch (e) { console.error(e); v.innerHTML = `<div class="m-card m-soon"><b>화면을 그리지 못했어요</b><span class="m-sub">${esc(e.message || e)}</span></div>`; }
    v.scrollTop = top;
    markNav();
  }
  const route = () => { const m = location.hash.match(/^#\/(\w+)/), id = m ? m[1] : 'home'; if (cur && id === cur) return; show(id); };   // 같은 화면이면 다시 그리지 않음 (뒤로 가기로 창을 닫을 때)
  /** 다른 곳에서 기록이 바뀌었을 때 지금 화면을 다시 그림 (입력 중이거나 창이 열려 있으면 미룸) */
  function refresh() { if (!cur || typing() || stack.length) return; const s = screens[cur]; if (s && s.refresh) { try { s.refresh(); } catch (e) { console.error(e); } return; } show(cur, true); }      // 지도처럼 다시 만들기 무거운 화면은 제 refresh 로 내용만 바꿈
  function toPc(tab, stay) {
    try { if (tab) sessionStorage.setItem('apt.openTab', tab); } catch (e) { /* 무시 */ }
    location.href = 'index.html?pc=' + (stay ? '1' : 't');
  }
  /** 아직 만들지 않은 화면 (다음 단계에서 채움) */
  const soon = (s) => ({
    mount(el) {
      el.innerHTML = `<div class="m-top"><h1>${s.name}</h1></div>
        <div class="m-card m-soon"><b>${s.name} 화면은 다음 단계(${s.step})에서 만들어요</b>
          <p class="m-note">그동안은 PC 화면에서 쓸 수 있어요. 기록은 똑같이 저장되고 동기화돼요.</p>
          <button class="m-btn" data-pc>${I.pc} PC 화면에서 열기</button></div>`;
      el.querySelector('[data-pc]').onclick = () => toPc(s.pc);
    },
  });
  const register = (id, obj) => { screens[id] = obj; if (cur === id) show(id); };

  /* ── 아래에서 올라오는 창 (여러 겹 · 휴대폰 뒤로 가기로 닫힘) ── */
  const stack = [];
  function sheet(html, opt = {}) {
    const el = document.createElement('div');
    el.className = 'm-sheet' + (opt.full ? ' full' : '');
    el.innerHTML = `<div class="m-sheet-box" role="dialog" aria-modal="true">${opt.full ? '' : '<div class="m-sheet-grip"></div>'}<div class="m-sheet-body"></div></div>`;
    const body = el.querySelector('.m-sheet-body'); body.innerHTML = html;
    el.addEventListener('click', (e) => { if (e.target === el || e.target.closest('[data-x]')) close(); });
    if (opt.replace && stack.length) { const old = stack.pop(); old.el.remove(); }        // 같은 자리 바꾸기 (뒤로 가기 한 번으로 닫힘)
    else { if (!stack.length && unarmed()) arm(); history.pushState({ mSheet: stack.length + 1 }, ''); }
    document.body.appendChild(el);
    const rec = { el, body, onClose: opt.onClose };
    stack.push(rec);
    return body;
  }
  function close() { if (stack.length) history.back(); }
  /* ── 휴대폰 [뒤로] (2026.12 · 한판 앱 방식) ──
     방문 기록: [바탕(mBase)] [지킴이(mTop)] [창1(mSheet:1)] [창2] …
     · 창이 열려 있으면 → 창 닫기
     · 지킴이에서 [뒤로] → 바탕에 닿음 → 홈이 아니면 홈으로 / 홈이면 "한 번 더 누르면 나가요" (2초 안에 또 누르면 나감) */
  let exitArmed = false;
  const unarmed = () => !!(history.state && history.state.mBase);
  function arm() { try { history.pushState({ mTop: 1 }, '', '#/' + (cur || 'home')); } catch (e) { /* 무시 */ } }
  function fixHash() { if (cur && location.hash !== '#/' + cur) { try { history.replaceState(history.state, '', '#/' + cur); } catch (e) { /* 무시 */ } } }
  function onPop(e) {
    const st = (e && e.state) || {}, depth = st.mSheet || 0;
    if (stack.length > depth) {                                 // 열린 창 닫기
      while (stack.length > depth) {
        const rec = stack.pop(); rec.el.remove();
        if (rec.onClose) { try { rec.onClose(); } catch (err) { console.error(err); } }
      }
      fixHash(); return;
    }
    if (st.mSheet || st.mTop || st.mlcap) return;              // 창 사이 이동 · 지도 라벨 옮기기 등은 그대로
    if (typeof NvChip !== 'undefined' && NvChip.isOn()) { NvChip.off(); arm(); return; }
    if (cur && cur !== 'home') { arm(); show('home'); fixHash(); return; }
    if (!exitArmed) {                                           // 지금은 바탕에 있음 → 2초 안에 또 누르면 휴대폰이 앱을 닫음
      exitArmed = true; toast('뒤로 한 번 더 누르면 나가요');
      setTimeout(() => { exitArmed = false; if (unarmed()) arm(); }, 2000);
    }
  }

  /* ── 단지 검색 ── */
  const RKEY = 'apt.m.recent';
  const KIND = { A04: '재건축', B01: '분양권' };
  function fromTracking(it) {
    return { code: it.code, key: it.key, name: it.name, sido: it.sido, sgg: it.sgg, dong: it.dong, jibun: it.jibun, g: it.g, nv: it.nv, yr: it.buildYear, hh: it.households };
  }
  function openSearch() {
    const body = sheet(`<div class="sr-bar"><button class="m-icon" data-x aria-label="닫기">${I.back}</button>
        <input class="m-input" id="mSrQ" type="search" placeholder="단지·지역 이름 (예: 평촌 향촌롯데)" autocomplete="off" enterkeyhint="search"></div>
      <div id="mSrList" style="padding:0 4px"></div>`, { full: true });
    const q = $('#mSrQ', body), list = $('#mSrList', body);
    let hits = [], timer = null;
    const row = (x, i) => `<button class="sr-item" data-i="${i}"><b>${esc(x.nvName || x.name)}</b>${KIND[x.kind] ? `<span class="sr-tag">${KIND[x.kind]}</span>` : ''}
      <div class="m-sub">${esc([x.sido, x.sgg, x.dong].filter(Boolean).join(' '))}${x.hh ? ` · ${(+x.hh).toLocaleString()}세대` : ''}${x.yr ? ` · ${x.yr}년` : ''}</div></button>`;
    function idle() {
      const seen = new Set(), mine = [];
      for (const it of Tracking.all()) { const k = it.code + '|' + it.key; if (!seen.has(k)) { seen.add(k); mine.push(fromTracking(it)); } }
      const rec = Store.get(RKEY, []) || [];
      hits = [...rec, ...mine.slice(0, 30)];
      list.innerHTML = (rec.length ? `<p class="mo-gt">최근 본 단지</p>${rec.map(row).join('')}` : '') +
        (mine.length ? `<p class="mo-gt">내 트래킹 단지</p>${mine.slice(0, 30).map((x, i) => row(x, i + rec.length)).join('')}` : '') +
        (!rec.length && !mine.length ? '<p class="m-empty">단지 이름을 두 글자 이상 적어 보세요.</p>' : '');
    }
    async function run() {
      const t = q.value.trim();
      if (t.length < 2) return idle();
      list.innerHTML = '<p class="m-empty">단지 목록을 불러오는 중…</p>';
      try { await Finder.load(); } catch (e) { list.innerHTML = '<p class="m-empty">단지 목록을 불러오지 못했어요. 인터넷 연결을 확인해 주세요.</p>'; return; }
      if (q.value.trim() !== t) return;
      hits = Finder.find(t, 40);
      list.innerHTML = hits.length ? hits.map(row).join('') : '<p class="m-empty">찾는 단지가 없어요. 이름의 일부만 넣어 보세요. (예: 래미안)</p>';
    }
    q.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 180); });
    list.addEventListener('click', (e) => {
      const b = e.target.closest('[data-i]'); if (!b) return;
      const x = hits[+b.dataset.i]; if (!x) return;
      const keep = { code: x.code, key: x.key, name: x.name, nvName: x.nvName, sido: x.sido, sgg: x.sgg, dong: x.dong, jibun: x.jibun, yr: x.yr, hh: x.hh, nv: x.nv, kind: x.kind };
      Store.set(RKEY, [keep, ...(Store.get(RKEY, []) || []).filter(r => !(r.code === x.code && r.key === x.key))].slice(0, 8));
      openComplex(keep, { replace: true });
    });
    idle();
    setTimeout(() => q.focus(), 60);
    Finder.load().catch(() => {});
  }

  /* ── 단지 상세 창 ── */
  function chartSvg(sale, rent, yrs, st) {
    const now = thisYm(), from = Math.floor(now / 100 - yrs) * 100 + (now % 100);
    const avg = (arr) => { const m = new Map(); for (const t of arr) { const ym = Math.floor(t.d / 100); if (ym < from) continue; const o = m.get(ym) || { s: 0, n: 0 }; o.s += t.price; o.n++; m.set(ym, o); } return m; };
    const S = avg(sale.filter(t => !t.direct)), R = avg(rent);
    const yms = []; for (let ym = from; ym <= now; ym = Data.ymAdd(ym, 1)) yms.push(ym);
    const vals = [...S.values(), ...R.values()].map(o => o.s / o.n);
    if (!vals.length) return `<p class="m-empty" style="padding:30px 0">최근 ${yrs}년 동안 거래가 없어요.</p>`;
    let lo = Math.min(...vals), hi = Math.max(...vals); const pad = (hi - lo) * 0.08 || hi * 0.05 || 1; lo -= pad; hi += pad;
    const W = 340, H = 128, x = (ym) => (yms.indexOf(ym) / Math.max(1, yms.length - 1)) * W, y = (v) => 8 + (1 - (v - lo) / (hi - lo)) * (H - 8);
    const line = (m, color) => { const pts = yms.filter(ym => m.has(ym)).map(ym => `${x(ym).toFixed(1)},${y(m.get(ym).s / m.get(ym).n).toFixed(1)}`); return pts.length > 1 ? `<polyline points="${pts.join(' ')}" fill="none" stroke="${color}" stroke-width="2.4" stroke-linejoin="round"/>` : pts.length ? `<circle cx="${pts[0].split(',')[0]}" cy="${pts[0].split(',')[1]}" r="3" fill="${color}"/>` : ''; };
    const dot = (p, color) => (p && p.ym >= from && yms.includes(p.ym) ? `<circle cx="${x(p.ym).toFixed(1)}" cy="${y(p.price).toFixed(1)}" r="4.5" fill="${color}" stroke="#000" stroke-width="1"/>` : '');
    const grid = [0.25, 0.5, 0.75].map(f => `<path d="M0 ${(8 + f * (H - 8)).toFixed(1)}H${W}" stroke="var(--line)" stroke-width="1"/>`).join('');
    const lab = (t, xx, yy, anchor = 'start') => `<text x="${xx}" y="${yy}" font-size="10" fill="var(--sub)" text-anchor="${anchor}">${t}</text>`;
    return `<svg viewBox="0 0 ${W} 150" preserveAspectRatio="none" role="img" aria-label="최근 ${yrs}년 매매·전세 월평균 그래프">${grid}
      ${line(R, 'var(--down)')}${line(S, 'var(--gold)')}${dot(st.peak, 'var(--up)')}${dot(st.trough, 'var(--down)')}
      ${lab(eok(hi - pad), 2, 18)}${lab(eok(lo + pad), 2, H - 2)}${lab(String(Math.floor(from / 100)), 2, 146)}${lab(String(Math.floor(now / 100)), W - 2, 146, 'end')}</svg>`;
  }
  async function openComplex(x, opt = {}) {
    const st = { g: x.g || null, yrs: Store.get('apt.m.cxYrs', 3) || 3, areas: null, tok: 0 };
    const body = sheet('<p class="m-empty">단지 정보를 불러오는 중…</p>', opt);
    const name = x.nvName || x.name;
    let info = x;
    try { await Finder.load(); const nv = Finder.naver(x.code, x.key); if (nv) info = Object.assign({}, x, { nv: x.nv || nv.n, hh: x.hh || nv.hh, yr: x.yr || +String(nv.ua || '').slice(0, 4) || null }); } catch (e) { /* 네이버 목록 없이도 계속 */ }
    try { st.areas = await Finder.areas(x.code, x.key); } catch (e) { body.innerHTML = `<p class="m-empty">거래 자료를 불러오지 못했어요.<br>${esc(e.message || e)}</p>`; return; }
    if (!st.g || !st.areas.list.some(a => a.g === st.g)) st.g = st.areas.best;
    const ym = thisYm();
    async function draw() {
      const tok = ++st.tok, g = st.g, y = new Date().getFullYear();
      const tr = g ? await Data.complexTrades(x.code, x.key, g, y - 10, y) : { sale: [], rent: [] };
      if (tok !== st.tok || !body.isConnected) return;
      const s = Data.stats(tr.sale, tr.rent, true);
      st.pt = NvUrl.types(Finder.naver(x.code, x.key), g);         // 네이버 평형 번호 (이 평형이 골라진 채로 열림)
      if (!st.pt && info.nv) NvUrl.pt(info.nv, x.code, g).then(pt => { if (!pt || tok !== st.tok) return; st.pt = pt; body.querySelectorAll('a[data-nvt]').forEach(a => { a.href = NvUrl.url(info.nv, { t: a.dataset.nvt, pt }); }); });
      const id = `${x.code}|${x.key}#${g}`, it = Tracking.all().find(i => i.id === id);
      const q = it && it.quotes ? (it.quotes[ym] || {}) : {};
      const prevYm = it ? Object.keys(it.quotes || {}).map(Number).filter(m => m < ym).sort((a, b) => b - a)[0] : null;
      const pq = prevYm ? it.quotes[prevYm] || {} : {};
      const areaChips = st.areas.list.map(a => `<button class="m-chip${a.g === g ? ' on' : ''}" data-g="${a.g}">${a.g}㎡<small style="opacity:.7">${CONFIG.toPyeong(a.g)}평</small></button>`).join('');
      const yrChips = [1, 3, 5, 10].map(n => `<button class="m-chip${n === st.yrs ? ' on' : ''}" data-y="${n}">${n}년</button>`).join('');
      const when = (t) => (t ? `<span class="m-sub">${U.date(t.d)}${t.floor ? ` · ${t.floor}층` : ''}</span>` : '');
      const yr = info.yr || (it && it.buildYear), hh = info.hh || (it && it.households);
      body.innerHTML = `<div class="m-stack">
        <div class="cx-head"><div class="m-grow"><div class="cx-name">${esc(name)}</div>
          <div class="m-sub">${esc([x.sido, x.sgg, x.dong].filter(Boolean).join(' '))}${yr ? ` · ${esc(yr)}년` : ''}${hh ? ` · ${(+hh || hh).toLocaleString()}세대` : ''}</div></div>
          <button class="m-icon" data-x aria-label="닫기">${I.close}</button></div>
        ${areaChips ? `<div class="m-chips">${areaChips}</div>` : '<p class="m-sub">거래된 평형이 아직 없어요.</p>'}
        <div class="cx-chart">${chartSvg(tr.sale, tr.rent, st.yrs, s)}
          <div class="cx-legend"><span class="m-gold">━ 매매</span><span class="m-down">━ 전세</span><span>● 전고점 · 전저점</span><span class="m-grow"></span></div>
          <div class="m-chips" style="margin-top:6px">${yrChips}</div></div>
        <div class="cx-stats">
          <div class="cx-st"><div class="m-sub">최근 매매</div><b>${eok(s.last && s.last.price)}</b> ${when(s.last)}</div>
          <div class="cx-st"><div class="m-sub">최근 전세</div><b>${eok(s.rentLast && s.rentLast.price)}</b> ${when(s.rentLast)}</div>
          <div class="cx-st"><div class="m-sub">전고점 ${s.peak ? esc(U.ptd(s.peak)) : ''}</div><b>${eok(s.peak && s.peak.price)}</b> ${s.drop != null ? `<span class="m-sub">지금</span> <span class="${cls(s.drop)}" style="font-size:12px">${pct(s.drop)}</span>` : ''}</div>
          <div class="cx-st"><div class="m-sub">전저점 ${s.trough ? esc(U.ptd(s.trough)) : ''}</div><b>${eok(s.trough && s.trough.price)}</b> ${s.rise != null ? `<span class="m-sub">지금</span> <span class="${cls(s.rise)}" style="font-size:12px">${pct(s.rise)}</span>` : ''}</div>
        </div>
        ${U.ptMark(s, true) ? `<p class="m-sub" style="margin:0">${esc(U.ptMark(s, true))}</p>` : ''}
        ${it ? `<div class="cx-q">
            <label><span class="m-label">내 매매 호가 · ${ym % 100}월 (억)</span><input class="m-input num" inputmode="decimal" data-q="s" value="${eokN(q.s)}" placeholder="${eokN(pq.s)}"></label>
            <label><span class="m-label">내 전세 호가 · ${ym % 100}월 (억)</span><input class="m-input num" inputmode="decimal" data-q="r" value="${eokN(q.r)}" placeholder="${eokN(pq.r)}"></label></div>
            <p class="m-sub" style="margin:0">적으면 바로 저장돼요${prevYm ? ` · 흐린 숫자는 ${prevYm % 100}월 값` : ''}.</p>`
          : `<p class="m-sub" style="margin:0">시세트래킹에 담으면 이 평형의 호가를 여기서 바로 적을 수 있어요.</p>`}
        <div class="cx-acts">
          ${it ? `<span class="m-btn" style="cursor:default;color:var(--ok)">✓ 트래킹에 있어요</span>` : `<button class="m-btn pri" data-add>트래킹 담기</button>`}
          ${info.nv ? `<a class="m-btn" data-nvt="s" href="${esc(NvUrl.url(info.nv, { t: 's', pt: st.pt }))}" target="_blank" rel="noopener">네이버 매매 ${I.ext}</a><a class="m-btn" data-nvt="r" href="${esc(NvUrl.url(info.nv, { t: 'r', pt: st.pt }))}" target="_blank" rel="noopener">전세 ${I.ext}</a>`
            : `<a class="m-btn" href="${esc(U.landLink(x.sgg, x.dong, name, info.nv))}" target="_blank" rel="noopener">네이버 부동산 ${I.ext}</a>`}
        </div></div>`;
    }
    body.addEventListener('click', async (e) => {
      const gb = e.target.closest('[data-g]'); if (gb) { st.g = +gb.dataset.g; return draw(); }
      const yb = e.target.closest('[data-y]'); if (yb) { st.yrs = +yb.dataset.y; Store.set('apt.m.cxYrs', st.yrs); return draw(); }
      if (e.target.closest('[data-add]')) {
        const g = st.g; if (!g) return toast('평형을 먼저 골라 주세요.');
        let idx = null; try { idx = await Data.index(x.code); } catch (err) { /* 연식 없이 담기 */ }
        const rec = { id: `${x.code}|${x.key}#${g}`, code: x.code, sido: x.sido, sgg: x.sgg, dong: x.dong, jibun: x.jibun, key: x.key, name: x.name, g,
          nv: info.nv, buildYear: (idx && idx.c && idx.c[x.key]) || info.yr || '', st: { last: st.areas.lastSale(g) } };
        Tracking.add([rec]);
        draw();
      }
    });
    body.addEventListener('change', (e) => {
      const inp = e.target.closest('[data-q]'); if (!inp) return;
      const id = `${x.code}|${x.key}#${st.g}`, raw = inp.value.trim(), v = raw ? toMan(raw) : null;
      if (raw && v == null) { toast('숫자로 적어 주세요. (예: 9.2)'); return; }
      if (Tracking.setQuote(id, ym, { [inp.dataset.q]: v })) toast(v == null ? '지웠어요.' : `${inp.dataset.q === 's' ? '매매' : '전세'} ${eok(v)} 저장했어요.`);
    });
    draw();
  }

  /* ── 동기화 상태 (autosync.js 가 #btnAutoSync 글자를 바꾸면 화면의 [data-syncpill] 에 옮겨 적음) ── */
  const fbOn = () => typeof FbSync !== 'undefined' && FbSync.configured();
  function syncState() {
    const b = $('#btnAutoSync'), t = (b && b.textContent || '').replace(/^[☁⏳⚠✓✔]\s*/, '').trim();
    const c = b ? b.className : '';
    const cfg = Store.get('autosync.cfg', {}) || {};
    const u = fbOn() ? FbSync.current() : null;
    const kind = c.includes('bad') ? 'bad' : c.includes('warn') ? 'warn' : (cfg.mode && cfg.on !== 0 ? 'ok' : 'warn');
    return { text: t || '동기화 확인 중', kind, user: u, mode: cfg.mode || '', on: cfg.on !== 0 };
  }
  /** 동기화 상태 알약. inner=true 면 버튼 안에 넣을 수 있게 글자 칸(span)으로 */
  const pillHtml = (inner) => { const s = syncState(); return inner ? `<span class="m-pill ${s.kind}"><i></i>${esc(s.text)}</span>` : `<button class="m-pill ${s.kind}" data-sync><i></i>${esc(s.text)}</button>`; };
  function paintPills() { document.querySelectorAll('[data-syncpill]').forEach(el => { el.innerHTML = pillHtml(el.dataset.syncpill === 'in'); }); }
  function watchSync() {
    const b = $('#btnAutoSync'); let last = '';
    new MutationObserver(() => {
      paintPills();
      const now = b.textContent;
      if (last && /⏳/.test(last) && !/⏳/.test(now)) refresh();           // 동기화가 끝나면 지금 화면을 다시 그림 (받은 기록 반영)
      last = now;
    }).observe(b, { childList: true, characterData: true, subtree: true, attributes: true });
    document.addEventListener('click', (e) => { if (e.target.closest('[data-sync]')) openSync(); });
  }
  async function gLogin() {
    if (!fbOn()) return toast('Google 동기화 설정값(js/fbconfig.js)이 비어 있어요.');
    const c = Store.get('autosync.cfg', {}) || {};
    Store.set('autosync.cfg', Object.assign({}, c, { on: 1, mode: 'google' }));     // 화면 이동 방식으로 로그인해도 돌아와서 이어지게 먼저 저장
    try {
      const u = await FbSync.signIn();
      if (u) { toast('Google 계정에 연결했어요. 기록을 맞추는 중…'); setTimeout(() => location.reload(), 700); }
    } catch (e) { toast(e.message || String(e)); }
  }
  function openSync() {
    const body = sheet('<div id="mSyncBox"></div>');
    const draw = () => {
      const s = syncState(), u = s.user;
      $('#mSyncBox', body).innerHTML = `<div class="m-stack">
        <div class="cx-head"><div><div class="cx-name">동기화 · 백업</div><div class="m-sub">PC와 휴대폰 기록을 자동으로 맞춰요</div></div><button class="m-icon" data-x aria-label="닫기">${I.close}</button></div>
        <div class="m-card"><div class="m-row"><span class="m-pill ${s.kind}" style="max-width:none"><i></i>${esc(s.text)}</span></div>
          <p class="m-sub" style="margin:8px 0 0">${s.mode === 'google' ? (u ? `Google 계정: <b>${esc(u.email || u.displayName || '')}</b>` : 'Google 로그인 상태를 확인하는 중이에요.') : s.mode === 'github' ? '예전 방식(GitHub 저장소)으로 연결돼 있어요.' : '아직 연결되지 않았어요.'}</p></div>
        ${s.mode === 'google' && u ? '' : `<button class="m-btn pri block" data-glogin>Google로 로그인</button>`}
        <button class="m-btn block" data-now>지금 맞추기</button>
        <button class="m-btn block" data-safe>${I.shield} 안전 보관 열기 (되돌리기)</button>
        <p class="m-note">· 열 때, 다른 앱을 보다 돌아올 때, 5분마다 받아 오고 / 고치면 30초 뒤 올려요.<br>· 기록이 크게 줄어드는 변경은 먼저 물어보고, 지워지기 전 값은 안전 보관에 남아요.</p></div>`;
    };
    draw();
    const timer = setInterval(() => { if (body.isConnected) draw(); else clearInterval(timer); }, 1500);
    body.addEventListener('click', (e) => {
      if (e.target.closest('[data-glogin]')) gLogin();
      if (e.target.closest('[data-now]')) { if (typeof AutoSync !== 'undefined') { AutoSync.sync(); toast('맞추는 중…'); } }
      if (e.target.closest('[data-safe]')) { if (typeof Safety !== 'undefined' && Safety.open) Safety.open(); else toast('안전 보관 파일이 아직 없어요.'); }
    });
  }

  /* ── 접속 비밀번호 (js/config.js 의 PASSWORD_HASH 를 쓸 때만) ── */
  async function sha(text) { const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('apt-dashboard:' + text)); return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join(''); }
  function gate() {
    const hash = CONFIG.PASSWORD_HASH || '';
    if (!hash || Store.get('apt.unlock', '') === hash) return Promise.resolve();
    const box = document.createElement('div'); box.id = 'mLock';
    box.innerHTML = `<form class="m-card m-stack" style="width:100%;max-width:340px"><b>비밀번호를 입력하세요</b><input class="m-input" type="password" autocomplete="current-password" aria-label="비밀번호"><button class="m-btn pri">확인</button><p class="m-sub" data-msg></p></form>`;
    document.body.appendChild(box);
    return new Promise((res) => {
      box.querySelector('form').onsubmit = async (e) => {
        e.preventDefault();
        const v = box.querySelector('input').value; if (!v) return;
        if (await sha(v) !== hash) { box.querySelector('[data-msg]').textContent = '비밀번호가 맞지 않아요.'; return; }
        Store.set('apt.unlock', hash); box.remove(); res();
      };
    });
  }

  /* ── 홈 (M0: 검색 · 내 트래킹 · 동기화 — 카드들은 M1 에서) ── */
  screens.home = {
    mount(el) {
      const d = new Date(), day = '일월화수목금토'[d.getDay()], ym = thisYm();
      const items = Tracking.all(), done = items.filter(it => it.quotes && it.quotes[ym] && (it.quotes[ym].s != null || it.quotes[ym].r != null)).length;
      const top = [...items].sort((a, b) => String(a.name).localeCompare(String(b.name), 'ko')).slice(0, 6);
      el.innerHTML = `<div class="m-top"><div class="m-brand"><img src="icons/atlas-192.png" alt="">단지 아틀라스</div><span data-syncpill>${pillHtml()}</span></div>
        <div class="m-pad"><div class="m-date">${d.getMonth() + 1}월 ${d.getDate()}일 ${day}요일</div><h1 class="m-h1">오늘의 단지</h1>
          <button class="m-search" data-search>${I.search}<span>단지·지역 검색 (예: 평촌 향촌롯데)</span></button></div>
        <div class="m-pad m-stack" style="margin-top:12px">
          <div class="m-card hero"><div class="m-card-head"><h2>내 시세트래킹</h2><span class="m-sub" style="color:var(--hero-sub)">${items.length}개 · 이번 달 ${done}개 입력</span></div>
            ${items.length ? `<div class="m-list" style="margin-top:4px">${top.map((it, i) => {
              const q = (it.quotes && it.quotes[ym]) || {};
              return `<button class="m-li" data-ti="${i}"><span class="m-grow"><span style="display:block;font-size:14px">${esc(it.name)} <span class="m-sub">${it.g}㎡</span></span><span class="m-sub">${esc(it.sgg || '')} ${esc(it.dong || '')}</span></span>
                <b style="font-size:15px">${q.s != null ? eok(q.s) : '<span class="m-sub">이번 달 미입력</span>'}</b></button>`; }).join('')}</div>`
            : '<p class="m-sub" style="margin:8px 0 0">아직 담은 단지가 없어요. 위에서 단지를 검색해 [트래킹 담기]를 눌러 보세요.</p>'}</div>
          <div class="m-card"><div class="m-card-head"><h2>${I.shield} 동기화 · 안전 보관</h2><span data-syncpill>${pillHtml()}</span></div>
            <p class="m-sub" style="margin:6px 0 10px">PC와 같은 기록을 써요. 지우기 전 값은 자동으로 보관돼요.</p>
            <button class="m-btn block" data-sync>동기화 상태 보기</button></div>
          <p class="m-note" style="text-align:center">새 실거래 · 호가 입력 진행 · 관심 단지 · 한판 요약 카드는 다음 단계(M1)에서 들어와요.</p>
        </div>`;
      el.querySelector('[data-search]').onclick = openSearch;
      el.addEventListener('click', (e) => { const b = e.target.closest('[data-ti]'); if (b) openComplex(fromTracking(top[+b.dataset.ti])); });
    },
  };

  /* ── 더보기 (M0: 검색 · 동기화 · 색 · PC 화면 — 나머지는 M5) ── */
  screens.more = {
    mount(el) {
      const a = ui().accent || 'green';
      el.innerHTML = `<div class="m-top"><h1>더보기</h1></div><div class="m-pad">
        <div class="mo-gt">찾아보기</div><div class="mo-grp">
          <button class="mo-it" data-act="search"><span class="mo-ic">${I.search}</span><span class="m-grow">단지 검색 · 실거래</span><span class="m-sub">›</span></button>
          <button class="mo-it" data-pc="supply"><span class="mo-ic">${I.chart}</span><span class="m-grow">공급 <span class="m-sub">M5에서 휴대폰용으로</span></span><span class="m-sub">PC ›</span></button>
          <button class="mo-it" data-pc="survey"><span class="mo-ic">${I.doc}</span><span class="m-grow">전수조사 <span class="m-sub">M5</span></span><span class="m-sub">PC ›</span></button>
          <button class="mo-it" data-pc="alerts"><span class="mo-ic">${I.bell}</span><span class="m-grow">알림 <span class="m-sub">M5</span></span><span class="m-sub">PC ›</span></button></div>
        <div class="mo-gt">관리</div><div class="mo-grp">
          <button class="mo-it" data-sync><span class="mo-ic">${I.cloud}</span><span class="m-grow">동기화 · 백업</span><span data-syncpill="in">${pillHtml(true)}</span></button>
          <div class="mo-it" style="cursor:default"><span class="mo-ic">${I.gear}</span><span class="m-grow">색</span>
            <div class="seg" style="width:150px"><button data-acc="green" class="${a === 'green' ? 'on' : ''}">그린</button><button data-acc="blue" class="${a === 'blue' ? 'on' : ''}">블루</button></div></div></div>
        <div class="mo-gt">PC에서만 쓰는 기능</div><div class="mo-grp" style="padding:12px 14px">
          <p class="m-note" style="margin:0">원페이지 · 비교 · 시세그룹핑 · 단지 수 · 시장신호 · 위성지도 · 내분석 · 공급지도 엑셀 올리기${(typeof Access === 'undefined' || Access.canCollect()) ? ' · 수집용 엑셀 받기' : ''}</p>
          <button class="m-btn block" style="margin-top:10px" data-topc>${I.pc} PC 화면으로 보기</button>
          <p class="m-note" style="margin:8px 0 0">PC 화면에서 휴대폰 새 화면으로 돌아오려면 주소를 <b>…/m.html</b> 로 열면 돼요.</p></div>
        <p class="m-note" style="text-align:center;margin:18px 0">휴대폰 화면 ${esc(window.MBUILD || '')}</p></div>`;
      el.addEventListener('click', (e) => {
        const t = e.target;
        if (t.closest('[data-act="search"]')) return openSearch();
        const p = t.closest('[data-pc]'); if (p) return toPc(p.dataset.pc);
        const ac = t.closest('[data-acc]'); if (ac) { setUi({ accent: ac.dataset.acc }); applyAccent(ac.dataset.acc); return show('more', true); }
        if (t.closest('[data-topc]')) { if (confirm('PC 화면으로 바꿀까요?\n다시 휴대폰 화면을 쓰려면 주소를 …/m.html 로 열면 돼요.')) toPc('', true); }
      });
    },
  };

  /* ── 시작 ── */
  async function boot() {
    applyAccent(ui().accent);
    await gate();
    try { if (typeof RegFix !== 'undefined') await RegFix.run(); } catch (e) { console.error(e); }   // 행정구역 개편 코드 반영 (PC 와 같음)
    try { if (typeof QLog !== 'undefined') QLog.check(); } catch (e) { console.error(e); }
    buildNav();
    const boot0 = $('#mBoot'); if (boot0) boot0.remove();
    $('#mView').hidden = false; $('#mNav').hidden = false;
    watchSync();
    try { if (typeof AutoSync !== 'undefined') AutoSync.init(); } catch (e) { console.error('자동 동기화 시작 실패', e); }
    window.addEventListener('hashchange', route);
    window.addEventListener('popstate', onPop);
    try { history.replaceState({ mBase: 1 }, '', location.href); } catch (e) { /* 무시 */ }
    route();
    arm();                                                       // 뒤로 가기 지킴이 (바로 나가지 않게)
    paintPills();
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
    setTimeout(() => { if (typeof Finder !== 'undefined') Finder.load().catch(() => {}); }, 4000);   // 검색이 바로 되게 미리 받아 둠
  }
  boot().catch((e) => { console.error(e); const b = $('#mBoot'); if (b) b.innerHTML = `<p style="padding:20px;color:#f88">시작하지 못했어요: ${esc(e.message || e)}<br><a href="index.html?pc=t">PC 화면으로 열기</a></p>`; });

  return { paintPills, go, show, register, ui, setUi, applyAccent, buildNav, markNav, SCREENS, MID, POOL, DEF_SLOTS, pool, poolItem, navSlots, setNavSlots, acts, runAct, openItem, refresh, sheet, close, openSearch, openComplex, openSync, toPc, eok, eokN, toMan, thisYm, pct, cls, I, esc, fromTracking, chartSvg, typing, cur: () => cur, stackOpen: () => stack.length > 0 };
})();
