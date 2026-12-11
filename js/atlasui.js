/* ─────────────────────────────────────────────────────────
   atlasui.js — 휴대폰 새 디자인 ("단지 아틀라스 UI")
   · 휴대폰(너비 760px 이하)에서만 동작합니다. PC·태블릿은 아무것도 바뀌지 않습니다.
   · 기존 화면·기능·저장값은 고치지 않고, 위에 새 모양을 얹습니다 (css/atlasui.css 와 짝).
   · 1단계: 홈 = "오늘의 브리핑"(내 트래킹 변동·전수조사·안전 보관) + 둥근 하단 메뉴(홈·지도·＋·트래킹·전수조사)
            + 슬림한 위쪽 줄(제목 · 🔍 · ☰ 전체 메뉴 · ⚙ 설정) + ☰ 전체 메뉴 시트 + ＋ 빠른 동작 시트
   · 끄기: ☰ → "예전 화면으로 되돌리기" 또는 [가이드·설정] 아래 체크. 주소 뒤에 ?aui=0 (켜기: ?aui=1)
   · 저장: apt.aui.v1 (이 기기에만) { on: 1|0 }
   ───────────────────────────────────────────────────────── */
const AtlasUI = (() => {
  const KEY = 'apt.aui.v1';
  const MQ = window.matchMedia('(max-width: 760px)');
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  /* 홈 화면 꾸미기: 아래 메뉴 4칸 · 자주 쓰는 탭(★) · 홈 카드 켜기/순서 — 이 기기에 저장(백업에도 포함) */
  const DEF_NAV = ['today', 'start', 'tracking', 'survey'];
  const ACTS = {   /* ＋ 버튼의 빠른 동작 목록 (고를 수 있는 것들). 'tab:탭이름' 형태는 어떤 탭이든 바로가기로 추가 */
    find: ['search', '단지 찾아서 트래킹에 담기', '이름으로 찾아 내 폴더에 추가해요'],
    quote: ['star', '이번 달 호가 적기', '내가 담은 단지의 매매·전세 호가를 입력해요'],
    survey: ['clip', '지역 전수조사 하기', '한 지역의 모든 단지 호가를 한꺼번에 적어요'],
    map: ['pin', '지도에서 단지 찾기', '지도를 보며 단지와 실거래를 확인해요'],
    cmdk: ['search', '어디서든 단지 검색', '모든 탭의 단지를 이름으로 바로 찾아요'],
    safe: ['gear', '안전 보관 열기', '기록 백업·복원 상태를 확인해요'],
    theme: ['sun', '밝은 · 어두운 화면 바꾸기', '야외에서는 밝게, 밤에는 어둡게'],
  };
  const DEF_ACTS = ['find', 'quote', 'survey', 'map'];
  const DEF_ADDED = ['qry', 'hinew', 'watch', 'term', 'memo'];                       // 처음 설치한 사람에게 기본으로 보이는 추가 카드 (저장된 홈 설정이 없을 때만)
  const DEF_OPTS = { title: '오늘의 단지', movers: 5, sort: 'abs', chart: 1 };
  const CARDS = [['hero', '내 트래킹 요약 (평균 호가 변동)'], ['movers', '이번 달 많이 움직인 단지'], ['survey', '전수조사 진행'], ['safe', '안전 보관 상태'], ['banner', '이번 달 안내'], ['shortcuts', '바로가기 타일 (★ 자주 쓰는 탭)', 1],
    ['fresh', '새 실거래 알림', 1], ['hogaprog', '이번 달 호가 입력 진행', 1], ['oneline', '오늘의 한 줄 요약', 1], ['backup', '백업·동기화 상태', 1],
    ['watch', '관심 단지 실거래 (최대 5개)', 1], ['graph', '관심 단지 그래프 (1개)', 1], ['landmark', '랜드마크 현황', 1], ['rise', '전저점 대비 상승 TOP', 1], ['recent', '최근 거래 소식', 1],
    ['memo', '빠른 메모', 1], ['todo', '오늘 할 일 체크', 1], ['term', '오늘의 부동산 용어', 1], ['week', '이번 주 일정표', 1], ['tmap', '오늘 임장 지도', 1],
    ['qry', '조건별 거래 조회', 1], ['hinew', '신고가 경신 단지', 1], ['rcov', '전고점 회복률', 1], ['rdist', '전저점 대비 상승률 분포', 1]];
  const isOpt = (id) => { const c = CARDS.find(x => x[0] === id); return !!(c && c[2]); };   // 처음엔 안 보이고 [＋ 카드 추가]로 넣는 카드
  const isShown = (id) => (isOpt(id) ? st.cards.added.includes(id) : !st.cards.off.includes(id));   // 모든 카드: ✕ 로 빼고, ＋ 로 다시 넣음
  let st = { on: 1, nav: DEF_NAV.slice(), pins: [], acts: DEF_ACTS.slice(), opts: Object.assign({}, DEF_OPTS), cards: { order: CARDS.map(c => c[0]), off: [], added: DEF_ADDED.slice() }, watch: [], wopt: { kind: 'sale', range: 3 }, graph: null, notes: [], todos: [], events: [] }, inited = false, curId = '', obs = null, healthSeq = 0;
  const load = () => {
    const v = Store.get(KEY, {}) || {};
    let nav = Array.isArray(v.nav) && v.nav.length === 4 ? v.nav.map(String) : DEF_NAV.slice();
    if (new Set(nav).size !== 4) nav = DEF_NAV.slice();
    const ord = (v.cards && Array.isArray(v.cards.order) ? v.cards.order : []).filter(id => CARDS.some(c => c[0] === id));
    CARDS.forEach(c => { if (!ord.includes(c[0])) ord.push(c[0]); });
    const o = Object.assign({}, DEF_OPTS, v.opts || {});
    o.movers = [3, 5, 8, 10].includes(+o.movers) ? +o.movers : 5; o.sort = ['abs', 'up', 'down', 'added'].includes(o.sort) ? o.sort : 'abs'; o.chart = o.chart === 0 ? 0 : 1; o.title = String(o.title == null ? DEF_OPTS.title : o.title).slice(0, 14);
    const acts = Array.isArray(v.acts) ? v.acts.map(String).filter((x, i, a) => a.indexOf(x) === i) : DEF_ACTS.slice();
    const cxOf = (w) => ({ code: String(w.code), key: String(w.key), g: +w.g, name: String(w.name || ''), sgg: String(w.sgg || ''), dong: String(w.dong || '') });
    const watch = (Array.isArray(v.watch) ? v.watch : []).filter(w => w && w.code && w.key && +w.g).slice(0, 5).map(cxOf);
    const wopt = { kind: v.wopt && v.wopt.kind === 'rent' ? 'rent' : 'sale', range: v.wopt && [1, 3, 5].includes(+v.wopt.range) ? +v.wopt.range : 3 };
    const gv = v.graph && v.graph.code && v.graph.key && +v.graph.g ? v.graph : null;
    const graph = gv ? Object.assign(cxOf(gv), { range: [1, 3, 5].includes(+gv.range) ? +gv.range : 3, direct: gv.direct ? 1 : 0, ask: gv.ask ? 1 : 0 }) : null;
    const notes = (Array.isArray(v.notes) ? v.notes : []).filter(n => n && n.x).slice(0, 30).map(n => ({ t: +n.t || Date.now(), x: String(n.x).slice(0, 80) }));
    const todos = (Array.isArray(v.todos) ? v.todos : []).filter(t => t && t.t).slice(0, 50).map(t => ({ id: String(t.id || uid()), t: String(t.t).slice(0, 60), done: t.done ? 1 : 0 }));
    const events = (Array.isArray(v.events) ? v.events : []).filter(e => e && +e.d && e.title).slice(-300).map(e => ({ id: String(e.id || uid()), d: +e.d, tm: String(e.tm || '').slice(0, 5), k: EVK.some(x => x[0] === e.k) ? e.k : 'etc', title: String(e.title).slice(0, 30), memo: String(e.memo || '').slice(0, 60),
      cx: e.cx && e.cx.code && e.cx.key ? { code: String(e.cx.code), key: String(e.cx.key), name: String(e.cx.name || ''), sido: String(e.cx.sido || ''), sgg: String(e.cx.sgg || ''), dong: String(e.cx.dong || ''), jibun: String(e.cx.jibun || '') } : null, done: e.done ? 1 : 0 }));
    st = { on: v.on === 0 ? 0 : 1, acts, opts: o, nav, watch, wopt, graph, notes, todos, events, q: qNorm(v.q), rg: rgNorm(v.rg), pins: Array.isArray(v.pins) ? v.pins.map(String) : [], cards: { order: ord, off: v.cards && Array.isArray(v.cards.off) ? v.cards.off.filter(id => CARDS.some(c => c[0] === id)) : [], added: v.cards && Array.isArray(v.cards.added) ? v.cards.added.filter(id => isOpt(id)) : DEF_ADDED.slice() } };
  };
  /* 최근 연 탭은 기록(Store)에 넣지 않고 이 브라우저에만 적어 둠 — 탭을 옮길 때마다 동기화·백업이 돌지 않게 */
  const getRecent = () => { try { const a = JSON.parse(localStorage.getItem('apt.aui.recent') || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } };
  const pushRecent = (id) => { try { const a = [id, ...getRecent().filter(x => x !== id)].slice(0, 10); localStorage.setItem('apt.aui.recent', JSON.stringify(a)); } catch (e) { /* 무시 */ } };
  const save = () => Store.set(KEY, st);
  const active = () => !!st.on && MQ.matches;
  const TR = () => (typeof Tracking !== 'undefined' ? Tracking : null);

  /* ── 아이콘 (선 그림) ── */
  const P = {
    home: '<path d="M4 11l8-7 8 7v8.5a1 1 0 0 1-1 1h-4v-6h-6v6H5a1 1 0 0 1-1-1z"/>',
    pin: '<path d="M12 21s-6-5.2-6-10a6 6 0 1 1 12 0c0 4.8-6 10-6 10z"/><circle cx="12" cy="11" r="2.2"/>',
    star: '<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 17l-5.2 2.7 1-5.9L3.5 9.7l5.9-.8z"/>',
    clip: '<rect x="6" y="4.5" width="12" height="16" rx="2"/><path d="M9 4.5h6v2.5H9zM9 12h6M9 15.5h4"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    next: '<path d="M9 6l6 6-6 6"/>',
    bars: '<path d="M5 20V10M12 20V4M19 20v-7"/>',
    bell: '<path d="M6 17h12l-1.5-2v-4.2a4.5 4.5 0 0 0-9 0V15zM10 19.5a2 2 0 0 0 4 0"/>',
    building: '<rect x="5" y="4" width="14" height="16.5" rx="1.5"/><path d="M9 8.5h2M13 8.5h2M9 12h2M13 12h2M10.5 20.5v-3.5h3v3.5"/>',
    grid: '<rect x="4.5" y="4.5" width="6" height="6" rx="1.5"/><rect x="13.5" y="4.5" width="6" height="6" rx="1.5"/><rect x="4.5" y="13.5" width="6" height="6" rx="1.5"/><rect x="13.5" y="13.5" width="6" height="6" rx="1.5"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3.5v2.2M12 18.3v2.2M3.5 12h2.2M18.3 12h2.2M6 6l1.6 1.6M16.4 16.4L18 18M18 6l-1.6 1.6M7.6 16.4L6 18"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6L17 7M7 17l-1.4 1.4"/>',
    moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
  };
  const ic = (n, s = 22, sw = 1.8) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n]}</svg>`;

  /* ── 지금 보이는 탭 ── */
  const cur = () => { const m = document.querySelector('main.tab:not([hidden])'); return m ? m.id.replace(/^tab-/, '') : ''; };
  function go(id) {
    closeSheet();
    if (typeof App !== 'undefined') App.showTab(id);
    try { window.scrollTo(0, 0); } catch (e) { /* 무시 */ }
  }

  /* ───────────── 하단 둥근 메뉴 ───────────── */
  /* 아래 메뉴 4칸 (가운데 ＋ 는 고정) — 칸마다 어떤 탭이든 넣을 수 있음 (☰ → 홈 화면 꾸미기, 또는 메뉴에서 탭을 길게 누르기) */
  const ICON_OF = { today: 'home', start: 'pin', tracking: 'star', survey: 'clip', alerts: 'bell', land: 'building', yard: 'building', yardmap: 'pin', onepan: 'bars', smap: 'pin', imjangmap: 'pin', cxmap: 'pin', map: 'pin', supplymap: 'pin', infra: 'pin',
    imjang: 'clip', onepage: 'clip', eval: 'clip', cmp2: 'bars', compare: 'bars', trends: 'bars', market: 'bars', invest: 'bars', supply: 'building', count: 'bars', guide: 'gear', search: 'search', my: 'star' };
  const iconOf = (id) => ICON_OF[id] || 'grid';
  const slotId = (i) => { const nm = tabNames(), id = TabGroups.hostOf(st.nav[i]); return id === 'today' || nm.has(id) ? id : DEF_NAV[i]; };   // 묶인 화면·없앤 탭이 들어 있던 칸은 대표 탭으로
  const navLabel = (id) => { if (id === 'today') return '홈'; if (id === 'start') return '지도'; const n = tabNames().get(id) || id; return n.length > 5 ? n.slice(0, 5) : n; };
  function nav() {
    let n = $('auiNav');
    if (!n) {
      n = document.createElement('nav'); n.id = 'auiNav'; n.className = 'aui-nav'; n.setAttribute('aria-label', '하단 메뉴');
      n.addEventListener('click', (e) => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.hasAttribute('data-add')) return openAdd();
        if (b.dataset.go) go(b.dataset.go);
      });
      document.body.appendChild(n);
    }
    return n;
  }
  function drawNav() {
    const tc = $('trackCount'), cnt = tc ? (tc.textContent || '').trim() : '';
    nav().innerHTML = [slotId(0), slotId(1), '+', slotId(2), slotId(3)].map((id) => id === '+'
      ? `<button type="button" class="aui-plus" data-add aria-label="단지 담기 · 빠른 동작">${ic('plus', 26, 2.4)}</button>`
      : `<button type="button" class="aui-ni${id === curId ? ' on' : ''}" data-go="${esc(id)}">${ic(iconOf(id), 22, id === curId ? 2.1 : 1.7)}<span>${esc(navLabel(id))}</span>${id === 'tracking' && cnt && cnt !== '0' ? `<em>${esc(cnt)}</em>` : ''}</button>`).join('');
  }

  /* ───────────── 위쪽 줄 (제목 · 🔍 · ☰) ───────────── */
  /* ☀/🌙 밝기 빠른 전환 — 밝은 배경(흰색)과 어두운 배경(검정)을 오가며, 직전에 쓰던 배경을 기억해 돌아감 */
  const LIGHTS = ['white', 'cream', 'mint'];
  const theme = () => String(Store.get('apt.theme', '') || '');
  const isLight = () => LIGHTS.includes(theme());
  function flipTheme() {
    const t = theme();
    if (isLight()) { Store.set('apt.aui.light', t); Store.set('apt.theme', Store.get('apt.aui.dark', '') || ''); }
    else { Store.set('apt.aui.dark', t); Store.set('apt.theme', Store.get('apt.aui.light', '') || 'white'); }
    location.reload();
  }
  const themeBtn = () => `<button type="button" data-theme aria-label="${isLight() ? '어두운 화면으로' : '밝은 화면으로'}">${ic(isLight() ? 'moon' : 'sun', 20)}</button>`;
  function header() {
    const top = document.querySelector('header.top'); if (!top || $('auiHbtns')) return;
    const h = document.createElement('div'); h.id = 'auiHbtns'; h.className = 'aui-hbtns';
    h.innerHTML = `<button type="button" data-find aria-label="단지 찾기">${ic('search', 20)}</button>${themeBtn()}<button type="button" data-menu aria-label="전체 메뉴">${ic('menu', 20)}</button>`;
    h.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.hasAttribute('data-find')) { if (typeof CmdK !== 'undefined') CmdK.open(); }
      else if (b.hasAttribute('data-theme')) flipTheme();
      else openMenu();
    });
    top.appendChild(h);
    const h1 = top.querySelector('h1'); if (h1) h1.addEventListener('click', () => { if (active()) go('today'); });
  }

  /* ───────────── 시트 (☰ 전체 메뉴 · ＋ 빠른 동작) ───────────── */
  let swallow = 0;
  function sheet() {
    let s = $('auiSheet');
    if (!s) {
      s = document.createElement('div'); s.id = 'auiSheet'; s.className = 'aui-sheet'; s.hidden = true;
      s.innerHTML = '<div class="aui-back" data-close></div><div class="aui-panel"><div class="aui-grip"></div><div class="aui-pbody" id="auiPBody"></div></div>';
      s.addEventListener('click', (e) => {
        if (Date.now() < swallow) return;                       // 길게 누른 직후 손을 뗄 때 생기는 클릭은 무시
        const t = e.target.closest('[data-close],[data-go],[data-act],[data-off],[data-flip],[data-edit],[data-back],[data-slot],[data-pin],[data-cup],[data-cdn],[data-edreset],[data-unpin],[data-aup],[data-adn],[data-arm],[data-aadd],[data-crm],[data-cadd],[data-edrec],[data-share],[data-inst],[data-instdo],[data-copylink]'); if (!t) return;
        if (t.hasAttribute('data-edit')) return openEdit();
        if (t.hasAttribute('data-edrec')) return addRec();
        if (t.hasAttribute('data-share')) return shareApp();
        if (t.hasAttribute('data-copylink')) return copyLink();
        if (t.hasAttribute('data-instdo')) return doInstall();
        if (t.hasAttribute('data-inst')) return openInstall();
        if (t.hasAttribute('data-back')) return openMenu();
        if (t.hasAttribute('data-edreset')) return editReset();
        if (t.dataset.crm) { removeCard(t.dataset.crm); return; }
        if (t.hasAttribute('data-cadd')) { const v = $('auiAddCard').value; if (v) addCard(v); return; }
        if (t.dataset.aup) return moveAct(t.dataset.aup, -1);
        if (t.dataset.adn) return moveAct(t.dataset.adn, 1);
        if (t.dataset.arm) { st.acts = st.acts.filter(x => x !== t.dataset.arm); save(); return drawEditActs(); }
        if (t.hasAttribute('data-aadd')) { const v = $('auiAddSel').value; if (v && !st.acts.includes(v)) { st.acts.push(v); save(); } return drawEditActs(); }
        if (t.dataset.cup) return moveCard(t.dataset.cup, -1);
        if (t.dataset.cdn) return moveCard(t.dataset.cdn, 1);
        if (t.dataset.unpin) { togglePin(t.dataset.unpin); return drawEditPins(); }
        if (t.dataset.pin) { togglePin(t.dataset.pin); return openPick(t.dataset.pin); }
        if (t.dataset.slot) return setSlot(+t.dataset.slot, t.dataset.id, true);
        if (t.hasAttribute('data-close')) return closeSheet();
        if (t.hasAttribute('data-flip')) return flipTheme();
        if (t.hasAttribute('data-off')) { setOn(false); return closeSheet(); }
        if (t.dataset.act) return act(t.dataset.act);
        if (t.dataset.go) go(t.dataset.go);
      });
      s.addEventListener('input', (e) => { if (e.target.id === 'auiQ') drawMenuList(e.target.value); });
      s.addEventListener('input', (e) => { if (e.target.matches && e.target.matches('input[data-opt="title"]')) { st.opts.title = e.target.value.slice(0, 14); save(); } });
      s.addEventListener('change', (e) => {
        const t = e.target;
        if (t.matches && t.matches('select[data-slotsel]')) { setSlot(+t.dataset.slotsel, t.value, false); drawEditSlots(); }
        else if (t.matches && t.matches('[data-opt]')) { setOpt(t); }
      });
      /* 메뉴 칸을 길게 누르면: 아래 메뉴 칸 고르기 / ★ 자주 쓰는 탭 */
      let lp = 0;
      const stop = () => { clearTimeout(lp); lp = 0; };
      s.addEventListener('pointerdown', (e) => {
        const b = e.target.closest('[data-go]'); if (!b || !b.closest('#auiList,#auiFav')) return;
        stop(); lp = setTimeout(() => { lp = 0; swallow = Date.now() + 700; openPick(b.dataset.go); }, 520);
      });
      ['pointerup', 'pointercancel', 'pointerleave', 'scroll'].forEach(ev => s.addEventListener(ev, stop, true));
      s.addEventListener('contextmenu', (e) => { if (e.target.closest('#auiList,#auiFav')) e.preventDefault(); });
      document.body.appendChild(s);
    }
    return s;
  }
  function closeSheet() { const s = $('auiSheet'); if (s) s.hidden = true; document.body.classList.remove('aui-lock'); }
  function showSheet(html) { const s = sheet(); $('auiPBody').onclick = null; $('auiPBody').innerHTML = html; s.hidden = false; document.body.classList.add('aui-lock'); }

  /* ＋ 빠른 동작 */
  function actInfo(a) {
    if (ACTS[a]) return ACTS[a];
    if (a.indexOf('tab:') === 0) { const id = a.slice(4), nm = tabNames(); return nm.has(id) ? [iconOf(id), tabLabel(id, nm), '이 탭을 바로 열어요'] : null; }
    return null;
  }
  function openAdd() {
    const row = (a, [icon, t, d]) => `<button type="button" class="aui-act" data-act="${esc(a)}"><span class="aui-ai">${ic(icon, 22)}</span><span class="aui-at"><b>${esc(t)}</b><small>${esc(d)}</small></span><span class="aui-an">${ic('next', 18)}</span></button>`;
    const rows = st.acts.map(a => [a, actInfo(a)]).filter(x => x[1]).map(([a, i]) => row(a, i)).join('');
    showSheet('<div class="aui-ph"><b>무엇을 할까요?</b><button type="button" data-close aria-label="닫기">' + ic('x', 20) + '</button></div>' +
      (rows || '<p class="aui-none">동작이 모두 빠져 있어요.<br>☰ 메뉴 → 홈 화면 꾸미기에서 추가할 수 있어요.</p>') +
      '<div class="aui-foot"><button type="button" data-edit>⚙ 이 목록 고치기</button></div>');
  }
  function act(a) {
    closeSheet();
    if (a === 'find') { go('tracking'); setTimeout(() => { const i = $('trkFind'); if (i) { i.focus(); i.scrollIntoView({ block: 'center' }); } }, 220); }
    else if (a === 'quote') go('tracking');
    else if (a === 'survey') go('survey');
    else if (a === 'map') { go('start'); setTimeout(() => { const i = document.querySelector('.st-search input'); if (i) i.focus(); }, 300); }
    else if (a === 'cmdk') { if (typeof CmdK !== 'undefined') setTimeout(() => CmdK.open(), 120); }
    else if (a === 'safe') { if (typeof Safety !== 'undefined') Safety.open(); }
    else if (a === 'theme') flipTheme();
    else if (a.indexOf('tab:') === 0) go(a.slice(4));
  }

  /* ☰ 전체 메뉴 */
  const GROUPS = [
    ['시세 · 단지', ['today', 'start', 'yardmap', 'yard', 'tracking', 'onepan', 'alerts', 'land', 'survey', 'grouping']],
    ['비교 · 분석', ['onepage', 'cmp2', 'compare', 'eval', 'infra', 'my', 'invest']],
    ['지도 · 현장', ['smap', 'imjangmap', 'imjang', 'cxmap', 'map', 'supplymap', 'sat', 'v3d']],
    ['시장 · 통계', ['home', 'search', 'trends', 'supply', 'migration', 'market', 'count']],
    ['설정', ['guide']],
  ];
  const tabNames = () => {
    const m = new Map(), n = $('tabs');
    if (n) n.querySelectorAll('button[data-tab]').forEach(b => {
      const t = [...b.childNodes].filter(x => x.nodeType === 3).map(x => x.textContent).join('').trim();
      m.set(b.dataset.tab, (t || b.dataset.tab).replace(/^[^\p{L}\p{N}]+/u, ''));
    });
    [...m.keys()].forEach(id => { if (TabGroups.isMember(id)) m.delete(id); });      // 묶인 화면(3D·공급지도·단지 수 …)은 대표 탭으로만 보임
    m.set('today', '오늘의 브리핑 (홈)');
    m.set('start', '지도');                                 // 예전 이름 '홈' 은 이제 첫 화면(오늘의 브리핑)이 가져감
    return m;
  };
  const norm = (x) => String(x || '').toLowerCase().replace(/\s+/g, '');
  function drawMenuList(q) {
    const box = $('auiList'); if (!box) return;
    drawFav(q);
    const nm = tabNames(), c = TabGroups.hostOf(curId), nq = norm(q), used = new Set();
    const secs = TabGroups.menu(nm);                     // 메뉴 그룹은 PC [더보기]와 같이 씀 (js/tabgroups.js) — 묶인 화면은 대표 탭으로만
    secs.forEach(([, ids]) => ids.forEach(id => used.add(id)));
    const html = secs.map(([g, ids]) => {
      const list = ids.filter(id => !nq || norm(nm.get(id)).includes(nq));
      if (!list.length) return '';
      return `<div class="aui-gh">${esc(g)}</div><div class="aui-grid">${list.map(id => `<button type="button" data-go="${esc(id)}" class="${id === c ? 'on' : ''}">${esc(nm.get(id))}</button>`).join('')}</div>`;
    }).join('');
    box.innerHTML = html || '<p class="aui-none">찾는 메뉴가 없습니다.</p>';
  }
  function openMenu() {
    showSheet('<div class="aui-ph"><b>전체 메뉴</b><button type="button" data-close aria-label="닫기">' + ic('x', 20) + '</button></div>' +
      '<input type="search" id="auiQ" class="aui-q" placeholder="메뉴 검색 (예: 임장, 비교, 공급)" autocomplete="off"><div id="auiFav"></div><div id="auiList"></div>' +
      '<p class="aui-hint">💡 메뉴를 <b>길게 누르면</b> 아래 메뉴 칸에 넣거나 ★ 자주 쓰는 탭에 담을 수 있어요.</p>' +
      '<div class="aui-foot"><button type="button" data-edit>⚙ 홈 화면 꾸미기 (아래 메뉴 · 카드)</button><button type="button" data-inst>📲 앱 설치 방법 보기</button><button type="button" data-share>📤 앱 공유하기 (주소 보내기)</button><button type="button" data-flip>' + (isLight() ? '🌙 어두운 화면으로 (집·밤)' : '☀ 밝은 화면으로 (야외·낮)') + '</button><button type="button" data-off>예전 화면으로 되돌리기</button></div>' +
      `<p class="aui-ver">화면 버전 ${typeof BUILD !== 'undefined' ? esc(BUILD) : '-'}</p>`);
    drawMenuList('');
  }
  function drawFav(q) {
    const box = $('auiFav'); if (!box) return;
    const nm = tabNames(), navIds = [0, 1, 2, 3].map(slotId), pins = st.pins.filter(id => nm.has(id));
    const rec = getRecent().filter(id => nm.has(id) && id !== 'today' && !pins.includes(id) && !navIds.includes(id));
    const list = [...pins.map(id => [id, true]), ...rec.map(id => [id, false])].slice(0, 8);
    if (q || !list.length) { box.innerHTML = ''; return; }
    box.innerHTML = '<div class="aui-gh">자주 쓰는 탭</div><div class="aui-chips">' + list.map(([id, pin]) => `<button type="button" data-go="${esc(id)}" class="${pin ? 'pin' : ''}">${pin ? '★ ' : ''}${esc(nm.get(id))}</button>`).join('') + '</div>';
  }


  /* ───────────── 홈 화면 꾸미기 ───────────── */
  const tabLabel = (id, nm) => (id === 'today' ? '오늘의 브리핑 (홈)' : (nm || tabNames()).get(id) || id);
  const allIds = (nm) => {
    const used = new Set(), out = [];
    TabGroups.menu(nm).forEach(([, ids]) => ids.forEach(id => { if (!used.has(id)) { used.add(id); out.push(id); } }));
    [...nm.keys()].forEach(id => { if (!used.has(id)) out.push(id); });
    return out;
  };
  function setSlot(i, id, fromPick) {
    if (!(i >= 0 && i < 4) || !id) return;
    const j = st.nav.findIndex((x, k) => k !== i && x === id);
    const cur = slotId(i);
    if (j >= 0) st.nav[j] = cur;                              // 이미 다른 칸에 있으면 서로 자리 바꿈
    st.nav[i] = id; save(); drawNav();
    if (fromPick) { openPick(id); if (typeof U !== 'undefined' && U.toast) U.toast(`${i + 1}번 칸에 [${navLabel(id)}] 을(를) 넣었어요`); }
  }
  function togglePin(id) {
    const k = st.pins.indexOf(id);
    if (k >= 0) st.pins.splice(k, 1); else st.pins.push(id);
    save();
  }
  function openPick(id) {
    const nm = tabNames(), navIds = [0, 1, 2, 3].map(slotId), pinned = st.pins.includes(id);
    showSheet(`<div class="aui-ph"><b>${esc(tabLabel(id, nm))}</b><button type="button" data-close aria-label="닫기">${ic('x', 20)}</button></div>` +
      '<div class="aui-gh">아래 메뉴 어느 칸에 넣을까요? (이미 있는 탭과는 자리가 바뀌어요)</div><div class="aui-slots">' +
      navIds.map((cid, i) => `<button type="button" data-slot="${i}" data-id="${esc(id)}" class="${cid === id ? 'on' : ''}"><small>${i + 1}번 칸</small>${ic(iconOf(cid), 20)}<b>${esc(navLabel(cid))}</b></button>`).join('') + '</div>' +
      `<button type="button" class="aui-act" data-pin="${esc(id)}"><span class="aui-ai">${ic('star', 22)}</span><span class="aui-at"><b>${pinned ? '★ 자주 쓰는 탭에서 빼기' : '☆ 자주 쓰는 탭에 담기'}</b><small>메뉴 맨 위 줄에 늘 보여요</small></span></button>` +
      `<button type="button" class="aui-act" data-go="${esc(id)}"><span class="aui-ai">${ic('next', 22)}</span><span class="aui-at"><b>이 탭 열기</b></span></button>` +
      '<div class="aui-foot"><button type="button" data-back>← 전체 메뉴로 돌아가기</button></div>');
  }
  function openEdit() {
    showSheet(`<div class="aui-ph"><b>홈 화면 꾸미기</b><button type="button" data-close aria-label="닫기">${ic('x', 20)}</button></div>` +
      '<div class="aui-gh">아래 메뉴 (가운데 ＋ 는 고정)</div><div id="auiEdSlots"></div>' +
      '<div class="aui-gh">홈 카드 — 순서 · ✕ 로 빼기</div><div id="auiEdCards"></div>' +
      '<div class="aui-gh">홈 화면에 보이는 정보</div><div id="auiEdOpts"></div>' +
      '<div class="aui-gh">＋ 버튼 빠른 동작 — 넣고 빼기 · 순서</div><div id="auiEdActs"></div>' +
      '<div class="aui-gh">자주 쓰는 탭</div><div id="auiEdPins"></div>' +
      '<p class="aui-hint">바꾼 내용은 바로 적용·저장돼요. 이 기기에만 적용되고 백업에도 들어가요.</p>' +
      '<div class="aui-foot"><button type="button" data-edrec>추천 카드 5개 넣기 (조건별 조회·신고가·관심 단지·용어·메모)</button><button type="button" data-edreset>처음 상태로 되돌리기</button><button type="button" data-back>← 전체 메뉴로 돌아가기</button></div>');
    drawEditSlots(); drawEditCards(); drawEditOpts(); drawEditActs(); drawEditPins();
  }
  function drawEditSlots() {
    const box = $('auiEdSlots'); if (!box) return;
    const nm = tabNames(), ids = ['today', ...allIds(nm).filter(id => id !== 'today')];
    box.innerHTML = [0, 1, 2, 3].map(i => `<label class="aui-slot"><span>${i + 1}번 칸</span><select data-slotsel="${i}">${ids.map(id => `<option value="${esc(id)}"${id === slotId(i) ? ' selected' : ''}>${esc(tabLabel(id, nm))}</option>`).join('')}</select></label>`).join('');
  }
  const shownCards = () => st.cards.order.filter(isShown);
  function drawEditCards() {
    const box = $('auiEdCards'); if (!box) return;
    const nmOf = new Map(CARDS.map(c => [c[0], c[1]])), ord = shownCards();
    const left = CARDS.filter(c => !isShown(c[0]));
    box.innerHTML = (ord.length ? ord.map((id, i) => `<div class="aui-crow"><span class="aui-cn">${esc(nmOf.get(id))}</span>` +
      `<button type="button" data-cup="${id}" aria-label="위로"${i === 0 ? ' disabled' : ''}>▲</button><button type="button" data-cdn="${id}" aria-label="아래로"${i === ord.length - 1 ? ' disabled' : ''}>▼</button>` +
      `<button type="button" data-crm="${id}" aria-label="카드 빼기">✕</button></div>`).join('') : '<p class="aui-none" style="margin:4px 0">홈에 카드가 하나도 없어요. 아래에서 다시 넣을 수 있어요.</p>') +
      (left.length ? `<div class="aui-addrow"><select id="auiAddCard"><option value="">＋ 추가할 카드 고르기</option>${left.map(c => `<option value="${c[0]}">${esc(c[1])}</option>`).join('')}</select><button type="button" data-cadd>추가</button></div>` : '');
  }
  function drawEditOpts() {
    const box = $('auiEdOpts'); if (!box) return;
    const o = st.opts, sel = (k, arr) => `<select data-opt="${k}">${arr.map(([v, t]) => `<option value="${v}"${String(o[k]) === String(v) ? ' selected' : ''}>${t}</option>`).join('')}</select>`;
    box.innerHTML = `<label class="aui-slot"><span>제목</span><input type="text" data-opt="title" maxlength="14" value="${esc(o.title)}" placeholder="오늘의 단지"></label>` +
      `<label class="aui-slot"><span>단지 카드</span>${sel('movers', [[3, '3개'], [5, '5개'], [8, '8개'], [10, '10개']])}</label>` +
      `<label class="aui-slot"><span>정렬</span>${sel('sort', [['abs', '변동 큰 순'], ['up', '많이 오른 순'], ['down', '많이 내린 순'], ['added', '담은 순']])}</label>` +
      `<label class="aui-slot"><span>그래프</span><span class="aui-ck"><input type="checkbox" data-opt="chart"${o.chart ? ' checked' : ''}> 요약 카드에 그래프 보이기</span></label>`;
  }
  function drawEditActs() {
    const box = $('auiEdActs'); if (!box) return;
    const nm = tabNames(), rows = st.acts.map((a, i) => [a, actInfo(a), i]).filter(x => x[1]);
    const left = Object.keys(ACTS).filter(a => !st.acts.includes(a)).map(a => [a, ACTS[a][1]]);
    const tabs = allIds(nm).filter(id => id !== 'today' && !st.acts.includes('tab:' + id)).map(id => ['tab:' + id, '탭 열기 · ' + tabLabel(id, nm)]);
    box.innerHTML = (rows.length ? rows.map(([a, inf, i]) => `<div class="aui-crow"><span class="aui-ar">${ic(inf[0], 18)}<span>${esc(inf[1])}</span></span>` +
      `<button type="button" data-aup="${esc(a)}" aria-label="위로"${i === 0 ? ' disabled' : ''}>▲</button><button type="button" data-adn="${esc(a)}" aria-label="아래로"${i === st.acts.length - 1 ? ' disabled' : ''}>▼</button><button type="button" data-arm="${esc(a)}" aria-label="빼기">✕</button></div>`).join('')
      : '<p class="aui-none" style="margin:4px 0">비어 있어요. 아래에서 추가하세요.</p>') +
      `<div class="aui-addrow"><select id="auiAddSel"><option value="">＋ 추가할 동작 고르기</option>${left.length ? '<optgroup label="동작">' + left.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join('') + '</optgroup>' : ''}<optgroup label="탭 바로가기">${tabs.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join('')}</optgroup></select><button type="button" data-aadd>추가</button></div>`;
  }
  function moveAct(a, d) {
    const o = st.acts, i = o.indexOf(a), j = i + d; if (i < 0 || j < 0 || j >= o.length) return;
    [o[i], o[j]] = [o[j], o[i]]; save(); drawEditActs();
  }
  function drawEditPins() {
    const box = $('auiEdPins'); if (!box) return;
    const nm = tabNames(), pins = st.pins.filter(id => nm.has(id));
    box.innerHTML = pins.length ? '<div class="aui-chips">' + pins.map(id => `<button type="button" data-unpin="${esc(id)}" class="pin">★ ${esc(nm.get(id))} ✕</button>`).join('') + '</div>'
      : '<p class="aui-none" style="margin:4px 0">아직 없어요. ☰ 메뉴에서 탭을 길게 눌러 담을 수 있어요.</p>';
  }
  function setOpt(t) {
    const k = t.dataset.opt;
    if (k === 'chart') st.opts.chart = t.checked ? 1 : 0;
    else if (k === 'title') st.opts.title = (t.value || '').trim().slice(0, 14) || DEF_OPTS.title;
    else if (k === 'movers') st.opts.movers = +t.value;
    else if (k === 'sort') st.opts.sort = t.value;
    save(); if (curId === 'today') renderToday();
  }
  function addCard(id) {
    if (!CARDS.some(c => c[0] === id)) return;
    if (isOpt(id)) { if (!st.cards.added.includes(id)) st.cards.added.push(id); }
    else st.cards.off = st.cards.off.filter(x => x !== id);
    save(); drawEditCards(); if (curId === 'today') renderToday();
  }
  function removeCard(id) {
    if (isOpt(id)) st.cards.added = st.cards.added.filter(x => x !== id);
    else if (!st.cards.off.includes(id)) st.cards.off.push(id);
    save(); drawEditCards(); if (curId === 'today') renderToday();
  }
  function moveCard(id, d) {
    const vis = shownCards(), vi = vis.indexOf(id), vj = vi + d;
    if (vi < 0 || vj < 0 || vj >= vis.length) return;
    const o = st.cards.order, i = o.indexOf(id), j = o.indexOf(vis[vj]);          // 안 보이는 카드는 건너뛰고, 보이는 이웃과 자리 바꿈
    [o[i], o[j]] = [o[j], o[i]]; save(); drawEditCards(); if (curId === 'today') renderToday();
  }
  function editReset() {
    if (!confirm('아래 메뉴·자주 쓰는 탭·홈 카드·＋ 버튼 동작을 처음 상태로 되돌릴까요?')) return;
    st.acts = DEF_ACTS.slice(); st.opts = Object.assign({}, DEF_OPTS);
    st.nav = DEF_NAV.slice(); st.pins = []; st.cards = { order: CARDS.map(c => c[0]), off: [], added: DEF_ADDED.slice() }; save();
    try { localStorage.removeItem('apt.aui.recent'); } catch (e) { /* 무시 */ }
    drawNav(); if (curId === 'today') renderToday(); openEdit();
  }

  /* ───────────── 홈 = 오늘의 브리핑 ───────────── */
  const eok = (v) => (v == null ? '-' : `${+(v / 10000).toFixed(2)}억`);
  const sgn = (v, d = 1) => (v == null || !isFinite(v) ? '—' : `${v > 0 ? '+' : ''}${v.toFixed(d)}%`);
  function spark(vals, w, h, sw = 2, dot = true) {
    if (!vals || vals.length < 2) return '';
    const mn = Math.min(...vals), mx = Math.max(...vals), n = vals.length;
    const pts = vals.map((v, i) => [2 + i * (w - 4) / (n - 1), h - 4 - (v - mn) / ((mx - mn) || 1) * (h - 10)]);
    const d = 'M' + pts.map(p => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' L');
    const id = 'auig' + Math.random().toString(36).slice(2, 7);
    return `<svg class="aui-spark" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="currentColor" stop-opacity=".32"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs>` +
      `<path d="${d} L${w - 2} ${h} L2 ${h} Z" fill="url(#${id})"/><path d="${d}" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>` +
      (dot ? `<circle cx="${pts[n - 1][0].toFixed(1)}" cy="${pts[n - 1][1].toFixed(1)}" r="3.2" fill="currentColor"/>` : '') + '</svg>';
  }
  function ring(size, pct, sw, label) {
    const r = (size - sw) / 2, c = 2 * Math.PI * r, p = Math.max(0, Math.min(100, pct || 0));
    return `<span class="aui-ring" style="width:${size}px;height:${size}px"><svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="currentColor" stroke-opacity=".14" stroke-width="${sw}"/>` +
      `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="url(#auiGrad)" stroke-width="${sw}" stroke-linecap="round" stroke-dasharray="${(c * p / 100).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 ${size / 2} ${size / 2})"/></svg><b>${label}</b></span>`;
  }
  /** 내 트래킹 단지들의 호가 변동 (최근 기록 달 vs 바로 앞 기록 달) */
  function briefing() {
    const T = TR(); if (!T) return null;
    const ext = T.ext(), items = T.all(), months = (ext.months || []).slice();      // months: 최신이 앞
    const rows = items.map(it => {
      const qs = months.map(m => (it.quotes && it.quotes[m] ? it.quotes[m].s : null)).map(v => (v == null ? null : v));
      const i0 = qs.findIndex(v => v != null), i1 = i0 < 0 ? -1 : qs.findIndex((v, i) => i > i0 && v != null);
      const c = ext.compute(it), now = i0 >= 0 ? qs[i0] : c.base;
      const ch = i0 >= 0 && i1 >= 0 && qs[i1] > 0 ? (qs[i0] - qs[i1]) / qs[i1] * 100 : null;
      return { it, price: now, ch, series: qs.slice().reverse().filter(v => v != null), have: i0 >= 0 };
    });
    // 달마다 "둘 다 적은 단지"끼리의 평균 변동을 이어 붙인 지수
    const asc = months.slice().reverse(); let idx = [100];
    for (let k = 1; k < asc.length; k++) {
      const a = asc[k - 1], b = asc[k], d = [];
      for (const it of items) { const x = it.quotes && it.quotes[a] && it.quotes[a].s, y = it.quotes && it.quotes[b] && it.quotes[b].s; if (x > 0 && y != null) d.push((y - x) / x); }
      if (d.length) idx.push(idx[idx.length - 1] * (1 + d.reduce((s, v) => s + v, 0) / d.length));
    }
    const chs = rows.filter(r => r.ch != null);
    const avgCh = chs.length ? chs.reduce((s, r) => s + r.ch, 0) / chs.length : null;
    const priced = rows.filter(r => r.price != null);
    const avgP = priced.length ? priced.reduce((s, r) => s + r.price, 0) / priced.length : null;
    const m0 = months[0] || null, m1 = months[1] || null;
    const empty = m0 ? items.filter(it => !(it.quotes && it.quotes[m0] && it.quotes[m0].s != null)).length : items.length;
    // 전수조사: 시세트래킹에 담지 않은 조사 기록
    let svTotal = 0, svDone = 0;
    try { for (const r of T.allRecords()) { if (r.tracked) continue; svTotal++; const q = m0 && r.rec && r.rec.quotes && r.rec.quotes[m0]; if (q && (q.s != null || q.r != null)) svDone++; } } catch (e) { /* 무시 */ }
    return { T, rows, chs, avgCh, avgP, idx: idx.length >= 2 ? idx : [], up: chs.filter(r => r.ch > 0).length, down: chs.filter(r => r.ch < 0).length, m0, m1, empty, svTotal, svDone, n: items.length };
  }
  const monthLabel = (T, ym) => (ym ? `${ym % 100}월` : '');
  function moverCard(r) {
    const cls = r.ch == null ? '' : r.ch > 0 ? 'up' : r.ch < 0 ? 'down' : '';
    const arrow = r.ch == null ? '' : r.ch > 0 ? '▲' : r.ch < 0 ? '▼' : '';
    const it = r.it;
    return `<button type="button" class="aui-card aui-mv" data-focus="${esc(it.id)}"><b class="aui-mn">${esc(it.name)}</b><small>${esc(`${it.g}㎡ · ${it.sgg || ''} ${it.dong || ''}`.trim())}</small>` +
      `<span class="aui-mp">${eok(r.price)}</span><span class="aui-mr"><i class="aui-chip ${cls}">${r.ch == null ? '—' : arrow + Math.abs(r.ch).toFixed(1) + '%'}</i><span class="${cls}">${spark(r.series.slice(-6), 56, 26, 1.8, false)}</span></span></button>`;
  }
  /* ── 1차 추가 카드: 새 실거래 알림 · 호가 입력 진행 · 오늘의 한 줄 요약 · 백업·동기화 상태 ── */
  const FKEY = 'apt.aui.fresh';                          // 마지막으로 확인한 새 실거래 (이 브라우저에만 — 동기화·백업 대상 아님)
  let freshAt = 0, freshBusy = false, bkSeq = 0, bkBusy = false;
  const agoTxt = (t) => { if (!t) return ''; const m = Math.floor((Date.now() - t) / 60000); if (m < 1) return '방금'; if (m < 60) return `${m}분 전`; const h = Math.floor(m / 60); return h < 24 ? `${h}시간 전` : `${Math.floor(h / 24)}일 전`; };
  const getFresh = () => { try { const o = JSON.parse(localStorage.getItem(FKEY) || 'null'); return o && Array.isArray(o.list) ? o : null; } catch (e) { return null; } };
  const putFresh = (o) => { try { localStorage.setItem(FKEY, JSON.stringify(o)); } catch (e) { /* 무시 */ } };
  const md = (d) => (d ? `${+String(d).slice(4, 6)}.${String(d).slice(6, 8)}` : '');
  /** 새 실거래 상태: 담은 단지를 모두 읽었으면 지금 값, 아니면 지난번에 기억해 둔 값. 둘 다 없으면 null */
  function freshState() {
    const T = TR(); if (!T || !T.freshInfo) return null;
    const items = new Map(T.all().map(it => [it.id, it])), fi = T.freshInfo();
    let o, live = false;
    if (fi.total && fi.checked >= fi.total) { if (!freshAt) freshAt = Date.now(); o = { t: freshAt, list: fi.list, rise: fi.rise, recent: fi.recent }; putFresh(o); live = true; }
    else o = getFresh();
    if (!o) return null;
    const list = o.list.filter(x => { const it = items.get(x.id); return it && ((x.sd && x.sd > (it.seenSale || 0)) || (x.rd && x.rd > (it.seenRent || 0))); });   // 이미 확인했거나 지운 단지는 뺌
    const have = (a) => (Array.isArray(a) ? a.filter(x => items.has(x.id)) : undefined);
    return { t: o.t, live, list, rise: have(o.rise), recent: have(o.recent) };
  }
  function onReal() { freshAt = Date.now(); freshState(); if (curId === 'today' && active() && !freshBusy) renderToday(); }
  async function freshCheck() {
    const T = TR(); if (!T || freshBusy) return;
    freshBusy = true; renderToday();
    try { const fi = T.freshInfo(); if (fi.total && fi.checked >= fi.total) await T.recheck(); else await T.ensureReal(); } catch (e) { /* 무시 */ }
    freshBusy = false; freshAt = Date.now(); freshState(); if (curId === 'today') renderToday();
  }
  function freshCard(d) {
    const head = (r) => `<div class="aui-fh"><b>새 실거래 알림</b>${r || ''}</div>`;
    if (!d.n) return `<section class="aui-card aui-fresh">${head()}<p class="aui-fn">단지를 담으면 새 실거래가 생겼을 때 여기서 알려 드려요.</p></section>`;
    const fs = freshState(), btn = (t) => `<button type="button" class="aui-mini" data-fresh-check${freshBusy ? ' disabled' : ''}>${freshBusy ? '확인 중…' : t}</button>`;
    if (!fs) return `<section class="aui-card aui-fresh">${head()}<p class="aui-fn">${freshBusy ? '담은 단지의 실거래를 읽고 있어요…' : '아직 새 거래를 확인하지 않았어요.'}</p>${btn('새 거래 확인하기')}</section>`;
    if (!fs.list.length) return `<section class="aui-card aui-fresh">${head()}<p class="aui-fn">새 실거래가 없어요 · ${agoTxt(fs.t)} 확인</p>${btn('다시 확인')}</section>`;
    const rows = fs.list.slice(0, 5).map(x => {
      const tag = x.hi ? ' <i class="aui-chip up">신고가</i>' : x.low ? ' <i class="aui-chip">호가보다 낮음</i>' : '';
      return `<button type="button" class="aui-fr" data-focus="${esc(x.id)}"><span class="aui-frn"><b>${esc(x.name)}</b><small>${esc(`${x.g}㎡ ${x.loc}`.trim())}</small></span>` +
        `<span class="aui-frp">${x.sp ? `<span>매매 <b>${eok(x.sp)}</b> <em>${md(x.sd)}</em>${tag}</span>` : ''}${x.rp ? `<span>전세 <b>${eok(x.rp)}</b> <em>${md(x.rd)}</em></span>` : ''}</span></button>`;
    }).join('');
    return `<section class="aui-card aui-fresh">${head(`<span class="aui-fc">${fs.list.length}곳</span>`)}<div class="aui-frs">${rows}</div>` +
      (fs.list.length > 5 ? `<p class="aui-fn">그 밖에 ${fs.list.length - 5}곳</p>` : '') +
      `<div class="aui-fb"><small>${agoTxt(fs.t)} 확인</small><span><button type="button" class="aui-mini" data-fresh-all>전체 보기</button> <button type="button" class="aui-mini on" data-fresh-seen>확인했어요</button></span></div></section>`;
  }
  function hogaCard(d) {
    const tt = d.n, td = d.n - d.empty, st2 = d.svTotal, sd = d.svDone, tot = tt + st2, done = td + sd, pct = tot ? Math.round(done / tot * 100) : 0;
    const mn = d.m0 ? monthLabel(d.T, d.m0) : '이번 달', ym = new Date().getFullYear() * 100 + new Date().getMonth() + 1;
    if (!tot) return `<section class="aui-card aui-hp"><div class="aui-fh"><b>${mn} 호가 입력 진행</b></div><p class="aui-fn">단지를 담거나 전수조사를 시작하면 호가를 얼마나 적었는지 여기서 보여 드려요.</p></section>`;
    const bar = (nm, a, b) => `<div class="aui-hb"><span>${nm}</span><b>${a}<small> / ${b}</small></b><i><u style="width:${b ? Math.round(a / b * 100) : 0}%"></u></i></div>`;
    const note = d.m0 && d.m0 !== ym ? `<small class="aui-fn">이번 달(${ym % 100}월) 칸은 아직 없어요. 지금은 ${mn} 기록 기준이에요.</small>` : '';
    const act = tt - td > 0 ? `<button type="button" class="aui-mini on" data-hp-empty>비어 있는 단지 이어서 적기 (${tt - td}곳)</button>` : (st2 - sd > 0 ? `<button type="button" class="aui-mini on" data-go="survey">전수조사 이어서 적기 (${st2 - sd}곳)</button>` : '<small class="aui-fn">모두 적었어요. 수고하셨어요.</small>');
    return `<section class="aui-card aui-hp"><div class="aui-fh"><b>${mn} 호가 입력 진행</b></div><div class="aui-hpb">${ring(86, pct, 9, pct + '%')}<div class="aui-hbs">${tt ? bar('내 트래킹', td, tt) : ''}${st2 ? bar('전수조사', sd, st2) : ''}</div></div>${note}<div class="aui-fb">${act}</div></section>`;
  }
  function onelineCard(d) {
    if (!d.n) return `<button type="button" class="aui-card aui-one" data-act="find"><span class="aui-ol">오늘의 한 줄 요약</span><b>아직 담은 단지가 없어요</b><small>단지를 담으면 오늘의 변화를 한 문장으로 알려 드려요.</small></button>`;
    const fs = freshState(), same = d.chs.length - d.up - d.down;
    const main = d.chs.length ? `담은 ${d.n}단지 중 <span class="up">${d.up}곳 올랐고</span> <span class="down">${d.down}곳 내렸어요</span>${same > 0 ? ` <span class="aui-sm">(${same}곳은 그대로)</span>` : ''}.` : `담은 ${d.n}단지 — 두 달 이상 호가를 적으면 오르고 내린 곳을 알려 드려요.`;
    const bits = [];
    if (d.chs.length) bits.push(`${monthLabel(d.T, d.m1)} → ${monthLabel(d.T, d.m0)} 호가 기준`);
    if (fs) bits.push(fs.list.length ? `새 실거래 ${fs.list.length}곳${fs.live ? '' : ` (${agoTxt(fs.t)} 확인)`}` : '새 실거래 없음');
    if (d.empty > 0 && d.m0) bits.push(`${monthLabel(d.T, d.m0)} 호가 빈 단지 ${d.empty}곳`);
    return `<button type="button" class="aui-card aui-one" data-go="tracking"><span class="aui-ol">오늘의 한 줄 요약</span><b>${main}</b>${bits.length ? `<small>${bits.join(' · ')}</small>` : ''}</button>`;
  }
  const backupCard = () => '<section class="aui-card aui-bk"><div class="aui-fh"><b>백업·동기화 상태</b><span id="auiBkLv" class="aui-fc"></span></div><div id="auiBkRows" class="aui-bkrows"><p class="aui-fn">확인 중…</p></div>' +
    '<div class="aui-bkb"><button type="button" class="aui-mini on" data-bk-now>지금 백업</button><button type="button" class="aui-mini" data-bk-sync>동기화 설정</button><button type="button" class="aui-mini" data-bk-open>안전 보관 열기</button></div></section>';
  async function backupFill() {
    const seq = ++bkSeq; if (!$('auiBkRows')) return;
    try {
      const h = (typeof Safety !== 'undefined' && Safety.health) ? await Safety.health() : { level: 'off', label: '', items: [] };
      if (seq !== bkSeq || !$('auiBkRows')) return;
      const rows = (h.items || []).map(x => ({ name: x.name, level: x.level, text: x.text }));
      let c = null; try { c = Store.get('autosync.cfg', null); } catch (e) { /* 무시 */ }
      if (!c || (!c.last && !c.mode)) rows.push({ name: '기기 간 자동 동기화', level: 'off', text: '아직 연결하지 않았어요 (선택)' });
      else if (c.on === 0) rows.push({ name: '기기 간 자동 동기화', level: 'warn', text: '꺼져 있어요' });
      else if (!c.last) rows.push({ name: '기기 간 자동 동기화', level: 'warn', text: '아직 동기화한 적이 없어요' });
      else { const dd = (Date.now() - c.last) / 864e5; rows.push({ name: '기기 간 자동 동기화', level: dd > 7 ? 'bad' : dd > 2 ? 'warn' : 'ok', text: `마지막 ${agoTxt(c.last)}` }); }
      $('auiBkLv').innerHTML = `<i class="aui-dot ${h.level === 'ok' ? 'ok' : h.level === 'warn' ? 'warn' : h.level === 'bad' ? 'bad' : ''}"></i> ${esc(h.label || '')}`;
      $('auiBkRows').innerHTML = rows.map(r => `<div class="aui-bkr"><i class="aui-dot ${r.level}"></i><span><b>${esc(r.name)}</b><small>${esc(r.text)}</small></span></div>`).join('') || '<p class="aui-fn">확인할 곳이 없어요.</p>';
    } catch (e) { /* 무시 */ }
  }
  async function backupNow() {
    if (bkBusy || typeof Safety === 'undefined' || !Safety.snapshot) return;
    bkBusy = true; const b = document.querySelector('[data-bk-now]'); if (b) { b.disabled = true; b.textContent = '저장 중…'; }
    try { await Safety.snapshot(); } catch (e) { /* 무시 */ }
    bkBusy = false; if (curId === 'today') renderToday();
  }
  function openTrackingShow(v) {
    go('tracking');
    setTimeout(() => { try { const sel = $('trkShow'); if (sel && [...sel.options].some(o => o.value === v)) { sel.value = v; if (typeof Tracking !== 'undefined') Tracking.render(); } } catch (e) { /* 무시 */ } }, 250);
  }

  /* ── 2차 추가 카드: 새 실거래와 같은 "읽기" 결과를 쓰는 카드 3종 (전저점 대비 상승 · 최근 거래 소식 · 랜드마크 현황) ── */
  const lsGet = (k, d) => { try { const o = JSON.parse(localStorage.getItem(k) || 'null'); return o == null ? d : o; } catch (e) { return d; } };
  const lsPut = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 무시 */ } };
  const WKEY = 'apt.aui.watch', GKEY = 'apt.aui.graph', LKEY = 'apt.aui.land';
  const trkHead = (title, r) => `<div class="aui-fh"><b>${title}</b>${r || ''}</div>`;
  /** 담은 단지가 없거나 아직 실거래를 안 읽었으면 안내 카드를, 아니면 '' 를 돌려줌 */
  function trkPrompt(d, title, cls, fs, field) {
    if (!d.n) return `<section class="aui-card ${cls}">${trkHead(title)}<p class="aui-fn">단지를 담으면 여기서 보여 드려요.</p></section>`;
    if (!fs || !Array.isArray(fs[field])) return `<section class="aui-card ${cls}">${trkHead(title)}<p class="aui-fn">${freshBusy ? '담은 단지의 실거래를 읽고 있어요…' : '담은 단지의 실거래를 읽어야 볼 수 있어요.'}</p><button type="button" class="aui-mini on" data-fresh-check${freshBusy ? ' disabled' : ''}>${freshBusy ? '읽는 중…' : '실거래 읽기'}</button></section>`;
    return '';
  }
  const fullD = (d) => `${String(d).slice(2, 4)}.${String(d).slice(4, 6)}.${String(d).slice(6, 8)}`;
  function riseCard(d) {
    const fs = freshState(), pr = trkPrompt(d, '전저점 대비 상승 TOP', 'aui-rise', fs, 'rise'); if (pr) return pr;
    const rows = fs.rise.slice(0, 5).map(x => `<button type="button" class="aui-fr" data-focus="${esc(x.id)}"><span class="aui-frn"><b>${esc(x.name)}</b><small>${esc(`${x.g}㎡ ${x.loc}`.trim())}</small></span>` +
      `<span class="aui-frp"><span><i class="aui-chip up">▲ ${x.rise >= 100 ? x.rise.toFixed(0) : x.rise.toFixed(1)}%</i></span><span>${eok(x.tr)} → <b>${eok(x.p)}</b></span></span></button>`).join('');
    return `<section class="aui-card aui-rise">${trkHead('전저점 대비 상승 TOP', `<span class="aui-fc">${agoTxt(fs.t)} 확인</span>`)}` +
      (rows ? `<div class="aui-frs">${rows}</div>` : '<p class="aui-fn">전저점이 계산된 단지가 아직 없어요.</p>') +
      `<div class="aui-fb"><small>전저점 = 2020년 이후 가장 낮은 매매 실거래(직거래 제외)</small><button type="button" class="aui-mini" data-fresh-check${freshBusy ? ' disabled' : ''}>${freshBusy ? '확인 중…' : '다시 확인'}</button></div></section>`;
  }
  function recentCard(d) {
    const fs = freshState(), pr = trkPrompt(d, '최근 거래 소식', 'aui-recent', fs, 'recent'); if (pr) return pr;
    const rows = fs.recent.slice(0, 8).map(x => `<button type="button" class="aui-fr" data-focus="${esc(x.id)}"><span class="aui-frn"><b>${esc(x.name)}</b><small>${esc(`${x.g}㎡ ${x.loc}`.trim())}</small></span>` +
      `<span class="aui-frp"><span>${x.k === 's' ? '매매' : '전세'} <b>${eok(x.p)}</b>${x.f ? ` · ${x.f}층` : ''}</span><span><em>${fullD(x.d)}</em></span></span></button>`).join('');
    return `<section class="aui-card aui-recent">${trkHead('최근 거래 소식', `<span class="aui-fc">${agoTxt(fs.t)} 확인</span>`)}` +
      (rows ? `<div class="aui-frs">${rows}</div>` : '<p class="aui-fn">최근 실거래가 없어요.</p>') +
      `<div class="aui-fb"><small>담은 단지의 가장 최근 매매·전세 거래예요</small><button type="button" class="aui-mini" data-fresh-check${freshBusy ? ' disabled' : ''}>${freshBusy ? '확인 중…' : '다시 확인'}</button></div></section>`;
  }

  /* 랜드마크 현황 — 랜드마크 탭(Land)에 올려 둔 단지 중 가장 높은 등급을 보여 줌 */
  let landBusy = false, landAt = 0;
  const lmList = () => { try { return typeof Land !== 'undefined' && Land.all ? Land.all() : []; } catch (e) { return []; } };
  function lmRow(l) {
    const rl = typeof Real !== 'undefined' ? Real.get(l.id) : null; if (!rl) return null;
    const q = Kit.quote(l), T = TR(), tr = T && T.has(l.id) ? T.rec(l.id) : null;
    const v = q && q.s != null ? q.s : (rl.sale ? rl.sale.price : null), peak = tr && tr.peakO != null ? tr.peakO : (rl.peak ? rl.peak.price : null);
    const dv = q && q.s != null ? q.s : Data.refPrice(rl);          // 하락률: 내 호가, 없으면 최근 월평균
    return { id: l.id, name: l.name, sgg: l.sgg || '', g: l.g, v, quoted: !!(q && q.s != null), peak, drop: dv && peak ? (dv / peak - 1) * 100 : null };
  }
  function landState() {
    const all = lmList(); if (!all.length) return { none: 1 };
    const g0 = all[0].grade, top = all.filter(l => l.grade === g0), ids = new Set(top.map(l => l.id));
    const counts = CONFIG.GRADES.map(g => [g.k, all.filter(l => l.grade === g.k).length]).filter(c => c[1]);
    let o, live = false;
    if (top.every(l => Real.get(l.id))) { if (!landAt) landAt = Date.now(); o = { t: landAt, g0, rows: top.map(lmRow).filter(Boolean) }; lsPut(LKEY, o); live = true; }
    else { o = lsGet(LKEY, null); if (o && o.g0 !== g0) o = null; }
    return { g0, counts, total: top.length, live, t: o ? o.t : 0, rows: o ? o.rows.filter(r => ids.has(r.id)) : null };
  }
  async function landLoad() {
    if (landBusy) return; const all = lmList(); if (!all.length) return;
    landBusy = true; renderToday();
    try { const g0 = all[0].grade; await Real.load(all.filter(l => l.grade === g0).map(l => ({ id: l.id, code: l.code, key: l.key, g: l.g }))); } catch (e) { /* 무시 */ }
    landBusy = false; landAt = Date.now(); landState(); if (curId === 'today') renderToday();
  }
  function landmarkCard() {
    const ls = landState(), head = (r) => trkHead('랜드마크 현황', r);
    if (ls.none) return `<section class="aui-card aui-lm">${head()}<p class="aui-fn">랜드마크 탭에서 대표 단지를 올려 두면 여기서 현황을 볼 수 있어요.</p><button type="button" class="aui-mini on" data-go="land">랜드마크 탭 열기</button></section>`;
    const gname = (CONFIG.GRADES.find(g => g.k === ls.g0) || {}).name || ls.g0, cnt = ls.counts.map(c => `${c[0]} ${c[1]}`).join(' · ');
    const btn = (t) => `<button type="button" class="aui-mini on" data-lm-load${landBusy ? ' disabled' : ''}>${landBusy ? '읽는 중…' : t}</button>`;
    if (!ls.rows) return `<section class="aui-card aui-lm">${head(`<span class="aui-fc">${esc(cnt)}</span>`)}<p class="aui-fn">${esc(gname)} ${ls.total}곳의 현재 가격과 전고점을 읽어야 볼 수 있어요.</p>${btn('현황 읽기')}</section>`;
    const rows = ls.rows.slice().sort((a, b) => (b.drop == null ? -1e9 : b.drop) - (a.drop == null ? -1e9 : a.drop));
    const near = rows.filter(r => r.drop != null && r.drop >= -3).length, below = rows.filter(r => r.drop != null && r.drop < -3).length;
    const list = rows.slice(0, 5).map(r => `<button type="button" class="aui-fr" data-go="land"><span class="aui-frn"><b>${esc(r.name)}</b><small>${esc(`${r.g}㎡ ${r.sgg}`.trim())}</small></span>` +
      `<span class="aui-frp"><span><b>${r.v ? eok(r.v) : '-'}</b> <em>${r.quoted ? '호가' : '실거래'}</em></span>${r.drop == null ? '' : `<span><i class="aui-chip ${r.drop >= -3 ? 'up' : 'down'}">${r.drop >= 0 ? '전고점' : '전고 대비 ' + r.drop.toFixed(1) + '%'}</i></span>`}</span></button>`).join('');
    return `<section class="aui-card aui-lm">${head(`<span class="aui-fc">${esc(cnt)}</span>`)}<p class="aui-fn">${esc(gname)} ${rows.length}곳 중 전고점 −3% 이내 <b>${near}</b>곳 · 그 아래 <b>${below}</b>곳</p>` +
      `<div class="aui-frs">${list}</div>${rows.length > 5 ? `<p class="aui-fn">그 밖에 ${rows.length - 5}곳</p>` : ''}` +
      `<div class="aui-fb"><small>${ls.t ? agoTxt(ls.t) + ' 확인' : ''}</small><span><button type="button" class="aui-mini" data-go="land">전체 보기</button> ${btn('다시 확인')}</span></div></section>`;
  }

  /* ── 관심 단지 실거래(최대 5개) · 관심 단지 그래프(1개) ──
     앱을 켤 때마다 파일을 받지 않도록, 단지를 고르거나 [새로고침]을 누를 때만 읽고 요약을 이 기기에 기억해 둠 */
  const cxId = (x) => `${x.code}|${x.key}#${x.g}`;
  const dMs = (d) => new Date(Math.floor(d / 10000), Math.floor(d / 100) % 100 - 1, d % 100).getTime();
  const WIN = { 1: 12, 3: 36, 5: 60 };
  async function fetchCx(x) {
    const y = new Date().getFullYear(), tr = await Data.complexTrades(x.code, x.key, x.g, y - 5, y);
    const f = (a) => a.map(t => [t.d, t.price, t.floor == null ? 0 : t.floor, t.direct ? 1 : 0]);
    return { t: Date.now(), sale: f(tr.sale), rent: f(tr.rent) };
  }
  function monthAvg(arr, skipDirect) {
    const n = new Date(), base = n.getFullYear() * 12 + n.getMonth(), sum = Array(60).fill(0), cnt = Array(60).fill(0);
    arr.forEach(r => { if (skipDirect && r[3]) return; const i = 59 - (base - (Math.floor(r[0] / 10000) * 12 + (Math.floor(r[0] / 100) % 100) - 1)); if (i >= 0 && i < 60) { sum[i] += r[1]; cnt[i]++; } });
    return sum.map((v, i) => (cnt[i] ? Math.round(v / cnt[i]) : null));
  }
  function summarize(raw) {
    const kind = (arr, skip) => { const a = skip ? arr.filter(r => !r[3]) : arr; return { last: a[a.length - 1] || null, prev: a[a.length - 2] || null, mon: monthAvg(arr, skip), recent: arr.slice(-5).reverse() }; };
    return { t: raw.t, sale: kind(raw.sale, true), rent: kind(raw.rent, false) };
  }
  const fillSeries = (a) => { const out = []; let last = null; a.forEach(v => { if (v != null) last = v; if (last != null) out.push(last); }); return out; };
  let wBusy = false, gBusy = false, gHit = [];
  const wExp = new Set();
  async function watchRefresh(only) {
    if (wBusy) return; wBusy = true; if (curId === 'today') renderToday();
    const cache = lsGet(WKEY, {});
    try { for (const w of (only ? [only] : st.watch)) { try { cache[cxId(w)] = summarize(await fetchCx(w)); lsPut(WKEY, cache); } catch (e) { /* 이 단지는 건너뜀 */ } } } finally { wBusy = false; }
    if (curId === 'today') renderToday();
  }
  async function graphRefresh() {
    if (gBusy || !st.graph) return; gBusy = true; if (curId === 'today') renderToday();
    try { const raw = await fetchCx(st.graph); lsPut(GKEY, Object.assign({ id: cxId(st.graph) }, raw)); } catch (e) { /* 무시 */ }
    gBusy = false; if (curId === 'today') renderToday();
  }
  const seg = (attr, cur, opts) => `<span class="aui-seg">${opts.map(([v, t]) => `<button type="button" ${attr}="${v}" class="${String(cur) === String(v) ? 'on' : ''}">${t}</button>`).join('')}</span>`;
  function watchCard() {
    const o = st.wopt, cache = lsGet(WKEY, {}), head = `<div class="aui-fh"><b>관심 단지 실거래</b><span class="aui-fc">${st.watch.length} / 5</span></div>`;
    if (!st.watch.length) return `<section class="aui-card aui-wl">${head}<p class="aui-fn">자주 보는 단지를 최대 5개까지 골라 두면 최근 실거래를 한눈에 볼 수 있어요. 평형도 직접 정해요.</p><button type="button" class="aui-mini on" data-wedit>단지 고르기</button></section>`;
    const win = WIN[o.range];
    const rows = st.watch.map(w => {
      const id = cxId(w), c = cache[id], nm = `<span class="aui-frn"><b>${esc(w.name)}</b><small>${esc(`${w.g}㎡ ${w.sgg} ${w.dong}`.trim())}</small></span>`;
      if (!c) return `<div class="aui-wr"><div class="aui-wrh">${nm}<span class="aui-fn">아직 읽지 않았어요</span></div></div>`;
      const k = c[o.kind], last = k.last;
      if (!last) return `<div class="aui-wr"><div class="aui-wrh">${nm}<span class="aui-fn">${o.kind === 'sale' ? '매매' : '전세'} 거래가 없어요</span></div></div>`;
      const prev = k.prev, ch = prev && prev[1] ? (last[1] - prev[1]) / prev[1] * 100 : null, cls = ch == null ? '' : ch > 0 ? 'up' : ch < 0 ? 'down' : '';
      const wv = k.mon.slice(-win), nn = wv.filter(v => v != null), pp = nn.length >= 2 ? (nn[nn.length - 1] - nn[0]) / nn[0] * 100 : null, pc = pp == null ? '' : pp > 0 ? 'up' : pp < 0 ? 'down' : '';
      const open = wExp.has(id);
      return `<div class="aui-wr${open ? ' open' : ''}"><button type="button" class="aui-wrh" data-wx="${esc(id)}" aria-expanded="${open}">${nm}` +
        `<span class="aui-wsp ${pc}">${spark(fillSeries(wv), 64, 28, 1.8, false)}<small>${o.range}년 ${pp == null ? '—' : sgn(pp)}</small></span>` +
        `<span class="aui-wpr"><b>${eok(last[1])}</b><span><i class="aui-chip ${cls}">${ch == null ? '—' : (ch > 0 ? '▲' : ch < 0 ? '▼' : '') + Math.abs(ch).toFixed(1) + '%'}</i></span><em>${fullD(last[0])}</em></span></button>` +
        (open ? `<ul class="aui-wrc">${k.recent.map(r => `<li><span>${fullD(r[0])}</span><span>${r[2] ? r[2] + '층' : '-'}</span><b>${eok(r[1])}</b>${r[3] ? '<i class="aui-chip">직거래</i>' : ''}</li>`).join('')}</ul>` : '') + '</div>';
    }).join('');
    const ts = st.watch.map(w => (cache[cxId(w)] || {}).t).filter(Boolean), oldest = ts.length ? Math.min(...ts) : 0;
    return `<section class="aui-card aui-wl">${head}<div class="aui-wctl">${seg('data-wk', o.kind, [['sale', '매매'], ['rent', '전세']])}${seg('data-wr', o.range, [[1, '1년'], [3, '3년'], [5, '5년']])}</div>` +
      `<div class="aui-wrs">${rows}</div><p class="aui-fn">${o.kind === 'sale' ? '매매는 직거래를 뺀 최근 거래예요. 단지를 누르면 최근 5건이 펼쳐져요.' : '전세는 보증금 기준이에요. 단지를 누르면 최근 5건이 펼쳐져요.'}</p>` +
      `<div class="aui-fb"><small>${oldest ? agoTxt(oldest) + ' 읽음' : ''}</small><span><button type="button" class="aui-mini" data-wedit>단지 고르기</button> <button type="button" class="aui-mini on" data-wref${wBusy ? ' disabled' : ''}>${wBusy ? '읽는 중…' : '새로고침'}</button></span></div></section>`;
  }

  /* 그래프: 점 = 개별 거래, 선 = 월 평균 (매매는 직거래를 뺌), 점선 = 내 호가(트래킹에 담은 단지만) */
  const GW = 326, GH = 190;
  function niceTicks(mn, mx, n) {
    const span = (mx - mn) || mx * .1 || 1, raw = span / n, mag = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / mag, step = (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * mag, out = [];
    for (let v = Math.floor(mn / step) * step; v <= mx + step * .5; v += step) out.push(Math.round(v));
    return out;
  }
  const axLab = (v) => { const e = v / 10000; return (Math.abs(e - Math.round(e)) < 1e-6 ? String(Math.round(e)) : e.toFixed(1)) + '억'; };
  function graphSvg(raw, o, ask) {
    const L = 40, R = 8, Tp = 10, B = 22, now = Date.now(), start = now - o.range * 365.25 * 864e5;
    const mk = (arr, skip) => arr.map(r => ({ t: dMs(r[0]), p: r[1], f: r[2], x: r[3], d: r[0] })).filter(r => r.t >= start && (o.direct || !(skip && r.x)));
    const S = mk(raw.sale, true), Rn = mk(raw.rent, false), A = o.ask && ask ? ask : null;
    const vals = [...S, ...Rn].map(r => r.p).concat(A ? [...A.s, ...A.r].map(r => r.p) : []);
    if (!vals.length) return null;
    let mn = Math.min(...vals), mx = Math.max(...vals); const pad = ((mx - mn) || mx * .1) * .08; mn -= pad; mx += pad;
    const ticks = niceTicks(mn, mx, 4), y0 = ticks[0], y1 = ticks[ticks.length - 1];
    const X = (t) => L + (t - start) / (now - start) * (GW - L - R), Y = (p) => Tp + (1 - (p - y0) / (y1 - y0)) * (GH - Tp - B);
    const avg = (pts) => { const m = new Map(); pts.filter(r => !r.x).forEach(r => { const k = Math.floor(r.d / 100), a = m.get(k) || [0, 0]; a[0] += r.p; a[1]++; m.set(k, a); }); return [...m.entries()].sort((a, b) => a[0] - b[0]).map(([k, a]) => ({ t: Math.min(dMs(k * 100 + 15), now), p: a[0] / a[1] })); };
    const path = (pts) => 'M' + pts.map(r => `${X(r.t).toFixed(1)} ${Y(r.p).toFixed(1)}`).join(' L');
    const hit = [], kn = { s: '매매', r: '전세' };
    const dots = (pts, k) => pts.map(r => { const x = X(r.t), y = Y(r.p); hit.push({ x, y, txt: `${fullD(r.d)} · ${kn[k]} ${eok(r.p)}${r.f ? ` · ${r.f}층` : ''}${r.x ? ' · 직거래' : ''}` });
      return k === 's' ? (r.x ? `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3" class="gd-sd"/>` : `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.3" class="gd-s"/>`) : `<rect x="${(x - 2.2).toFixed(1)}" y="${(y - 2.2).toFixed(1)}" width="4.4" height="4.4" class="gd-r"/>`; }).join('');
    const grid = ticks.map(v => `<line x1="${L}" x2="${GW - R}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" class="g-grid"/><text x="${L - 5}" y="${(Y(v) + 3.5).toFixed(1)}" text-anchor="end" class="g-tx">${axLab(v)}</text>`).join('');
    const xs = [];
    if (o.range === 1) { for (let i = 0; i <= 4; i++) { const dt = new Date(now); dt.setDate(1); dt.setMonth(dt.getMonth() - 12 + i * 3); xs.push([dt.getTime(), `${dt.getMonth() + 1}월`]); } }
    else { for (let yy = new Date(start).getFullYear() + 1; yy <= new Date().getFullYear(); yy++) xs.push([new Date(yy, 0, 1).getTime(), `${String(yy).slice(2)}년`]); }
    const xl = xs.filter(a => a[0] >= start && a[0] <= now).map(a => `<line x1="${X(a[0]).toFixed(1)}" x2="${X(a[0]).toFixed(1)}" y1="${GH - B}" y2="${GH - B + 3}" class="g-grid"/><text x="${X(a[0]).toFixed(1)}" y="${GH - 6}" text-anchor="middle" class="g-tx">${a[1]}</text>`).join('');
    const aS = avg(S), aR = avg(Rn);
    const lines = (aR.length > 1 ? `<path d="${path(aR)}" class="gl-r"/>` : '') + (aS.length > 1 ? `<path d="${path(aS)}" class="gl-s"/>` : '') +
      (A && A.s.length > 1 ? `<path d="${path(A.s)}" class="ga-s"/>` : '') + (A && A.r.length > 1 ? `<path d="${path(A.r)}" class="ga-r"/>` : '');
    const svg = `<svg class="aui-gsvg" data-gsvg viewBox="0 0 ${GW} ${GH}" width="100%" role="img" aria-label="실거래 산점도와 월 평균선">${grid}${xl}${dots(Rn, 'r')}${dots(S, 's')}${lines}<g id="auiGMark"></g></svg>`;
    const rows = [...S.map(r => ['매매', r]), ...Rn.map(r => ['전세', r])].sort((a, b) => b[1].d - a[1].d).slice(0, 10);
    return { svg, hit, rows, nS: S.length, nR: Rn.length };
  }
  function graphCard() {
    const g = st.graph, head = `<div class="aui-fh"><b>관심 단지 그래프</b>${g ? `<span class="aui-fc">${esc(`${g.g}㎡`)}</span>` : ''}</div>`;
    if (!g) return `<section class="aui-card aui-gc">${head}<p class="aui-fn">단지 1개를 골라 두면 매매·전세 실거래를 점으로, 월 평균을 선으로 그려 드려요.</p><button type="button" class="aui-mini on" data-gedit>단지 고르기</button></section>`;
    const id = cxId(g), raw = lsGet(GKEY, null), btn = `<button type="button" class="aui-mini on" data-gref${gBusy ? ' disabled' : ''}>${gBusy ? '읽는 중…' : '새로고침'}</button>`;
    const title = `<div class="aui-gt1"><b>${esc(g.name)}</b><small>${esc(`${g.sgg} ${g.dong}`.trim())}</small></div>`;
    if (!raw || raw.id !== id) return `<section class="aui-card aui-gc">${head}${title}<p class="aui-fn">${gBusy ? '실거래를 읽고 있어요…' : '아직 실거래를 읽지 않았어요.'}</p><div class="aui-fb"><button type="button" class="aui-mini" data-gedit>단지 바꾸기</button>${btn}</div></section>`;
    const T = TR(), tracked = !!(T && T.has && T.has(id));
    let ask = null;
    if (tracked) { try { const qs = (T.rec(id) || {}).quotes || {}, pt = (f) => Object.keys(qs).map(Number).filter(m => qs[m] && qs[m][f] != null).sort((a, b) => a - b).map(m => ({ t: Math.min(dMs(m * 100 + 15), Date.now()), p: qs[m][f] })); ask = { s: pt('s'), r: pt('r') }; } catch (e) { ask = null; } }
    const o = { range: g.range, direct: g.direct, ask: g.ask }, res = graphSvg(raw, o, ask);
    gHit = res ? res.hit : [];
    const chips = seg('data-gr', g.range, [[1, '1년'], [3, '3년'], [5, '5년']]);
    const ck = `<label class="aui-ck2"><input type="checkbox" data-gd${g.direct ? ' checked' : ''}> 직거래 포함</label>` + (tracked ? `<label class="aui-ck2"><input type="checkbox" data-ga${g.ask ? ' checked' : ''}> 내 호가</label>` : '');
    const legend = `<div class="aui-gleg"><span><i class="gk gk-s"></i>매매</span><span><i class="gk gk-r"></i>전세</span><span><i class="gk gk-l"></i>월 평균</span>${g.direct ? '<span><i class="gk gk-sd"></i>직거래</span>' : ''}${g.ask && tracked ? '<span><i class="gk gk-a"></i>내 호가</span>' : ''}</div>`;
    const tbl = res ? `<details class="aui-gtb"><summary>최근 거래 표로 보기</summary><table><tbody>${res.rows.map(([k, r]) => `<tr><td>${fullD(r.d)}</td><td>${k}</td><td>${r.f ? r.f + '층' : '-'}</td><td><b>${eok(r.p)}</b>${r.x ? ' 직거래' : ''}</td></tr>`).join('')}</tbody></table></details>` : '';
    return `<section class="aui-card aui-gc">${head}${title}<div class="aui-wctl">${chips}</div><div class="aui-wctl">${ck}</div>` +
      (res ? `<div class="aui-gwrap">${res.svg}</div>${legend}<div class="aui-gread" id="auiGRead" aria-live="polite">점을 누르면 거래 내용이 보여요 · 매매 ${res.nS}건 · 전세 ${res.nR}건</div>${tbl}` : '<p class="aui-fn">이 기간에는 거래가 없어요. 기간을 늘려 보세요.</p>') +
      `<div class="aui-fb"><small>${agoTxt(raw.t)} 읽음</small><span><button type="button" class="aui-mini" data-gedit>단지 바꾸기</button> ${btn}</span></div></section>`;
  }

  /* 단지 고르기 창 (검색 → 평형 → 담기). mode: 'watch' 최대 5개 / 'graph' 1개 */
  let pend = null;
  function openCxPick(mode) {
    pend = null;
    showSheet(`<div class="aui-ph"><b>${mode === 'watch' ? '관심 단지 고르기' : '그래프로 볼 단지'}</b><button type="button" data-close aria-label="닫기">${ic('x', 20)}</button></div>` +
      '<div class="aui-gh" id="auiWHint"></div><div id="auiWList"></div><div class="aui-gh">단지 이름으로 찾기</div>' +
      '<div class="aui-fsearch"><input id="auiWQ" type="search" placeholder="예) 래미안 퍼스티지" autocomplete="off"></div><div id="auiWPick"></div>' +
      '<div class="aui-foot"><button type="button" data-close>닫기</button></div>');
    const body = $('auiPBody'), list = () => (mode === 'watch' ? st.watch : (st.graph ? [st.graph] : []));
    const draw = () => {
      $('auiWHint').textContent = mode === 'watch' ? `담은 단지 ${st.watch.length} / 5 · 같은 단지도 평형이 다르면 따로 담아요` : '단지 1개만 볼 수 있어요. 새로 고르면 바뀌어요.';
      $('auiWList').innerHTML = list().length ? list().map(w => `<div class="aui-crow"><span class="aui-cn">${esc(w.name)} <small>${esc(`${w.g}㎡ ${w.sgg} ${w.dong}`.trim())}</small></span><button type="button" data-wrm="${esc(cxId(w))}" aria-label="빼기">✕</button></div>`).join('') : '<p class="aui-none" style="margin:4px 0">아직 없어요.</p>';
    };
    draw();
    body.onclick = async (e) => {
      const rm = e.target.closest('[data-wrm]');
      if (rm) {
        if (mode === 'watch') { st.watch = st.watch.filter(w => cxId(w) !== rm.dataset.wrm); const c = lsGet(WKEY, {}); delete c[rm.dataset.wrm]; lsPut(WKEY, c); wExp.delete(rm.dataset.wrm); }
        else { st.graph = null; try { localStorage.removeItem(GKEY); } catch (x) { /* 무시 */ } }
        save(); draw(); if (curId === 'today') renderToday(); return;
      }
      if (e.target.closest('[data-wadd]') && pend) {
        const x = pend.x, g = +$('auiWG').value; if (!g) return;
        const item = { code: x.code, key: x.key, g, name: x.name, sgg: x.sgg, dong: x.dong };
        if (mode === 'watch') {
          if (st.watch.some(w => cxId(w) === cxId(item))) { if (U.toast) U.toast('이미 담은 단지·평형이에요'); return; }
          if (st.watch.length >= 5) { if (U.toast) U.toast('5개를 모두 채웠어요. 하나를 먼저 빼 주세요'); return; }
          st.watch.push(item);
        } else st.graph = Object.assign(item, { range: 3, direct: 0, ask: 0 });
        save(); $('auiWPick').innerHTML = '<p class="aui-fn">실거래를 읽는 중이에요…</p>'; pend = null; $('auiWQ').value = ''; draw();
        try { const raw = await fetchCx(item); if (mode === 'watch') { const c = lsGet(WKEY, {}); c[cxId(item)] = summarize(raw); lsPut(WKEY, c); } else lsPut(GKEY, Object.assign({ id: cxId(item) }, raw)); } catch (x) { /* 나중에 새로고침 */ }
        if ($('auiWPick')) $('auiWPick').innerHTML = '<p class="aui-fn">담았어요. 닫으면 홈에서 볼 수 있어요.</p>';
        if (curId === 'today') renderToday();
      }
    };
    Finder.attach($('auiWQ'), async (x) => {
      pend = { x }; const box = $('auiWPick'); box.innerHTML = '<p class="aui-fn">평형을 찾는 중이에요…</p>';
      try {
        const a = await Finder.areas(x.code, x.key);
        if (!pend || pend.x !== x) return;
        if (!a.list.length) { box.innerHTML = '<p class="aui-fn">이 단지는 실거래가 아직 없어요.</p>'; return; }
        const full = mode === 'watch' && st.watch.length >= 5;
        box.innerHTML = `<div class="aui-pickc"><b>${esc(x.name)}</b><small>${esc(`${x.sido} ${x.sgg} ${x.dong}`)}</small><label class="aui-slot"><span>평형</span><select id="auiWG">${a.html}</select></label>` +
          `<button type="button" class="aui-mini on" data-wadd${full ? ' disabled' : ''}>${full ? '5개가 가득 찼어요' : (mode === 'watch' ? '이 단지 담기' : '이 단지로 그래프 보기')}</button></div>`;
        if (a.best != null) $('auiWG').value = String(a.best);
      } catch (err) { box.innerHTML = '<p class="aui-fn">평형을 읽지 못했어요. 다시 눌러 보세요.</p>'; }
    });
  }

  /* ── 3차 추가 카드: 직접 입력하는 카드 (빠른 메모 · 오늘 할 일 · 오늘의 부동산 용어 · 이번 주 일정표 · 오늘 임장 지도) ──
     입력한 내용은 이 기기(apt.aui.v1)에 저장되고 백업에도 들어감. 좌표는 저장하지 않고 지도를 열 때마다 다시 찾음(카카오 정책) */
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  const ymdOf = (dt) => dt.getFullYear() * 10000 + (dt.getMonth() + 1) * 100 + dt.getDate();
  const dtOf = (n) => new Date(Math.floor(n / 10000), Math.floor(n / 100) % 100 - 1, n % 100);
  const DOWN = ['일', '월', '화', '수', '목', '금', '토'];
  const EVK = [['imjang', '임장'], ['pay', '계약·납부'], ['loan', '대출·전세'], ['etc', '기타']];
  const kName = (k) => (EVK.find(x => x[0] === k) || EVK[3])[1];
  let memoMore = false, termShift = 0, wkOff = 0, evCx = null;

  /* 빠른 메모 */
  function memoCard() {
    const n = st.notes, list = memoMore ? n : n.slice(0, 3);
    const rows = list.map(x => { const d = new Date(x.t); return `<div class="aui-nt"><span class="aui-nd">${d.getMonth() + 1}.${d.getDate()}</span><span class="aui-nx">${esc(x.x)}</span><button type="button" data-memo-rm="${x.t}" aria-label="지우기">✕</button></div>`; }).join('');
    return `<section class="aui-card aui-memo"><div class="aui-fh"><b>빠른 메모</b><span class="aui-fc">${n.length}개</span></div>` +
      '<div class="aui-inrow"><input id="auiMemoIn" data-keep type="text" maxlength="80" placeholder="한 줄 메모 (예: 반포 래미안 주차 불편)" autocomplete="off"><button type="button" class="aui-mini on" data-memo-add>저장</button></div>' +
      (rows ? `<div class="aui-nts">${rows}</div>` : '<p class="aui-fn">임장하다 떠오른 생각을 바로 적어 두세요.</p>') +
      (n.length > 3 ? `<button type="button" class="aui-mini" data-memo-more>${memoMore ? '접기' : `더 보기 (${n.length - 3})`}</button>` : '') + '</section>';
  }
  /* 오늘 할 일 */
  function todoCard() {
    const t = st.todos, left = t.filter(x => !x.done).length, ord = t.filter(x => !x.done).concat(t.filter(x => x.done));
    const rows = ord.map(x => `<label class="aui-td${x.done ? ' done' : ''}"><input type="checkbox" data-td="${x.id}"${x.done ? ' checked' : ''}><span>${esc(x.t)}</span><button type="button" data-td-rm="${x.id}" aria-label="지우기">✕</button></label>`).join('');
    return `<section class="aui-card aui-todo"><div class="aui-fh"><b>오늘 할 일</b><span class="aui-fc">${t.length ? `${left}개 남음` : ''}</span></div>` +
      '<div class="aui-inrow"><input id="auiTdIn" data-keep type="text" maxlength="60" placeholder="할 일 추가 (예: 등기부 떼어 보기)" autocomplete="off"><button type="button" class="aui-mini on" data-td-add>추가</button></div>' +
      (rows ? `<div class="aui-tds">${rows}</div>` : '<p class="aui-fn">할 일을 적고 체크해 보세요.</p>') +
      (t.some(x => x.done) ? '<button type="button" class="aui-mini" data-td-clear>완료한 것 지우기</button>' : '') + '</section>';
  }
  /* 오늘의 부동산 용어 — 쉬운 말로만. 세금·대출 숫자처럼 자주 바뀌는 내용은 일부러 뺌 */
  const TERMS = [
    ['갭투자', '집값(매매가)에서 세입자 전세보증금을 뺀 차액만 내 돈으로 내고 집을 사는 방법이에요.', '전세가가 매매가에 가까울수록 내 돈이 적게 들지만, 집값이 떨어지면 위험도 커져요.'],
    ['전세가율', '매매가 대비 전세가의 비율이에요. 전세가 ÷ 매매가로 계산해요.', '높을수록 갭(내 돈)이 작아요. 너무 높으면 보증금을 못 돌려줄 위험이 커져요.'],
    ['역전세', '전세 시세가 내려가서, 새 세입자에게 받는 보증금이 기존 세입자에게 돌려줄 보증금보다 적은 상황이에요.', '모자란 차액은 집주인이 마련해야 해서 갭투자의 대표적인 위험이에요.'],
    ['LTV', '집값 대비 대출 비율이에요. 집값이 5억이고 LTV가 60%면 최대 3억까지 빌릴 수 있다는 뜻이에요.', '실제 한도는 규제와 지역에 따라 달라져요. 은행에서 꼭 확인하세요.'],
    ['DSR', '내 연 소득 대비, 모든 대출의 1년 치 원금·이자 합계 비율이에요.', '대출이 여러 개면 전부 더해서 따져요. 소득이 적을수록 빌릴 수 있는 돈이 줄어요.'],
    ['DTI', '연 소득 대비 주택담보대출 원리금과 다른 대출 이자의 비율이에요.', 'DSR보다 계산 범위가 좁아요. 둘 다 "소득 대비 상환 부담"을 보는 지표예요.'],
    ['전용면적', '현관문 안쪽에서 실제로 우리 집으로 쓰는 면적이에요.', '실거래가는 보통 전용면적 기준으로 비교해요. 이 앱의 "84㎡"도 전용면적이에요.'],
    ['공급면적', '전용면적에 계단·복도 같은 공용 공간을 더한 면적이에요.', '분양 때 "34평형"이라고 하면 보통 공급면적 기준이라 전용면적보다 커요.'],
    ['실거래가', '실제로 사고판 가격이에요. 거래 후 신고된 것을 국토부가 공개해요.', '호가(부르는 값)와 다를 수 있어서 둘을 같이 봐야 해요.'],
    ['호가', '집주인이나 중개사가 "이 가격에 팔겠다"고 부르는 희망 가격이에요.', '실제로 팔린 값과 차이가 날 수 있어요. 호가가 실거래보다 낮으면 급매일 수도 있어요.'],
    ['급매', '시세보다 싸게 빨리 팔려고 내놓은 매물이에요.', '이유(대출, 이사, 세금 등)를 확인하고, 실거래가와 비교해서 판단하세요.'],
    ['신고가', '그 단지·평형에서 지금까지 가장 높게 거래된 가격이에요.', '신고가가 연달아 나오면 그 지역 분위기가 뜨겁다는 신호로 볼 수 있어요.'],
    ['전고점 · 전저점', '전고점은 예전에 거래된 가장 높은 가격, 전저점은 가장 낮은 가격이에요.', '지금 가격이 전고점에 얼마나 가까운지, 전저점에서 얼마나 올랐는지로 위치를 가늠해요.'],
    ['대장 단지', '그 지역에서 가격을 이끄는 대표 단지예요.', '대장 단지가 먼저 오르면 주변 단지가 뒤따르는 경우가 많아요.'],
    ['임장', '현장에 직접 가서 집과 동네를 둘러보며 조사하는 일이에요.', '교통·학교·소음·경사·주차를 직접 걸어 보면서 확인하는 게 핵심이에요.'],
    ['등기부등본', '부동산의 소유자와 권리관계(대출, 압류 등)가 적힌 공식 문서예요.', '계약 전에 꼭 떼어 보고, 잔금 날에도 한 번 더 확인하세요.'],
    ['근저당', '대출을 받을 때 집을 담보로 잡히는 권리예요. 등기부등본에 기록돼요.', '근저당이 많은 집은 세입자 보증금 순위가 밀릴 수 있어요.'],
    ['전입신고', '새로 이사한 주소로 주민등록을 옮기는 일이에요.', '확정일자와 함께 세입자가 보증금을 지키는 기본 절차예요.'],
    ['확정일자', '임대차 계약서에 "이 날짜에 계약했다"는 도장을 받는 거예요.', '집이 경매로 넘어갈 때 보증금을 돌려받는 순위가 정해져요.'],
    ['대항력', '집주인이 바뀌어도 세입자가 계속 살 수 있는 권리예요.', '이사해서 전입신고를 하고 실제로 살기 시작해야 생겨요.'],
    ['계약금 · 중도금 · 잔금', '집값을 세 번에 나눠 내는 순서예요. 계약금 → 중도금 → 잔금이에요.', '잔금을 내는 날 소유권 이전 서류와 열쇠를 주고받아요.'],
    ['취득세', '집을 살 때 내는 세금이에요.', '세율이 집값과 보유 주택 수 등에 따라 달라서, 계약 전에 꼭 계산해 보세요.'],
    ['양도소득세', '집을 팔아서 남긴 이익에 내는 세금이에요.', '보유 기간, 거주 기간 등에 따라 달라져요. 팔기 전에 확인하세요.'],
    ['재건축', '낡은 아파트를 허물고 그 자리에 새 아파트를 짓는 사업이에요.', '오래된 단지의 가격에 "새로 지을 기대"가 붙기도 하지만 시간이 오래 걸려요.'],
    ['재개발', '낡은 동네 전체를 새로 정비하는 사업이에요.', '재건축이 "아파트 단지"라면 재개발은 "동네 단위"예요.'],
    ['용적률', '땅 넓이 대비 건물 전체 바닥면적의 비율이에요.', '용적률이 낮은 오래된 단지가 재건축 때 유리하다고 보는 경우가 많아요.'],
    ['건폐율', '땅 넓이 대비 건물이 땅을 덮는 비율이에요.', '건폐율이 낮을수록 단지에 빈 땅(조경, 놀이터)이 많아요.'],
    ['세대수', '단지에 사는 집의 수예요.', '세대수가 많은 대단지는 거래가 많아 가격 흐름을 읽기 쉬운 편이에요.'],
    ['입주물량', '앞으로 새로 입주하는 아파트의 수예요.', '한 지역에 입주가 몰리면 전세와 매매가 약해질 수 있어요.'],
    ['청약', '새 아파트를 분양받기 위해 신청하는 제도예요.', '조건과 점수 기준은 자주 바뀌니 공고문을 꼭 확인하세요.'],
    ['프리미엄(피)', '분양권이나 입주권을 사고팔 때 분양가에 붙는 웃돈이에요.', '프리미엄이 높다는 건 그 단지 인기가 높다는 뜻이기도 해요.'],
    ['초품아', '단지 바로 옆에 초등학교가 있는 아파트예요.', '아이 키우는 집이 좋아해서 가격 방어가 잘 되는 경우가 많아요.'],
    ['역세권', '지하철역에서 걸어서 가까운 지역이에요.', '"가깝다"의 기준은 사람마다 달라서, 직접 걸어서 시간을 재 보세요.'],
    ['매수 우위 · 매도 우위', '집을 사려는 사람이 많으면 매도 우위, 팔려는 사람이 많으면 매수 우위예요.', '매도 우위일 땐 가격이 오르기 쉽고, 매수 우위일 땐 협상 여지가 커요.'],
    ['갱신청구권', '세입자가 계약이 끝날 때 한 번 더 계약 연장을 요구할 수 있는 권리예요.', '갱신 때 올릴 수 있는 보증금에는 법으로 정한 상한이 있어요.'],
    ['전세보증금 반환보증', '집주인이 보증금을 못 돌려줄 때 보증기관이 대신 돌려주는 보험이에요.', '가입 조건이 있으니 계약 전에 가능한지 먼저 확인하세요.'],
    ['중개보수', '공인중개사에게 주는 수수료예요.', '법으로 정한 상한이 있어서, 계약 전에 얼마인지 미리 물어보세요.'],
    ['시세', '지금 시장에서 통용되는 가격이에요.', '실거래가와 호가를 함께 보고 "대략 이 정도"라고 정리한 값이에요.'],
    ['하자', '건물에 있는 결함이나 고장이에요. 누수, 곰팡이, 균열 같은 것이에요.', '계약 전에 눈으로 확인하고, 문제가 있으면 계약서 특약에 적어 두세요.'],
    ['특약', '계약서에 일반 조건 말고 따로 적어 넣는 약속이에요.', '말로만 한 약속은 증거가 없어요. 꼭 계약서에 적으세요.'],
  ];
  function termCard() {
    const n = TERMS.length, day = Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 864e5), i = ((day + termShift) % n + n) % n, x = TERMS[i];
    return `<section class="aui-card aui-term"><div class="aui-fh"><b>오늘의 부동산 용어</b><span class="aui-fc">${i + 1} / ${n}</span></div><b class="aui-tw">${esc(x[0])}</b><p class="aui-fn" style="color:var(--text)">${esc(x[1])}</p><p class="aui-fn">💡 ${esc(x[2])}</p>` +
      '<div class="aui-fb"><small>하루에 하나씩 바뀌어요</small><button type="button" class="aui-mini" data-term-next>다른 용어 보기</button></div></section>';
  }

  /* 이번 주 일정표 + 오늘 임장 지도 */
  const evSort = (a, b) => a.d - b.d || (a.tm || '99').localeCompare(b.tm || '99');
  const evLine = (e, tag) => `<div class="aui-evr"><label class="aui-evc"><input type="checkbox" data-evdone="${e.id}"${e.done ? ' checked' : ''} aria-label="완료"></label>` +
    `<button type="button" class="aui-ev${e.done ? ' done' : ''}" data-ev="${e.id}"><i class="aui-kd k-${e.k}"></i><span class="aui-evt"><b>${e.tm ? esc(e.tm) + ' ' : ''}${esc(e.title)}</b><small>${esc(kName(e.k))}${e.cx ? ' · ' + esc(e.cx.name) : ''}${e.memo ? ' · ' + esc(e.memo) : ''}</small></span></button></div>`;
  function weekCard() {
    const now = new Date(), mon = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7) + wkOff * 7), td = ymdOf(now);
    const days = [0, 1, 2, 3, 4, 5, 6].map(i => new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + i));
    const sun = days[6], cnt = st.events.filter(e => e.d >= ymdOf(days[0]) && e.d <= ymdOf(sun)).length;
    const rows = days.map(dt => {
      const n = ymdOf(dt), ev = st.events.filter(e => e.d === n).sort(evSort);
      return `<div class="aui-wd${n === td ? ' today' : ''}"><div class="aui-wdh"><b>${DOWN[dt.getDay()]}</b><small>${dt.getMonth() + 1}/${dt.getDate()}</small></div><div class="aui-wde">${ev.length ? ev.map(e => evLine(e)).join('') : '<span class="aui-fn">—</span>'}</div></div>`;
    }).join('');
    const title = wkOff === 0 ? '이번 주 일정표' : wkOff === 1 ? '다음 주 일정표' : wkOff === -1 ? '지난주 일정표' : `${days[0].getMonth() + 1}/${days[0].getDate()} 주 일정표`;
    return `<section class="aui-card aui-week"><div class="aui-fh"><b>${title}</b><span class="aui-fc">${cnt}건</span></div>` +
      `<div class="aui-wctl"><span class="aui-seg"><button type="button" data-wk-nav="-1">◀ 이전</button><button type="button" data-wk-nav="0" class="${wkOff === 0 ? 'on' : ''}">이번 주</button><button type="button" data-wk-nav="1">다음 ▶</button></span></div>` +
      `<div class="aui-wds">${rows}</div><div class="aui-fb"><small>${days[0].getMonth() + 1}/${days[0].getDate()} ~ ${sun.getMonth() + 1}/${sun.getDate()} · 칸을 체크하면 완료예요</small><button type="button" class="aui-mini on" data-ev-add>＋ 일정 추가</button></div></section>`;
  }
  const todayImjang = () => st.events.filter(e => e.d === ymdOf(new Date()) && e.k === 'imjang').sort(evSort);
  function tmapCard() {
    const list = todayImjang(), withCx = list.filter(e => e.cx);
    const head = `<div class="aui-fh"><b>오늘 임장 지도</b><span class="aui-fc">${list.length}곳</span></div>`;
    if (!list.length) return `<section class="aui-card aui-tmc">${head}<p class="aui-fn">오늘 예정된 임장이 없어요. 일정을 추가할 때 종류를 "임장"으로 하고 단지를 연결하면, 여기에 지도와 순서가 나와요.</p><button type="button" class="aui-mini on" data-ev-add data-ev-kind="imjang">＋ 임장 일정 추가</button></section>`;
    const rows = list.map((e, i) => `<button type="button" class="aui-tst" ${e.cx ? `data-tcx="${e.id}"` : 'disabled'}><span class="aui-tn">${e.cx ? withCx.indexOf(e) + 1 : '–'}</span><span class="aui-evt"><b>${e.tm ? esc(e.tm) + ' ' : ''}${esc(e.cx ? e.cx.name : e.title)}</b><small>${e.cx ? esc(`${e.cx.sgg} ${e.cx.dong}`.trim()) + ' · 눌러서 실거래 보기' : '단지를 연결하면 지도에 핀이 찍혀요'}</small></span></button>`).join('');
    return `<section class="aui-card aui-tmc">${head}${withCx.length ? '<div id="auiTMap" class="aui-tmap"><p class="aui-fn">지도를 불러오는 중…</p></div>' : ''}<div class="aui-tsts">${rows}</div>` +
      '<div class="aui-fb"><small>핀 사이 선의 숫자는 직선 거리예요</small><button type="button" class="aui-mini" data-ev-add data-ev-kind="imjang">＋ 임장 추가</button></div></section>';
  }
  let tmapSeq = 0;
  async function drawTodayMap() {
    const el = $('auiTMap'); if (!el) return; const seq = ++tmapSeq, stops = todayImjang().filter(e => e.cx);
    try {
      if (typeof KMap === 'undefined' || !KMap.ready()) throw new Error('no key');
      await Promise.race([KMap.load(), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 10000))]);   // 지도가 안 열리면 무한 대기 대신 안내 문구로
      const pts = [];
      for (const s of stops) { const p = await KMap.geocode(s.cx).catch(() => null); if (seq !== tmapSeq || !$('auiTMap')) return; if (p) pts.push({ p, s }); }
      if (!pts.length) { el.innerHTML = '<p class="aui-fn">단지 위치를 찾지 못했어요. 아래 목록을 참고하세요.</p>'; return; }
      el.innerHTML = '';
      const map = KMap.create(el, pts[0].p, 5);
      pts.forEach((x, i) => KMap.dot(map, x.p, `${i + 1}. ${x.s.cx.name}`, '#ff3b30'));
      for (let i = 1; i < pts.length; i++) KMap.line(map, pts[i - 1].p, pts[i].p, '#8b7cff');
      if (pts.length > 1) KMap.fit(map, pts.map(x => x.p)); else map.setLevel(4);
    } catch (e) { if (seq === tmapSeq && $('auiTMap')) el.innerHTML = '<p class="aui-fn">지도를 불러오지 못했어요. 아래 목록으로 순서를 확인하세요.</p>'; }
  }
  /* 일정 추가·고치기 창 */
  function openEvent(id, kind) {
    const old = id ? st.events.find(e => e.id === id) : null, td = old ? old.d : ymdOf(new Date());
    evCx = old && old.cx ? Object.assign({}, old.cx) : null;
    const dv = `${Math.floor(td / 10000)}-${String(Math.floor(td / 100) % 100).padStart(2, '0')}-${String(td % 100).padStart(2, '0')}`, k0 = old ? old.k : (kind || 'imjang');
    showSheet(`<div class="aui-ph"><b>${old ? '일정 고치기' : '일정 추가'}</b><button type="button" data-close aria-label="닫기">${ic('x', 20)}</button></div>` +
      `<label class="aui-slot"><span>날짜</span><input type="date" id="auiEvD" value="${dv}"></label>` +
      `<label class="aui-slot"><span>시간</span><input type="time" id="auiEvT" value="${old ? esc(old.tm || '') : ''}"></label>` +
      `<label class="aui-slot"><span>종류</span><select id="auiEvK">${EVK.map(([v, t]) => `<option value="${v}"${v === k0 ? ' selected' : ''}>${t}</option>`).join('')}</select></label>` +
      `<label class="aui-slot"><span>제목</span><input type="text" id="auiEvN" maxlength="30" placeholder="예) 평촌 임장" value="${old ? esc(old.title) : ''}"></label>` +
      '<div class="aui-gh">단지 연결 (선택) — 임장은 연결해야 오늘 임장 지도에 핀이 찍혀요</div><div id="auiEvC"></div>' +
      '<div class="aui-fsearch"><input id="auiEvQ" type="search" placeholder="단지 이름으로 찾기" autocomplete="off"></div>' +
      `<label class="aui-slot"><span>메모</span><input type="text" id="auiEvM" maxlength="60" placeholder="선택" value="${old ? esc(old.memo || '') : ''}"></label>` +
      `<div class="aui-foot"><button type="button" class="aui-mini on" data-evsave>저장</button>${old ? '<button type="button" class="aui-mini" data-evdel>삭제</button>' : ''}<button type="button" data-close>닫기</button></div>`);
    const draw = () => { $('auiEvC').innerHTML = evCx ? `<div class="aui-crow"><span class="aui-cn">${esc(evCx.name)} <small>${esc(`${evCx.sgg} ${evCx.dong}`.trim())}</small></span><button type="button" data-evcx-rm aria-label="연결 끊기">✕</button></div>` : '<p class="aui-none" style="margin:4px 0">연결한 단지가 없어요.</p>'; };
    draw();
    $('auiPBody').onclick = (e) => {
      if (e.target.closest('[data-evcx-rm]')) { evCx = null; draw(); return; }
      if (e.target.closest('[data-evdel]')) { if (!confirm('이 일정을 지울까요?')) return; st.events = st.events.filter(x => x.id !== id); save(); closeSheet(); if (curId === 'today') renderToday(); return; }
      if (e.target.closest('[data-evsave]')) {
        const dv2 = $('auiEvD').value, d = +String(dv2 || '').replace(/-/g, ''), k = $('auiEvK').value;
        if (!d) { if (U.toast) U.toast('날짜를 골라 주세요'); return; }
        let title = $('auiEvN').value.trim();
        if (!title) title = evCx ? `${evCx.name} ${kName(k)}` : '';
        if (!title) { if (U.toast) U.toast('제목을 적어 주세요'); return; }
        const rec = { id: old ? old.id : uid(), d, tm: $('auiEvT').value || '', k, title, memo: $('auiEvM').value.trim(), cx: evCx, done: old ? !!old.done : false };
        if (old) st.events = st.events.map(x => (x.id === old.id ? rec : x)); else st.events.push(rec);
        if (st.events.length > 300) { st.events.sort(evSort); st.events = st.events.slice(-300); }
        save(); closeSheet(); if (curId === 'today') renderToday();
      }
    };
    Finder.attach($('auiEvQ'), (x) => { evCx = { code: x.code, key: x.key, name: x.name, sido: x.sido, sgg: x.sgg, dong: x.dong, jibun: x.jibun || '' }; $('auiEvQ').value = ''; if (!$('auiEvN').value.trim()) $('auiEvN').value = `${x.name} ${kName($('auiEvK').value)}`; draw(); });
  }

  function memoAdd() { const i = $('auiMemoIn'); const x = i ? i.value.trim() : ''; if (!x) return; st.notes.unshift({ t: Date.now(), x: x.slice(0, 80) }); st.notes = st.notes.slice(0, 30); i.value = ''; save(); renderToday(); }
  function tdAdd() { const i = $('auiTdIn'); const x = i ? i.value.trim() : ''; if (!x) return; st.todos.push({ id: uid(), t: x.slice(0, 60), done: 0 }); st.todos = st.todos.slice(-50); i.value = ''; save(); renderToday(); }

  /* ═════ 4차: 조건별 거래 조회 · 신고가 경신 단지 · 전고점 회복률 · 전저점 대비 상승률 분포 ═════
     실거래 파일로 계산합니다. 처음 열 때는 아무것도 불러오지 않고, [조회]를 눌렀을 때만 그 지역 파일을 읽어요.
     결과는 이 기기에 저장해 두어서, 다음에 열면 바로 보여 줍니다 (apt.aui.q · apt.aui.rg — 기기에만 저장). */
  const QKEY = 'apt.aui.q', RKEY = 'apt.aui.rg', PYG = [['59', 55, 65], ['74', 66, 79], ['84', 80, 89]];      // 평형 그룹은 1등뽑기 기본값(전용㎡ 정수 기준)과 같음
  const qNow = () => { const t = new Date(); return t.getFullYear() * 100 + t.getMonth() + 1; };
  const ymAdd = (ym, n) => { let y = Math.floor(ym / 100), m = (ym % 100) - 1 + n; y += Math.floor(m / 12); m = ((m % 12) + 12) % 12; return y * 100 + m + 1; };
  const ymSpan = (a, b) => (Math.floor(b / 100) - Math.floor(a / 100)) * 12 + (b % 100) - (a % 100) + 1;
  const ymTxt = (ym) => `${String(Math.floor(ym / 100)).slice(2)}.${String(ym % 100).padStart(2, '0')}`;
  const ymIn = (ym) => `${Math.floor(ym / 100)}-${String(ym % 100).padStart(2, '0')}`;
  const inYm = (s) => { const m = /^(\d{4})-(\d{2})$/.exec(s || ''); return m ? +m[1] * 100 + +m[2] : 0; };
  const qMd = (d) => `${Math.floor(d / 100) % 100}.${d % 100}`;
  const qAgo = (t) => { const m = Math.max(0, Math.round((Date.now() - t) / 60000)); return m < 1 ? '방금' : m < 60 ? `${m}분 전` : m < 1440 ? `${Math.floor(m / 60)}시간 전` : `${Math.floor(m / 1440)}일 전`; };
  const qDef = () => ({ regs: [], from: ymAdd(qNow(), -6), to: ymAdd(qNow(), -1), lo: 0, hi: 0, iv: 1, g: 'all', kind: 'sale', nd: 1 });
  function qNorm(o) {
    const d = qDef(); o = o && typeof o === 'object' ? o : {};
    const rs = (Array.isArray(o.regs) ? o.regs : []).map(String).filter((c, i, a) => /^\d{5}$/.test(c) && a.indexOf(c) === i).slice(0, 3), now = qNow();
    let from = +o.from || d.from, to = +o.to || d.to, lo = Math.min(60, Math.max(0, Math.floor(+o.lo) || 0)), hi = Math.min(60, Math.max(0, Math.floor(+o.hi) || 0));
    if (to > now) to = now; if (from > to) from = to; if (ymSpan(from, to) > 24) from = ymAdd(to, -23);
    if (hi && hi <= lo) hi = 0;
    return { regs: rs, from, to, lo, hi, iv: [1, 2, 3, 5, 10].includes(+o.iv) ? +o.iv : 1, g: ['all', '59', '74', '84'].includes(o.g) ? o.g : 'all', kind: o.kind === 'rent' ? 'rent' : 'sale', nd: o.nd === 0 ? 0 : 1 };
  }
  const rgNorm = (o) => { o = o && typeof o === 'object' ? o : {}; return { code: /^\d{5}$/.test(String(o.code || '')) ? String(o.code) : '', g: ['all', '59', '74', '84'].includes(o.g) ? o.g : '84', days: [30, 90, 180].includes(+o.days) ? +o.days : 30 }; };
  const Q = () => st.q || (st.q = qNorm(null));
  const RG = () => st.rg || (st.rg = rgNorm(null));
  let regP = null, regBy = new Map(), regAsk = false, qBusy = false, qMsg = '', rgBusy = false, rgMsg = '', rgMore = false;
  const regNames = new Map();
  const regs = () => regP || (regP = Data.regions().then(l => ({ list: l, by: new Map(l.map(r => [r[0], r])) })));
  const regLbl = (r) => { const [si, gu] = U.siGu(r[1], r[2]); return [si, gu].filter(Boolean).join(' '); };
  function regFill() {
    if (regNames.size || regAsk) return; regAsk = true;
    regs().then(rg => { rg.list.forEach(r => regNames.set(r[0], regLbl(r))); regBy = rg.by; if (curId === 'today') renderToday(); }).catch(() => { regAsk = false; });
  }
  const cxOf = (code, key) => { const p = Data.parseKey(key), r = regBy.get(code); return { code, key, name: p.name, sido: r ? r[1] : '', sgg: r ? r[2] : '', dong: p.dong, jibun: p.jibun }; };
  function openCx(code, key) { go('home'); setTimeout(() => { try { Search.openComplex(cxOf(code, key)); } catch (x) { /* 무시 */ } }, 250); }
  const qSig = (q) => [q.regs.join(','), q.from, q.to, q.g, q.kind, q.nd].join('|');                 // 가격 구간·간격은 파일을 다시 읽지 않고 바로 바꿔요
  const rgSig = () => { const r = RG(); return `${r.code}|${r.g}|${r.days}`; };

  /* ── 막대 그림 (지역 분석 카드용) ── */
  const hbars = (rows, attr) => { const mx = Math.max(1, ...rows.map(r => r[1])); return `<div class="aui-qbs">${rows.map(([lb, n, k]) => { const w = Math.round(n / mx * 100), inner = `<span>${esc(lb)}</span><i><u style="width:${w}%"></u></i><b>${n}</b>`; return attr ? `<button type="button" class="aui-qb" ${attr}="${k}">${inner}</button>` : `<div class="aui-qb">${inner}</div>`; }).join('')}</div>`; };
  const crow = (cls, i, attr, x, sub) => { const p = Data.parseKey(x[0]); return `<button type="button" class="aui-qr" ${attr}="${i}"><span class="aui-rn">${i + 1}</span><span class="aui-qt"><b>${esc(p.name)}${x[1] ? ` <em>${esc(x[1])}㎡</em>` : ''}</b><small>${esc(p.dong)} · ${sub}</small></span></button>`; };

  /* ── ① 조건별 거래 조회 ──
     기간·지역·평형을 정하면 "억대별로 몇 건인지"를 글자로만 보여 줘요. */
  const qBandTxt = (b) => (b <= 0 ? '1억 미만' : b >= 20 ? '20억 이상' : `${b}억대`);
  let qLast = null;
  const qGet = (q) => { const c = qLast && qLast.sig === qSig(q) ? qLast : lsGet(QKEY, null); return c && c.v === 4 && c.sig === qSig(q) ? c : null; };
  async function qRun() {
    const q = Q(); if (!q.regs.length || qBusy) return; qBusy = true; qMsg = ''; renderToday();
    try {
      const y0 = Math.floor(q.from / 100), y1 = Math.floor(q.to / 100), gr = q.g === 'all' ? null : PYG.find(p => p[0] === q.g);
      const cnt = new Map();
      for (const code of q.regs) {
        const data = await Data.loadYears(code, y0, y1);
        Data.eachTrade(data[q.kind], null, (key, t) => {
          const ym = Math.floor(t.d / 100); if (ym < q.from || ym > q.to) return;
          if (q.nd && t.direct) return; if (gr && (t.g < gr[1] || t.g > gr[2])) return;
          const b = Math.min(60, Math.floor(t.price / 10000)); let o = cnt.get(b); if (!o) cnt.set(b, o = [b, 0, 0, Infinity, 0]);
          o[1]++; o[2] += t.price; if (t.price < o[3]) o[3] = t.price; if (t.price > o[4]) o[4] = t.price;
        });
      }
      const bands = [...cnt.values()].sort((x, y) => x[0] - y[0]);
      qLast = { v: 4, sig: qSig(q), t: Date.now(), res: { bands } };
      lsPut(QKEY, qLast);
    } catch (e) { qMsg = '불러오지 못했어요. 잠시 뒤 다시 눌러 주세요.'; }
    qBusy = false; renderToday();
  }
  const QLO = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 20, 25, 30, 40, 50], QHI = [2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 20, 25, 30, 40, 50, 60], QIV = [1, 2, 3, 5, 10];
  const qRange = (q) => (q.lo && q.hi ? `${q.lo}~${q.hi}억` : q.lo ? `${q.lo}억 이상` : q.hi ? `${q.hi}억 미만` : '가격 전체');
  /* 1억 단위로 저장해 둔 건수를 고른 간격으로 다시 묶어요 (파일을 다시 읽지 않아요). 줄이 10개를 넘으면 간격을 자동으로 올려요. */
  function qGroup(r, q) {
    const base = q.lo || 0, top = q.hi ? 0 : base + 20, src = r.bands.filter(x => x[0] >= base && (!q.hi || x[0] < q.hi));
    const run = (iv) => {
      const tq = top ? base + Math.ceil((top - base) / iv) * iv : 0, m = new Map();
      src.forEach(([b, n]) => { let s = base + Math.floor((b - base) / iv) * iv; if (tq && s >= tq) s = tq; const o = m.get(s) || m.set(s, { s, n: 0 }).get(s); o.n += n; });
      return { tq, rows: [...m.values()].sort((a, b) => a.s - b.s) };
    };
    let iv = q.iv, g = run(iv); const opt = [1, 2, 3, 5, 10, 20].filter(x => x >= q.iv);
    for (const x of opt) { iv = x; g = run(x); if (g.rows.length <= 10) break; }
    const lab = (o) => { if (g.tq && o.s === g.tq) return `${g.tq}억 이상`; const e = Math.min(o.s + iv, q.hi || 1e9); return iv === 1 ? (o.s === 0 ? '1억 미만' : `${o.s}억대`) : o.s === 0 ? `${e}억 미만` : `${o.s}~${e}억`; };
    let n = 0, sum = 0, mn = Infinity, mx = 0; src.forEach(x => { n += x[1]; sum += x[2]; if (x[3] < mn) mn = x[3]; if (x[4] > mx) mx = x[4]; });
    return { rows: g.rows.map(o => [lab(o), o.n, !!(g.tq && o.s === g.tq)]), n, avg: n ? Math.round(sum / n) : 0, mn: n ? mn : 0, mx, iv, bumped: iv !== q.iv };
  }
  function qCard() {
    regFill();
    const q = Q(), head = '<div class="aui-fh"><b>조건별 거래 조회</b><button type="button" class="aui-mini" data-q-edit>조건 변경</button></div>';
    if (!q.regs.length) return `<section class="aui-card aui-qc">${head}<p class="aui-fn">지역·기간·평형을 정하면 그 기간의 거래가 억대별로 몇 건인지 글자로 보여 드려요.</p><button type="button" class="aui-mini on" data-q-edit>조건 정하기</button></section>`;
    const sum = `${q.regs.map(c => regNames.get(c) || c).join('·')} · ${ymTxt(q.from)}~${ymTxt(q.to)} · ${q.g === 'all' ? '평형 전체' : q.g + '㎡'} · ${q.kind === 'rent' ? '전세' : '매매'}${q.nd ? '' : ' · 직거래 포함'}`;
    const ok = qGet(q), sm = `<div class="aui-qs">${esc(sum)}</div>`, lastEnd = ymAdd(qNow(), -1), pnow = q.to === lastEnd ? [1, 3, 6, 12].find(n => q.from === ymAdd(lastEnd, -(n - 1))) : 0;
    const per = `<div class="aui-sw">${seg('data-q-qp', pnow || '', [[1, '지난달'], [3, '3개월'], [6, '6개월'], [12, '1년']])}</div>`;
    if (qBusy) return `<section class="aui-card aui-qc">${head}${per}${sm}<p class="aui-fn">실거래 파일을 읽는 중이에요… (처음엔 조금 걸려요)</p></section>`;
    if (!ok) return `<section class="aui-card aui-qc">${head}${per}${sm}${qMsg ? `<p class="aui-fn">${qMsg}</p>` : ''}<button type="button" class="aui-mini on" data-q-run>조회</button><small class="aui-fn">기간 버튼이나 조회를 누를 때만 불러와요.</small></section>`;
    const noteNow = q.to >= qNow() ? '<small class="aui-fn">이번 달은 신고가 아직 덜 들어와 있어서 건수가 적을 수 있어요.</small>' : '', foot = `${noteNow}<div class="aui-qf"><small>${qAgo(ok.t)} 조회</small><button type="button" data-q-run>다시 조회</button></div>`;
    const opt = (arr, cur, zero, suf) => `<option value="0"${!cur ? ' selected' : ''}>${zero}</option>` + (arr.includes(cur) || !cur ? arr : arr.concat(cur).sort((a, b) => a - b)).map(v => `<option value="${v}"${v === cur ? ' selected' : ''}>${v}억 ${suf}</option>`).join('');
    const ctl = `<div class="aui-qlr"><span>간격</span>${seg('data-q-iv', q.iv, QIV.map(v => [v, v + '억']))}</div>` +
      `<div class="aui-qlr"><span>가격</span><select data-q-lo aria-label="최소 가격">${opt(QLO, q.lo, '전체', '이상')}</select><i>~</i><select data-q-hi aria-label="최대 가격">${opt(QHI, q.hi, '제한 없음', '미만')}</select></div>`;
    const g = qGroup(ok.res, q), rg = q.lo || q.hi ? ` · 가격 ${qRange(q)}` : '';
    if (!g.n) return `<section class="aui-card aui-qc aui-qcm">${head}${per}${ctl}${sm}<p class="aui-fn">이 가격 구간에는 거래가 없어요. 구간을 넓혀 보세요.</p>${foot}</section>`;
    const rows = g.rows.map(([lb, n]) => `<div class="aui-qk"><span class="aui-ql">${esc(lb)}</span><span class="aui-qn"><b>${n.toLocaleString()}건</b></span></div>`).join('');
    const body = g.rows.filter(r => !r[2]), mxb = Math.max(1, ...(body.length ? body : g.rows).map(r => r[1]));      // 맨 위 묶음("○억 이상")이 너무 크면 막대를 잘라서 ▶로 표시
    const bars = `<div class="aui-qg">${g.rows.map(([lb, n, top]) => { const cut = n > mxb * 1.05 && top, w = Math.max(2, Math.round(Math.min(n, mxb) / mxb * 100)); return `<div class="aui-qgr"><span>${esc(lb)}</span><i${cut ? ' class="cut"' : ''}><u style="width:${w}%"></u></i><b>${n.toLocaleString()}</b></div>`; }).join('')}</div>`;
    return `<section class="aui-card aui-qc aui-qcm">${head}${per}${ctl}${sm}<p class="aui-qst">총 <b>${g.n.toLocaleString()}건</b> · 평균 <b>${eok(g.avg)}</b> <span class="aui-sm">(${eok(g.mn)}~${eok(g.mx)})</span></p>${bars}` +
      `<div class="aui-qh">${g.iv}억 간격 거래 건수${g.bumped ? ` <small>· 줄이 많아 ${q.iv}억 → ${g.iv}억으로 올렸어요</small>` : ''}</div><div class="aui-qks">${rows}</div>${foot}</section>`;
  }
  /* 지역 고르기 (시도 → 시군구) — 조건 창 · 지역 창이 같이 씀 */
  const regSel = (rg, sido) => `<select id="auiRSi">${[...new Set(rg.list.map(x => x[1]))].map(s => `<option value="${esc(s)}"${s === sido ? ' selected' : ''}>${esc(s)}</option>`).join('')}</select><select id="auiRSg">${rg.list.filter(x => x[1] === sido).map(x => `<option value="${x[0]}">${esc(x[2])}</option>`).join('')}</select>`;
  const regFillSg = (rg, sido, cur) => { const s = $('auiRSg'); if (!s) return; s.innerHTML = rg.list.filter(x => x[1] === sido).map(x => `<option value="${x[0]}"${x[0] === cur ? ' selected' : ''}>${esc(x[2])}</option>`).join(''); };
  async function openQ() {
    const rg = await regs(); regFill(); const q = Object.assign({}, Q(), { regs: Q().regs.slice() }), cur0 = q.regs[0] ? rg.by.get(q.regs[0]) : null, si0 = cur0 ? cur0[1] : rg.list[0][1];
    showSheet('<div class="aui-ph"><b>조건 정하기</b><button type="button" data-close aria-label="닫기">' + ic('x', 20) + '</button></div>' +
      '<div class="aui-gh">지역 (최대 3곳)</div><div id="auiQR"></div><div class="aui-two">' + regSel(rg, si0) + '<button type="button" class="aui-mini" data-q-radd>추가</button></div>' +
      '<div class="aui-gh">기간 (최대 24개월)</div>' +
      `<label class="aui-slot"><span>시작</span><input type="month" id="auiQF" value="${ymIn(q.from)}"></label><label class="aui-slot"><span>끝</span><input type="month" id="auiQT" value="${ymIn(q.to)}"></label>` +
      '<div class="aui-sw"><span class="aui-seg"><button type="button" data-q-per="1">지난달</button><button type="button" data-q-per="3">3개월</button><button type="button" data-q-per="6">6개월</button><button type="button" data-q-per="12">1년</button></span></div>' +
      '<div class="aui-gh">평형 (전용면적)</div><div class="aui-sw" id="auiQG"></div><div class="aui-gh">종류</div><div class="aui-sw" id="auiQK"></div>' +
      `<div class="aui-crow"><label><input type="checkbox" id="auiQD"${q.nd ? ' checked' : ''}> 직거래 제외</label></div>` +
      '<div class="aui-foot"><button type="button" class="aui-mini on" data-q-go>저장하고 조회</button><button type="button" data-close>닫기</button></div>');
    const body = $('auiPBody'), draw = () => {
      $('auiQR').innerHTML = q.regs.length ? q.regs.map(c => `<div class="aui-crow"><span class="aui-cn">${esc(regNames.get(c) || c)}</span><button type="button" data-q-rrm="${c}" aria-label="빼기">✕</button></div>`).join('') : '<p class="aui-none" style="margin:4px 0">아직 없어요. 아래에서 골라 추가하세요.</p>';
      $('auiQG').innerHTML = seg('data-q-g', q.g, [['all', '전체'], ['59', '59㎡'], ['74', '74㎡'], ['84', '84㎡']]);
      $('auiQK').innerHTML = seg('data-q-k', q.kind, [['sale', '매매'], ['rent', '전세']]);
    };
    draw();
    body.onchange = (e) => { if (e.target.id === 'auiRSi') regFillSg(rg, e.target.value, ''); };
    body.onclick = (e) => {
      const per = e.target.closest('[data-q-per]');
      if (per) { const to = ymAdd(qNow(), -1), n = +per.dataset.qPer; $('auiQT').value = ymIn(to); $('auiQF').value = ymIn(ymAdd(to, -(n - 1))); return; }
      const g = e.target.closest('[data-q-g]'); if (g) { q.g = g.dataset.qG; return draw(); }
      const k = e.target.closest('[data-q-k]'); if (k) { q.kind = k.dataset.qK; return draw(); }
      const rm = e.target.closest('[data-q-rrm]'); if (rm) { q.regs = q.regs.filter(c => c !== rm.dataset.qRrm); return draw(); }
      if (e.target.closest('[data-q-radd]')) {
        const c = $('auiRSg').value; if (!c || q.regs.includes(c)) return;
        if (q.regs.length >= 3) { U.toast('지역은 3곳까지 고를 수 있어요. 하나를 먼저 빼 주세요'); return; }
        q.regs.push(c); return draw();
      }
      if (e.target.closest('[data-q-go]')) {
        if (!q.regs.length) { U.toast('지역을 하나 이상 추가해 주세요'); return; }
        let from = inYm($('auiQF').value), to = inYm($('auiQT').value); if (!from || !to) { U.toast('기간을 골라 주세요'); return; }
        if (from > to) { const x = from; from = to; to = x; }
        const cut = ymSpan(from, to) > 24; if (cut) from = ymAdd(to, -23);
        st.q = qNorm({ regs: q.regs, from, to, g: q.g, kind: q.kind, nd: $('auiQD').checked ? 1 : 0 });
        save(); closeSheet(); if (cut) U.toast('기간은 최대 24개월이라 시작을 맞췄어요'); qRun();
      }
    };
  }

  /* ── ②③④ 지역 분석: 신고가 경신 · 전고점 회복률 · 전저점 대비 상승률 분포 ──
     회복률·상승률은 대시보드 전체와 같은 기준(Data.peakTrough: 2021~2022 월평균 전고점, ~2024 전저점, 최근 월평균)을 써요.
     신고가 경신 카드만 '거래 1건'이 2020년 이후 최고가를 넘었는지를 봐요 (직거래 제외, 전용면적 평형 그룹별) */
  const rgCache = new Map();
  function rgSeries(code, g) {
    const k = code + '|' + g;
    if (!rgCache.has(k)) rgCache.set(k, (async () => {
      const data = await Data.loadYears(code, Math.floor(CONFIG.PEAK_FROM / 10000), new Date().getFullYear()), m = new Map();
      Data.eachTrade(data.sale, null, (key, t) => {
        if (t.direct || t.d < CONFIG.PEAK_FROM) return;
        const gp = PYG.find(p => t.g >= p[1] && t.g <= p[2]); if (!gp || (g !== 'all' && gp[0] !== g)) return;
        const id = key + '#' + gp[0]; let s = m.get(id); if (!s) m.set(id, s = { k: key, g: gp[0], t: [] });
        s.t.push([t.d, t.price, t.floor]);
      });
      const out = [...m.values()]; out.forEach(s => s.t.sort((a, b) => a[0] - b[0] || a[1] - b[1])); return out;
    })().catch(e => { rgCache.delete(k); throw e; }));
    return rgCache.get(k);
  }
  const RCL = ['전고점 이상 (돌파)', '전고점의 95~100%', '전고점의 90~95%', '전고점의 80~90%', '전고점의 80% 미만'], RSL = ['0~10%', '10~20%', '20~30%', '30~50%', '50% 이상', '전저점 없음 (기간 내 거래 없음)'];
  async function rgRun() {
    const r = RG(); if (!r.code || rgBusy) return; rgBusy = true; rgMsg = ''; renderToday();
    try {
      const ser = await rgSeries(r.code, r.g), now = Date.now(), cut = ymdOf(new Date(now - r.days * 864e5)), yAgo = ymdOf(new Date(now - 365 * 864e5));
      const hi = [], rcL = [[], [], [], [], []], rsL = [[], [], [], [], [], []], ups = []; let few = 0, old = 0;
      for (const s of ser) {
        if (s.t.length < 3) { few++; continue; }
        const arr = s.t.map(x => ({ d: x[0], price: x[1], floor: x[2] })), lastT = arr[arr.length - 1], pt = Data.peakTrough(arr), pk = pt.peak, tr = pt.trough;
        let top = null; for (const x of arr) if (!top || x.price >= top.price) top = x;          // 신고가 경신 = 거래 1건 기준 (2020년 이후 최고가)
        if (top && top.d >= cut) { let pv = 0; for (const x of arr) if (x.d < top.d && x.price > pv) pv = x.price; if (pv && top.price > pv) hi.push([s.k, s.g, top.price, pv, top.d, top.floor]); }
        if (!pk || lastT.d < yAgo) { old++; continue; }                         // 최근 1년 거래가 없거나 2021~2022 거래가 없으면 뺌
        const last = { d: lastT.d, price: pt.recent.price };                    // 회복률·상승률 = 최근 월평균 기준
        const ratio = last.price / pk.price, bi = ratio >= 1 ? 0 : ratio >= 0.95 ? 1 : ratio >= 0.9 ? 2 : ratio >= 0.8 ? 3 : 4;
        rcL[bi].push([s.k, s.g, last.price, pk.price, (ratio - 1) * 100, last.d]);
        if (!tr) rsL[5].push([s.k, s.g, last.price, 0, null, last.d]);
        else { const up = (last.price / tr.price - 1) * 100, ri = up < 10 ? 0 : up < 20 ? 1 : up < 30 ? 2 : up < 50 ? 3 : 4; ups.push(up); rsL[ri].push([s.k, s.g, last.price, tr.price, up, last.d]); }
      }
      hi.sort((a, b) => b[2] / b[3] - a[2] / a[3]);
      const cap = (L, f) => L.map(l => l.slice().sort(f).slice(0, 40)), med = ups.length ? ups.slice().sort((a, b) => a - b)[Math.floor(ups.length / 2)] : null;
      lsPut(RKEY, { sig: rgSig(), t: Date.now(), hi: { n: hi.length, l: hi.slice(0, 40) },
        rc: { b: rcL.map(l => l.length), l: cap(rcL, (a, b) => (a[4] - b[4]) || (b[5] - a[5])), few, old },
        rs: { b: rsL.map(l => l.length), l: cap(rsL, (a, b) => (b[4] == null ? 0 : b[4]) - (a[4] == null ? 0 : a[4]) || (b[5] - a[5])), med } });
    } catch (e) { rgMsg = '불러오지 못했어요. 잠시 뒤 다시 눌러 주세요.'; }
    rgBusy = false; renderToday();
  }
  function rgWrap(cls, title, body, sub) { return `<section class="aui-card aui-rg ${cls}"><div class="aui-fh"><b>${title}</b><button type="button" class="aui-mini" data-rg-edit>지역·평형</button></div>${sub ? `<div class="aui-qs">${esc(sub)}</div>` : ''}${body}</section>`; }
  function rgCard(cls, title, intro, render) {
    regFill(); const r = RG();
    if (!r.code) return rgWrap(cls, title, `<p class="aui-fn">${intro}</p><button type="button" class="aui-mini on" data-rg-edit>지역 정하기</button>`, '');
    const sub = `${regNames.get(r.code) || r.code} · ${r.g === 'all' ? '평형 전체' : r.g + '㎡'}`, c = lsGet(RKEY, null), ok = c && c.sig === rgSig() ? c : null;
    if (rgBusy) return rgWrap(cls, title, '<p class="aui-fn">실거래 파일을 읽는 중이에요… (처음엔 조금 걸려요)</p>', sub);
    if (!ok) return rgWrap(cls, title, `${rgMsg ? `<p class="aui-fn">${rgMsg}</p>` : ''}<button type="button" class="aui-mini on" data-rg-run>조회</button><small class="aui-fn">누를 때만 불러와요. 이 세 카드(신고가·회복률·상승률)가 함께 갱신돼요.</small>`, sub);
    return rgWrap(cls, title, render(ok) + `<div class="aui-qf"><small>${qAgo(ok.t)} 조회</small><button type="button" data-rg-run>다시 조회</button></div>`, sub);
  }
  const hiCard = () => rgCard('aui-rhi', '신고가 경신 단지', '지역과 평형을 정하면, 최근 새 최고가를 쓴 단지를 찾아 드려요.', (c) => {
    const r = RG(), L = c.hi.l, show = rgMore ? 12 : 3, segs = `<div class="aui-sw">${seg('data-rg-days', r.days, [[30, '30일'], [90, '90일'], [180, '180일']])}</div>`;
    const rows = L.slice(0, show).map((x, i) => crow('h', i, 'data-rgcx', x, `새 최고가 <b>${eok(x[2])}</b> (이전 ${eok(x[3])} → <span class="up">+${eok(x[2] - x[3])} · +${((x[2] / x[3] - 1) * 100).toFixed(1)}%</span>) · ${qMd(x[4])}${x[5] ? ` · ${x[5]}층` : ''}`)).join('');
    return segs + `<p class="aui-qst">최근 ${r.days}일 안에 <b>새 최고가</b>를 쓴 단지·평형 <b>${c.hi.n}곳</b></p>` +
      (L.length ? `<div class="aui-qrs">${rows}</div>${L.length > 3 ? `<button type="button" class="aui-mini" data-rg-more>${rgMore ? '접기' : '더 보기'}</button>` : ''}` : '<p class="aui-fn">이 기간에는 전고점을 새로 넘은 거래가 없어요.</p>') +
      '<small class="aui-fn">2020년 이후 최고가를 넘은 거래만 세요. 직거래 제외 · 거래 3건 이상인 단지·평형 기준이에요.</small>';
  });
  const rcCard = () => rgCard('aui-rrc', '전고점 회복률', '지역과 평형을 정하면, 단지들이 전고점의 몇 %까지 회복했는지 보여 드려요.', (c) => {
    const b = c.rc.b, tot = b.reduce((a, x) => a + x, 0);
    if (!tot) return '<p class="aui-fn">최근 1년 안에 거래가 있고 거래가 3건 이상인 단지·평형이 없어요.</p>';
    const rec = b[0] + b[1], pct = Math.round(rec / tot * 100);
    return `<div class="aui-rcg">${ring(86, pct, 9, pct + '%')}<p class="aui-qst"><b>${tot}곳</b> 중 <b>${rec}곳</b>이<br>전고점의 95% 이상으로<br>회복했어요</p></div>` +
      hbars(b.map((n, i) => [RCL[i], n, 'rc:' + i]), 'data-rgb') + `<small class="aui-fn">막대를 누르면 단지 목록이 열려요. 최근 월평균 ÷ 전고점(2021~2022 월평균 최고) 기준 · 최근 1년 거래가 없거나 2021~2022 거래가 없는 ${c.rc.old}곳, 거래 3건 미만 ${c.rc.few}곳은 뺐어요.</small>`;
  });
  const rsCard = () => rgCard('aui-rrs', '전저점 대비 상승률 분포', '지역과 평형을 정하면, 단지들이 바닥(전저점)에서 얼마나 올랐는지 구간별로 보여 드려요.', (c) => {
    const b = c.rs.b, tot = b.reduce((a, x) => a + x, 0);
    if (!tot) return '<p class="aui-fn">최근 1년 안에 거래가 있고 거래가 3건 이상인 단지·평형이 없어요.</p>';
    return `<p class="aui-qst"><b>${tot}곳</b>${c.rs.med != null ? `<br><span class="aui-sm">전저점이 있는 ${tot - b[5]}곳의 중간값 +${c.rs.med.toFixed(1)}%</span>` : ''}</p>` + hbars(b.map((n, i) => [RSL[i], n, 'rs:' + i]), 'data-rgb') +
      '<small class="aui-fn">막대를 누르면 단지 목록이 열려요. 전저점 = 전고점 뒤~2024년 월평균 바닥 · 최근 월평균 기준이에요.</small>';
  });
  function openBucket(kind, i) {
    const c = lsGet(RKEY, null), r = RG(); if (!c) return; const D = kind === 'rc' ? c.rc : c.rs, L = (D.l && D.l[i]) || [], nm = (kind === 'rc' ? RCL : RSL)[i], tot = D.b[i];
    const rows = L.map((x, j) => crow('b', j, 'data-rgx', x, kind === 'rc' ? `최근 ${eok(x[2])} / 전고점 ${eok(x[3])} (${sgn(x[4])})` : (x[4] == null ? `최근 ${eok(x[2])} · 전저점 없음` : `최근 ${eok(x[2])} / 전저점 ${eok(x[3])} (${sgn(x[4])})`))).join('');
    showSheet(`<div class="aui-ph"><b>${esc(nm)} · ${tot}곳</b><button type="button" data-close aria-label="닫기">${ic('x', 20)}</button></div><p class="aui-fn">${esc(regNames.get(r.code) || '')} · ${r.g === 'all' ? '평형 전체' : r.g + '㎡'}${tot > L.length ? ` · 위쪽 ${L.length}곳만 보여요` : ''}</p>` +
      `<div class="aui-qrs">${rows || '<p class="aui-none">없어요.</p>'}</div><div class="aui-foot"><button type="button" data-close>닫기</button></div>`);
    $('auiPBody').onclick = (e) => { const x = e.target.closest('[data-rgx]'); if (x && L[+x.dataset.rgx]) { const k = L[+x.dataset.rgx][0]; closeSheet(); openCx(r.code, k); } };
  }
  async function openRg() {
    const rg = await regs(); regFill(); const r = Object.assign({}, RG()), cur = r.code ? rg.by.get(r.code) : null, si0 = cur ? cur[1] : rg.list[0][1];
    showSheet('<div class="aui-ph"><b>지역·평형 정하기</b><button type="button" data-close aria-label="닫기">' + ic('x', 20) + '</button></div>' +
      '<p class="aui-fn">신고가 경신 · 전고점 회복률 · 전저점 상승률 분포 카드가 같은 지역·평형을 써요. 시군구 하나만 고를 수 있어요.</p>' +
      '<div class="aui-gh">지역</div><div class="aui-two">' + regSel(rg, si0) + '</div><div class="aui-gh">평형 (전용면적)</div><div class="aui-sw" id="auiRG"></div>' +
      '<div class="aui-foot"><button type="button" class="aui-mini on" data-rg-save>저장하고 조회</button><button type="button" data-close>닫기</button></div>');
    if (r.code) regFillSg(rg, si0, r.code);
    const body = $('auiPBody'), draw = () => { $('auiRG').innerHTML = seg('data-rg-g', r.g, [['59', '59㎡'], ['74', '74㎡'], ['84', '84㎡'], ['all', '전체']]); };
    draw();
    body.onchange = (e) => { if (e.target.id === 'auiRSi') regFillSg(rg, e.target.value, ''); };
    body.onclick = (e) => {
      const g = e.target.closest('[data-rg-g]'); if (g) { r.g = g.dataset.rgG; return draw(); }
      if (e.target.closest('[data-rg-save]')) { const c = $('auiRSg').value; if (!c) return; st.rg = rgNorm({ code: c, g: r.g, days: RG().days }); save(); closeSheet(); rgMore = false; rgRun(); }
    };
  }

  /* ═════ 앱 설치 안내 · 주소 공유 · 처음 시작 ═════
     설치는 브라우저가 맡아요. 안드로이드 크롬은 버튼 한 번, 아이폰은 사파리 메뉴(안내만), 카카오톡 같은 앱 안 브라우저는 설치가 안 돼서 "다른 브라우저로 열기"를 안내해요. */
  const IKEY = 'apt.aui.inst', NKEY = 'apt.aui.intro';
  const lsOn = (k) => { try { return !!localStorage.getItem(k); } catch (e) { return false; } };
  const lsSet1 = (k) => { try { localStorage.setItem(k, '1'); } catch (e) { /* 무시 */ } };
  let instEv = null, introAsked = false;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); instEv = e; if (active() && curId === 'today') renderToday(); });
  window.addEventListener('appinstalled', () => { instEv = null; lsSet1(IKEY); if (active() && curId === 'today') renderToday(); });
  const isApp = () => { try { return window.matchMedia('(display-mode: standalone)').matches || window.matchMedia('(display-mode: fullscreen)').matches || window.navigator.standalone === true; } catch (e) { return false; } };
  const appEnv = () => {
    const ua = navigator.userAgent || '';
    if (/KAKAOTALK|NAVER\(inapp|Instagram|FBAN|FBAV|FB_IAB|Line\/|DaumApps/i.test(ua)) return 'inapp';
    if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
    return /Android/i.test(ua) ? 'android' : 'etc';
  };
  const appUrl = () => location.origin + location.pathname.replace(/[^/]*$/, '');
  const ENV_NAME = { android: '안드로이드', ios: '아이폰', inapp: '카카오톡 등 앱 안 브라우저', etc: 'PC · 기타' };
  const STEPS = {
    android: ['아래 [앱으로 설치하기] 버튼을 눌러요. (버튼이 없으면 오른쪽 위 ⋮ 를 눌러 "앱 설치" 또는 "홈 화면에 추가"를 골라요)', '나오는 창에서 [설치]를 눌러요.', '홈 화면에 생긴 "단지 아틀라스" 아이콘으로 열면 앱처럼 써요.'],
    ios: ['반드시 사파리(Safari)로 열어요.', '화면 아래 가운데 공유 버튼(네모에서 화살표가 위로 나온 모양)을 눌러요.', '메뉴를 아래로 밀어 "홈 화면에 추가"를 눌러요.', '오른쪽 위 [추가]를 누르면 홈 화면에 아이콘이 생겨요.'],
    inapp: ['오른쪽 아래(또는 위)의 ⋮ 나 공유 모양 버튼을 눌러요.', '"다른 브라우저로 열기"(또는 "기본 브라우저로 열기")를 눌러요.', '열린 브라우저(안드로이드는 크롬, 아이폰은 사파리)에서 이 화면의 ☰ → 앱 설치 방법 보기를 다시 열어 설치해요.'],
    etc: ['크롬·엣지 주소창 오른쪽의 설치 아이콘(⊕)을 눌러요.', '또는 메뉴(⋮) → "앱 설치" 또는 "저장 및 공유 → 앱으로 설치"를 골라요.'],
  };
  const introDone = () => lsOn(NKEY) || Q().regs.length > 0 || !!RG().code;      // 이미 지역을 정해 쓰는 폰은 처음 안내를 건너뜀
  function instCard() {
    if (isApp() || lsOn(IKEY) || !introDone()) return '';
    const env = appEnv(), can = !!instEv && (env === 'android' || env === 'etc'), msg = env === 'inapp' ? '지금 보는 화면(앱 안 브라우저)에서는 설치가 안 돼요. 다른 브라우저로 열어야 해요.' : env === 'ios' ? '사파리에서 공유 버튼 → "홈 화면에 추가"를 누르면 돼요.' : can ? '한 번만 누르면 홈 화면에 아이콘이 생겨요.' : '브라우저 메뉴에서 "앱 설치"를 고르면 홈 화면에 아이콘이 생겨요.';
    const btn = can ? '<button type="button" class="aui-mini on" data-inst-do>앱으로 설치하기</button>' : '<button type="button" class="aui-mini on" data-inst-go>설치 방법 보기</button>';
    return `<section class="aui-card aui-inst"><div class="aui-fh"><b>📲 앱으로 설치하면 더 편해요</b><button type="button" class="aui-instx" data-inst-x aria-label="닫기">✕</button></div><p class="aui-fn">${msg}</p><div class="aui-instb">${btn}<button type="button" class="aui-mini" data-inst-sh>주소 공유</button></div></section>`;
  }
  async function doInstall() {
    if (!instEv) return openInstall();
    const ev = instEv; instEv = null;
    try { ev.prompt(); const r = await ev.userChoice; if (r && r.outcome === 'accepted') lsSet1(IKEY); } catch (e) { /* 무시 */ }
    const sh = document.getElementById('auiSheet'); if (sh && !sh.hidden) closeSheet();
    if (curId === 'today') renderToday();
  }
  function openInstall() {
    const env = appEnv(), app = isApp(), ol = (a) => `<ol class="aui-steps">${a.map(x => `<li>${x}</li>`).join('')}</ol>`;
    const others = ['android', 'ios', 'inapp', 'etc'].filter(k => k !== env).map(k => `<details class="aui-qd"><summary>${ENV_NAME[k]}에서는?</summary>${ol(STEPS[k])}</details>`).join('');
    showSheet(`<div class="aui-ph"><b>앱 설치 · 공유</b><button type="button" data-close aria-label="닫기">${ic('x', 20)}</button></div>` +
      (app ? '<p class="aui-fn">지금 앱으로 쓰고 계세요 👍 다른 사람에게 알리려면 아래에서 주소를 보내 주세요.</p>'
        : `<div class="aui-gh">이 폰(${ENV_NAME[env]})에서 설치하기</div>${ol(STEPS[env])}` + (instEv && (env === 'android' || env === 'etc') ? '<button type="button" class="aui-mini on" data-instdo>앱으로 설치하기</button>' : '')) +
      '<div class="aui-gh">주소 보내기</div><p class="aui-fn">받는 사람이 같은 방법으로 설치할 수 있어요. 내 기록은 주소에 담기지 않고, 받는 사람은 빈 화면에서 시작해요.</p>' +
      `<div class="aui-qurl">${esc(appUrl())}</div><div class="aui-two2"><button type="button" class="aui-mini on" data-share>주소 공유하기</button><button type="button" class="aui-mini" data-copylink>주소 복사</button></div>` +
      '<div class="aui-gh">다른 환경에서는?</div>' + others +
      '<p class="aui-hint">이미 설치하셨다면 홈 화면의 아이콘으로 열어 주세요. 링크를 눌러도 설치된 앱으로 바로 열리지 않을 수 있어요.</p>' +
      (env === 'ios' ? '<p class="aui-hint">아이폰은 브라우저와 설치한 앱의 저장 공간이 따로예요. 브라우저에 적어 둔 기록은 ☰ → 안전 보관·동기화로 가져와 주세요.</p>' : '') +
      '<div class="aui-foot"><button type="button" data-back>← 전체 메뉴로 돌아가기</button></div>');
  }
  function copyLink() {
    const url = appUrl(), ok = () => { if (U.toast) U.toast('주소를 복사했어요. 카톡 등에 붙여 넣어 보내 주세요'); };
    const fb = () => { try { const t = document.createElement('textarea'); t.value = url; t.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove(); ok(); } catch (e) { if (U.toast) U.toast('주소를 길게 눌러 복사해 주세요'); } };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(ok, fb); else fb();
  }
  async function shareApp() {
    if (navigator.share) { try { await navigator.share({ title: '단지 아틀라스', text: '아파트 실거래가·시세 기록 앱이에요. 홈 화면에 설치해서 써 보세요.', url: appUrl() }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
    copyLink();
  }
  /* 처음 시작: 관심 지역을 한 번만 물어서 조건별 조회·신고가 카드에 같이 넣어 줘요 */
  function maybeIntro() {
    if (introAsked || !active() || curId !== 'today' || introDone()) return;
    if (!isShown('qry') && !isShown('hinew')) { lsSet1(NKEY); return; }
    const sh = document.getElementById('auiSheet'); if (sh && !sh.hidden) return;
    introAsked = true; setTimeout(openIntro, 700);
  }
  async function openIntro() {
    const rg = await regs(); regFill(); lsSet1(NKEY); renderToday(); let g = '84';       // 처음 안내가 끝나면 설치 배너도 보이게 한 번 다시 그림
    showSheet(`<div class="aui-ph"><b>관심 지역을 골라 주세요</b><button type="button" data-close aria-label="닫기">${ic('x', 20)}</button></div>` +
      '<p class="aui-fn">고른 지역으로 "조건별 거래 조회"와 "신고가 경신 단지" 카드를 채워 드려요. 나중에 카드에서 언제든 바꿀 수 있어요.</p>' +
      '<div class="aui-gh">지역</div><div class="aui-two">' + regSel(rg, rg.list[0][1]) + '</div><div class="aui-gh">평형 (전용면적)</div><div class="aui-sw" id="auiIG"></div>' +
      '<div class="aui-foot"><button type="button" class="aui-mini on" data-intro-go>이 지역으로 시작하기</button><button type="button" data-intro-skip>나중에 할게요</button></div>');
    const draw = () => { $('auiIG').innerHTML = seg('data-q-g', g, [['all', '전체'], ['59', '59㎡'], ['74', '74㎡'], ['84', '84㎡']]); }; draw();
    $('auiPBody').onchange = (e) => { if (e.target.id === 'auiRSi') regFillSg(rg, e.target.value, ''); };
    $('auiPBody').onclick = (e) => {
      const x = e.target.closest('[data-q-g]'); if (x) { g = x.dataset.qG; return draw(); }
      if (e.target.closest('[data-intro-skip]')) return closeSheet();
      if (e.target.closest('[data-intro-go]')) {
        const c = $('auiRSg').value; if (!c) return;
        st.q = qNorm(Object.assign({}, Q(), { regs: [c], g })); st.rg = rgNorm({ code: c, g, days: RG().days }); save(); closeSheet(); renderToday(); qRun();
      }
    };
  }
  function addRec() {
    let n = 0; DEF_ADDED.forEach(id => { if (!st.cards.added.includes(id)) { st.cards.added.push(id); n++; } }); save();
    if (U.toast) U.toast(n ? `추천 카드 ${n}개를 넣었어요` : '추천 카드가 이미 모두 들어 있어요');
    drawEditCards(); if (curId === 'today') renderToday();
  }

  function renderToday() {
    const root = $('tab-today'); if (!root) return;
    const d = briefing(), now = new Date();
    const DOW = ['일', '월', '화', '수', '목', '금', '토'];
    const greet = `<div class="aui-greet"><small>${now.getMonth() + 1}월 ${now.getDate()}일 ${DOW[now.getDay()]}요일</small><b>${esc(st.opts.title || DEF_OPTS.title)}</b></div>`;
    const defs = '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs><linearGradient id="auiGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8B7CFF"/><stop offset="1" stop-color="#4CC9F0"/></linearGradient></defs></svg>';
    if (!d) { root.innerHTML = defs + greet + '<p class="aui-none">데이터를 불러오는 중입니다…</p>'; return; }
    let hero;
    if (!d.n) {
      hero = `<section class="aui-card aui-hero"><span class="aui-hl">내 트래킹</span><b class="aui-empty">아직 담은 단지가 없어요</b><span class="aui-hs">단지를 담으면 호가가 어떻게 변했는지 여기서 바로 볼 수 있어요.</span><button type="button" class="aui-cta" data-act="find">단지 담으러 가기</button></section>`;
    } else {
      const cc = d.avgCh == null ? '' : d.avgCh > 0 ? 'up' : d.avgCh < 0 ? 'down' : '';
      const sub = d.avgCh == null
        ? '두 달 이상 호가를 적으면 변동이 여기에 보여요'
        : `평균 ${eok(d.avgP)} · ${monthLabel(d.T, d.m1)} → ${monthLabel(d.T, d.m0)} 호가 기준`;
      hero = `<section class="aui-card aui-hero"><div class="aui-hrow"><span class="aui-hl">내 트래킹 ${d.n}단지 · 평균 호가 변동</span></div>` +
        `<b class="aui-big">${sgn(d.avgCh)}</b><span class="aui-hs">${sub}${d.chs.length ? ` · <span class="up">▲ ${d.up}</span> <span class="down">▼ ${d.down}</span>` : ''}</span>` +
        (d.idx.length >= 2 && st.opts.chart ? `<div class="aui-hspark ${cc}">${spark(d.idx, 326, 72, 2.4)}</div>` : '') + '</section>';
    }
    const sortMode = st.opts.sort, N = st.opts.movers;
    let list, mvTitle = '내가 담은 단지';
    if (sortMode === 'added' || !d.chs.length) list = d.rows.slice(0, N);
    else if (sortMode === 'up') { list = d.chs.filter(r => r.ch > 0).sort((a, b) => b.ch - a.ch).slice(0, N); mvTitle = '이번 달 많이 오른 단지'; }
    else if (sortMode === 'down') { list = d.chs.filter(r => r.ch < 0).sort((a, b) => a.ch - b.ch).slice(0, N); mvTitle = '이번 달 많이 내린 단지'; }
    else { list = d.chs.slice().sort((a, b) => Math.abs(b.ch) - Math.abs(a.ch)).slice(0, N); mvTitle = '이번 달 많이 움직인 단지'; }
    const movers = d.n ? `<div class="aui-sect"><b>${mvTitle}</b><a data-go="tracking">전체 보기 ›</a></div>` + (list.length ? `<div class="aui-movers">${list.map(moverCard).join('')}</div>` : '<p class="aui-none" style="margin:0 4px">해당하는 단지가 아직 없어요.</p>') : '';
    const pct = d.svTotal ? Math.round(d.svDone / d.svTotal * 100) : 0;
    const t1 = `<button type="button" class="aui-card aui-tile" data-go="survey"><span class="aui-tl">전수조사</span><span class="aui-tb">${ring(66, pct, 7, d.svTotal ? pct + '%' : '–')}<span class="aui-tt"><b>${d.svTotal ? `${d.svDone} / ${d.svTotal}` : '기록 없음'}</b><small>${d.svTotal ? `${monthLabel(d.T, d.m0)} 호가 입력` : '지역을 불러와 시작'}</small></span></span></button>`;
    const t2 = `<button type="button" class="aui-card aui-tile" data-safe><span class="aui-tl">안전 보관</span><span class="aui-sf" id="auiSafe"><i class="aui-dot off"></i><b>확인 중…</b></span><span class="aui-sd" id="auiSafeDots"></span><small id="auiSafeTxt"></small></button>`;
    let banner;
    if (!d.n) banner = `<button type="button" class="aui-card aui-banner" data-act="find"><span class="aui-bt"><b>첫 단지를 담아 보세요</b><small>이름만 검색하면 실거래와 호가를 한곳에서 볼 수 있어요</small></span><span class="aui-bn">${ic('next', 20, 2.4)}</span></button>`;
    else if (d.empty > 0) banner = `<button type="button" class="aui-card aui-banner" data-go="tracking"><span class="aui-bt"><b>이번 달 호가 이어서 적기</b><small>${d.m0 ? monthLabel(d.T, d.m0) : '이번 달'} 호가가 비어 있는 단지 ${d.empty}개</small></span><span class="aui-bn">${ic('next', 20, 2.4)}</span></button>`;
    else banner = `<button type="button" class="aui-card aui-banner" data-go="tracking"><span class="aui-bt"><b>이번 달 호가를 모두 적었어요</b><small>${d.n}단지 · 시세트래킹에서 변화를 확인해 보세요</small></span><span class="aui-bn">${ic('next', 20, 2.4)}</span></button>`;
    const nmAll = tabNames(), rec = getRecent().filter(id => id !== 'today');
    let sc = st.pins.filter(id => nmAll.has(id)), scNote = '';
    if (!sc.length) { sc = rec.filter(id => nmAll.has(id)).slice(0, 4); scNote = sc.length ? '최근에 연 탭이에요. ☰ 메뉴에서 탭을 길게 눌러 ★로 담으면 여기에 고정돼요.' : '☰ 메뉴에서 탭을 길게 눌러 ★로 담으면 여기에 나타나요.'; }
    const shortcuts = `<div class="aui-sect"><b>바로가기</b></div>` + (sc.length ? `<div class="aui-short">${sc.slice(0, 8).map(id => `<button type="button" class="aui-card aui-st" data-go="${esc(id)}">${ic(iconOf(id), 22)}<b>${esc(tabLabel(id, nmAll))}</b></button>`).join('')}</div>` : '') + (scNote ? `<p class="aui-hint" style="margin:6px 4px 0">${scNote}</p>` : '');
    const parts = { hero, movers, survey: t1, safe: t2, banner, shortcuts, fresh: freshCard(d), hogaprog: hogaCard(d), oneline: onelineCard(d), backup: backupCard(), watch: watchCard(), graph: graphCard(), landmark: landmarkCard(), rise: riseCard(d), recent: recentCard(d), memo: memoCard(), todo: todoCard(), term: termCard(), week: weekCard(), tmap: tmapCard(), qry: qCard(), hinew: hiCard(), rcov: rcCard(), rdist: rsCard() };
    const ord = st.cards.order.filter(isShown);
    let out = '';
    for (let k = 0; k < ord.length; k++) {
      const id = ord[k];
      if (id === 'survey' || id === 'safe') {                      // 작은 카드 둘이 이웃하면 한 줄에 나란히, 하나면 한 줄 전체
        const nx = ord[k + 1];
        if ((nx === 'survey' || nx === 'safe') && nx !== id) { out += `<div class="aui-tiles">${parts[id]}${parts[nx]}</div>`; k++; }
        else out += `<div class="aui-tiles one">${parts[id]}</div>`;
      } else out += parts[id] || '';
    }
    if (!ord.length) out = '<p class="aui-none">표시할 카드가 없어요.<br>☰ 메뉴 → 홈 화면 꾸미기에서 다시 넣을 수 있어요.</p>';
    const keep = {}; root.querySelectorAll('[data-keep]').forEach(el => { keep[el.id] = el.value; }); const fid = document.activeElement && document.activeElement.id;   // 글 쓰는 도중 화면이 다시 그려져도 입력한 글을 지키기
    root.innerHTML = defs + greet + instCard() + out;
    Object.keys(keep).forEach(id => { const el = $(id); if (el) el.value = keep[id]; }); if (fid && keep[fid] !== undefined && $(fid)) $(fid).focus();
    safeTile(); if ($('auiBkRows')) backupFill(); if ($('auiTMap')) drawTodayMap();
    maybeIntro();
  }
  async function safeTile() {
    const seq = ++healthSeq;
    try {
      if (typeof Safety === 'undefined' || !Safety.health) return;
      const h = await Safety.health(); if (seq !== healthSeq || !$('auiSafe')) return;
      const lv = h.level === 'ok' ? 'ok' : h.level === 'warn' ? 'warn' : 'bad';
      $('auiSafe').innerHTML = `<i class="aui-dot ${lv}"></i><b>${h.level === 'ok' ? '정상' : h.level === 'warn' ? '점검 필요' : '멈춤'}</b>`;
      $('auiSafeDots').innerHTML = (h.items || []).map(x => `<i class="aui-dot ${x.level}" title="${esc(x.name)}"></i>`).join('');
      $('auiSafeTxt').textContent = h.level === 'ok' ? '오늘도 안전하게 저장됐어요' : (h.items.find(x => x.level === 'bad' || x.level === 'warn') || {}).name + ' 확인이 필요해요';
    } catch (e) { /* 무시 */ }
  }
  function todayClick(e) {
    if (e.target.closest('[data-inst-x]')) { lsSet1(IKEY); return renderToday(); }
    if (e.target.closest('[data-inst-do]')) return doInstall();
    if (e.target.closest('[data-inst-go]')) return openInstall();
    if (e.target.closest('[data-inst-sh]')) return shareApp();
    if (e.target.closest('[data-fresh-check]')) return freshCheck();
    if (e.target.closest('[data-lm-load]')) return landLoad();
    if (e.target.closest('[data-memo-add]')) return memoAdd();
    const mrm = e.target.closest('[data-memo-rm]'); if (mrm) { st.notes = st.notes.filter(n => String(n.t) !== mrm.dataset.memoRm); save(); return renderToday(); }
    if (e.target.closest('[data-memo-more]')) { memoMore = !memoMore; return renderToday(); }
    if (e.target.closest('[data-td-add]')) return tdAdd();
    const trm = e.target.closest('[data-td-rm]'); if (trm) { st.todos = st.todos.filter(t => t.id !== trm.dataset.tdRm); save(); return renderToday(); }
    const tdk = e.target.closest('input[data-td]'); if (tdk) { const t = st.todos.find(x => x.id === tdk.dataset.td); if (t) { t.done = tdk.checked ? 1 : 0; save(); renderToday(); } return; }
    if (e.target.closest('[data-td-clear]')) { st.todos = st.todos.filter(t => !t.done); save(); return renderToday(); }
    if (e.target.closest('[data-term-next]')) { termShift++; return renderToday(); }
    const eadd = e.target.closest('[data-ev-add]'); if (eadd) return openEvent(null, eadd.dataset.evKind);
    const edn = e.target.closest('input[data-evdone]'); if (edn) { const ev = st.events.find(x => x.id === edn.dataset.evdone); if (ev) { ev.done = edn.checked ? 1 : 0; save(); renderToday(); } return; }
    const eed = e.target.closest('[data-ev]'); if (eed) return openEvent(eed.dataset.ev);
    const wkn = e.target.closest('[data-wk-nav]'); if (wkn) { const n = +wkn.dataset.wkNav; wkOff = n === 0 ? 0 : wkOff + n; return renderToday(); }
    if (e.target.closest('[data-q-edit]')) return openQ();
    if (e.target.closest('[data-q-run]')) return qRun();
    const qiv = e.target.closest('[data-q-iv]'); if (qiv) { st.q = qNorm(Object.assign({}, Q(), { iv: +qiv.dataset.qIv })); save(); return renderToday(); }
    const qqp = e.target.closest('[data-q-qp]'); if (qqp) { if (qBusy) return; const to = ymAdd(qNow(), -1), n = +qqp.dataset.qQp; st.q = qNorm(Object.assign({}, Q(), { from: ymAdd(to, -(n - 1)), to })); save(); return qRun(); }
    if (e.target.closest('[data-rg-edit]')) return openRg();
    if (e.target.closest('[data-rg-run]')) return rgRun();
    if (e.target.closest('[data-rg-more]')) { rgMore = !rgMore; return renderToday(); }
    const rdy = e.target.closest('[data-rg-days]'); if (rdy) { RG().days = +rdy.dataset.rgDays; save(); return rgRun(); }
    const rcx = e.target.closest('[data-rgcx]'); if (rcx) { const c = lsGet(RKEY, null), x = c && c.hi.l[+rcx.dataset.rgcx]; if (x) openCx(RG().code, x[0]); return; }
    const rbk = e.target.closest('[data-rgb]'); if (rbk) { const [k, i] = rbk.dataset.rgb.split(':'); return openBucket(k, +i); }
    const tcx = e.target.closest('[data-tcx]'); if (tcx) { const ev = st.events.find(x => x.id === tcx.dataset.tcx); if (ev && ev.cx) { go('home'); setTimeout(() => { try { Search.openComplex(ev.cx); } catch (x) { /* 무시 */ } }, 250); } return; }
    const wx = e.target.closest('[data-wx]'); if (wx) { const id = wx.dataset.wx; if (wExp.has(id)) wExp.delete(id); else wExp.add(id); return renderToday(); }
    const wk = e.target.closest('[data-wk]'); if (wk) { st.wopt.kind = wk.dataset.wk === 'rent' ? 'rent' : 'sale'; save(); return renderToday(); }
    const wrg = e.target.closest('[data-wr]'); if (wrg) { st.wopt.range = +wrg.dataset.wr; save(); return renderToday(); }
    if (e.target.closest('[data-wedit]')) return openCxPick('watch');
    if (e.target.closest('[data-wref]')) return watchRefresh();
    if (e.target.closest('[data-gedit]')) return openCxPick('graph');
    if (e.target.closest('[data-gref]')) return graphRefresh();
    const gr = e.target.closest('[data-gr]'); if (gr && st.graph) { st.graph.range = +gr.dataset.gr; save(); return renderToday(); }
    const gdk = e.target.closest('input[data-gd]'); if (gdk && st.graph) { st.graph.direct = gdk.checked ? 1 : 0; save(); return renderToday(); }
    const gak = e.target.closest('input[data-ga]'); if (gak && st.graph) { st.graph.ask = gak.checked ? 1 : 0; save(); return renderToday(); }
    const gsv = e.target.closest('[data-gsvg]');
    if (gsv) {
      const r = gsv.getBoundingClientRect(), sx = (e.clientX - r.left) / r.width * GW, sy = (e.clientY - r.top) / r.height * GH; let best = null, bd = 1e9;
      gHit.forEach(h => { const dd = Math.hypot(h.x - sx, h.y - sy); if (dd < bd) { bd = dd; best = h; } });
      if (best && bd < 22) { const rd = $('auiGRead'), m = $('auiGMark'); if (rd) rd.textContent = best.txt; if (m) m.innerHTML = `<circle cx="${best.x.toFixed(1)}" cy="${best.y.toFixed(1)}" r="6" class="gm"/>`; }
      return;
    }
    if (e.target.closest('[data-fresh-seen]')) { const T = TR(); if (T && T.markSeen) { T.markSeen(); try { localStorage.removeItem(FKEY); } catch (x) { /* 무시 */ } freshAt = 0; renderToday(); } return; }
    if (e.target.closest('[data-fresh-all]')) return openTrackingShow('new');
    if (e.target.closest('[data-hp-empty]')) return openTrackingShow('empty');
    if (e.target.closest('[data-bk-now]')) return backupNow();
    if (e.target.closest('[data-bk-sync]')) { if (typeof AutoSync !== 'undefined' && AutoSync.open) AutoSync.open(); return; }
    if (e.target.closest('[data-bk-open]')) { if (typeof Safety !== 'undefined') Safety.open(); return; }
    const f = e.target.closest('[data-focus]');
    if (f) { go('tracking'); const T = TR(); if (T && T.focus) setTimeout(() => { try { T.focus(f.dataset.focus); } catch (x) { /* 무시 */ } }, 250); return; }
    const a = e.target.closest('[data-act]'); if (a) return act(a.dataset.act);
    if (e.target.closest('[data-safe]')) { if (typeof Safety !== 'undefined') Safety.open(); return; }
    const g = e.target.closest('[data-go]'); if (g) go(g.dataset.go);
  }


  /* ───────────── 2단계: 시세트래킹 ───────────── */
  const TRK_FILTERS = ['trkRegion', 'trkBand', 'trkShow', 'trkSort', 'trkHH', 'trkPy', 'trkSt', 'trkRm', 'trkBa'];
  function trkBadge() {
    const b = $('auiFltBtn'); if (!b) return;
    const n = TRK_FILTERS.filter(id => { const el = $(id); return el && el.value; }).length;
    b.querySelector('i').textContent = n ? String(n) : '';
  }
  function trkSub() { const s = $('auiTrkSub'), c = $('trackCount'); if (s && c) s.textContent = `${(c.textContent || '0').trim()}단지`; }
  function decorateTracking() {
    const t = $('tab-tracking'); if (!t) return;
    if (!$('auiTrkHead')) {
      const h = document.createElement('div'); h.id = 'auiTrkHead'; h.className = 'aui-title'; h.innerHTML = '<b>시세트래킹</b><small id="auiTrkSub"></small>';
      t.insertBefore(h, t.firstChild);
    }
    if (!$('auiFltBtn')) {
      const trk = t.querySelector('.trkbar'), bar = trk && trk.parentElement.querySelector(':scope > .bar');
      if (bar) {
        const b = document.createElement('button'); b.type = 'button'; b.id = 'auiFltBtn'; b.className = 'aui-flt'; b.innerHTML = '필터 · 정렬<i></i>';
        b.addEventListener('click', () => { const on = t.classList.toggle('aui-fopen'); b.classList.toggle('on', on); });
        bar.insertBefore(b, bar.firstChild);
        t.addEventListener('change', trkBadge);
      }
    }
    const f = $('trkFind'); if (f) { if (!f.dataset.auiPh) f.dataset.auiPh = f.placeholder; f.placeholder = '단지 이름이나 별칭'; }
    trkSub(); trkBadge();
  }
  function undecorate() { const f = $('trkFind'); if (f && f.dataset.auiPh) f.placeholder = f.dataset.auiPh; }


  /* ───────────── 3단계: 전수조사 ───────────── */
  const SV_COLS = ['chk', 'cand', 'status', 'band', 'si', 'gu', 'dong', 'zone', 'name', 'year', 'age', 'hh', 'area', 'struct', 'rooms', 'baths', 'link', 'peak', 'drop', 'trough', 'rise', 'ask',
    's', 'sn', 'sd', 'r', 'rn', 'rd', 'gap', 'gd', 'ratio', 'rtd', 'sale', 'rent', 'memo', 'map'];
  const SV_LABELS = { s: '매매(억)', sn: '매물 수', r: '전세(억)', rn: '매물 수', sd: '매매 전월', rd: '전세 전월', ratio: '전세가율', gap: '투자금(매-전)', drop: '전고점 대비', sale: '최근 매매 실거래', rent: '최근 전세 실거래' };
  const SV_FILTERS = ['svDong', 'svFind', 'svMin', 'svMax', 'svYear', 'svHouse', 'svHouseMax', 'svZone', 'svStatus', 'svAreaMin', 'svAreaMax'];
  let svRaf = 0, svHistClosed = false;
  function svCards() {
    svRaf = 0;
    const tb = $('svTable'); if (!tb || !active()) return;
    const rows = [...tb.querySelectorAll('tbody > tr')];
    const ok = rows.length && rows.every(tr => tr.children.length === SV_COLS.length);
    tb.classList.toggle('aui-cards', !!ok);
    if (!ok) return;
    rows.forEach(tr => { [...tr.children].forEach((td, i) => { const k = SV_COLS[i]; if (td.dataset.k !== k) { td.dataset.k = k; if (SV_LABELS[k]) td.dataset.l = SV_LABELS[k]; } }); });
  }
  function svBadge() {
    const b = $('auiSvFlt'); if (!b) return;
    let n = SV_FILTERS.filter(id => { const el = $(id); return el && String(el.value || '').trim(); }).length;
    n += ['svOnlyQuoted', 'svUnfilled', 'svCand'].filter(id => $(id) && $(id).checked).length + ($('svRecent') && !$('svRecent').checked ? 1 : 0);
    const sum = $('svAreaSum'); if (sum && sum.textContent.trim() && sum.textContent.trim() !== '전체') n++;
    b.querySelector('i').textContent = n ? String(n) : '';
  }
  function svSub() {
    const s = $('auiSvSub'); if (!s) return;
    const p = $('svTitle'); s.textContent = p && p.textContent ? p.textContent.replace(/^[^—]*—\s*/, '') : '';
  }
  function decorateSurvey() {
    const t = $('tab-survey'); if (!t) return;
    if (!$('auiSvHead')) {
      const h = document.createElement('div'); h.id = 'auiSvHead'; h.className = 'aui-title'; h.innerHTML = '<b>전수조사</b><small id="auiSvSub"></small>';
      t.insertBefore(h, t.firstChild);
    }
    if (!$('auiSvFlt')) {
      const bar = t.querySelector('#svBody .bar + .bar') || t.querySelector('#svBody .bar');
      if (bar) {
        const b = document.createElement('button'); b.type = 'button'; b.id = 'auiSvFlt'; b.className = 'aui-flt'; b.innerHTML = '필터<i></i>';
        b.addEventListener('click', () => { const on = t.classList.toggle('aui-fopen'); b.classList.toggle('on', on); if (on) b.scrollIntoView({ block: 'start', behavior: 'smooth' }); });
        const a = document.createElement('button'); a.type = 'button'; a.id = 'auiSvAll'; a.textContent = '보이는 단지 전체 선택';
        a.addEventListener('click', () => { const x = $('svAll'); if (x) x.click(); });
        bar.insertBefore(a, bar.firstChild); bar.insertBefore(b, bar.firstChild);
        t.addEventListener('change', svBadge); t.addEventListener('input', svBadge);
      }
    }
    if (!svHistClosed) { svHistClosed = true; const d = $('svHistBox'); if (d) d.open = false; }      // 내 조사 기록은 처음엔 접어 둠 (길어서)
    const tb = $('svTable');
    if (tb && !tb._auiObs) {
      tb._auiObs = new MutationObserver(() => { if (!svRaf) svRaf = requestAnimationFrame(() => { svCards(); svSub(); svBadge(); }); });
      tb._auiObs.observe(tb, { childList: true });
    }
    const ti = $('svTitle'); if (ti && !ti._auiObs) { ti._auiObs = new MutationObserver(svSub); ti._auiObs.observe(ti, { childList: true, characterData: true, subtree: true }); }
    svCards(); svSub(); svBadge();
  }

  /* ───────────── 켜기/끄기 · 적용 ───────────── */
  function onTab() {
    curId = cur();
    document.body.dataset.auiTab = curId;
    if (!active()) return;
    if (curId && curId !== 'today') pushRecent(curId);
    drawNav();
    if (curId === 'today') renderToday();
    if (curId === 'tracking') decorateTracking();
    if (curId === 'survey') decorateSurvey();
  }
  function apply() {
    const on = active();
    document.body.classList.toggle('aui', on);
    if (on) { header(); drawNav(); curId = cur(); document.body.dataset.auiTab = curId; if (curId === 'today') renderToday(); decorateTracking(); decorateSurvey(); }
    else {
      closeSheet(); undecorate();
      if (curId === 'today' && typeof App !== 'undefined') App.showTab('start');      // 꺼졌는데 홈(오늘)에 있으면 예전 홈(지도)로
    }
    try { window.dispatchEvent(new Event('resize')); } catch (e) { /* 무시 */ }
  }
  function setOn(v) { st.on = v ? 1 : 0; save(); apply(); const g = $('auiGuideOn'); if (g) g.checked = !!st.on; }

  function guidePanel() {
    const tab = $('tab-guide'); if (!tab || $('auiGuide')) return;
    const s = document.createElement('section'); s.className = 'panel'; s.id = 'auiGuide';
    s.innerHTML = '<div class="bar"><strong>✨ 휴대폰 새 디자인</strong></div>' +
      '<label class="inline"><input type="checkbox" id="auiGuideOn"> 휴대폰에서 새 디자인(오늘의 브리핑 · 둥근 하단 메뉴) 사용</label>' +
      '<p class="hint" style="margin:6px 0 0">끄면 예전 화면(위쪽 탭 · 하단 탭바)으로 돌아갑니다. PC·태블릿은 원래대로이고 이 설정과 상관없어요.</p>';
    tab.appendChild(s);
    const c = $('auiGuideOn'); c.checked = !!st.on; c.addEventListener('change', () => setOn(c.checked));
  }

  function init() {
    if (inited) return; inited = true;
    load();
    try { const q = new URLSearchParams(location.search).get('aui'); if (q === '0' || q === '1') { st.on = +q; save(); } } catch (e) { /* 무시 */ }
    const root = $('tab-today'); if (root) { root.addEventListener('click', todayClick); root.addEventListener('change', (e) => { const t = e.target; if (!t || !t.matches || !t.matches('[data-q-lo],[data-q-hi]')) return; const o = Object.assign({}, Q()), v = +t.value || 0; if (t.hasAttribute('data-q-lo')) { o.lo = v; if (o.hi && v >= o.hi) o.hi = 0; } else { o.hi = v; if (v && v <= o.lo) o.lo = 0; } st.q = qNorm(o); save(); renderToday(); }); root.addEventListener('keydown', (e) => { if (e.key !== 'Enter') return; if (e.target.id === 'auiMemoIn') { e.preventDefault(); memoAdd(); } else if (e.target.id === 'auiTdIn') { e.preventDefault(); tdAdd(); } }); }
    obs = new MutationObserver(onTab);
    document.querySelectorAll('main.tab').forEach(el => obs.observe(el, { attributes: true, attributeFilter: ['hidden'] }));
    const tc = $('trackCount'); if (tc) new MutationObserver(() => { if (active()) { drawNav(); trkSub(); } }).observe(tc, { childList: true, characterData: true, subtree: true });
    let kbT = 0;
    document.addEventListener('focusin', (e) => { if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && !e.target.closest('#auiSheet')) { clearTimeout(kbT); document.body.classList.add('aui-kb'); } });
    document.addEventListener('focusout', () => { clearTimeout(kbT); kbT = setTimeout(() => document.body.classList.remove('aui-kb'), 150); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });
    (MQ.addEventListener ? MQ.addEventListener('change', apply) : MQ.addListener(apply));
    apply();
  }
  /** app.js 의 init 맨 끝에서 불림: 새로 열었으면 홈(오늘)부터 보여 줌 */
  function afterInit() {
    init(); guidePanel();
    if (!active()) return;
    let last = null; try { last = sessionStorage.getItem('apt.curTab'); } catch (e) { /* 무시 */ }
    if ((!last || last === 'today') && !sessionStorage.getItem('apt.openTab') && typeof App !== 'undefined') App.showTab('today');
    else onTab();
  }
  return { init, afterInit, apply, setOn, active, onReal, refresh: () => { if (active() && curId === 'today') renderToday(); }, go };
})();
