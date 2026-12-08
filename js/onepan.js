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
  const DEF_OPTS = { v: 1, order: DEF_ORDER, band: { w: 1, lo: 3, hi: 30, cuts: null }, rent: true, f: { hh: 300, yr: 0, ps: [] }, log: [] };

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

  /* ── 그리기 ── */
  function css() {
    if (document.getElementById('onepanCss')) return;
    const s = document.createElement('style'); s.id = 'onepanCss';
    s.textContent = `#tab-onepan .ophead{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:8px}
#tab-onepan .ophead h2{margin:0;font-size:18px}
#tab-onepan .opnote{font-size:12.5px;color:var(--sub,#8b949e);line-height:1.6;margin:0 0 8px}
#tab-onepan .opwrap{overflow:auto;max-height:calc(100vh - 210px);border:1px solid var(--line,#30363d);border-radius:10px}
#tab-onepan table.opboard{border-collapse:separate;border-spacing:0;font-size:12px;min-width:100%}
#tab-onepan .opboard th,#tab-onepan .opboard td{border-right:1px solid var(--line,#30363d);border-bottom:1px solid var(--line,#30363d);vertical-align:top;padding:4px}
#tab-onepan .opboard thead th{position:sticky;top:0;z-index:3;background:var(--card,#161b22);font-weight:700;text-align:center;min-width:118px;white-space:nowrap;line-height:1.25}
#tab-onepan .opboard thead th small{display:block;font-weight:400;font-size:10.5px;color:var(--sub,#8b949e)}
#tab-onepan .opboard th.band{position:sticky;left:0;z-index:2;background:var(--card,#161b22);text-align:right;white-space:nowrap;min-width:70px;font-weight:700}
#tab-onepan .opboard thead th.band{z-index:4}
#tab-onepan .opboard td{min-height:34px;height:34px}
#tab-onepan .opboard tr.none th.band,#tab-onepan .opboard tr.none td{background:rgba(139,148,158,.08)}`;
    document.head.appendChild(s);
  }
  function render() {
    const cols = columns(), bs = bands();
    const head = `<tr><th class="band">억대</th>${cols.map(c => `<th data-code="${c}">${colName(c)}</th>`).join('')}</tr>`;
    const rows = bs.map(b => `<tr><th class="band">${esc(b.label)}</th>${cols.map(() => '<td></td>').join('')}</tr>`).join('');
    const none = `<tr class="none"><th class="band">호가 없음</th>${cols.map(() => '<td></td>').join('')}</tr>`;
    const n = Object.keys(items).length;
    root.innerHTML = `<div class="ophead"><h2>한판정리</h2><span class="hint">단지 ${n}개 · 지역 ${cols.length}곳 · 억대 칸 ${bs.length}개</span></div>
      <p class="opnote">가로는 서울 → 경기 순으로 지역을, 세로는 <b>네이버 매매 호가</b> 기준 억대 칸을 늘어놓아요. 호가가 없는 단지는 맨 아래 <b>호가 없음</b> 줄에 모여요.<br>
      이 탭은 다른 탭과 따로 저장되고, 다른 탭의 기록은 바꾸지 않아요. (다음 단계에서 단지 검색·평형 넣고 빼기·엑셀로 호가 넣기가 들어가요)</p>
      <div class="opwrap"><table class="opboard"><thead>${head}</thead><tbody>${rows}${none}</tbody></table></div>`;
  }

  async function open() {
    css();
    if (!inited) {
      inited = true; load();
      try { regMap = await Kit.regions(); } catch (e) { console.warn('[onepan] 지역 목록', e); }
    }
    render();
  }
  /** 다른 기기·백업에서 값이 바뀌었을 때 */
  function reload() { load(); if (inited && !root.hidden) render(); }

  return { open, reload, bands, columns, _keys: [KEY, OKEY] };
})();
