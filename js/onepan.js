/* ─────────────────────────────────────────────────────────
   onepan.js — [한판정리] 탭 : 수도권 단지를 한 장의 판에 "가격대별로" 늘어놓는 탭
   · 가로 = 지역 (서울 급지순 → 경기 급지순, 급지 이름은 표시하지 않음 · 순서는 설정에서 바꿈)
   · 세로 = 억대 칸 (네이버 매매 호가 기준 · 기본 1억 단위 · 폭 또는 경계를 직접 정함)
   · 카드 = 단지명·연식·세대수 / 평형·매매 호가·전세 호가 — 호가가 없으면 판 아래 "호가 없음" 칸
   · 다른 탭과 완전히 독립: 이 탭은 자기 저장 공간만 쓰고, 시세트래킹 등 다른 탭 기록은 읽기만 합니다.
   저장 위치: apt.onepan.v1 (단지 — { 네이버번호: 단지 }) · apt.onepanOpts.v1 (지역 순서·억대 칸·필터·올린 기록)
     둘 다 자동 동기화·백업·안전 보관(복구 지점)에 들어갑니다.
   단계: 0단계(뼈대·빈 판) → 1단계(단지 넣기·평형 넣고 빼기) → 2단계(엑셀로 호가 넣기) → 3단계(지역 전체) → 4단계(시세트래킹 보기) → 5단계(설정·휴대폰)
   ───────────────────────────────────────────────────────── */
const OnePan = (() => {
  const root = document.getElementById('tab-onepan');
  if (!root) return {};
  const KEY = 'apt.onepan.v1', OKEY = 'apt.onepanOpts.v1';
  const esc = (s) => U.esc(s);

  /* ── 기본 가로 순서 (지역코드) — 서울 급지순 → 경기 급지순 ── */
  const SEOUL = ['11680', '11650', '11170', '11710',                 // 강남 서초 용산 송파
    '11200', '11440', '11215', '11470',                              // 성동 마포 광진 양천
    '11740', '11590', '11560', '11110', '11140',                     // 강동 동작 영등포 종로 중구
    '11410', '11230', '11500', '11290', '11380', '11620', '11350',   // 서대문 동대문 강서 성북 은평 관악 노원
    '11530', '11545', '11260', '11305', '11320'];                    // 구로 금천 중랑 강북 도봉
  const GG = ['41290', '41135', '41465', '41173', '41131', '41463', '41133',   // 과천 분당 수지 동안 수정 기흥 중원
    '41310', '41410', '41192', '41194', '41196', '41461'];                     // 구리 군포 원미 소사 오정 처인
  const DEF_ORDER = [...SEOUL, ...GG];
  const DEF_OPTS = { v: 1, order: DEF_ORDER, band: { w: 1, lo: 3, hi: 30, cuts: null }, rent: true, ls: true, empty: false, rf: null, trk: false, trkF: '', cmp: false, cmpOnly: false, f: { hh: 300, hhNa: true, yr: 0, ps: [], gmin: 0, gmax: 0 }, log: [] };

  let items = {};                 // { 네이버번호: 단지 }
  let opts = { ...DEF_OPTS };
  let regMap = new Map();         // 지역코드 → [코드, 시도, 시군구]
  let inited = false;

  function load() {
    const v = Store.get(KEY, null); items = v && typeof v === 'object' && !Array.isArray(v) ? v : {};
    const o = Store.get(OKEY, null) || {};
    opts = { ...DEF_OPTS, ...o, band: { ...DEF_OPTS.band, ...(o.band || {}) }, f: { ...DEF_OPTS.f, ...(o.f || {}) } };
    if (!Array.isArray(opts.order) || !opts.order.length) opts.order = DEF_ORDER.slice();
  }
  const save = () => Store.set(KEY, items);
  const saveOpts = () => Store.set(OKEY, opts);

  /* ── 억대 칸: [{ lo, hi, label }] 비싼 칸이 위 (단위: 억) ── */
  function bands() {
    const b = opts.band;
    let cuts = Array.isArray(b.cuts) && b.cuts.length >= 2 ? [...new Set(b.cuts.map(Number).filter(x => x > 0))].sort((x, y) => x - y) : null;
    if (!cuts) { const w = Math.max(0.5, +b.w || 1); cuts = []; for (let x = +b.lo || 3; x <= (+b.hi || 30) + 1e-9; x = Math.round((x + w) * 100) / 100) cuts.push(x); }
    const out = [{ lo: cuts[cuts.length - 1], hi: Infinity, label: `${fmt(cuts[cuts.length - 1])}억 이상` }];
    for (let i = cuts.length - 1; i > 0; i--) {
      const lo = cuts[i - 1], hi = cuts[i];
      out.push({ lo, hi, label: hi - lo === 1 && Number.isInteger(lo) ? `${fmt(lo)}억대` : `${fmt(lo)}~${fmt(hi)}억` });
    }
    out.push({ lo: 0, hi: cuts[0], label: `${fmt(cuts[0])}억 미만` });
    return out;
  }
  const fmt = (x) => (Number.isInteger(x) ? String(x) : x.toFixed(1).replace(/\.0$/, ''));

  /* ── 가로 지역: 기본 순서 + 단지가 있는데 순서에 없는 지역은 끝에 붙임 ── */
  function columns() {
    const list = opts.order.filter(c => regMap.has(c));
    Object.values(items).forEach(it => { if (it && it.code && !list.includes(it.code) && regMap.has(it.code)) list.push(it.code); });
    return list;
  }
  function colName(code) {
    const r = regMap.get(code); if (!r) return code;
    const sgg = String(r[2] || ''), m = sgg.match(/^(\S+시)\s+(\S+구)$/);
    return m ? `${m[2]}<small>${esc(m[1])}</small>` : esc(sgg);
  }

  /* ── 평형 묶음 (수집 버튼과 같은 기준: 59 = 58~60.9㎡, 74 = 72~76.9㎡, 84 = 83~85.9㎡) ── */
  const binOf = (a) => { a = +a; return a >= 58 && a < 61 ? 59 : a >= 72 && a < 77 ? 74 : a >= 83 && a < 86 ? 84 : Math.floor(a); };
  const eok = (man) => (man == null ? '' : (man / 10000).toFixed(man >= 100000 ? 1 : 2).replace(/\.0+$|(\.\d*?)0+$/, '$1') + '억');
  const KIND = { A04: '재건축', B01: '분양권' };
  const nvLink = (n) => `https://fin.land.naver.com/complexes/${n}`;

  /** 네이버 단지 정보 → 평형 목록 { g: { exc, sup, hh, types } } (g = 전용㎡ 내림) */
  function pyeongsOf(it) {
    const out = {};
    (it && it.p || []).forEach(p => {
      const g = Math.floor(+p[1]); if (!(g > 0)) return;
      const o = out[g] || (out[g] = { exc: +p[1], sup: +p[2] || null, hh: 0, types: [] });
      o.hh += +p[4] || 0; if (p[3]) o.types.push(String(p[3]));
    });
    return out;
  }
  /** 검색에서 고른 단지 → 저장할 단지 */
  function fromFinder(x) {
    const nv = Finder.naver(x.code, x.key);
    return { n: x.nv, code: x.code, key: x.key, nm: x.nvName || x.name, dn: x.dong || (nv && nv.dn) || '', yr: x.yr || (nv && +String(nv.ua || '').slice(0, 4)) || null,
      hh: x.hh || (nv && nv.hh) || null, kind: x.kind || (nv && nv.t) || '', ps: pyeongsOf(nv), sel: [], q: {}, t: Date.now() };
  }

  /* ── 필터 (보기만 바꿈 — 넣어 둔 평형은 지우지 않음) ── */
  function passItem(it) {
    const f = opts.f;
    if (f.hh && it.hh && it.hh < f.hh) return false;
    if (f.hh && !it.hh && !f.hhNa) return false;
    if (f.yr && it.yr && it.yr < f.yr) return false;
    return true;
  }
  function passG(g) {
    const f = opts.f, ps = f.ps || [];
    if (ps.length && !ps.includes(binOf(g))) return false;
    if (f.gmin && g < f.gmin) return false;
    if (f.gmax && g > f.gmax) return false;
    return true;
  }
  /** 판에 놓을 카드들: [{ it, g, s(만원)|null }] */
  /** 시세트래킹 단지 → 카드 (읽기만 — 시세트래킹 기록은 바꾸지 않음) */
  function trkCards() {
    const out = []; let hid = 0;
    if (typeof Tracking === 'undefined') return { list: out, hid };
    const f = opts.trkF || '';
    for (const t of Tracking.all()) {
      if (f && !(t.folders || []).includes(f)) continue;
      const qs = t.quotes || {}, yms = Object.keys(qs).map(Number).filter(ym => qs[ym] && (qs[ym].s != null || qs[ym].r != null)).sort((a, b) => b - a);
      const ym = yms[0], q0 = ym ? qs[ym] : {};
      const it = { n: 'trk:' + t.id, id: t.id, code: t.code, nm: t.name, dn: t.dong || '', yr: +t.buildYear || null, hh: +String(t.households || '').replace(/[^\d]/g, '') || null, kind: '', trk: true };
      const g = +t.g;
      if (!passItem(it) || !passG(g)) { hid++; continue; }
      const at = ym ? `${ymLabel(ym)}${(t.qt || {})[ym] ? ` · ${(t.qt || {})[ym]} 입력` : ''}` : '';
      const pym = yms.find(y => y < ym && qs[y] && qs[y].s != null), pq = pym ? qs[pym] : null;
      out.push({ it, g, s: q0.s ?? null, q: { s: q0.s ?? null, sn: q0.sn ?? null, r: q0.r ?? null, rn: q0.rn ?? null, sk: !!((t.qs || {})[ym]), ym, atText: at,
        ...(pq ? { prev: { s: pq.s ?? null, r: pq.r ?? null, at: ymLabel(pym) } } : {}) } });
    }
    return { list: out, hid };
  }
  function cards() {
    if (opts.trk) return trkCards();
    const out = []; let hid = 0;
    for (const it of Object.values(items)) {
      if (!it || !Array.isArray(it.sel)) continue;
      for (const g of it.sel) {
        if (!passItem(it) || !passG(g)) { hid++; continue; }
        const q = (it.q || {})[g] || {};
        out.push({ it, g, s: q.s ?? null, q });
      }
    }
    return { list: out, hid };
  }
  const bandIdx = (bs, s) => bs.findIndex(b => s / 10000 >= b.lo && s / 10000 < b.hi);

  /* ── 그리기 ── */
  function css() {
    if (document.getElementById('onepanCss')) return;
    const s = document.createElement('style'); s.id = 'onepanCss';
    s.textContent = `#tab-onepan .ophead{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:6px}
#tab-onepan .ophead h2{margin:0;font-size:18px}
#tab-onepan .opbar{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;margin:6px 0}
#tab-onepan .opbar .fhost{position:relative;flex:1 1 280px;max-width:460px}
#tab-onepan .opbar input[type=search]{width:100%}
#tab-onepan .opbar input[type=number]{width:76px}
#tab-onepan .opbar label{font-size:13px;display:inline-flex;gap:4px;align-items:center}
#tab-onepan .opnote{font-size:12.5px;color:var(--sub,#8b949e);line-height:1.6;margin:0 0 8px}
#tab-onepan .opwrap{overflow:auto;max-height:calc(100vh - 250px);border:1px solid var(--line,#30363d);border-radius:10px}
#tab-onepan table.opboard{border-collapse:separate;border-spacing:0;font-size:12px;min-width:100%}
#tab-onepan .opboard th,#tab-onepan .opboard td{border-right:1px solid var(--line,#30363d);border-bottom:1px solid var(--line,#30363d);vertical-align:top;padding:4px}
#tab-onepan .opboard thead th{position:sticky;top:0;z-index:3;background:var(--card,#161b22);font-weight:700;text-align:center;min-width:132px;white-space:nowrap;line-height:1.25}
#tab-onepan .opboard thead th small{display:block;font-weight:400;font-size:10.5px;color:var(--sub,#8b949e)}
#tab-onepan .opboard th.band{position:sticky;left:0;z-index:2;background:var(--card,#161b22);text-align:right;white-space:nowrap;min-width:70px;font-weight:700}
#tab-onepan .opboard thead th.band{z-index:4}
#tab-onepan .opboard td{height:30px}
#tab-onepan .opboard tr.none th.band,#tab-onepan .opboard tr.none td{background:rgba(139,148,158,.08)}
#tab-onepan .opcard{display:block;width:100%;text-align:left;background:var(--panel2,#1c2128);border:1px solid var(--line,#30363d);border-left:3px solid var(--accent,#58a6ff);border-radius:7px;padding:4px 6px;margin:0 0 4px;color:var(--text);font-size:12px;line-height:1.35;cursor:pointer}
#tab-onepan .opcard:hover{border-color:var(--accent,#58a6ff)}
#tab-onepan .opcard b{font-size:12.5px}
#tab-onepan .opcard .m{color:var(--sub,#8b949e);font-size:11px}
#tab-onepan .opcard .p{display:block;font-size:11.5px}
#tab-onepan .opcard .p em{font-style:normal;font-weight:800}
.opbxpre button{width:auto!important;padding:3px 10px!important;font-size:12px;margin:0!important}
#tab-onepan .opcard .lx{display:block;font-size:10.5px;color:#d97706;opacity:.9}
#tab-onepan .opcard.noq{border-left-color:var(--sub,#8b949e);opacity:.85}
#tab-onepan .opcard.old{opacity:.55}
#tab-onepan .dl{font-size:10.5px;font-weight:700;white-space:nowrap}#tab-onepan .dl.up{color:#e5484d}#tab-onepan .dl.dn{color:#3e8bff}#tab-onepan .dl.same{color:var(--sub,#8b949e);font-weight:400}#tab-onepan .dl.nw{color:#16a34a}
#tab-onepan.trkmode .opcard{border-left-color:#30a46c}
#tab-onepan[data-size="s"] .opcard{font-size:11px;padding:2px 5px}#tab-onepan[data-size="s"] .opcard b{font-size:11.5px}#tab-onepan[data-size="s"] .opboard thead th{min-width:104px}
#tab-onepan[data-size="l"] .opcard{font-size:13.5px;padding:6px 8px}#tab-onepan[data-size="l"] .opcard b{font-size:14px}#tab-onepan[data-size="l"] .opboard thead th{min-width:170px}
#tab-onepan .oppager{display:flex;gap:6px;align-items:center;padding:6px;position:sticky;left:0;background:var(--card,#161b22);border-bottom:1px solid var(--line,#30363d)}
#tab-onepan .oppager select{flex:1;min-width:0}
#tab-onepan .opmob{display:none}
@media (max-width:700px){#tab-onepan .opmob{display:inline-flex}#tab-onepan #opFilters{display:none}#tab-onepan.fopen #opFilters{display:flex}#tab-onepan .opwrap{max-height:calc(100vh - 170px)}#tab-onepan .opboard thead th{min-width:0;width:45%}#tab-onepan .opboard th.band{min-width:54px;font-size:11px}#tab-onepan .opnote{display:none}#tab-onepan .opbar .fhost{flex-basis:100%;max-width:none}}
#opSetDlg .ordlist{max-height:44vh;overflow:auto;border:1px solid var(--line);border-radius:8px;padding:4px}
#opSetDlg .ordlist div{display:flex;gap:6px;align-items:center;padding:4px 6px;border-radius:6px;cursor:grab;font-size:13px}
#opSetDlg .ordlist div:hover{background:var(--hover)}#opSetDlg .ordlist div.drag{opacity:.4}#opSetDlg .ordlist div.over{box-shadow:inset 0 2px 0 var(--accent)}
#opSetDlg .ordlist .num{width:26px;color:var(--sub);text-align:right;font-size:11px}#opSetDlg .ordlist .grow{flex:1}
#opSetDlg .ordlist button{padding:1px 7px;font-size:12px}
#tab-onepan .opbar button:disabled,#tab-onepan .opbar input:disabled{opacity:.35;cursor:not-allowed}
#tab-onepan .optrk{background:rgba(48,164,108,.12);border:1px solid rgba(48,164,108,.4);border-radius:8px;padding:3px 8px}
#tab-onepan .opcard .tg{display:inline-block;font-size:10px;padding:0 4px;border-radius:5px;background:rgba(234,179,8,.18);color:#d97706;margin-left:3px;vertical-align:1px}
#opModal .opps{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:6px;margin:8px 0}
#opModal .opps label{display:flex;gap:6px;align-items:flex-start;border:1px solid var(--line);border-radius:8px;padding:6px 8px;font-size:13px;cursor:pointer}
#opModal .opps label small{display:block;color:var(--sub);font-size:11px}
#opModal .opps label.on{border-color:var(--accent);background:rgba(88,166,255,.08)}
#opModal table{width:100%;border-collapse:collapse;font-size:13px}#opModal td,#opModal th{padding:4px 6px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}
#opModal .up{color:#e5484d;font-weight:700}#opModal .dn{color:#3e8bff;font-weight:700}#opModal .nw{color:#16a34a;font-weight:700}
#opModal .tg{display:inline-block;font-size:10px;padding:0 4px;border-radius:5px;background:rgba(234,179,8,.18);color:#d97706}
#opModal .oprow{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:8px}`;
    document.head.appendChild(s);
  }
  function shell() {
    root.innerHTML = `<div class="ophead"><h2>한판정리</h2><span class="hint" id="opSum"></span></div>
      <div class="opbar">
        <span class="fhost"><input type="search" id="opFind" placeholder="🔎 단지 검색해서 넣기 (네이버 단지 이름, 예: 헬리오시티)" autocomplete="off"></span>
        <button type="button" id="opRegion" title="지역을 골라 그 지역 네이버 단지를 조건에 맞게 한꺼번에 넣어요 (호가는 모으지 않아요)">🗺 지역 전체 넣기</button>
        <button type="button" id="opXls" title="넣어 둔 평형을 아틀라스 수집 버튼 [내 단지 호가]에 넣을 엑셀로 받아요">⬇ ① 수집용 엑셀 받기</button>
        <button type="button" id="opUp" class="primary" title="수집 버튼이 만든 결과 엑셀(.xlsx) 또는 .json">⬆ ② 수집 결과 올리기</button>
        <button type="button" id="opBoardX" title="호가가 채워진 지금 한판을 엑셀로 받아요 (시트 두 장: 한판 · 목록). 내 컴퓨터에만 저장돼요">📥 한판 엑셀</button>
        <input type="file" id="opFile" accept=".xlsx,.json" hidden>
        <button type="button" id="opFTog" class="opmob" title="평형·세대수·연식 필터 열기/닫기">필터 ▾</button>
        <button type="button" id="opSet" title="지역 순서 · 억대 칸 · 카드 크기">⚙ 설정</button>
        <span class="hint" id="opUpd"></span>
      </div>
      <div class="opbar" id="opFilters">
        <span class="presets" id="opPs" title="평형 묶음: 59 = 58~60.9㎡ · 74 = 72~76.9㎡ · 84 = 83~85.9㎡">
          <button type="button" data-ps="">전체</button><button type="button" data-ps="59">59</button><button type="button" data-ps="74">74</button><button type="button" data-ps="84">84</button></span>
        <label>전용 <input type="number" id="opGmin" min="0" placeholder="㎡~"> ~ <input type="number" id="opGmax" min="0" placeholder="~㎡"></label>
        <label>세대수 <input type="number" id="opHh" min="0" step="50" placeholder="전체"> 이상</label>
        <label>연식 <input type="number" id="opYr" min="1970" max="2035" placeholder="전체"> 년 이후</label>
        <label><input type="checkbox" id="opRent"> 전세 표시</label>
        <label title="세 낀 매물까지 포함한 최저 호가가 매매 호가보다 쌀 때 카드 아래에 작게 보여 줘요 (수집 버튼 v3.4 결과부터)"><input type="checkbox" id="opLs"> 세낀 최저</label>
        <label><input type="checkbox" id="opEmpty"> 빈 지역도 보기</label>
        <label title="지난번 올린 호가(시세트래킹 보기에서는 지난달 호가)와 비교해 오름·내림을 카드에 표시해요"><input type="checkbox" id="opCmp"> 📊 지난 호가와 비교</label>
        <label id="opCmpOnlyL" hidden><input type="checkbox" id="opCmpOnly"> 바뀐 카드만</label>
        <label class="optrk" title="시세트래킹 단지와 그 최근 호가로 판을 그려요 (시세트래킹에 있는 지역만 · 읽기만 해요)"><input type="checkbox" id="opTrk"> 📈 시세트래킹 단지로 보기</label>
        <select id="opTrkF" hidden title="시세트래킹 폴더"></select>
      </div>
      <p class="opnote">가로는 서울 → 경기 순으로 지역, 세로는 <b>네이버 매매 호가</b> 억대 칸이에요. 호가가 없는 카드는 맨 아래 <b>호가 없음</b> 줄에 모여요. 카드를 누르면 평형 넣기/빼기·네이버 페이지·빼기를 할 수 있어요.
      <br>호가 넣기: <b>① 수집용 엑셀 받기</b> → 네이버페이 부동산에서 <a href="#atlas-collector">아틀라스 수집 버튼</a> <b>[내 단지 호가]</b>에 그 엑셀 넣기 → 나온 결과 엑셀을 <b>② 수집 결과 올리기</b>. 이 탭은 다른 탭과 따로 저장되고, 다른 탭의 기록은 바꾸지 않아요.</p>
      <div class="opwrap" id="opWrap"></div>`;
    Finder.attach(document.getElementById('opFind'), (x) => { document.getElementById('opFind').value = ''; addFound(x); });
    const $ = (id) => document.getElementById(id);
    $('opPs').onclick = (e) => {
      const b = e.target.closest('button[data-ps]'); if (!b) return;
      const v = b.dataset.ps, cur = new Set(opts.f.ps || []);
      if (!v) cur.clear(); else if (cur.has(+v)) cur.delete(+v); else cur.add(+v);
      opts.f.ps = [...cur].sort((a, c) => a - c); saveOpts(); syncFilters(); render();
    };
    const num = (id, k) => { $(id).onchange = () => { const v = $(id).value.trim(); opts.f[k] = v === '' ? 0 : +v; saveOpts(); render(); }; };
    num('opGmin', 'gmin'); num('opGmax', 'gmax'); num('opHh', 'hh'); num('opYr', 'yr');
    $('opRent').onchange = () => { opts.rent = $('opRent').checked; saveOpts(); render(); };
    $('opLs').onchange = () => { opts.ls = $('opLs').checked; saveOpts(); render(); };
    $('opEmpty').onchange = () => { opts.empty = $('opEmpty').checked; saveOpts(); render(); };
    $('opCmp').onchange = () => { opts.cmp = $('opCmp').checked; saveOpts(); syncFilters(); render(); };
    $('opCmpOnly').onchange = () => { opts.cmpOnly = $('opCmpOnly').checked; saveOpts(); render(); };
    $('opTrk').onchange = () => { opts.trk = $('opTrk').checked; saveOpts(); syncFilters(); render(); };
    $('opTrkF').onchange = () => { opts.trkF = $('opTrkF').value; saveOpts(); render(); };
    $('opXls').onclick = exportXls;
    $('opRegion').onclick = regionDlg;
    $('opSet').onclick = settingsDlg;
    $('opFTog').onclick = () => root.classList.toggle('fopen');
    window.addEventListener('resize', () => { if (!root.hidden && isMobile() !== lastMobile) render(); });
    $('opUp').onclick = () => $('opFile').click();
    $('opBoardX').onclick = boardXlsDlg;
    $('opFile').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) upload(f); };
    $('opWrap').onchange = (e) => { if (e.target.id === 'opPgSel') { mPage = +e.target.value; render(); } };
    $('opWrap').onclick = (e) => {
      const pg = e.target.closest('button[data-pg]'); if (pg) { mPage += +pg.dataset.pg; render(); return; }
      const c = e.target.closest('.opcard'); if (!c) return; if (opts.trk) trkMenu(c.dataset.n, +c.dataset.g); else cardMenu(c.dataset.n, +c.dataset.g); };
    syncFilters();
  }
  function syncFilters() {
    const $ = (id) => document.getElementById(id), f = opts.f, ps = f.ps || [];
    $('opPs').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.ps ? ps.includes(+b.dataset.ps) : !ps.length));
    $('opGmin').value = f.gmin || ''; $('opGmax').value = f.gmax || ''; $('opHh').value = f.hh || ''; $('opYr').value = f.yr || '';
    $('opRent').checked = !!opts.rent; $('opLs').checked = opts.ls !== false; $('opEmpty').checked = !!opts.empty;
    $('opCmp').checked = !!opts.cmp; $('opCmpOnly').checked = !!opts.cmpOnly; $('opCmpOnlyL').hidden = !opts.cmp;
    const trk = !!opts.trk; $('opTrk').checked = trk;
    ['opFind', 'opRegion', 'opXls', 'opUp'].forEach(id => { $(id).disabled = trk; });
    $('opTrkF').hidden = !trk;
    if (trk && typeof Tracking !== 'undefined') {
      const fs = Tracking.folderList ? Tracking.folderList() : [];
      $('opTrkF').innerHTML = `<option value="">모든 폴더</option>${fs.map(f => `<option value="${esc(f)}">${esc(f)}</option>`).join('')}`;
      $('opTrkF').value = fs.includes(opts.trkF) ? opts.trkF : '';
    }
    root.classList.toggle('trkmode', trk);
  }
  /** 지난 호가와 비교: { d(만원), kind: up|dn|same|new|none, prevBand } */
  function cmpOf(c, bs) {
    const p = c.q && c.q.prev;
    if (!p || p.s == null) return { kind: c.s != null && p ? 'new' : 'none' };
    if (c.s == null) return { kind: 'gone', prev: p };
    const d = c.s - p.s, bi = bandIdx(bs, c.s), pi = bandIdx(bs, p.s);
    return { d, kind: d > 0 ? 'up' : d < 0 ? 'dn' : 'same', prev: p, moved: bi !== pi ? (bi < pi ? 'up' : 'dn') : '' };
  }
  const eokD = (d) => `${d > 0 ? '+' : d < 0 ? '−' : ''}${Math.abs(d) >= 10000 ? (Math.abs(d) / 10000).toFixed(2).replace(/\.?0+$/, '') + '억' : Math.abs(d).toLocaleString() + '만'}`;
  function cardHtml(c) {
    const it = c.it, q = c.q || {}, yy = it.yr ? `’${String(it.yr).slice(2)}` : '', hh = it.hh ? `${(+it.hh).toLocaleString()}세대` : '';
    const rent = opts.rent && q.r != null ? ` · 전세 ${eok(q.r)}` : '';
    let cmp = '';
    if (opts.cmp && c.cmp) {
      const k = c.cmp.kind, pv = c.cmp.prev;
      cmp = k === 'up' || k === 'dn' ? ` <span class="dl ${k}" title="${esc(pv.at ? String(pv.at).slice(0, 10) : '')} ${eok(pv.s)} → ${eok(c.s)}">${k === 'up' ? '▲' : '▼'}${eokD(c.cmp.d)}${c.cmp.moved ? (c.cmp.moved === 'up' ? ' ⇡칸' : ' ⇣칸') : ''}</span>`
        : k === 'same' ? ' <span class="dl same">→ 그대로</span>' : k === 'new' ? ' <span class="dl nw">새 호가</span>' : k === 'gone' ? ` <span class="dl" title="지난 호가 ${eok(pv.s)}">호가 사라짐</span>` : '';
    }
    const price = c.s != null ? `매매 <em>${eok(c.s)}</em>${q.sk ? '<span class="tg" title="세입자 없는 매물이 없어 세 낀 매물 최저가">세낀</span>' : ''}${rent}` : `호가 없음${rent}`;
    const old = !it.trk && q.at && (Date.now() - new Date(String(q.at).replace(' ', 'T')).getTime()) > 30 * 864e5;
    return `<button type="button" class="opcard${c.s == null ? ' noq' : ''}${old ? ' old' : ''}" data-n="${esc(String(it.n))}" data-g="${c.g}" title="${esc(it.dn || '')} ${esc(it.nm)}${q.at ? ` · ${esc(String(q.at).slice(0, 16))} 수집` : ''}${q.atText ? ` · ${esc(q.atText)}` : ''}${old ? ' (30일 넘은 호가)' : ''} · 눌러서 메뉴">` +
      `<b>${esc(it.nm)}</b>${KIND[it.kind] ? `<span class="tg">${KIND[it.kind]}</span>` : ''} <span class="m">${[yy, hh].filter(Boolean).join(' · ')}</span>` +
      `<span class="p">${c.g}㎡ · ${price}${cmp}</span>` +
      (opts.ls !== false && q.ls != null && (c.s == null || q.ls < c.s) ? `<span class="lx" title="세 낀 매물까지 포함한 최저 호가${q.lsd ? ' · 그 매물 입주가능일: ' + esc(q.lsd) : ''}">세낀 최저 ${eok(q.ls)}${q.lsd ? ` · ${esc(String(q.lsd).replace(/\s*이후.*$/, '').slice(0, 14))}` : ''}</span>` : '') + `</button>`;
  }
  function render() {
    const wrap = document.getElementById('opWrap'); if (!wrap) return;
    const bs = bands(), got = cards(), hid = got.hid;
    let list = got.list;
    list.forEach(c => { c.cmp = cmpOf(c, bs); });
    let cmpHid = 0;
    if (opts.cmp && opts.cmpOnly) { const keep = list.filter(c => ['up', 'dn', 'new', 'gone'].includes(c.cmp.kind)); cmpHid = list.length - keep.length; list = keep; }
    // 칸마다 카드 모으기
    const cell = new Map();          // `${code}|${band idx or 'none'}` → [card]
    const used = new Set();
    for (const c of list) {
      const bi = c.s != null ? bandIdx(bs, c.s) : -1;
      const k = `${c.it.code}|${bi < 0 ? 'none' : bi}`;
      if (!cell.has(k)) cell.set(k, []); cell.get(k).push(c); used.add(c.it.code);
    }
    for (const arr of cell.values()) arr.sort((a, b) => (b.s || 0) - (a.s || 0) || a.it.nm.localeCompare(b.it.nm, 'ko') || a.g - b.g);
    let all = columns();
    if (opts.trk) { const tc = new Set(typeof Tracking !== 'undefined' ? Tracking.all().map(t => t.code) : []); all = [...all, ...[...tc].filter(c => !all.includes(c) && regMap.has(c))].filter(c => tc.has(c)); }   // 시세트래킹에 있는 지역만
    let cols = opts.empty || !used.size ? all : all.filter(c => used.has(c));
    // 휴대폰: 지역 2곳씩 넘겨 보기
    lastMobile = isMobile();
    let pager = '';
    if (lastMobile && cols.length > MPER) {
      const pages = Math.ceil(cols.length / MPER); mPage = Math.min(Math.max(0, mPage), pages - 1);
      const opt = cols.map((c, i) => `<option value="${Math.floor(i / MPER)}" ${Math.floor(i / MPER) === mPage && i % MPER === 0 ? 'selected' : ''}>${esc(regName(c))}</option>`).filter((_, i) => i % MPER === 0).join('');
      pager = `<div class="oppager"><button type="button" data-pg="-1" ${mPage ? '' : 'disabled'}>◀</button><select id="opPgSel">${cols.map((c, i) => i % MPER === 0 ? `<option value="${i / MPER}" ${i / MPER === mPage ? 'selected' : ''}>${cols.slice(i, i + MPER).map(regName).map(esc).join(' · ')}</option>` : '').join('')}</select><span class="hint">${mPage + 1}/${pages}</span><button type="button" data-pg="1" ${mPage < pages - 1 ? '' : 'disabled'}>▶</button></div>`;
      void opt;
      cols = cols.slice(mPage * MPER, mPage * MPER + MPER);
    }
    const td = (code, k) => `<td>${(cell.get(`${code}|${k}`) || []).map(cardHtml).join('')}</td>`;
    const head = `<tr><th class="band">억대</th>${cols.map(c => `<th data-code="${c}">${colName(c)}</th>`).join('')}</tr>`;
    // 카드가 없는 맨 위·맨 아래 억대 줄은 접음 (단지가 있을 때만)
    let top = 0, bot = bs.length - 1;
    if (list.some(c => c.s != null)) {
      const idx = list.filter(c => c.s != null).map(c => bandIdx(bs, c.s));
      top = Math.max(0, Math.min(...idx)); bot = Math.min(bs.length - 1, Math.max(...idx));
    }
    const rows = bs.map((b, i) => (i < top || i > bot ? '' : `<tr><th class="band">${esc(b.label)}</th>${cols.map(c => td(c, i)).join('')}</tr>`)).join('');
    const none = `<tr class="none"><th class="band">호가 없음</th>${cols.map(c => td(c, 'none')).join('')}</tr>`;
    root.dataset.size = opts.size || 'm';
    wrap.innerHTML = pager + `<table class="opboard"><thead>${head}</thead><tbody>${rows}${none}</tbody></table>`;
    const nCx = opts.trk ? new Set(list.map(c => c.it.id)).size : Object.keys(items).length, nCard = list.length, nQ = list.filter(c => c.s != null).length;
    const last = (opts.log || [])[0];
    document.getElementById('opUpd').textContent = opts.trk ? '📈 시세트래킹 단지를 보는 중 (각 단지의 가장 최근 달 호가 · 읽기만 해요)' : last ? `호가 업데이트: ${String(last.at).slice(0, 16)} (${last.n}장)` : '아직 올린 호가가 없어요';
    const cc = (k) => list.filter(c => c.cmp && c.cmp.kind === k).length;
    const cmpTxt = opts.cmp ? ` · 지난 호가 대비 오름 ${cc('up')} · 내림 ${cc('dn')} · 그대로 ${cc('same')}${cc('new') ? ` · 새 호가 ${cc('new')}` : ''}${cmpHid ? ` · 그대로이거나 비교할 호가가 없는 카드 ${cmpHid}장 숨김` : ''}` : '';
    document.getElementById('opSum').textContent = `${opts.trk ? '시세트래킹 ' : ''}단지 ${nCx}개 · 카드 ${nCard}장 (호가 있음 ${nQ}) · 지역 ${cols.length}곳${hid ? ` · 필터로 숨긴 카드 ${hid}장` : ''}${cmpTxt}`;
  }

  /* ── 단지 넣기 · 평형 넣고 빼기 ── */
  async function addFound(x) {
    if (!x) return;
    if (!x.nv) { U.toast('네이버 단지 목록이 없는 지역의 단지예요. 🔗 네이버 단지 연결에서 그 지역 목록을 먼저 올려 주세요.'); return; }
    const had = items[x.nv];
    const it = had || fromFinder(x);
    if (!Object.keys(it.ps || {}).length) { U.toast('이 단지의 평형 정보를 찾지 못했어요.'); return; }
    pickPyeong(it, !had);
  }
  function modal() {
    let m = document.getElementById('opModal');
    if (!m) {
      m = document.createElement('div'); m.className = 'modal'; m.id = 'opModal'; m.hidden = true;
      m.addEventListener('click', (e) => { if (e.target === m || e.target.closest('[data-close]')) m.hidden = true; });
      document.body.appendChild(m);
    }
    return m;
  }
  /** 평형 넣기/빼기 창 — isNew 면 저장하며 단지를 새로 넣음 */
  function pickPyeong(it, isNew) {
    const m = modal(), gs = Object.keys(it.ps).map(Number).sort((a, b) => a - b), sel = new Set(it.sel || []);
    const opt = (g) => { const p = it.ps[g]; return `<label class="${sel.has(g) ? 'on' : ''}"><input type="checkbox" data-g="${g}" ${sel.has(g) ? 'checked' : ''}>
      <span><b>${g}㎡</b> <small>${p.sup ? `공급 ${Math.round(p.sup)}㎡ · ` : ''}${p.hh ? `${p.hh.toLocaleString()}세대` : ''}${p.types.length > 1 ? ` · ${p.types.length}타입` : ''}</small></span></label>`; };
    m.innerHTML = `<div class="modalbox" style="width:min(640px,100%)"><div class="bar"><strong>${esc(it.nm)} — 평형 ${isNew ? '골라서 넣기' : '넣기/빼기'}</strong><span class="grow"></span><button data-close>닫기</button></div>
      <p class="hint" style="margin:6px 0 0">${esc(regMap.get(it.code) ? regMap.get(it.code)[2] : '')} ${esc(it.dn || '')}${it.yr ? ` · ${it.yr}년` : ''}${it.hh ? ` · ${(+it.hh).toLocaleString()}세대` : ''} · 체크한 평형마다 카드가 한 장씩 생겨요.</p>
      <div class="presets" style="margin-top:8px"><button type="button" data-q="b3">59·74·84</button><button type="button" data-q="all">모두</button><button type="button" data-q="none">모두 해제</button></div>
      <div class="opps">${gs.map(opt).join('')}</div>
      <div class="oprow"><button class="primary" id="opOk">${isNew ? '이 평형으로 넣기' : '저장'}</button><button data-close>취소</button></div></div>`;
    m.hidden = false;
    const boxes = () => [...m.querySelectorAll('input[data-g]')];
    m.querySelector('.opps').onchange = (e) => { const l = e.target.closest('label'); if (l) l.classList.toggle('on', e.target.checked); };
    m.querySelector('.presets').onclick = (e) => {
      const q = e.target.dataset.q; if (!q) return;
      boxes().forEach(b => { b.checked = q === 'all' ? true : q === 'none' ? false : [59, 74, 84].includes(binOf(+b.dataset.g)); b.closest('label').classList.toggle('on', b.checked); });
    };
    document.getElementById('opOk').onclick = () => {
      const pick = boxes().filter(b => b.checked).map(b => +b.dataset.g);
      if (!pick.length) { if (isNew) return U.toast('평형을 하나 이상 골라 주세요.'); if (!confirm(`${it.nm}의 평형을 모두 빼면 단지도 판에서 빠져요. 뺄까요?`)) return; delete items[it.n]; }
      else { it.sel = pick; items[it.n] = it; }
      save(); m.hidden = true; render();
      const hidden = pick.length && (!passItem(it) || !pick.some(passG));
      U.toast(pick.length ? `${it.nm}: ${pick.map(g => g + '㎡').join(', ')} ${isNew ? '넣었어요' : '로 바꿨어요'}${hidden ? ' — 지금 필터(세대수·연식·평형) 때문에 판에는 안 보여요' : ''}` : `${it.nm}을(를) 뺐어요`);
    };
  }
  /** 시세트래킹 보기에서 카드를 눌렀을 때 — 보기만 */
  function trkMenu(n, g) {
    const c = trkCards().list.find(x => x.it.n === n && x.g === g); if (!c) return;
    const it = c.it, q = c.q, m = modal();
    m.innerHTML = `<div class="modalbox small"><div class="bar"><strong>${esc(it.nm)} ${g}㎡</strong><span class="grow"></span><button data-close>닫기</button></div>
      <p class="hint" style="margin:0">${esc(regName(it.code))} ${esc(it.dn || '')}${it.yr ? ` · ${it.yr}년` : ''}${it.hh ? ` · ${(+it.hh).toLocaleString()}세대` : ''}<br>
      ${q.s != null || q.r != null ? `매매 ${q.s != null ? eok(q.s) : '-'}${q.r != null ? ` · 전세 ${eok(q.r)}` : ''} · ${esc(q.atText || '')}` : '시세트래킹에 적힌 호가가 없어요.'}<br>
      시세트래킹 단지는 여기서 볼 수만 있어요. 호가를 고치려면 시세트래킹 탭에서 해 주세요.</p>
      <button id="opTGo">시세트래킹 탭으로 가기</button></div>`;
    m.hidden = false;
    document.getElementById('opTGo').onclick = () => { m.hidden = true; const b = document.querySelector('#tabs button[data-tab="tracking"]'); if (b) b.click(); };
  }
  /** 카드를 눌렀을 때 */
  function cardMenu(n, g) {
    const it = items[n]; if (!it) return;
    const m = modal(), q = (it.q || {})[g] || {};
    m.innerHTML = `<div class="modalbox small"><div class="bar"><strong>${esc(it.nm)} ${g}㎡</strong><span class="grow"></span><button data-close>닫기</button></div>
      <p class="hint" style="margin:0">${esc(regMap.get(it.code) ? regMap.get(it.code)[2] : '')} ${esc(it.dn || '')}${it.yr ? ` · ${it.yr}년` : ''}${it.hh ? ` · ${(+it.hh).toLocaleString()}세대` : ''}<br>
      ${q.s != null ? `매매 ${eok(q.s)}${q.sn != null ? ` (${q.sn}개)` : ''}${q.r != null ? ` · 전세 ${eok(q.r)}` : ''}${q.at ? ` · ${esc(String(q.at).slice(0, 10))} 수집` : ''}` : '아직 호가가 없어요.'}${q.prev && q.prev.s != null ? `<br>지난 호가: 매매 ${eok(q.prev.s)}${q.prev.r != null ? ` · 전세 ${eok(q.prev.r)}` : ''}${q.prev.at ? ` · ${esc(String(q.prev.at).slice(0, 10))}` : ''}` : ''}</p>
      <button id="opMPs">평형 넣기/빼기</button>
      <button id="opMNv">네이버 단지 페이지 열기</button>
      <button id="opMDelG">이 평형(${g}㎡)만 빼기</button>
      <button id="opMDel">단지 통째로 빼기</button></div>`;
    m.hidden = false;
    document.getElementById('opMPs').onclick = () => pickPyeong(it, false);
    document.getElementById('opMNv').onclick = () => { window.open(nvLink(it.n), '_blank', 'noopener'); };
    document.getElementById('opMDelG').onclick = () => {
      it.sel = (it.sel || []).filter(x => x !== g);
      if (!it.sel.length) delete items[n];
      save(); m.hidden = true; render(); U.toast(`${it.nm} ${g}㎡ 카드를 뺐어요`);
    };
    document.getElementById('opMDel').onclick = () => {
      if (!confirm(`${it.nm}을(를) 한판정리에서 뺄까요? (모은 호가도 같이 지워져요)`)) return;
      delete items[n]; save(); m.hidden = true; render(); U.toast(`${it.nm}을(를) 뺐어요`);
    };
  }

  /* ═════════ 2단계: 엑셀로 호가 넣기 ═════════ */
  const GROUP = ['매매', '매매 개수', '전월 대비', '전세', '전세 개수', '전월 대비', '매-전(투자금)', '전월 대비', '전세가율', '전월 대비'];   // 수집 버튼·시세트래킹과 같은 양식
  const ymLabel = (ym) => `${Math.floor(ym / 100)}년 ${ym % 100}월`;
  const nowYm = () => { const d = new Date(); return d.getFullYear() * 100 + d.getMonth() + 1; };
  const rowId = (it, g) => `${it.code}|${it.key || `${it.dn || ''}||${it.nm}`}#${g}`;     // 아틀라스ID 칸 (수집 버튼이 그대로 돌려줌)
  const regName = (code) => (regMap.get(code) ? regMap.get(code)[2] : code);

  /* ── 📥 한판 엑셀: 호가가 채워진 판을 그대로 (시트 ① 한판 · ② 목록) ── */
  function boardCards(all) {
    if (!all) {                                       // 지금 화면 그대로 (필터 · 바뀐 카드만 적용)
      const bs = bands(); let list = cards().list;
      list.forEach(c => { c.cmp = cmpOf(c, bs); });
      if (opts.cmp && opts.cmpOnly) list = list.filter(c => ['up', 'dn', 'new', 'gone'].includes(c.cmp.kind));
      return list;
    }
    const keep = opts;                                // 필터를 잠깐 끄고 모든 카드
    opts = { ...opts, f: { ...DEF_OPTS.f, hh: 0, hhNa: true, yr: 0, ps: [], gmin: 0, gmax: 0 }, cmpOnly: false };
    try { const bs = bands(), list = cards().list; list.forEach(c => { c.cmp = cmpOf(c, bs); }); return list; }
    finally { opts = keep; }
  }
  function boardXlsDlg() {
    const vis0 = boardCards(false), all0 = boardCards(true);
    if (!all0.length) return U.toast('한판에 카드가 없어요. 먼저 단지를 넣어 주세요.');
    const bx = { lo: '', hi: '', none: false, ...(opts.bx || {}) };
    const PRE = [['전체', '', ''], ['~5억', '', 5], ['5~10억', 5, 10], ['10~15억', 10, 15], ['15~20억', 15, 20], ['20~30억', 20, 30], ['30억~', 30, '']];
    const m = modal();
    m.innerHTML = `<div class="modalbox small"><div class="bar"><strong>📥 한판 엑셀 받기</strong><span class="grow"></span><button data-close>닫기</button></div>
      <p class="hint" style="margin:0">호가가 채워진 한판을 엑셀로 받아요. 시트 두 장이에요 — <b>한판</b>(화면 모양 그대로) · <b>목록</b>(카드 한 장 = 한 줄, 정렬·필터·계산용).<br>
      ${opts.trk ? '지금은 📈 시세트래킹 단지로 보는 중이라 그 화면을 받아요.<br>' : ''}호가가 들어 있으니 <b>내 컴퓨터에만</b> 두세요.</p>
      <div class="oprow" style="flex-wrap:wrap;gap:6px;align-items:center;margin-top:8px">
        <b style="font-size:13px">가격대 (매매 호가)</b>
        <input type="number" id="opBxLo" min="0" step="0.5" placeholder="최소" style="width:62px" value="${bx.lo}">억 이상 ~
        <input type="number" id="opBxHi" min="0" step="0.5" placeholder="최대" style="width:62px" value="${bx.hi}">억 미만
        <label style="font-size:12.5px"><input type="checkbox" id="opBxNone" ${bx.none ? 'checked' : ''}> 호가 없는 카드도 넣기</label></div>
      <div class="oprow chips opbxpre" style="flex-wrap:wrap;gap:4px;margin-top:4px" id="opBxPre">${PRE.map(([t, lo, hi]) => `<button type="button" class="chip" data-lo="${lo}" data-hi="${hi}">${t}</button>`).join('')}</div>
      <div class="hint" id="opBxCnt" style="margin:6px 0 2px"></div>
      <button class="primary" id="opBxVis"></button>
      <button id="opBxAll"></button>
      <div class="hint" id="opBxWhy" style="margin-top:4px"></div></div>`;
    m.hidden = false;
    const $i = (id) => document.getElementById(id);
    const read = () => {
      const lo = $i('opBxLo').value.trim(), hi = $i('opBxHi').value.trim();
      return { lo: lo === '' ? '' : +lo, hi: hi === '' ? '' : +hi, none: $i('opBxNone').checked };
    };
    const pass = (r) => (c) => {
      if (c.s == null) return r.none;
      const e = c.s / 10000;
      return (r.lo === '' || e >= r.lo) && (r.hi === '' || e < r.hi);
    };
    const tagOf = (r) => (r.lo === '' && r.hi === '' ? '' : `${r.lo === '' ? '' : r.lo}-${r.hi === '' ? '' : r.hi}억`);
    let cur = null;
    const upd = () => {
      const r = read(), f = pass(r), vis = vis0.filter(f), all = all0.filter(f), ranged = r.lo !== '' || r.hi !== '';
      cur = { r, vis, all };
      $i('opBxCnt').innerHTML = ranged || !r.none
        ? `조건: ${ranged ? `<b>${r.lo === '' ? '' : r.lo + '억 이상'}${r.lo !== '' && r.hi !== '' ? ' ~ ' : ''}${r.hi === '' ? '' : r.hi + '억 미만'}</b>` : '<b>모든 가격</b>'}${r.none ? ' · 호가 없는 카드 포함' : ' · 호가 없는 카드 빼고'}`
        : '조건: <b>모든 가격</b> · 호가 없는 카드 포함';
      if (r.lo !== '' && r.hi !== '' && r.lo >= r.hi) $i('opBxCnt').innerHTML += ' — <span style="color:#ef4444">최소가 최대보다 작아야 해요</span>';
      $i('opBxVis').textContent = `지금 화면에 보이는 카드만 (${vis.length}장)`;
      $i('opBxVis').disabled = !vis.length;
      $i('opBxAll').textContent = `필터 없이 전체 (${all0.length}장 중 ${all.length}장)`;
      const same = vis0.length === all0.length;
      $i('opBxAll').disabled = same || !all.length;
      $i('opBxWhy').textContent = same ? '아래 버튼이 꺼진 이유: 지금은 화면 필터(평형·세대수·연식·전용)로 숨긴 카드가 없어서, "보이는 카드만"과 "전체"가 같은 파일이에요. 위 버튼으로 받으면 돼요.'
        : !all.length ? '이 가격대에 맞는 카드가 없어요.' : '';
      document.querySelectorAll('#opBxPre .chip').forEach(b => b.classList.toggle('on', String(b.dataset.lo) === String(r.lo) && String(b.dataset.hi) === String(r.hi)));
    };
    ['opBxLo', 'opBxHi'].forEach(id => { $i(id).oninput = upd; });
    $i('opBxNone').onchange = upd;
    $i('opBxPre').onclick = (e) => { const b = e.target.closest('.chip'); if (!b) return; $i('opBxLo').value = b.dataset.lo; $i('opBxHi').value = b.dataset.hi; upd(); };
    const go = (list, isAll) => {
      const r = cur.r; opts.bx = r; saveOpts();
      if (r.lo !== '' && r.hi !== '' && r.lo >= r.hi) return U.toast('가격대의 최소가 최대보다 작아야 해요.');
      m.hidden = true; writeBoardXls(list, isAll, tagOf(r), r);
    };
    $i('opBxVis').onclick = () => go(cur.vis, false);
    $i('opBxAll').onclick = () => go(cur.all, true);
    upd();
  }
  async function writeBoardXls(list, isAll, ptag, pr) {
    try { await needXLSX(); } catch (e) { return U.toast(e.message); }
    const bs = bands(), cols0 = columns();
    const sgg = (c) => String((regMap.get(c) || [])[2] || c);
    const bi = (c) => (c.s != null ? bandIdx(bs, c.s) : -1);
    const bandLab = (c) => { const i = bi(c); return i < 0 ? (c.s == null ? '호가 없음' : '') : bs[i].label; };
    const used = [...new Set(list.map(c => c.it.code))];
    let cols = cols0.filter(c => used.includes(c)).concat(used.filter(c => !cols0.includes(c)));
    if (opts.empty && !isAll && !opts.trk) cols = cols0.slice();
    const ord = (c) => { const i = cols.indexOf(c); return i < 0 ? 999 : i; };
    const sorted = list.slice().sort((a, b) => ord(a.it.code) - ord(b.it.code) || (b.s ?? -1) - (a.s ?? -1) || a.it.nm.localeCompare(b.it.nm, 'ko') || a.g - b.g);
    const cmpTxt = (c) => {
      const k = c.cmp && c.cmp.kind;
      if (k === 'up' || k === 'dn') return `${k === 'up' ? '▲' : '▼'}${eokD(c.cmp.d).replace(/^[+−]/, '')}${c.cmp.moved ? ' (칸 이동)' : ''}`;
      return k === 'new' ? '새 호가' : k === 'gone' ? '호가 사라짐' : k === 'same' ? '그대로' : '';
    };
    const lsOk = (c) => c.q && c.q.ls != null && (c.s == null || c.q.ls < c.s);
    const cellText = (c) => {
      const q = c.q || {};
      let t = `${c.it.nm} ${c.g}㎡ ${c.s != null ? eok(c.s) : '호가 없음'}${q.sk ? ' 세낀' : ''}`;
      if (opts.rent && q.r != null) t += ` / 전세 ${eok(q.r)}`;
      if (opts.ls !== false && lsOk(c)) t += ` (세낀 최저 ${eok(q.ls)})`;
      if (opts.cmp) { const x = cmpTxt(c); if (x && x !== '그대로') t += ` ${x}`; }
      return t;
    };
    const d = new Date(), pad = (n) => String(n).padStart(2, '0'), ymd = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const W = cols.length + 1;
    // 시트 ① 한판: 억대 칸마다 카드 수만큼 줄을 써요 (한 칸에 카드 한 장)
    const prTxt = pr && (pr.lo !== '' || pr.hi !== '') ? ` · 가격대 ${pr.lo === '' ? '' : pr.lo + '억 이상'}${pr.lo !== '' && pr.hi !== '' ? ' ~ ' : ''}${pr.hi === '' ? '' : pr.hi + '억 미만'}` : '';
    const title = `한판정리 · ${ymd} · ${isAll ? '전체' : '보이는 카드'} ${list.length}장${prTxt} · 세로 기준: ${opts.trk ? '시세트래킹 최근 달 매매 호가' : '네이버 매매 호가'} · 금액은 억 원`;
    const A = [[title, ...Array(W - 1).fill('')], ['억대', ...cols.map(sgg)]];
    const merges = [{ s: { r: 0, c: 0 }, e: { r: 0, c: Math.max(0, W - 1) } }];
    const idxs = list.filter(c => c.s != null).map(bi).filter(i => i >= 0);
    const top = idxs.length ? Math.min(...idxs) : 0, bot = idxs.length ? Math.max(...idxs) : -1;
    const blocks = [];
    for (let i = top; i <= bot; i++) blocks.push({ lab: bs[i].label, pick: (c) => bi(c) === i });
    blocks.push({ lab: '호가 없음', pick: (c) => c.s == null || bi(c) < 0 });
    for (const b of blocks) {
      const per = cols.map(code => sorted.filter(c => c.it.code === code && b.pick(c)));
      const n = Math.max(1, ...per.map(a => a.length));
      if (b.lab === '호가 없음' && per.every(a => !a.length)) continue;
      const r0 = A.length;
      for (let k = 0; k < n; k++) A.push([k ? '' : b.lab, ...per.map(a => (a[k] ? cellText(a[k]) : ''))]);
      if (n > 1) merges.push({ s: { r: r0, c: 0 }, e: { r: r0 + n - 1, c: 0 } });
    }
    const ws1 = XLSX.utils.aoa_to_sheet(A);
    ws1['!merges'] = merges;
    ws1['!cols'] = [{ wch: 11 }, ...cols.map((_, j) => ({ wch: Math.min(48, Math.max(12, ...A.slice(1).map(r => String(r[j + 1] || '').length * 1.6))) }))];
    // 시트 ② 목록: 카드 한 장 = 한 줄 (금액은 만원 숫자)
    const head = ['지역', '단지명', '동', '종류', '연식', '세대수', '전용㎡', '매매(만원)', '매매 개수', '전세(만원)', '전세 개수', '매-전(만원)', '전세가율(%)', '세낀', '세낀 최저(만원)', '세낀 입주', '억대 칸',
      '지난 매매(만원)', '변동(만원)', '비교', '지난 수집일', '수집일', '네이버번호'];
    const B = [head, ...sorted.map(c => {
      const it = c.it, q = c.q || {}, pv = q.prev || {};
      const gap = c.s != null && q.r != null ? c.s - q.r : '', rate = c.s && q.r != null ? Math.round(q.r / c.s * 1000) / 10 : '';
      return [sgg(it.code), it.nm, it.dn || '', KIND[it.kind] || (it.trk ? '' : '아파트'), it.yr || '', it.hh || '', c.g,
        c.s ?? '', q.sn ?? '', q.r ?? '', q.rn ?? '', gap, rate, q.sk ? '세낀' : '', lsOk(c) ? q.ls : '', lsOk(c) ? (q.lsd || '') : '', bandLab(c),
        pv.s ?? '', c.cmp && c.cmp.d != null ? c.cmp.d : '', cmpTxt(c), pv.at ? String(pv.at).slice(0, 16) : '', it.trk ? (q.atText || '') : (q.at ? String(q.at).slice(0, 16) : ''), it.trk ? '' : (it.n ?? '')];
    })];
    const ws2 = XLSX.utils.aoa_to_sheet(B);
    ws2['!cols'] = head.map((h, i) => ({ wch: Math.min(30, Math.max(String(h).length * 2 + 1, ...B.slice(1, 300).map(r => String(r[i] ?? '').length * 1.4)) + 1) }));
    ws2['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(1, B.length - 1), c: head.length - 1 } }) };
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws1, '한판');
    XLSX.utils.book_append_sheet(wb, ws2, '목록');
    const tag = `${opts.trk ? '시세트래킹_' : ''}${isAll ? '전체_' : ''}${ptag ? ptag + '_' : ''}`;
    XLSX.writeFile(wb, `한판정리_${tag}${ymd.replace(/-/g, '')}.xlsx`);
    U.toast(`한판 엑셀을 받았어요 (${list.length}장 · 시트 한판 · 목록)`);
  }

  /** ① 수집용 엑셀 — 전체 또는 지금 판에 보이는 카드만 */
  function exportXls() {
    const all = [];
    for (const it of Object.values(items)) for (const g of (it.sel || [])) all.push({ it, g });
    if (!all.length) return U.toast('먼저 단지를 넣어 주세요.');
    const vis = cards().list;
    const m = modal();
    m.innerHTML = `<div class="modalbox small"><div class="bar"><strong>① 수집용 엑셀 받기</strong><span class="grow"></span><button data-close>닫기</button></div>
      <p class="hint" style="margin:0">받은 엑셀을 네이버페이 부동산(fin.land.naver.com)에서 <b><a href="#atlas-collector">아틀라스 수집 버튼</a> → [내 단지 호가]</b>에 넣으면 호가가 채워진 결과 엑셀이 나와요.</p>
      <button class="primary" id="opXAll">넣어 둔 평형 전부 (${all.length}장)</button>
      <button id="opXVis" ${vis.length && vis.length !== all.length ? '' : 'disabled'}>지금 판에 보이는 카드만 (${vis.length}장)</button></div>`;
    m.hidden = false;
    const go = (list, tag) => { writeXls(list, tag); m.hidden = true; };
    const codesIn = [...new Set(all.map(x => x.it.code))];
    const cols0 = columns(); codesIn.sort((a, b) => cols0.indexOf(a) - cols0.indexOf(b));
    if (codesIn.length > 1) {
      m.querySelector('.modalbox').insertAdjacentHTML('beforeend', `<div class="oprow"><select id="opXReg">${codesIn.map(c => `<option value="${c}">${esc(regName(c))} (${all.filter(x => x.it.code === c).length}장)</option>`).join('')}</select><button id="opXRegGo">이 지역만 받기</button></div>`);
      document.getElementById('opXRegGo').onclick = () => { const c = document.getElementById('opXReg').value; go(all.filter(x => x.it.code === c), regName(c)); };
    }
    document.getElementById('opXAll').onclick = () => go(all);
    document.getElementById('opXVis').onclick = () => go(vis.map(c => ({ it: c.it, g: c.g })));
  }
  /** 수집용 엑셀 파일 만들기 (list = [{ it, g }], tag = 파일 이름에 넣을 지역) */
  function writeXls(list, tag) {
    {
      const cols = columns(), ord = (c) => { const i = cols.indexOf(c); return i < 0 ? 999 : i; };
      list.sort((a, b) => ord(a.it.code) - ord(b.it.code) || a.it.nm.localeCompare(b.it.nm, 'ko') || a.g - b.g);
      const ym = nowYm();
      const fixed = ['지역', '단지명', '동', '연식', '세대수', '종류'], tail = ['아틀라스ID', '네이버번호', '전용㎡', '수집일', '세낀'];
      const top = ['한판정리 수집용 엑셀 — 아틀라스 수집 버튼 [내 단지 호가]에 넣으세요', '', '', '', '', '', ymLabel(ym), ...Array(GROUP.length - 1).fill(''), ...tail.map(() => '')];
      const head = [...fixed, ...GROUP, ...tail];
      const rows = list.map(({ it, g }) => [regName(it.code), it.nm, it.dn || '', it.yr || '', it.hh || '', KIND[it.kind] || '아파트', ...GROUP.map(() => ''), rowId(it, g), it.n, g, '', '']);
      const d = new Date(), pad = (n) => String(n).padStart(2, '0');
      const safe = (t) => String(t || '').replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/\s+/g, '').slice(0, 30);
      U.xlsx(`네이버수집용_한판정리_${tag ? safe(tag) + '_' : ''}${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}.xlsx`, [{ name: '시세트래킹', rows: [top, head, ...rows] }]);
      U.toast(`${list.length}장짜리 수집용 엑셀을 받았어요. 수집 버튼 [내 단지 호가]에 넣어 주세요.`);
    }
  }

  /** ② 결과 파일 읽기 → [{ n, g, s, sn, r, rn, sk }] */
  async function readResult(f) {
    const res = await NaverQuote.readFile(f);           // 수집 버튼 결과(.json/.xlsx) 읽기 — 시세트래킹 기록은 건드리지 않음
    const byId = new Map();
    for (const it of Object.values(items)) for (const g of Object.keys(it.ps || {})) byId.set(rowId(it, +g), { n: it.n, g: +g });
    const out = [], miss = [];
    for (const x of res.rows) {
      let hit = byId.get(String(x.id));
      if (!hit && x.n && items[x.n]) { const g = +(x.g ?? String(x.id).split('#')[1]); if (g) hit = { n: x.n, g: Math.floor(g) }; }
      if (!hit) { miss.push(x); continue; }
      out.push({ ...hit, s: x.s ?? null, sn: x.sn ?? null, r: x.r ?? null, rn: x.rn ?? null, sk: !!x.sk, ls: x.ls ?? null, lsd: x.lsd || '' });
    }
    return { ym: res.ym, at: res.at || '', rows: out, miss };
  }
  async function upload(f) {
    let res;
    try { res = await readResult(f); } catch (e) { return U.toast('읽지 못했어요: ' + (e.message || e)); }
    if (!res.rows.length) return U.toast(res.miss.length ? '이 파일의 단지가 한판정리에 없어요. 한판정리에서 받은 수집용 엑셀로 수집한 결과인지 확인해 주세요.' : '파일에 단지가 없어요.');
    const bs = bands(), lab = (s) => { if (s == null) return '호가 없음'; const i = bandIdx(bs, s); return i < 0 ? '' : bs[i].label; };
    const pl = res.rows.map(x => {
      const it = items[x.n], old = ((it && it.q) || {})[x.g] || {};
      const kind = old.s == null && x.s != null ? 'nw' : old.s != null && x.s != null && x.s !== old.s ? (x.s > old.s ? 'up' : 'dn') : (old.s != null && x.s == null ? 'gone' : 'same');
      return { x, it, old, kind, move: lab(old.s) !== lab(x.s) };
    }).filter(p => p.it);
    const cnt = (k) => pl.filter(p => p.kind === k).length, moves = pl.filter(p => p.move).length;
    const fmtQ = (q) => (q.s != null ? eok(q.s) : '-');
    const body = pl.filter(p => p.kind !== 'same').slice(0, 400).map(p => `<tr><td>${esc(regName(p.it.code))} <b>${esc(p.it.nm)}</b> ${p.x.g}㎡${p.x.sk ? ' <span class="tg">세낀</span>' : ''}</td>
      <td class="${p.kind === 'gone' ? '' : p.kind}">${fmtQ(p.old)} → ${fmtQ(p.x)}</td><td>${p.move ? `${esc(lab(p.old.s))} → <b>${esc(lab(p.x.s))}</b>` : ''}</td></tr>`).join('');
    const m = modal();
    m.innerHTML = `<div class="modalbox" style="width:min(820px,100%);max-height:92vh;overflow:auto"><div class="bar"><strong>② 수집 결과 올리기 — 미리보기</strong><span class="grow"></span><button data-close>닫기</button></div>
      <p style="margin:6px 0">수집 ${esc(String(res.at).slice(0, 16))} · 카드 ${pl.length}장 — 새로 생긴 호가 <b class="nw">${cnt('nw')}</b> · 오름 <b class="up">${cnt('up')}</b> · 내림 <b class="dn">${cnt('dn')}</b> · 같음 ${cnt('same')}${cnt('gone') ? ` · 호가 사라짐 ${cnt('gone')}` : ''} · 억대 칸이 바뀌는 카드 <b>${moves}</b>장${res.miss.length ? ` · 한판정리에 없는 줄 ${res.miss.length}개(건너뜀)` : ''}</p>
      <p class="hint" style="margin:0 0 6px">올리기 직전 상태는 <b>복구 지점</b>으로 자동 저장돼요. 다른 탭(시세트래킹·전수조사)의 기록은 바뀌지 않아요.</p>
      <div style="max-height:50vh;overflow:auto"><table><tr><th>단지 · 평형</th><th>매매 호가</th><th>억대 칸</th></tr>${body || '<tr><td colspan="3">바뀌는 호가가 없어요. (수집일만 새로 적어요)</td></tr>'}</table></div>
      <div class="oprow"><button class="primary" id="opApply">한판에 올리기</button><button data-close>취소</button></div></div>`;
    m.hidden = false;
    document.getElementById('opApply').onclick = async () => {
      document.getElementById('opApply').disabled = true;
      if (typeof Safety !== 'undefined' && Safety.point) {
        const ok = await Safety.point('한판정리 호가 올리기 직전', `${f.name} · ${pl.length}장`);
        if (!ok && !confirm('복구 지점을 저장하지 못했어요. 그래도 올릴까요?')) { document.getElementById('opApply').disabled = false; return; }
      }
      for (const p of pl) {
        const it = p.it; it.q = it.q || {};
        const prev = it.q[p.x.g];
        it.q[p.x.g] = { s: p.x.s, sn: p.x.sn, r: p.x.r, rn: p.x.rn, sk: p.x.sk || undefined, ls: p.x.ls ?? undefined, lsd: p.x.ls != null && p.x.lsd ? p.x.lsd : undefined, at: res.at, ...(prev && prev.at && prev.at !== res.at ? { prev: { s: prev.s ?? null, r: prev.r ?? null, at: prev.at } } : prev && prev.prev ? { prev: prev.prev } : {}) };   // 같은 파일을 다시 올려도 지난 호가는 지킴
      }
      opts.log = [{ at: res.at, file: f.name, n: pl.length }, ...(opts.log || [])].slice(0, 30);
      save(); saveOpts(); m.hidden = true; render();
      U.toast(`호가를 올렸어요: ${pl.length}장 (억대 칸 바뀐 카드 ${moves}장) — 되돌리려면 가이드·설정 → 안전 보관 → 복구 지점`);
    };
  }

  /* ═════════ 3단계: 지역 전체 넣기 (네이버 단지 목록에서 단지만 — 호가는 모으지 않음) ═════════ */
  const nvGet = (f) => fetch(`${CONFIG.DATA_URL}/naver/${f}?t=${Math.floor(Date.now() / 600000)}`).then(r => (r.ok ? r.json() : null)).catch(() => null);
  let nvIndex = null;
  /** 네이버 단지 하나 → 저장할 단지 (평형 목록 포함) */
  function fromNaver(code, x) {
    const link = (x.a || []).find(([c]) => c === code);
    return { n: x.n, code, key: link ? link[1] : `${x.dn || ''}|${x.j || ''}|${x.nm || x.n}`, nm: x.nm, dn: x.dn || '', yr: +String(x.ua || '').slice(0, 4) || null,
      hh: x.hh || null, kind: x.t || '', ps: pyeongsOf(x), sel: [], q: {}, t: Date.now() };
  }
  async function regionDlg() {
    if (!nvIndex) nvIndex = await nvGet('index.json');
    const regs = Object.entries((nvIndex && nvIndex.r) || {});
    if (!regs.length) return U.toast('올라간 네이버 단지 목록이 없어요. 🔗 네이버 단지 연결에서 지역 목록을 먼저 만들어 올려 주세요.');
    const cols = columns(), ord = (c) => { const i = cols.indexOf(c); return i < 0 ? 999 : i; };
    regs.sort((a, b) => ord(a[0]) - ord(b[0]) || a[1].label.localeCompare(b[1].label, 'ko'));
    const inPan = (code) => Object.values(items).filter(it => it.code === code).length;
    const f = opts.rf || { ps: [59, 74, 84], gmin: 0, gmax: 0, hh: 300, yr: 0, kinds: ['A01', 'A04', 'B01'] };
    const m = modal();
    m.innerHTML = `<div class="modalbox" style="width:min(720px,100%);max-height:92vh;overflow:auto"><div class="bar"><strong>🗺 지역 전체 넣기</strong><span class="grow"></span><button data-close>닫기</button></div>
      <p class="hint" style="margin:6px 0">고른 지역의 네이버 단지 중 조건에 맞는 단지·평형을 한꺼번에 넣어요. <b>호가는 모으지 않아요</b> — 넣은 카드는 "호가 없음" 줄에 모였다가, ① 수집용 엑셀 → 수집 버튼 → ② 결과 올리기로 호가를 넣으면 억대 칸으로 올라가요.</p>
      <div class="oprow"><label>지역 <select id="opRg">${regs.map(([c, r]) => `<option value="${c}">${esc(r.label.replace(/^(서울특별시|경기도|인천광역시)\s*/, ''))} (${r.n}${inPan(c) ? ` · 판에 ${inPan(c)}` : ''})</option>`).join('')}</select></label></div>
      <div class="oprow"><span>평형</span><span class="presets" id="opRPs">${[59, 74, 84].map(b => `<button type="button" data-b="${b}" class="${f.ps.includes(b) ? 'on' : ''}">${b}</button>`).join('')}<button type="button" data-b="all" class="${!f.ps.length ? 'on' : ''}">전체 평형</button></span>
        <label>전용 <input type="number" id="opRGmin" min="0" style="width:70px" value="${f.gmin || ''}" placeholder="㎡~"> ~ <input type="number" id="opRGmax" min="0" style="width:70px" value="${f.gmax || ''}" placeholder="~㎡"></label></div>
      <div class="oprow"><label>세대수 <input type="number" id="opRHh" min="0" step="50" style="width:80px" value="${f.hh || ''}" placeholder="전체"> 이상</label>
        <label>연식 <input type="number" id="opRYr" min="1970" max="2035" style="width:80px" value="${f.yr || ''}" placeholder="전체"> 년 이후</label></div>
      <div class="oprow"><span>종류</span>${[['A01', '아파트'], ['A04', '재건축'], ['B01', '분양권']].map(([k, n]) => `<label><input type="checkbox" data-k="${k}" ${f.kinds.includes(k) ? 'checked' : ''}> ${n}</label>`).join('')}</div>
      <p id="opRCnt" style="margin:8px 0;font-weight:700">조건에 맞는 단지를 세는 중…</p>
      <div id="opRList" style="max-height:32vh;overflow:auto;font-size:12.5px"></div>
      <div class="oprow"><button class="primary" id="opRGoX" disabled title="조건에 맞는 단지를 판에 넣고, 이 단지들만 수집용 엑셀로 바로 받아요">넣고 수집용 엑셀 받기</button><button id="opRGo" disabled>넣기만</button><button id="opRDel">이 지역 단지 판에서 모두 빼기</button><button data-close>닫기</button></div></div>`;
    m.hidden = false;
    const $ = (id) => document.getElementById(id);
    let file = null, picks = [];
    const read = () => ({ ps: [...m.querySelectorAll('#opRPs button.on[data-b]')].map(b => b.dataset.b).filter(b => b !== 'all').map(Number),
      gmin: +$('opRGmin').value || 0, gmax: +$('opRGmax').value || 0, hh: +$('opRHh').value || 0, yr: +$('opRYr').value || 0,
      kinds: [...m.querySelectorAll('input[data-k]:checked')].map(x => x.dataset.k) });
    const count = async () => {
      const code = $('opRg').value; $('opRCnt').textContent = '단지 목록을 불러오는 중…'; $('opRGo').disabled = true;
      if (!file || file.code !== code) { const j = await nvGet(`${code}.json`); file = { code, items: (j && j.items) || [] }; }
      if (code !== $('opRg').value) return;
      const c = read(); picks = [];
      for (const x of file.items) {
        if (c.kinds.length && !c.kinds.includes(x.t || 'A01')) continue;
        if (c.hh && (+x.hh || 0) < c.hh) continue;
        const yr = +String(x.ua || '').slice(0, 4) || 0;
        if (c.yr && yr && yr < c.yr) continue;
        const gs = Object.keys(pyeongsOf(x)).map(Number).filter(g => (!c.ps.length || c.ps.includes(binOf(g))) && (!c.gmin || g >= c.gmin) && (!c.gmax || g <= c.gmax));
        if (gs.length) picks.push({ x, gs });
      }
      picks.sort((a, b) => (b.x.hh || 0) - (a.x.hh || 0));
      const nCard = picks.reduce((a, p) => a + p.gs.length, 0), had = picks.filter(p => items[p.x.n]).length;
      $('opRCnt').textContent = `조건에 맞는 단지 ${picks.length}개 · 카드 ${nCard}장${had ? ` (이미 판에 있는 단지 ${had}개는 평형만 더해요)` : ''}`;
      $('opRList').innerHTML = picks.slice(0, 300).map(p => `<div>${esc(p.x.nm)}${KIND[p.x.t] ? ` <span class="tg">${KIND[p.x.t]}</span>` : ''} <span class="hint">${esc(p.x.dn || '')} · ${(+p.x.hh || 0).toLocaleString()}세대${p.x.ua ? ` · ${String(p.x.ua).slice(0, 4)}년` : ''} · ${p.gs.map(g => g + '㎡').join(', ')}</span>${items[p.x.n] ? ' <span class="hint">(판에 있음)</span>' : ''}</div>`).join('') + (picks.length > 300 ? `<div class="hint">… 외 ${picks.length - 300}개</div>` : '');
      $('opRGo').disabled = $('opRGoX').disabled = !picks.length;
    };
    m.querySelector('#opRPs').onclick = (e) => {
      const b = e.target.closest('button[data-b]'); if (!b) return;
      if (b.dataset.b === 'all') { m.querySelectorAll('#opRPs button').forEach(x => x.classList.toggle('on', x === b)); }
      else { b.classList.toggle('on'); const any = m.querySelectorAll('#opRPs button.on[data-b]:not([data-b="all"])').length; m.querySelector('#opRPs [data-b="all"]').classList.toggle('on', !any); }
      count();
    };
    ['opRg', 'opRGmin', 'opRGmax', 'opRHh', 'opRYr'].forEach(id => { $(id).onchange = count; });
    m.querySelectorAll('input[data-k]').forEach(x => { x.onchange = count; });
    const addPicks = (withXls) => {
      const code = $('opRg').value; let nNew = 0, nCard = 0;
      for (const { x, gs } of picks) {
        const it = items[x.n] || fromNaver(code, x);
        if (!items[x.n]) nNew++;
        const before = new Set(it.sel || []); gs.forEach(g => before.add(g));
        nCard += before.size - (it.sel || []).length;
        it.sel = [...before].sort((a, b) => a - b); items[x.n] = it;
      }
      opts.rf = read(); save(); saveOpts(); m.hidden = true; render();
      const rn = regName(code);
      if (withXls) {
        const list = []; picks.forEach(({ x, gs }) => gs.forEach(g => list.push({ it: items[x.n], g })));
        writeXls(list, rn);
        U.toast(`${rn}: 단지 ${nNew}개 새로 넣고(카드 +${nCard}) 이 단지들 ${list.length}장짜리 수집용 엑셀을 받았어요. 수집 버튼 [내 단지 호가]에 넣어 주세요.`);
      } else U.toast(`${rn}: 단지 ${nNew}개 새로 넣고 카드 ${nCard}장 늘었어요. 이제 ① 수집용 엑셀로 호가를 모아 주세요.`);
    };
    $('opRGo').onclick = () => addPicks(false);
    $('opRGoX').onclick = () => addPicks(true);
    $('opRDel').onclick = async () => {
      const code = $('opRg').value, list = Object.values(items).filter(it => it.code === code);
      if (!list.length) return U.toast('이 지역에는 판에 넣은 단지가 없어요.');
      if (!confirm(`${regName(code)}의 단지 ${list.length}개를 한판정리에서 모두 뺄까요? (모은 호가도 같이 지워져요 · 복구 지점이 먼저 저장돼요)`)) return;
      if (typeof Safety !== 'undefined' && Safety.point) await Safety.point('한판정리 지역 빼기 직전', `${regName(code)} · ${list.length}개`);
      list.forEach(it => { delete items[it.n]; }); save(); m.hidden = true; render();
      U.toast(`${regName(code)} 단지 ${list.length}개를 뺐어요.`);
    };
    count();
  }

  /* ═════════ 5단계: 설정 (지역 순서 · 억대 칸 · 카드 크기) · 휴대폰 넘겨 보기 ═════════ */
  const MPER = 2;                    // 휴대폰에서 한 번에 보는 지역 수
  let mPage = 0, lastMobile = false;
  const isMobile = () => window.innerWidth <= 700;

  function settingsDlg() {
    const m = modal();
    let ord = columns();                                             // 지금 순서 (+ 단지가 있는 다른 지역)
    if (nvIndex && nvIndex.r) Object.keys(nvIndex.r).forEach(c => { if (!ord.includes(c) && regMap.has(c)) ord.push(c); });
    const b = opts.band, cutsTxt = Array.isArray(b.cuts) && b.cuts.length ? b.cuts.join(', ') : '';
    const inPan = (c) => Object.values(items).filter(it => it.code === c).length;
    const def = new Set(DEF_ORDER);
    m.innerHTML = `<div class="modalbox" id="opSetDlg" style="width:min(720px,100%);max-height:94vh;overflow:auto"><div class="bar"><strong>⚙ 한판정리 설정</strong><span class="grow"></span><button data-close>닫기</button></div>
      <h4 style="margin:10px 0 4px">가로 지역 순서</h4>
      <p class="hint" style="margin:0 0 6px">끌어서 옮기거나 ▲▼로 옮겨요. 맨 위가 판의 맨 왼쪽이에요. (✕ = 순서에서 빼기 — 단지가 있으면 맨 끝에 다시 나와요)</p>
      <div class="ordlist" id="opOrd"></div>
      <div class="oprow"><button type="button" id="opOrdDef">기본 순서로 되돌리기</button>${nvIndex ? '' : '<button type="button" id="opOrdMore">네이버 목록이 있는 지역 모두 불러오기</button>'}</div>
      <h4 style="margin:14px 0 4px">세로 억대 칸</h4>
      <div class="oprow"><label><input type="radio" name="opBm" value="w" ${cutsTxt ? '' : 'checked'}> 같은 폭으로</label>
        <label>폭 <input type="number" id="opBw" min="0.5" step="0.5" style="width:70px" value="${b.w || 1}"> 억</label>
        <label>범위 <input type="number" id="opBlo" min="1" step="1" style="width:64px" value="${b.lo ?? 3}"> ~ <input type="number" id="opBhi" min="1" step="1" style="width:64px" value="${b.hi ?? 30}"> 억</label></div>
      <div class="oprow"><label><input type="radio" name="opBm" value="c" ${cutsTxt ? 'checked' : ''}> 경계 직접 입력</label>
        <input type="text" id="opBc" style="flex:1;min-width:220px" value="${esc(cutsTxt)}" placeholder="예: 3, 5, 6, 7, 8, 9, 10, 12, 15, 20, 30"></div>
      <p class="hint" style="margin:4px 0 0" id="opBprev"></p>
      <h4 style="margin:14px 0 4px">카드 크기</h4>
      <div class="presets" id="opSz">${[['s', '작게'], ['m', '보통'], ['l', '크게']].map(([k, n]) => `<button type="button" data-sz="${k}" class="${(opts.size || 'm') === k ? 'on' : ''}">${n}</button>`).join('')}</div>
      <div class="oprow" style="margin-top:14px"><button class="primary" id="opSetOk">저장</button><button data-close>취소</button></div></div>`;
    m.hidden = false;
    const $ = (id) => document.getElementById(id);
    let size = opts.size || 'm', dragI = -1;
    const drawOrd = () => {
      $('opOrd').innerHTML = ord.map((c, i) => `<div draggable="true" data-i="${i}"><span class="num">${i + 1}</span><span class="grow">${esc(regName(c))}${inPan(c) ? ` <span class="hint">· 단지 ${inPan(c)}</span>` : ''}${def.has(c) ? '' : ' <span class="hint">(추가 지역)</span>'}</span>
        <button type="button" data-mv="-1" ${i ? '' : 'disabled'}>▲</button><button type="button" data-mv="1" ${i < ord.length - 1 ? '' : 'disabled'}>▼</button><button type="button" data-rm="1">✕</button></div>`).join('');
    };
    drawOrd();
    const L = $('opOrd');
    L.onclick = (e) => {
      const row = e.target.closest('div[data-i]'); if (!row) return; const i = +row.dataset.i;
      const mv = e.target.closest('button[data-mv]');
      if (mv) { const j = i + +mv.dataset.mv; [ord[i], ord[j]] = [ord[j], ord[i]]; drawOrd(); return; }
      if (e.target.closest('button[data-rm]')) { ord.splice(i, 1); drawOrd(); }
    };
    L.ondragstart = (e) => { const r = e.target.closest('div[data-i]'); if (!r) return; dragI = +r.dataset.i; r.classList.add('drag'); e.dataTransfer.effectAllowed = 'move'; };
    L.ondragover = (e) => { e.preventDefault(); L.querySelectorAll('.over').forEach(x => x.classList.remove('over')); const r = e.target.closest('div[data-i]'); if (r) r.classList.add('over'); };
    L.ondrop = (e) => {
      e.preventDefault(); const r = e.target.closest('div[data-i]'); if (!r || dragI < 0) return;
      const to = +r.dataset.i, [x] = ord.splice(dragI, 1); ord.splice(to, 0, x); dragI = -1; drawOrd();
    };
    L.ondragend = () => { dragI = -1; L.querySelectorAll('.drag,.over').forEach(x => x.classList.remove('drag', 'over')); };
    $('opOrdDef').onclick = () => { ord = DEF_ORDER.filter(c => regMap.has(c)); drawOrd(); };
    if ($('opOrdMore')) $('opOrdMore').onclick = async () => {
      nvIndex = nvIndex || await nvGet('index.json');
      Object.keys((nvIndex && nvIndex.r) || {}).forEach(c => { if (!ord.includes(c) && regMap.has(c)) ord.push(c); });
      $('opOrdMore').remove(); drawOrd();
    };
    const readBand = () => {
      const mode = (m.querySelector('input[name="opBm"]:checked') || {}).value;
      const cuts = $('opBc').value.split(/[,\s]+/).map(Number).filter(x => x > 0);
      return mode === 'c' && cuts.length >= 2 ? { w: +$('opBw').value || 1, lo: +$('opBlo').value || 3, hi: +$('opBhi').value || 30, cuts }
        : { w: Math.max(0.5, +$('opBw').value || 1), lo: Math.max(1, +$('opBlo').value || 3), hi: Math.max(1, +$('opBhi').value || 30), cuts: null };
    };
    const prev = () => {
      const keep = opts.band; opts.band = readBand(); const bs = bands(); opts.band = keep;
      $('opBprev').textContent = `칸 ${bs.length}개: ${bs.slice(0, 6).map(x => x.label).join(' · ')}${bs.length > 6 ? ' … ' + bs[bs.length - 1].label : ''}`;
    };
    ['opBw', 'opBlo', 'opBhi', 'opBc'].forEach(id => { $(id).oninput = prev; });
    m.querySelectorAll('input[name="opBm"]').forEach(x => { x.onchange = prev; });
    $('opBc').onfocus = () => { m.querySelector('input[name="opBm"][value="c"]').checked = true; prev(); };
    prev();
    $('opSz').onclick = (e) => { const bt = e.target.closest('button[data-sz]'); if (!bt) return; size = bt.dataset.sz; $('opSz').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === bt)); };
    $('opSetOk').onclick = () => {
      const band = readBand();
      if (band.cuts === null && band.hi <= band.lo) return U.toast('범위의 끝이 시작보다 커야 해요.');
      opts.order = ord.slice(); opts.band = band; opts.size = size;
      saveOpts(); m.hidden = true; render(); U.toast('설정을 저장했어요.');
    };
  }

  async function open() {
    css();
    if (!inited) {
      inited = true; load();
      try { regMap = await Kit.regions(); } catch (e) { console.warn('[onepan] 지역 목록', e); }
      shell();
    }
    render();
  }
  /** 다른 기기·백업에서 값이 바뀌었을 때 */
  function reload() { load(); if (inited) { syncFilters(); render(); } }

  return { open, reload, bands, columns, cards, _keys: [KEY, OKEY] };
})();
