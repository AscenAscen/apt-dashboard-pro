/* ─────────────────────────────────────────────────────────
   m-onepan.js — 휴대폰 새 화면의 [한판] (2026.12 · M2)
   · 한 화면에 한 지역 · 옆으로 밀거나 ‹ › 로 다음 지역 · 억대 칸마다 단지 카드 (매매 호가 기준)
   · 할 수 있는 것: 보기 · 필터(평형·세대수·연식·기준 달·트래킹 단지로 보기) · 단지 넣기·평형 넣고 빼기·단지 빼기 ·
     별표·태그·메모 · ② 수집 결과 올리기(미리보기 → 복구 지점 → 올리기)
   · PC 에서만: ① 수집용 엑셀 받기 · 한판 엑셀/이미지 · 달별 기록 지우기 · 지역 순서·억대 칸 설정
   · 2026.12 빈 값 채우기: 매매 호가 없으면 실거래(빨강·날짜) · 전세는 지난 호가(주황) → 실거래(빨강) — 필터 창에서 켜고 끔 (기기마다 따로)
   · 2026.12 속도·칩·찾기: 판 계산 기억 · 보이는 만큼만 그리기(칸마다 30장 + 더 보기) · 칩 줄 위치 유지(시·도 여러 개 고르기) ·
     칩 줄을 밀 때 다음 지역으로 넘어가던 것 고침 · 🔍 한판에서 단지 찾기 → 그 억대 줄로 이동해 반짝
   · 계산은 모두 js/onepan-core.js (PC 한판정리 탭과 같은 규칙 · 같은 저장 apt.onepan.v1 / apt.onepanOpts.v1)
   ───────────────────────────────────────────────────────── */
(() => {
  const C = OnePanCore, S = C.S, { esc, I } = M;
  const $ = (s, r = document) => r.querySelector(s);
  const toast = (t) => U.toast(t);
  const CKEY = 'apt.m.opCol';                          // 보고 있던 지역 (이 기기)
  const LKEY = 'apt.m.opLay', SKEY = 'apt.m.opSg';      // 2026.12 보기: 지역별 / 억대별(모든 지역) · 억대별에서 고른 시·도 (이 기기)
  let SHOWREG = false;                                  // 억대별: 카드에 지역 이름
  let root = null, loaded = false;
  const eok = (v) => (v == null ? '-' : C.eok(v));
  const regLabel = (code) => C.regName(code);        // 시군구 이름 (중구·남구처럼 전국에 겹치는 이름은 "부산 남구"처럼 시·도를 붙임)

  async function ensure() {
    if (loaded) return;
    C.load();
    try { S.regMap = await Kit.regions(); } catch (e) { console.warn('[m-onepan] 지역 목록', e); }
    loaded = true;
  }

  /* ── 판 계산 (PC render 와 같은 순서: 카드 → 비교 → 칸) ──
     2026.12 속도: 한 번 계산한 판은 기억해 두고(BC), 호가·필터·별표 등이 바뀔 때만(dirty) 다시 계산.
     시·도 칩·억대 이동·지역 넘기기는 계산 없이 꺼내 쓰기만 함 */
  let BC = null, POOL = null;
  const dirty = () => { BC = null; POOL = null; };
  const coll = new Intl.Collator('ko');
  /** 검색으로 단지를 찾아갈 때 잠깐 푼 것: { filt: 필터를 잠깐 안 씀, sg: 그 전 시·도 선택 } — 저장은 안 함 */
  let TEMP = null;
  /** 필터 없이 카드 계산 (설정은 그대로 두고 계산하는 동안만 잠깐 바꿨다가 바로 되돌림 — 저장 안 됨) */
  function noFilter(fn) {
    const o = S.opts, keep = { f: o.f, f2: o.f2, invMax: o.invMax };
    o.f = Object.assign({}, o.f, { hh: 0, hhNa: true, yr: 0, ps: [], gmin: 0, gmax: 0 }); o.f2 = { star: false, tag: '', surge: false }; o.invMax = 0;
    try { return fn(); } finally { o.f = keep.f; o.f2 = keep.f2; o.invMax = keep.invMax; }
  }
  const sgRank = (k) => { const i = C.SIDO_ORDER.indexOf(k); return i < 0 ? 99 : i; };
  function board() {
    if (BC) return BC;
    const bs = C.bands(), got = TEMP && TEMP.filt ? noFilter(() => C.cards()) : C.cards();
    const list = got.list, byCode = new Map(), bySg = new Map();
    for (const c of list) {
      c.cmp = C.cmpOf(c, bs); c.row = C.rowOf(bs, c); c.sk = C.sidoKey(c.it.code);
      const a = byCode.get(c.it.code); if (a) a.push(c); else byCode.set(c.it.code, [c]);
      const b = bySg.get(c.sk); if (b) b.push(c); else bySg.set(c.sk, [c]);
    }
    const order = C.columns().filter(code => byCode.has(code));
    const inOrder = new Set(order); for (const code of byCode.keys()) if (!inOrder.has(code)) order.push(code);
    const sgs = [...bySg.keys()].sort((a, b) => sgRank(a) - sgRank(b));
    BC = { bs, list, hid: got.hid, byCode, bySg, order, sgs, secs: new Map() };
    C.FL.ensure(() => { dirty(); draw(); });                       // 2027.01 비교 기준(4주 전 등)이 시세 일지 기준일 때
    if (C.Real.on()) C.Real.load((S.opts.trk && typeof Tracking !== 'undefined' ? Tracking.all() : Object.values(S.items)).map(it => it.code), () => { dirty(); draw(); });
    return BC;
  }
  function curCode(order) {
    let code = Store.get(CKEY, '');
    if (!order.includes(code)) code = order[0] || '';
    return code;
  }
  /** 억대별에서 고른 시·도 (여러 개) — 빈 배열 = 전체 */
  function getSel(B) {
    const v = Store.get(SKEY, ''), a = Array.isArray(v) ? v : v ? [v] : [];   // 예전에는 한 개(글자)로 저장
    return a.filter(k => B.sgs.includes(k));
  }
  const setSel = (a) => Store.set(SKEY, a);
  const layout = () => { const v = Store.get(LKEY, 'reg'); return v === 'band' || v === 'flow' ? v : 'reg'; };   // flow = 2027.01 시세 흐름
  const noneLabel = () => (S.opts.axis === 'real' ? '최근 거래 없음' : '가격 없음');
  /** 칸(섹션) 목록 — 고른 시·도·지역마다 한 번만 만들어 기억 */
  function sections(B, rows) {
    const out = [];
    B.bs.forEach((b, i) => { if (rows.get(i)) out.push({ id: String(i), label: b.label, arr: rows.get(i), jump: true }); });
    if (rows.get('nor')) out.push({ id: 'nor', label: '전세 호가 없음', arr: rows.get('nor'), none: true });
    if (rows.get('none')) out.push({ id: 'none', label: noneLabel(), arr: rows.get('none'), none: true, jump: true });
    return out;
  }
  const group = (cs) => { const rows = new Map(); for (const c of cs) { const a = rows.get(c.row); if (a) a.push(c); else rows.set(c.row, [c]); } return rows; };
  function bandSecs(B, sel) {
    const key = 'b:' + sel.join(','); let v = B.secs.get(key); if (v) return v;
    const cs = (sel.length ? sel.flatMap(k => B.bySg.get(k) || []) : B.list.slice())
      .sort((a, b) => ((b.v ?? -Infinity) - (a.v ?? -Infinity)) || coll.compare(a.it.nm, b.it.nm));
    v = sections(B, group(cs)); B.secs.set(key, v); return v;
  }
  function regSecs(B, code) {
    const key = 'r:' + code; let v = B.secs.get(key); if (v) return v;
    v = sections(B, group(C.sortCards((B.byCode.get(code) || []).slice()))); B.secs.set(key, v); return v;
  }

  /* ── 카드 한 장 ── */
  /** 2026.12 실거래 판 카드 (PC 한판정리 세로 기준 '실거래'와 같음) */
  function realCard(c) {
    const it = c.it, t = c.rl, yy = it.yr ? `'${String(it.yr).slice(2)}` : '', hh = it.hh ? `${(+it.hh).toLocaleString()}` : '', d = c.rlD;
    const bg = c.rlHi ? 'background:rgba(245,165,36,.16)' : c.rlLo ? 'background:rgba(62,139,255,.14)' : '';
    const tag = c.rlHi ? '<span style="color:#f5a524;font-weight:700"> 3달 신고가</span>' : c.rlLo ? '<span style="color:#3e8bff;font-weight:700"> 3달 신저가</span>' : '';
    return `<button type="button" class="op-card${t ? '' : ' noq'}" data-n="${esc(String(it.n))}" data-g="${c.g}" style="${bg}">
      <span class="m-grow" style="min-width:0"><span class="op-nm">${esc(it.nm)} <span class="m-sub">${[yy, hh].filter(Boolean).join(' · ')}</span></span>
        <span class="m-sub" style="display:block">${SHOWREG ? `<span style="color:var(--nav-on)">${esc(regLabel(it.code))}</span> · ` : ''}${c.g}㎡${t ? ` · ${C.dFull(t.d).slice(2).replace(/-/g, '.')} · ${t.floor}층 · 3달 ${c.rlN}건` : ''}${c.s != null && !c.sR ? ` · 호가 ${eok(c.s)}` : ''}${tag}</span></span>
      <span style="text-align:right;flex:none"><b style="font-size:16px">${t ? eok(t.price) : `<span class="m-sub">${c.rlNo ? '거래 없음' : '불러오는 중'}</span>`}</b><span style="display:block;font-size:11px">${d == null || !t ? '' : d > 0 ? `<span class="m-up">▲${eok(d).replace('억', '')}</span>` : d < 0 ? `<span class="m-down">▼${eok(-d).replace('억', '')}</span>` : '<span class="m-sub">같음</span>'}</span></span></button>`;
  }
  function cardHtml(c) {
    if (S.opts.axis === 'real') return realCard(c);
    const it = c.it, q = c.q || {}, nt = c.note || {}, inv = S.opts.axis === 'inv';
    const yy = it.yr ? `'${String(it.yr).slice(2)}` : '', hh = it.hh ? `${(+it.hh).toLocaleString()}` : '';
    const RED = 'color:#ef4444', ORA = 'color:#f59e0b', red = !!c.sR;
    const r = q.r != null ? (red ? `<span style="${RED}">${eok(q.r)}(호가)</span>` : eok(q.r))
      : c.rAlt ? `<span style="${red ? RED : ORA}">${eok(q.rAlt)}(${q.rAltYm % 100}월 호가)</span>`
      : c.rR ? `<span style="${RED}">${eok(c.rR.price)}(${C.dShort(c.rR.d)})</span>` : (c.s != null ? '<span class="m-sub">없음</span>' : '');
    let ch = '';
    if (c.cmp) {
      const k = c.cmp.kind;
      ch = k === 'up' ? `<span class="m-up">▲${eok(Math.abs(c.cmp.d)).replace('억', '')}</span>` : k === 'dn' ? `<span class="m-down">▼${eok(Math.abs(c.cmp.d)).replace('억', '')}</span>`
        : k === 'same' ? '<span class="m-sub">그대로</span>' : k === 'new' ? '<span class="m-gold">새 호가</span>' : k === 'gone' ? '<span class="m-sub">호가 사라짐</span>' : '';
    }
    /* 2027.01 1주·4주 변화 — 4주 전 기준이면 오른쪽 ▲▼ 와 같은 값이라 이 줄로 대신함 */
    let fl = '';
    if (c.fl && S.opts.cmp && (S.opts.show || {}).flow !== false) { const f = (x, t) => (x ? `${t} <span class="${x.d > 0 ? 'm-up' : x.d < 0 ? 'm-down' : ''}">${C.amtD(x.d)}</span>` : ''); fl = `<span class="m-sub op-fw">${[f(c.fl.a, '1주'), f(c.fl.b, '4주')].filter(Boolean).join(' · ')}</span>`; if (c.fl.b && S.opts.cm === 'd28' && c.cmp && ['up', 'dn', 'same'].includes(c.cmp.kind)) ch = ''; }
    const main = inv ? (c.inv != null ? `<span${red ? ` style="${RED}"` : ''}>${eok(c.inv)}</span>` : '-')
      : (c.sR ? `<span style="${RED}">${eok(c.s)}</span><span style="display:block;font-size:11px;${RED}">실거래 ${C.dShort(c.sR.d)}</span>` : c.s != null ? eok(c.s) : `<span class="m-sub">${c.sNo ? '최근거래 없음' : q.ym && q.sn != null ? (q.sn > 0 ? '저층·꼭대기만' : '매물 없음') : '호가 없음'}</span>`);
    const sub = inv ? `매매 ${c.sR ? `<span style="${RED}">${eok(c.s)}(${C.dShort(c.sR.d)})</span>` : eok(c.s)} · 전세 ${r || '-'}${c.rate != null ? ` · ${c.rate}%` : ''}` : `${c.g}㎡${r ? ` · 전세 ${r}` : ''}${q.sk ? ' · <span class="m-gold">세낀</span>' : ''}${it.fl && it.fl[c.g] ? ' · <span style="color:#f59e0b">⚠ 수집 실패</span>' : ''}`;
    const tags = (nt.tags || []).map(t => `<span class="op-tag">#${esc(t)}</span>`).join('');
    return `<button type="button" class="op-card${c.s == null ? ' noq' : ''}" data-n="${esc(String(it.n))}" data-g="${c.g}">
      <span class="m-grow" style="min-width:0"><span class="op-nm">${nt.star ? '<span class="m-gold">★</span> ' : ''}${esc(it.nm)} <span class="m-sub">${[yy, hh].filter(Boolean).join(' · ')}</span></span>
        <span class="m-sub" style="display:block">${SHOWREG ? `<span style="color:var(--nav-on)">${esc(regLabel(it.code))}</span> · ` : ''}${inv ? `${c.g}㎡ · ` : ''}${sub}</span>${fl}${tags || nt.memo ? `<span style="display:block;margin-top:2px">${tags}${nt.memo ? `<span class="m-sub">📝 ${esc(String(nt.memo).slice(0, 30))}</span>` : ''}</span>` : ''}</span>
      <span style="text-align:right;flex:none"><b style="font-size:16px">${main}</b><span style="display:block;font-size:11px">${ch}</span></span></button>`;
  }

  /* ── 2027.01 시세 흐름 (지역 표) ── PC 한판정리 [📈 시세 흐름 → 지역 흐름] 과 같은 계산. 구를 누르면 그 지역 카드, 권역을 누르면 그 안의 구 */
  const FV = { grp: 'gu', sk: 'p28', sd: 1, rg: '' }, RGN = { 11: ['sl', '서울'], 41: ['gg', '경기'], 28: ['ic', '인천'], 26: ['bs', '부산'], 27: ['dg', '대구'], 30: ['dj', '대전'], 29: ['gj', '광주'], 31: ['us', '울산'] };
  const rgOf = (c) => (RGN[C.sidoKey(c)] || ['etc'])[0], rgNm = (k) => (Object.values(RGN).find(x => x[0] === k) || [k, '중소도시'])[1], isMetro = (k) => ['sl', 'gg', 'ic'].includes(k);
  function yardSet() {                    // 앞마당 탭에서 켠 지역 코드
    const yd = Store.get('apt.yardmap.v1', null), on = new Set(((yd && Array.isArray(yd.groups) && yd.groups) || []).flatMap(g => g.boxes || []).filter(b => b && b.on).map(b => `${b.sido}|${b.sgg}`)), out = new Set();
    if (on.size) for (const r of S.regMap.values()) if (on.has(`${r[1]}|${r[2]}`)) out.add(String(r[0]));
    return out;
  }
  const pcT = (p) => (p == null ? '<span class="m-sub">-</span>' : Math.abs(p) < .05 ? '<span class="m-sub">0.0%</span>' : `<b class="${p > 0 ? 'm-up' : 'm-down'}">${p > 0 ? '+' : '−'}${Math.abs(p).toFixed(1)}%</b>`);
  let flTok = 0;
  async function drawFlow() {
    const box = $('#opBody', root), tok = ++flTok; if (!box) return;
    if (!C.FL.ok) { box.innerHTML = '<p class="m-empty">이 브라우저에서는 시세 일지를 쓸 수 없어요.</p>'; return; }
    if (!box.querySelector('.op-fl')) box.innerHTML = '<p class="m-empty">계산하는 중…</p>';
    let L, inf = null; const Y = yardSet(), G = FV.grp, inR = (c) => !FV.rg || (FV.rg === 'metro' ? isMetro(rgOf(c)) : rgOf(c) === FV.rg);
    try {
      await C.flowReady(() => dirty()); inf = await OpFlow.info().catch(() => null);
      L = C.flowGroups(G === 'gu' ? (c) => (inR(c) ? ['all', c] : []) : G === 'rg' ? (c) => { const k = rgOf(c); return isMetro(k) ? ['all', 'metro', k] : ['all', k]; } : (c) => (Y.has(c) ? ['all', c] : []));
    } catch (e) { console.warn('[m-onepan] 시세 흐름', e); if (tok === flTok && box.isConnected) box.innerHTML = '<p class="m-empty">계산하지 못했어요. 화면을 다시 열어 주세요.</p>'; return; }
    if (tok !== flTok || !box.isConnected || layout() !== 'flow') return;
    const nm = (k) => (k === 'all' ? (G === 'yd' ? '앞마당 전체' : G === 'gu' && FV.rg ? (FV.rg === 'metro' ? '수도권' : rgNm(FV.rg)) + ' 전체' : '전체') : k === 'metro' ? '수도권' : G === 'rg' ? rgNm(k) : regLabel(k)), top = (k) => (k === 'all' ? 0 : k === 'metro' ? 1 : 2);
    L.sort((a, b) => { const t = top(a.k) - top(b.k); if (t || top(a.k) < 2) return t; if (FV.sk === 'nm') return FV.sd * nm(a.k).localeCompare(nm(b.k), 'ko'); const x = a[FV.sk], y = b[FV.sk]; return x == null || y == null ? (x == null) - (y == null) : FV.sd * (y - x); });
    const th = (k, t) => `<button type="button" data-fsk="${k}">${t}${FV.sk === k ? (FV.sd > 0 ? ' ↓' : ' ↑') : ''}</button>`;
    box.innerHTML = `<div class="op-fl"><div class="seg">${[['gu', '구'], ['rg', '권역'], ['yd', '앞마당']].map(([v, t]) => `<button type="button" data-fgr="${v}" class="${G === v ? 'on' : ''}">${t}</button>`).join('')}</div>
      ${G === 'gu' && FV.rg ? `<button class="m-chip on" data-frgx style="margin-top:8px">${FV.rg === 'metro' ? '수도권' : rgNm(FV.rg)}만 보는 중 ✕</button>` : ''}
      ${L.length && L.every(g => !g.n7 && !g.n28) ? '<p class="m-note" style="margin:10px 0">비교할 지난 기록이 아직 없어요. PC 한판정리의 <b>기록·비교 → 📈 시세 흐름 → ⏪ 지난 결과로 채우기</b>로 넣으면 바로 보여요.</p>' : ''}
      ${!L.length ? `<p class="m-empty">${G === 'yd' ? (Y.size ? '앞마당 지역의 카드가 한판에 없어요.' : '앞마당에서 켠 지역이 없어요.') : '호가가 있는 카드가 없어요.'}</p>` : `<div class="op-fr op-fh">${th('nm', '지역')}${th('p7', '1주')}${th('p28', '4주')}<span>4주 오름·내림</span></div>
      ${L.map(g => { const few = Math.max(g.n7, g.n28) < 10, go = top(g.k) === 2 || (G === 'rg' && g.k === 'metro'); return `<button type="button" class="op-fr${top(g.k) < 2 ? ' tot' : ''}${few ? ' few' : ''}"${go ? ` data-fgo="${g.k}"` : ' disabled'}><span class="op-fn">${esc(nm(g.k))}<small>${few ? '참고용 · ' : ''}${g.n.toLocaleString()}장</small></span><span>${pcT(g.p7)}</span><span>${pcT(g.p28)}</span><span>${g.n28 ? `<span class="m-up">▲${g.up}</span> <span class="m-down">▼${g.dn}</span>` : '<span class="m-sub">-</span>'}</span></button>`; }).join('')}`}
      <p class="m-note" style="margin:10px 0 0">같은 단지·평형끼리 견준 매매 호가 평균 변화예요. 오름·내림은 1% 넘게 바뀐 카드만 세요. ${G === 'rg' ? '권역을 누르면 그 안의 구가 나와요.' : '지역을 누르면 그 지역 카드로 가요.'}${inf && inf.n ? `<br>기록: ${C.ymLabel(inf.from)}부터${inf.on ? (inf.wait ? ' · ☁ 곧 동기화돼요' : inf.last ? ' · ☁ 동기화됨' : '') : ' · 이 기기에만 저장'}` : ''}</p></div>`;
  }

  /* ── 2027.01 단지 그래프 (카드 메뉴 안): 날짜별 호가 선 + 매매 실거래 점 ── */
  const GR = { m: 3, k: 's' }, dTs = (d) => Date.UTC(Math.floor(d / 1e4), Math.floor(d / 100) % 100 - 1, d % 100);
  function graphSvg(it, g, rows) {
    const end = rows[rows.length - 1], t1 = dTs(end.d1), E = new Date(t1), t0 = GR.m ? Date.UTC(E.getUTCFullYear(), E.getUTCMonth() - GR.m, E.getUTCDate()) : 0;
    const V = rows.filter(x => dTs(x.d1) >= t0), tr = GR.k === 's' ? (C.Real.list(it, g) || []).filter(x => dTs(x.d) >= (GR.m ? t0 : dTs(rows[0].d0))) : [];
    const P = []; V.forEach((x, i) => { const v = x[GR.k], t = Math.max(t0, dTs(x.d0)); if (i && P[P.length - 1][1] != null && v != null) P.push([t, P[P.length - 1][1]]); P.push([Math.max(t0, dTs(x.d0)), v]); if (i === V.length - 1) P.push([dTs(x.d1), v]); });
    const vals = [...P.map(p => p[1]).filter(v => v != null), ...tr.map(x => x.price)]; if (!vals.length) return { n: 0, h: `<p class="m-empty" style="padding:24px 0">이 기간에는 ${GR.k === 's' ? '매매' : '전세'} 호가가 없어요.</p>` };
    let lo = Math.min(...vals), hi = Math.max(...vals); const pad = (hi - lo) * .12 || hi * .03; lo -= pad; hi += pad;
    const a = Math.min(P[0][0], ...tr.map(x => dTs(x.d))), z = Math.max(t1, ...tr.map(x => dTs(x.d))), W = 340, L = 44, H = 140, x = (t) => (L + (z === a ? 1 : (t - a) / (z - a)) * (W - L - 6)).toFixed(1), y = (v) => (6 + (1 - (v - lo) / (hi - lo)) * (H - 12)).toFixed(1);
    const seg = []; let cur = null; for (const [t, v] of P) { if (v == null) { cur = null; continue; } if (!cur) seg.push(cur = []); cur.push(`${x(t)},${y(v)}`); }
    const col = GR.k === 's' ? 'var(--gold)' : 'var(--down)', D = (t) => { const d = new Date(t); return `${d.getUTCMonth() + 1}.${d.getUTCDate()}`; }, tx = (s, X, Y, an) => `<text x="${X}" y="${Y}" font-size="10.5" fill="var(--sub)" text-anchor="${an}">${s}</text>`;
    const gl = [.1, .5, .9].map(f => { const v = lo + (hi - lo) * f; return `<path d="M${L} ${y(v)}H${W}" stroke="var(--line)"/>${tx((v / 10000).toFixed(2).replace(/0$/, '') + '억', L - 5, +y(v) + 3.5, 'end')}`; }).join('');
    return { n: tr.length, h: `<svg viewBox="0 0 ${W} 158" style="display:block;width:100%;max-width:560px;height:auto" role="img" aria-label="${GR.k === 's' ? '매매' : '전세'} 호가 그래프">${gl}${seg.map(s => (s.length > 1 ? `<polyline points="${s.join(' ')}" fill="none" stroke="${col}" stroke-width="2.4" stroke-linejoin="round"/>` : '')).join('')}${seg.map(s => s[s.length - 1]).slice(-1).map(p => `<circle cx="${p.split(',')[0]}" cy="${p.split(',')[1]}" r="3.6" fill="${col}"/>`).join('')}${tr.map(t => `<circle cx="${x(dTs(t.d))}" cy="${y(t.price)}" r="3.4" fill="var(--card)" stroke="var(--text)" stroke-width="1.6"/>`).join('')}${tx(D(a), L, 154, 'start')}${z > a ? tx(D(z), W - 4, 154, 'end') : ''}</svg>` };
  }
  function graphHtml(it, g, rows, wait) {
    const q = (it.q || {})[g] || {}, ref = (b, t) => { const p = C.FL.get(b, it.n, g), v = GR.k, d = p && p[v] != null && q[v] != null ? q[v] - p[v] : null; return d == null ? '' : ` · ${t} <span class="${d > 0 ? 'm-up' : d < 0 ? 'm-down' : 'm-sub'}">${C.amtD(d)}</span>`; };
    const G = graphSvg(it, g, rows), chg = []; for (let i = rows.length - 1; i >= 0 && chg.length < 6; i--) { const x = rows[i], p = rows[i - 1]; if (!p || x[GR.k] !== p[GR.k]) chg.push([x, p]); }
    const seg = (k, L) => `<div class="seg">${L.map(([v, t]) => `<button type="button" data-gr="${k}" data-v="${v}" class="${String(GR[k]) === String(v) ? 'on' : ''}">${t}</button>`).join('')}</div>`;
    return `<div class="m-card" style="margin-top:10px;padding:10px 12px"><p style="margin:0 0 8px;font-size:13px"><b style="font-size:16px">${GR.k === 's' ? '매매' : '전세'} ${q[GR.k] == null ? '호가 없음' : C.eok2(q[GR.k])}</b>${ref('d7', '1주')}${ref('d28', '4주')}</p>${G.h}
      <p class="m-sub" style="margin:4px 0 8px">선 = 네이버 호가${GR.k === 's' ? ` · ○ = 매매 실거래${G.n ? ` ${G.n}건` : wait ? ' 불러오는 중…' : ' (이 기간 없음)'}` : ''}</p>
      <div class="op-gs">${seg('k', [['s', '매매'], ['r', '전세']])}${seg('m', [[1, '1달'], [3, '3달'], [12, '1년'], [0, '전체']])}</div>
      <p class="m-label" style="margin-top:10px">바뀐 날</p>${chg.map(([x, p]) => { const v = x[GR.k], d = p && p[GR.k] != null && v != null ? v - p[GR.k] : null; return `<div class="m-row" style="font-size:14px;padding:3px 0"><span class="m-sub" style="width:72px">${String(x.d0).slice(2, 4)}.${Math.floor(x.d0 / 100) % 100}.${x.d0 % 100}</span><b class="m-grow">${v == null ? '호가 없음' : C.eok2(v)}</b><span class="${d > 0 ? 'm-up' : d < 0 ? 'm-down' : 'm-sub'}">${d ? C.amtD(d) : p ? '' : '첫 기록'}</span></div>`; }).join('')}</div>`;
  }

  /* ── 화면 ──
     2026.12 속도: ① 처음엔 위쪽 칸 몇 개만 그리고 아래로 내리면 이어서 그림 ② 칸마다 카드 30장까지만 펼치고 나머지는 [더 보기]
     ③ 칩을 눌러도 칩 줄은 다시 그리지 않음(색만 바꿈) → 옆으로 밀어 둔 위치가 그대로 */
  const FOLD = 30, STEP = 100, CHUNK = 60;
  let R = null, io = null;           // R = 지금 그리는 칸들 { secs, shown(칸별 펼친 장 수), upto(그린 칸 수) }
  function keepSx(fn) {               // 가로로 밀어 둔 칩 줄 위치 기억 → 다시 그린 뒤 되돌림
    const sx = {}; if (root) root.querySelectorAll('[data-sx]').forEach(e => { sx[e.dataset.sx] = e.scrollLeft; });
    fn();
    if (root) root.querySelectorAll('[data-sx]').forEach(e => { if (sx[e.dataset.sx]) e.scrollLeft = sx[e.dataset.sx]; });
  }
  function draw() {
    if (!root || !root.isConnected) return;
    keepSx(drawNow);
  }
  function drawNow() {
    const B = board(), o = S.opts, code = curCode(B.order), idx = B.order.indexOf(code), N = B.order.length;
    const lay = layout(), sel = getSel(B);
    SHOWREG = lay === 'band';
    const nItems = o.trk ? new Set(B.list.map(c => c.it.id)).size : Object.keys(S.items).length;
    const last = (o.log || [])[0];
    const ps = (o.f && o.f.ps) || [];
    const fN = (ps.length ? 1 : 0) + (o.f.hh ? 1 : 0) + (o.f.yr ? 1 : 0) + (o.vm ? 1 : 0) + (o.f2 && (o.f2.star || o.f2.tag) ? 1 : 0);
    const tf = TEMP && TEMP.filt;
    let empty = '';
    if (!nItems) {
      empty = `<div class="m-card m-soon"><b>${o.trk ? '시세트래킹에 담은 단지가 없어요' : '아직 한판에 넣은 단지가 없어요'}</b><p class="m-note">${o.trk ? '시세트래킹에 단지를 담으면 여기서 억대별로 보여요.' : '[＋ 단지 넣기]로 단지와 평형을 고르거나, PC에서 "지역 전체 넣기"로 한꺼번에 넣을 수 있어요.'}</p>${o.trk ? '' : `<button class="m-btn pri" data-add>＋ 단지 넣기</button>`}</div>`;
    } else if (!N) {
      empty = `<div class="m-card m-soon"><b>지금 필터에 맞는 카드가 없어요</b><p class="m-note">카드 ${B.hid}장이 필터 때문에 숨어 있어요.</p><button class="m-btn" data-filter>필터 바꾸기</button></div>`;
    }
    const nCards = N ? (B.byCode.get(code) || []).length : 0;
    const layBar = N ? `<div class="m-pad"><div class="m-chips" style="margin:8px 0 0"><button class="m-chip${lay === 'reg' ? ' on' : ''}" data-lay="reg">지역별</button><button class="m-chip${lay === 'band' ? ' on' : ''}" data-lay="band">억대별</button><button class="m-chip${lay === 'flow' ? ' on' : ''}" data-lay="flow">시세 흐름</button></div></div>` : '';
    const sgBar = `<div class="m-pad"><div class="m-chips" data-sx="sg" style="margin:8px 0 0"><button class="m-chip${!sel.length ? ' on' : ''}" data-sg="">전체 ${B.list.length}</button>${B.sgs.map(k => `<button class="m-chip${sel.includes(k) ? ' on' : ''}" data-sg="${k}">${esc(C.SIDO[k] || '기타')} ${(B.bySg.get(k) || []).length}</button>`).join('')}</div></div>`;
    const undo = TEMP ? `<div class="m-pad"><div class="op-undo"><span class="m-grow">검색한 단지를 보여 주려고 ${tf && TEMP.sg ? '필터와 시·도 선택을' : tf ? '필터를' : '시·도 선택을'} 잠시 풀었어요</span><button class="m-chip" data-undo>되돌리기</button></div></div>` : '';
    root.innerHTML = `<div class="m-top"><h1>한판정리</h1><span class="m-row" style="gap:6px"><button class="m-chip" data-osearch aria-label="한판에서 단지 찾기">${I.search}</button><button class="m-chip${fN ? ' on' : ''}" data-filter>필터${fN ? ' ' + fN : ''}</button><button class="m-chip" data-more aria-label="더 보기">···</button></span></div>
      ${layBar}${N && lay === 'band' ? sgBar : ''}${undo}
      ${N && lay === 'reg' ? `<div class="m-pad"><div class="op-pager"><button class="m-icon" data-pg="-1" aria-label="이전 지역">${I.back}</button>
        <button class="m-grow op-reg" data-regs><b>${esc(regLabel(code))}</b><span class="m-sub">${idx + 1} / ${N} · 카드 ${nCards}장${(() => { if (!N) return ''; const cs = B.byCode.get(code) || [], real = o.axis === 'real'; const u = cs.filter(c => (real ? c.rlHi : c.cmp && c.cmp.kind === 'up')).length, d = cs.filter(c => (real ? c.rlLo : c.cmp && c.cmp.kind === 'dn')).length; return (u ? ` · <span class="m-up">${real ? '신고' : '▲'}${u}</span>` : '') + (d ? ` · <span class="m-down">${real ? '신저' : '▼'}${d}</span>` : ''); })()}</span></button>
        <button class="m-icon" data-pg="1" aria-label="다음 지역" style="transform:scaleX(-1)">${I.back}</button></div></div>` : ''}
      <div class="m-pad"><div class="m-chips${tf ? ' op-off' : ''}" data-sx="ps" style="margin:10px 0 4px">${[59, 74, 84].map(b => `<button class="m-chip${ps.includes(b) ? ' on' : ''}" data-ps="${b}">${b}</button>`).join('')}
        ${lay === 'flow' && N ? '' : `<button class="m-chip${o.trk ? ' on' : ''}" data-trk>트래킹 단지</button><button class="m-chip${o.cmp ? ' on' : ''}" data-cmp>지난 호가와 비교</button>`}</div>
        ${lay === 'flow' && N ? '<p class="m-sub" style="margin:0 0 4px">한판 단지의 최신 매매 호가 기준 · 필터를 따라요</p>' : ''}<p${lay === 'flow' && N ? ' hidden' : ''} class="m-sub" style="margin:0 0 4px">${o.trk ? '시세트래킹 단지로 보는 중 · ' : ''}${o.vm ? `${C.ymLabel(o.vm)} 기록 · ` : ''}${o.axis === 'inv' ? '투자금 기준' : o.axis === 'real' ? `매매 실거래 기준 (최근 ${o.rper || 3}개월 · 노랑 3달 신고가 · 파랑 신저가)` : '매매 호가 기준'} (억)${last && !o.trk ? ` · 최근 올림 ${esc(String(last.at).slice(0, 10))}` : ''}${B.hid ? ` · 숨김 ${B.hid}` : ''}</p></div>
      <div class="m-pad" id="opBody" style="padding-bottom:80px">${empty}</div>
      ${o.trk || !(typeof Access === 'undefined' || Access.canCollect()) ? '' : `<button class="m-btn pri op-fab" data-up>⬆ 수집 결과 올리기</button>`}
      <input type="file" id="mOpFile" accept=".xlsx,.json" multiple hidden>`;
    if (!empty) drawBody(B);
    else stopIo();
  }
  /** 카드 부분만 다시 그리기 (시·도 칩 · 지역 넘기기 — 위쪽 칩 줄은 그대로) */
  function drawBody(B) {
    B = B || board();
    const box = $('#opBody', root); if (!box) return;
    const lay = layout();
    if (lay === 'flow') { R = null; stopIo(); drawFlow(); return; }
    const secs = lay === 'band' ? bandSecs(B, getSel(B)) : regSecs(B, curCode(B.order));
    R = { secs, shown: new Map(), upto: 0 };
    const jumps = secs.filter(s => s.jump);
    const jump = lay === 'band' && secs.length ? `<div class="m-chips op-jump" data-sx="jump" style="margin:6px 0 4px;flex-wrap:nowrap;overflow-x:auto">${jumps.map(s => `<button class="m-chip" data-jb="${s.id}">${s.id === 'none' ? '가격 없음' : esc(s.label.replace(/\s*이상$/, '↑'))} <span class="m-sub">${s.arr.length}</span></button>`).join('')}</div>` : '';
    box.innerHTML = (secs.length ? jump : `<p class="m-empty">${lay === 'band' ? '이 시·도에는 카드가 없어요.' : '카드가 없어요.'}</p>`) + '<div id="opSecs"></div><div id="opSent" style="height:1px"></div>';
    more(CHUNK);
    watch();
  }
  const secHtml = (s) => {
    const n = Math.min(s.arr.length, R.shown.has(s.id) ? R.shown.get(s.id) : FOLD); R.shown.set(s.id, n);
    return `<section data-sec="${s.id}"><div class="op-band${s.none ? ' none' : ''}" id="opb-${s.id}" style="scroll-margin-top:64px"><span>${esc(s.label)}</span><span class="m-sub">${s.arr.length}</span></div><div class="op-cards">${s.arr.slice(0, n).map(cardHtml).join('')}</div>${moreBtn(s, n)}</section>`;
  };
  const moreBtn = (s, n) => (n < s.arr.length ? `<button type="button" class="op-more" data-ms="${s.id}">더 보기 · 남은 ${s.arr.length - n}장</button>` : '');
  /** 아래쪽 칸 이어 그리기 — 카드 budget 장쯤 (to 를 주면 그 칸까지 꼭) */
  function more(budget, to) {
    if (!R) return;
    const host = $('#opSecs', root); if (!host) return;
    let html = '', n = 0;
    while (R.upto < R.secs.length && (n < budget || (to != null && R.upto <= to))) {
      const s = R.secs[R.upto++]; html += secHtml(s); n += R.shown.get(s.id);
    }
    if (html) host.insertAdjacentHTML('beforeend', html);
    if (R.upto >= R.secs.length) stopIo();
  }
  function stopIo() { if (io) { io.disconnect(); io = null; } }
  function watch() {
    stopIo();
    const sent = $('#opSent', root); if (!sent || !R || R.upto >= R.secs.length) return;
    if (typeof IntersectionObserver === 'undefined') { more(Infinity); return; }
    io = new IntersectionObserver((es) => { if (es.some(e => e.isIntersecting)) more(CHUNK); }, { root: $('#mView'), rootMargin: '0px 0px 900px 0px' });
    io.observe(sent);
  }
  /** 칸 펼치기 (need: 이 번호의 카드까지는 꼭 보이게) */
  function expand(id, need) {
    const s = R && R.secs.find(x => x.id === id); if (!s) return;
    const el = root.querySelector(`section[data-sec="${id}"]`); if (!el) return;
    const old = R.shown.get(s.id) || 0;
    if (need != null && need < old) return;                     // 이미 보이는 카드
    const n = Math.min(s.arr.length, need != null ? Math.max(need + 1, old + 10) : old + STEP);
    if (n <= old) return;
    R.shown.set(s.id, n);
    el.querySelector('.op-cards').insertAdjacentHTML('beforeend', s.arr.slice(old, n).map(cardHtml).join(''));
    const b = el.querySelector('.op-more'); if (b) b.remove();
    el.insertAdjacentHTML('beforeend', moreBtn(s, n));
  }
  function go(d) {
    const B = board(); if (!B.order.length) return;
    const i = Math.max(0, B.order.indexOf(curCode(B.order))), j = (i + d + B.order.length) % B.order.length;
    Store.set(CKEY, B.order[j]); draw(); window.scrollTo(0, 0); const v = $('#mView'); if (v) v.scrollTop = 0;
  }
  const redraw = () => { dirty(); draw(); };
  /** 필터를 건드리면 검색으로 잠깐 푼 것은 끝냄 */
  const endTemp = () => { if (TEMP) { if (TEMP.sg) setSel(TEMP.sg); TEMP = null; } };

  /* ── 2026.12 한판에서 단지 찾기 (A안): 판에 있는 단지를 이름·초성으로 찾고 → 누르면 그 억대 줄로 이동해 카드를 반짝 ── */
  const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
  const norm = (t) => String(t || '').toLowerCase().replace(/[\s()·\-_.,\[\]]/g, '');
  const choOf = (t) => [...norm(t)].map(ch => { const k = ch.charCodeAt(0) - 0xac00; return k >= 0 && k < 11172 ? CHO[Math.floor(k / 588)] : ch; }).join('');
  const isCho = (t) => /^[ㄱ-ㅎ]+$/.test(t);
  function pool() {
    if (POOL) return POOL;
    const B = board(), bs = B.bs, vis = new Set(B.list.map(c => c.it.n + '#' + c.g));
    const list = noFilter(() => C.cards().list);
    POOL = list.map(c => { c.cmp = C.cmpOf(c, bs); return { c, k: norm(c.it.nm), ch: choOf(c.it.nm), hid: !vis.has(c.it.n + '#' + c.g) }; });
    return POOL;
  }
  function findHits(q) {
    const t = norm(q); if (!t) return [];
    const cho = isCho(t), hit = pool().filter(p => (cho ? p.ch.includes(t) : p.k.includes(t)));
    const by = new Map();
    for (const p of hit) { const a = by.get(p.c.it.n); if (a) a.push(p); else by.set(p.c.it.n, [p]); }
    const sc = (p) => ((cho ? p.ch : p.k).startsWith(t) ? 0 : 1);
    return [...by.values()].map(a => a.sort((x, y) => x.c.g - y.c.g)).sort((a, b) => sc(a[0]) - sc(b[0]) || coll.compare(a[0].c.it.nm, b[0].c.it.nm));
  }
  function hitLine(p) {
    const c = p.c, q = c.q || {}, RED = 'color:#ef4444', ORA = 'color:#f59e0b';
    const s = c.s != null ? (c.sR ? `<span style="${RED}">${eok(c.s)} (실거래 ${C.dShort(c.sR.d)})</span>` : `<b>${eok(c.s)}</b>`) : `<span class="m-sub">${q.ym && q.sn != null ? (q.sn > 0 ? '저층·꼭대기만' : '매물 없음') : '호가 없음'}</span>`;
    const r = c.rr != null ? (c.rR ? `<span style="${RED}">${eok(c.rr)}</span>` : c.rAlt ? `<span style="${ORA}">${eok(c.rr)}(${q.rAltYm % 100}월)</span>` : eok(c.rr)) : '-';
    const k = c.cmp && c.cmp.kind, d = c.cmp && c.cmp.d;
    const ch = k === 'up' ? ` <span class="m-up">▲${eok(Math.abs(d)).replace('억', '')}</span>` : k === 'dn' ? ` <span class="m-down">▼${eok(Math.abs(d)).replace('억', '')}</span>` : k === 'new' ? ' <span class="m-gold">새 호가</span>' : '';
    const when = q.at ? String(q.at).slice(0, 10) : q.atText ? q.atText : q.ym ? C.ymLabel(q.ym) : '';
    return `<button type="button" class="op-hit" data-sh="${esc(String(c.it.n))}|${c.g}"><span class="m-grow"><span style="display:block"><b>${c.g}㎡</b> <span class="m-sub">${CONFIG.toPyeong ? CONFIG.toPyeong(c.g) + '평' : ''}</span>${q.sk ? ' <span class="m-gold">세낀</span>' : ''}${p.hid ? ' <span class="sr-tag">필터에 가려짐</span>' : ''}</span>
      <span class="m-sub" style="display:block">매매 ${s}${ch} · 전세 ${r}${when ? ` · ${esc(when)}` : ''}</span></span><span class="m-sub">›</span></button>`;
  }
  function openFind() {
    const body = M.sheet(`<div class="sr-bar"><button class="m-icon" data-x aria-label="닫기">${I.back}</button><input class="m-input" id="opSQ" type="search" placeholder="판에 있는 단지 이름 · 초성 (예: 원펜, ㄹㅁㅇ)" autocomplete="off"></div><div id="opSR" style="padding:0 4px"><p class="m-empty">한판에 올린 단지 중에서 찾아요.<br>누르면 그 단지가 있는 억대 줄로 이동해요.</p></div>`, { full: true });
    const q = $('#opSQ', body), res = $('#opSR', body); let timer = null;
    q.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const t = q.value.trim(); if (!t) { res.innerHTML = '<p class="m-empty">한판에 올린 단지 중에서 찾아요.</p>'; return; }
        const hs = findHits(t), all = hs.length;
        res.innerHTML = all ? hs.slice(0, 40).map(a => { const it = a[0].c.it, yy = it.yr ? `'${String(it.yr).slice(2)}` : '', hh = it.hh ? `${(+it.hh).toLocaleString()}세대` : '';
          return `<div class="op-hits"><div class="op-hits-h"><b>${esc(it.nm)}</b> <span class="m-sub">${[yy, hh].filter(Boolean).join(' · ')} · ${esc(regLabel(it.code))}</span></div>${a.map(hitLine).join('')}</div>`; }).join('') + (all > 40 ? `<p class="m-empty">${all}곳 중 40곳만 보여요. 이름을 더 적어 보세요.</p>` : '')
          : `<p class="m-empty">한판에 "${esc(t)}" 단지가 없어요.<br><span class="m-sub">판에 없는 단지는 ··· › 단지 넣기에서 넣을 수 있어요.</span></p>`;
      }, 120);
    });
    res.addEventListener('click', (e) => {
      const b = e.target.closest('[data-sh]'); if (!b) return;
      const v = b.dataset.sh, i = v.lastIndexOf('|'), n = v.slice(0, i), g = +v.slice(i + 1);
      M.close(); setTimeout(() => jumpTo(n, g), 120);
    });
    setTimeout(() => q.focus(), 60);
  }
  /** 카드로 이동: (필터에 가려졌으면 필터를 잠깐 풀고) 그 억대 줄까지 그린 뒤 가운데로 · 반짝 */
  function jumpTo(n, g) {
    const find = (B) => B.list.find(c => String(c.it.n) === String(n) && c.g === g);
    let B = board(), c = find(B);
    if (!c) {
      TEMP = Object.assign(TEMP || { sg: null }, { filt: true }); dirty(); B = board(); c = find(B);
      if (!c) { TEMP = TEMP.sg ? { sg: TEMP.sg } : null; dirty(); draw(); return toast(S.opts.vm ? `${C.ymLabel(S.opts.vm)} 기록이 없어 지금 판에는 안 보여요. 필터의 기준 달을 "최신"으로 바꿔 보세요.` : '이 카드를 판에서 찾지 못했어요.'); }
    }
    if (layout() === 'band') {
      const sel = getSel(B);
      if (sel.length && !sel.includes(c.sk)) { TEMP = Object.assign(TEMP || {}, { sg: (TEMP && TEMP.sg) || sel }); setSel([]); }
    } else { if (layout() === 'flow') Store.set(LKEY, 'reg'); Store.set(CKEY, c.it.code); }
    draw();
    const si = R ? R.secs.findIndex(s => s.arr.includes(c)) : -1; if (si < 0) return;
    const s = R.secs[si], ci = s.arr.indexOf(c);
    more(0, si); expand(s.id, ci); watch();
    const el = root.querySelector(`.op-card[data-n="${CSS.escape(String(n))}"][data-g="${g}"]`); if (!el) return;
    const place = () => { if (el.isConnected) el.scrollIntoView({ block: 'center' }); };      // 화면 밖 카드 크기가 그려지며 맞춰지므로 두어 번 다시 맞춤
    place(); requestAnimationFrame(() => { place(); setTimeout(place, 150); });
    el.classList.remove('op-flash'); void el.offsetWidth; el.classList.add('op-flash');
    setTimeout(() => el.classList.remove('op-flash'), 2400);
  }

  /* ── 지역 고르기 ── */
  function openRegs() {
    const B = board(), cur = curCode(B.order);
    const body = M.sheet(`<div class="cx-head"><div class="cx-name">지역 고르기</div><button class="m-icon" data-x aria-label="닫기">${I.close}</button></div>
      <div class="m-list" style="margin-top:6px">${B.order.map(c => `<button class="m-li" data-rg="${c}"><span class="m-grow"${c === cur ? ' style="color:var(--nav-on);font-weight:600"' : ''}>${esc(regLabel(c))}</span><span class="m-sub">${B.byCode.get(c).length}장</span></button>`).join('')}</div>`);
    body.addEventListener('click', (e) => { const b = e.target.closest('[data-rg]'); if (!b) return; Store.set(CKEY, b.dataset.rg); if (layout() === 'flow') Store.set(LKEY, 'reg'); M.close(); draw(); });
  }

  /* ── 필터 창 (PC 한판정리와 같은 설정 — 바꾸면 PC 에도 똑같이 적용) ── */
  function openFilter() {
    const body = M.sheet('<div id="opF"></div>');
    const months = () => C.monthsAll();
    const drawF = () => {
      const o = S.opts, f = o.f, f2 = o.f2 || {}, tags = o.tagList || [];
      $('#opF', body).innerHTML = `<div class="cx-head"><div><div class="cx-name">필터</div><div class="m-sub">PC 한판정리와 같은 설정이에요</div></div><button class="m-icon" data-x aria-label="닫기">${I.close}</button></div>
        <p class="m-label" style="margin-top:12px">평형 묶음</p><div class="m-chips">${[59, 74, 84].map(b => `<button class="m-chip${(f.ps || []).includes(b) ? ' on' : ''}" data-fps="${b}">${b}㎡</button>`).join('')}<button class="m-chip${!(f.ps || []).length ? ' on' : ''}" data-fps="all">전체</button></div>
        <div class="m-row" style="margin-top:12px"><label class="m-grow"><span class="m-label">세대수 (이상)</span><input class="m-input num" type="number" inputmode="numeric" step="50" min="0" data-ff="hh" value="${f.hh || ''}" placeholder="전체"></label>
          <label class="m-grow"><span class="m-label">연식 (년 이후)</span><input class="m-input num" type="number" inputmode="numeric" min="1970" max="2035" data-ff="yr" value="${f.yr || ''}" placeholder="전체"></label></div>
        <label class="m-row" style="margin-top:8px"><input type="checkbox" data-fna${f.hhNa ? ' checked' : ''}> 세대수 모르는 단지도 보기</label>
        <p class="m-label" style="margin-top:12px">기준 달</p><select class="m-input" data-fvm><option value="0">최신 (카드마다 가장 최근)</option>${months().map(y => `<option value="${y}"${y === o.vm ? ' selected' : ''}>${C.ymLabel(y)}</option>`).join('')}</select>
        <p class="m-label" style="margin-top:12px">세로 칸 기준</p>${`<div class="seg">${[['sale', '매매 호가'], ['inv', '투자금'], ['real', '실거래']].map(([v, t]) => `<button data-fax="${v}" class="${o.axis === v ? 'on' : ''}">${t}</button>`).join('')}</div>`}${o.axis === 'real' ? `<div class="seg" style="margin-top:6px">${[3, 6, 12].map(n => `<button data-frp="${n}" class="${(+o.rper || 3) === n ? 'on' : ''}">최근 ${n}개월</button>`).join('')}</div>` : ''}
        <p class="m-label" style="margin-top:12px">칸 안 정렬</p><select class="m-input" data-fsort>${Object.entries(C.SORTS).map(([k, v]) => `<option value="${k}"${k === o.sort ? ' selected' : ''}>${v[0]}</option>`).join('')}</select>
        <p class="m-label" style="margin-top:12px">표시만 골라 보기</p><div class="m-chips" style="flex-wrap:wrap"><button class="m-chip${f2.star ? ' on' : ''}" data-fstar>★ 별표만</button>${tags.map(t => `<button class="m-chip${f2.tag === t ? ' on' : ''}" data-ftag="${esc(t)}">#${esc(t)}</button>`).join('')}</div>
        <p class="m-label" style="margin-top:12px">빈 값 채우기 <span class="m-sub">(이 기기만)</span></p>
        <label class="m-row"><input type="checkbox" data-fon="sr"${S.fill.sr.on ? ' checked' : ''}> <span class="m-grow">매매 호가 없으면 <b style="color:#ef4444">실거래</b></span><select class="m-input" style="width:auto" data-fper="sr">${C.FILL_PER.map(n => `<option value="${n}"${+S.fill.sr.per === n ? ' selected' : ''}>${n % 12 ? n + '개월' : n / 12 + '년'}</option>`).join('')}</select></label>
        <label class="m-row" style="margin-top:6px"><span class="m-grow">전세 호가 없으면 <b style="color:#f59e0b">지난 호가</b></span><select class="m-input" style="width:auto" data-frfb>${[['m3', '3개월'], ['m6', '6개월'], ['m12', '1년'], ['none', '안 씀']].map(([v, t]) => `<option value="${v}"${o.rfb === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
        <label class="m-row" style="margin-top:6px"><input type="checkbox" data-fon="rr"${S.fill.rr.on ? ' checked' : ''}> <span class="m-grow">그래도 없으면 전세 <b style="color:#ef4444">실거래</b></span><select class="m-input" style="width:auto" data-fper="rr">${C.FILL_PER.map(n => `<option value="${n}"${+S.fill.rr.per === n ? ' selected' : ''}>${n % 12 ? n + '개월' : n / 12 + '년'}</option>`).join('')}</select></label>
        <p class="m-note" style="margin-top:4px">빨강 = 국토부 실거래(날짜) · 주황 = 지난 호가. 매매가 실거래면 전세도 빨강. 저장은 안 하고 보기만 바뀌어요.</p>
        <button class="m-btn block" style="margin-top:16px" data-freset>필터 모두 풀기</button>`;
    };
    drawF();
    const save = () => { endTemp(); C.saveOpts(); redraw(); drawF(); };
    body.addEventListener('click', (e) => {
      const o = S.opts, t = e.target; let b;
      if ((b = t.closest('[data-fps]'))) { const v = b.dataset.fps; if (v === 'all') o.f.ps = []; else { const n = +v, s = new Set(o.f.ps || []); if (s.has(n)) s.delete(n); else s.add(n); o.f.ps = [...s]; } return save(); }
      if ((b = t.closest('[data-fax]'))) { o.axis = b.dataset.fax; return save(); }
      if ((b = t.closest('[data-frp]'))) { o.rper = +b.dataset.frp; return save(); }
      if (t.closest('[data-fstar]')) { o.f2 = Object.assign({}, o.f2, { star: !(o.f2 || {}).star }); return save(); }
      if ((b = t.closest('[data-ftag]'))) { const v = b.dataset.ftag; o.f2 = Object.assign({}, o.f2, { tag: (o.f2 || {}).tag === v ? '' : v }); return save(); }
      if (t.closest('[data-freset]')) { o.f = Object.assign({}, o.f, { hh: 0, hhNa: true, yr: 0, ps: [], gmin: 0, gmax: 0 }); o.f2 = { star: false, tag: '', surge: false }; o.vm = 0; o.invMax = 0; return save(); }
    });
    body.addEventListener('change', (e) => {
      const o = S.opts, t = e.target;
      if (t.dataset.ff) { o.f[t.dataset.ff] = Math.max(0, +t.value || 0); return save(); }
      if (t.hasAttribute('data-fna')) { o.f.hhNa = t.checked; return save(); }
      if (t.hasAttribute('data-fvm')) { o.vm = +t.value || 0; return save(); }
      if (t.hasAttribute('data-fsort')) { o.sort = t.value; return save(); }
      if (t.dataset.fon) { S.fill[t.dataset.fon].on = t.checked; C.saveFill(); return save(); }
      if (t.dataset.fper) { S.fill[t.dataset.fper].per = +t.value || 12; C.saveFill(); return save(); }
      if (t.hasAttribute('data-frfb')) { o.rfb = t.value; return save(); }
    });
  }

  /* ── 2026.12 링크 칩: 카드를 누르면 [네이버 매매 ↗] [전세 ↗] [⋯ 메뉴] 칩이 먼저 뜸 (한판 앱 방식) ── */
  function chipFor(el, n, g) {
    const menu = () => openCard(n, g);
    if (typeof NvChip === 'undefined') return menu();
    let x = null;
    if (String(n).startsWith('trk:')) {
      const t = Tracking.all().find(v => 'trk:' + v.id === n);
      if (t) x = { nv: t.nv || (typeof Finder !== 'undefined' && Finder.nvNo(t.code, t.key)) || null, code: t.code, name: t.name, sgg: (S.regMap.get(t.code) || [])[2], dong: t.dong };
    } else { const it = S.items[n]; if (it) x = { nv: it.n, code: it.code, name: it.nm, sgg: (S.regMap.get(it.code) || [])[2], dong: it.dn }; }
    if (!x) return menu();
    NvChip.show(el, Object.assign({ id: n + '#' + g, g, ignore: '.op-card', onMenu: menu, bottom: 100 }, x));
  }

  /* ── 카드 메뉴: 단지 상세 · 별표 · 태그 · 메모 · 평형 넣고 빼기 · 단지 빼기 ── */
  function openCard(n, g) {
    const trk = String(n).startsWith('trk:');
    const it = trk ? null : S.items[n];
    const tr = trk ? Tracking.all().find(t => 'trk:' + t.id === n) : null;
    const base = it || (tr && { n, code: tr.code, key: tr.key, nm: tr.name, dn: tr.dong, yr: +tr.buildYear || null, hh: tr.households });
    if (!base) return;
    const body = M.sheet('<div id="opC"></div>'); let ROWS = null, wait = 0, gotY = 9999;
    const paintG = () => { const b = $('#opGr', body); if (b && ROWS) b.innerHTML = graphHtml(it, g, ROWS, wait > 0); };
    /** 고른 기간의 실거래를 받음 (이미 받은 해까지는 다시 안 받음) */
    const loadG = () => { const e0 = ROWS[ROWS.length - 1].d1, y = GR.m ? Math.floor(C.ymAdd(Math.floor(e0 / 100), -GR.m) / 100) : Math.floor(ROWS[0].d0 / 1e4); if (y < gotY) { gotY = y; wait++; C.Real.load([it.code], null, y).catch((e) => console.warn('[m-onepan] 실거래', e)).finally(() => { wait--; paintG(); }); } paintG(); };
    const drawC = () => {
      const nt = C.noteOf(n) || {}, tags = [...new Set([...(S.opts.tagList || []), ...(nt.tags || [])])];
      const H = it ? C.hist(it, g) : {}, ys = C.ymsOf(H).slice(0, 6);
      $('#opC', body).innerHTML = `<div class="cx-head"><div class="m-grow"><div class="cx-name">${esc(base.nm)}</div><div class="m-sub">${esc(regLabel(base.code))} ${esc(base.dn || '')}${base.yr ? ` · ${base.yr}년` : ''}${base.hh ? ` · ${(+base.hh).toLocaleString()}세대` : ''} · ${g}㎡</div></div><button class="m-icon" data-x aria-label="닫기">${I.close}</button></div>
        <div id="opGr">${ROWS ? graphHtml(it, g, ROWS, wait > 0) : ''}</div>
        ${ys.length ? `<div class="m-card" style="margin-top:10px;padding:10px 12px"><p class="m-label">달별 호가 (매매 / 전세)</p>${ys.map(y => `<div class="m-row" style="font-size:14px;padding:3px 0"><span class="m-sub" style="width:72px">${C.ymLabel(y).replace('년 ', '.').replace('월', '')}</span><b class="m-grow">${eok(H[y].s)}</b><span>${H[y].r != null ? eok(H[y].r) : '-'}</span>${H[y].sk ? '<span class="m-gold" style="font-size:11px;margin-left:4px">세낀</span>' : ''}</div>`).join('')}</div>` : ''}
        <div class="cx-acts" style="margin-top:10px"><button class="m-btn" data-cx>단지 상세 보기</button>${trk ? '<span></span>' : `<a class="m-btn" href="${esc(C.nvLink(n))}" target="_blank" rel="noopener">네이버 ${I.ext}</a>`}</div>
        <p class="m-label" style="margin-top:14px">별표 · 태그</p><div class="m-chips" style="flex-wrap:wrap"><button class="m-chip${nt.star ? ' on' : ''}" data-star>${nt.star ? '★ 별표 빼기' : '☆ 별표 달기'}</button>${tags.map(t => `<button class="m-chip${(nt.tags || []).includes(t) ? ' on' : ''}" data-tag="${esc(t)}">#${esc(t)}</button>`).join('')}<button class="m-chip" data-newtag>＋ 태그</button></div>
        <p class="m-label" style="margin-top:12px">메모</p><textarea class="m-input" style="height:72px;padding:8px 10px;font-size:15px" maxlength="200" data-memo placeholder="예: 동 간 거리 좁음, 104동 뷰 좋음">${esc(nt.memo || '')}</textarea>
        ${trk ? '<p class="m-sub" style="margin:10px 0 0">시세트래킹 단지예요. 평형·호가는 기록 화면에서 바꿔요.</p>' : `<div class="cx-acts" style="margin-top:12px"><button class="m-btn" data-pyeong>평형 넣기·빼기</button><button class="m-btn" data-del style="color:var(--up)">한판에서 빼기</button></div>`}`;
    };
    drawC();
    if (it && C.FL.ok) OpFlow.series(String(it.code), n, +g).then((r) => { if (!r || !r.length || !body.isConnected) return; ROWS = r; loadG(); }).catch((e) => console.warn('[m-onepan] 시세 일지', e));
    body.addEventListener('click', (e) => {
      const t = e.target, nt = C.noteOf(n) || {}; let b;
      if ((b = t.closest('[data-gr]'))) { GR[b.dataset.gr] = b.dataset.gr === 'm' ? +b.dataset.v : b.dataset.v; return loadG(); }
      if (t.closest('[data-cx]')) { M.openComplex({ code: base.code, key: base.key, name: base.nm, sido: (S.regMap.get(base.code) || [])[1], sgg: (S.regMap.get(base.code) || [])[2], dong: base.dn, g, nv: trk ? undefined : n }, { replace: true }); return; }
      if (t.closest('[data-star]')) { C.setNote(n, { star: !nt.star }); drawC(); return redraw(); }
      if ((b = t.closest('[data-tag]'))) { const v = b.dataset.tag, s = new Set(nt.tags || []); if (s.has(v)) s.delete(v); else s.add(v); C.setNote(n, { tags: [...s] }); drawC(); return redraw(); }
      if (t.closest('[data-newtag]')) { const v = (prompt('새 태그 이름 (예: 학군)') || '').trim().replace(/^#/, '').slice(0, 10); if (!v) return; if (!(S.opts.tagList || []).includes(v)) S.opts.tagList = [...(S.opts.tagList || []), v]; C.setNote(n, { tags: [...new Set([...(nt.tags || []), v])] }); drawC(); return redraw(); }
      if (t.closest('[data-pyeong]')) { M.close(); setTimeout(() => pickPyeong(it, false), 50); return; }
      if (t.closest('[data-del]')) {
        if (!confirm(`${it.nm}을(를) 한판정리에서 뺄까요? (모은 호가도 같이 지워져요 · 복구 지점이 먼저 저장돼요)`)) return;
        Promise.resolve(typeof Safety !== 'undefined' && Safety.point ? Safety.point('한판정리 단지 빼기 직전', it.nm) : true).catch(() => {}).then(() => { delete S.items[n]; C.save(); M.close(); redraw(); toast(`${it.nm}을(를) 뺐어요.`); });
      }
    });
    body.addEventListener('change', (e) => { if (e.target.hasAttribute('data-memo')) { C.setNote(n, { memo: e.target.value.trim().slice(0, 200) }); toast('메모를 저장했어요.'); redraw(); } });
  }
  /** 평형 넣기·빼기 (새 단지면 넣기) */
  function pickPyeong(it, isNew) {
    const gs = Object.keys(it.ps || {}).map(Number).sort((a, b) => a - b), sel = new Set(it.sel || []);
    const body = M.sheet('<div id="opP"></div>');
    const drawP = () => {
      $('#opP', body).innerHTML = `<div class="cx-head"><div><div class="cx-name">${esc(it.nm)}</div><div class="m-sub">평형 ${isNew ? '골라서 넣기' : '넣기·빼기'} · ${esc(regLabel(it.code))}${it.hh ? ` · ${(+it.hh).toLocaleString()}세대` : ''}</div></div><button class="m-icon" data-x aria-label="닫기">${I.close}</button></div>
        <div class="m-chips" style="margin-top:10px"><button class="m-chip" data-q="b3">59·74·84</button><button class="m-chip" data-q="all">모두</button><button class="m-chip" data-q="none">모두 해제</button></div>
        <div class="m-list" style="margin-top:6px">${gs.map(g => { const p = it.ps[g] || {}; return `<label class="m-row" style="padding:10px 0;border-bottom:1px solid var(--line)"><input type="checkbox" data-pg="${g}"${sel.has(g) ? ' checked' : ''} style="width:22px;height:22px"><span class="m-grow"><b>${g}㎡</b> <span class="m-sub">${CONFIG.toPyeong(g)}평${p.hh ? ` · ${(+p.hh).toLocaleString()}세대` : ''}</span></span></label>`; }).join('')}</div>
        <button class="m-btn pri block" style="margin-top:12px" data-ok>${isNew ? '이 평형으로 넣기' : '저장'}</button>`;
    };
    drawP();
    body.addEventListener('change', (e) => { const c = e.target.closest('[data-pg]'); if (!c) return; const g = +c.dataset.pg; if (c.checked) sel.add(g); else sel.delete(g); });
    body.addEventListener('click', (e) => {
      const q = e.target.closest('[data-q]');
      if (q) { sel.clear(); if (q.dataset.q === 'all') gs.forEach(g => sel.add(g)); if (q.dataset.q === 'b3') gs.filter(g => [59, 74, 84].includes(C.binOf(g))).forEach(g => sel.add(g)); return drawP(); }
      if (e.target.closest('[data-ok]')) {
        const pick = [...sel].sort((a, b) => a - b);
        if (!pick.length) { if (isNew) return toast('평형을 하나 이상 골라 주세요.'); if (!confirm(`${it.nm}의 평형을 모두 빼면 단지도 판에서 빠져요. 뺄까요?`)) return; delete S.items[it.n]; }
        else { it.sel = pick; S.items[it.n] = it; Store.set(CKEY, it.code); }
        C.save(); M.close(); redraw();
        const hidden = pick.length && (!C.passItem(it) || !pick.some(C.passG));
        toast(pick.length ? `${it.nm}: ${pick.map(g => g + '㎡').join(', ')} ${isNew ? '넣었어요' : '로 바꿨어요'}${hidden ? ' — 지금 필터 때문에 판에는 안 보여요' : ''}` : `${it.nm}을(를) 뺐어요.`);
      }
    });
  }
  /** ＋ 단지 넣기: 검색 → 평형 고르기 (네이버 단지 목록이 있는 지역만) */
  function openAdd() {
    const body = M.sheet(`<div class="sr-bar"><button class="m-icon" data-x aria-label="닫기">${I.back}</button><input class="m-input" id="opQ" type="search" placeholder="한판에 넣을 단지 이름" autocomplete="off"></div><div id="opR" style="padding:0 4px"><p class="m-empty">단지 이름을 두 글자 이상 적어 보세요.</p></div>`, { full: true });
    const q = $('#opQ', body), res = $('#opR', body); let hits = [], timer = null;
    q.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        const t = q.value.trim(); if (t.length < 2) { res.innerHTML = '<p class="m-empty">단지 이름을 두 글자 이상 적어 보세요.</p>'; return; }
        res.innerHTML = '<p class="m-empty">찾는 중…</p>';
        try { await Finder.load(); } catch (e) { res.innerHTML = '<p class="m-empty">단지 목록을 불러오지 못했어요.</p>'; return; }
        hits = Finder.find(t, 30);
        res.innerHTML = hits.length ? hits.map((x, i) => `<button class="sr-item" data-h="${i}"><b>${esc(x.nvName || x.name)}</b>${S.items[x.nv] ? ' <span class="sr-tag">판에 있음</span>' : ''}<div class="m-sub">${esc([x.sido, x.sgg, x.dong].join(' '))}${x.hh ? ` · ${(+x.hh).toLocaleString()}세대` : ''}${x.nv ? '' : ' · 네이버 목록 없음'}</div></button>`).join('') : '<p class="m-empty">찾는 단지가 없어요.</p>';
      }, 180);
    });
    res.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-h]'); if (!b) return; const x = hits[+b.dataset.h]; if (!x) return;
      if (!x.nv) return toast('네이버 단지 목록이 없는 지역의 단지예요. PC의 🔗 네이버 단지 연결에서 그 지역 목록을 먼저 올려 주세요.');
      const had = S.items[x.nv], it = had || await C.fromFinder(x);
      if (!Object.keys(it.ps || {}).length) return toast('이 단지의 평형 정보를 찾지 못했어요.');
      M.close(); setTimeout(() => pickPyeong(it, !had), 50);
    });
    setTimeout(() => q.focus(), 60);
  }

  /* ── ② 수집 결과 올리기 (PC 와 같은 계산: 여러 파일 합치기 · 이미 올린 파일 건너뛰기 · 수집 실패 표시 · 변동 기록) ── */
  async function upload(files, force) {
    files = [...files];
    const rd = await C.readMany(files, force), pm = C.planMany(rd);
    const before = rd.info.filter(f => f.dup === 'before'), bad = rd.info.filter(f => f.err);
    if (!pm.pl.length && !rd.fail.length) {
      if (before.length && !bad.length) { if (confirm(`이미 올린 파일이에요:\n${before.map(f => '· ' + f.name).join('\n')}\n\n그래도 다시 올릴까요?`)) upload(files, true); return; }
      return toast(bad.length ? `읽지 못했어요: ${bad[0].name} — ${bad[0].err}` : rd.add.length ? `판에 없는 단지·평형 ${rd.add.length}장뿐이에요 (지역 호가 결과). 새로 넣기는 PC 한판정리에서 해 주세요.` : rd.miss.length ? '이 파일의 단지가 한판정리에 없어요. 한판정리에서 받은 수집용 엑셀로 수집한 결과인지 확인해 주세요.' : '파일에 단지가 없어요.');
    }
    const { pl, cnt, moves, had, later, lab } = pm, yms = [...new Set(pm.yms)];
    const WHY = { low: '저층·꼭대기만', none: '매물 없음' };
    const v = (q, why) => (q.s != null ? eok(q.s) : why ? WHY[why] : '-');
    const rows = pl.filter(p => p.kind !== 'same').slice(0, 300).map(p => `<div class="m-row" style="padding:7px 0;border-bottom:1px solid var(--line);font-size:13px;align-items:flex-start${p.jit ? ';opacity:.5' : ''}">
      <span class="m-grow"><b>${esc(p.it.nm)}</b> <span class="m-sub">${p.x.g}㎡ · ${esc(regLabel(p.it.code))}</span>${p.move ? `<br><span class="m-sub">${esc(lab(p.old.s))} → </span><b>${esc(lab(p.x.s))}</b>` : ''}</span>
      <span style="text-align:right" class="${p.kind === 'up' ? 'm-up' : p.kind === 'dn' ? 'm-down' : p.kind === 'nw' ? 'm-gold' : ''}">${v(p.old)} → ${v(p.x, p.why)}</span></div>`).join('');
    const okF = rd.info.filter(f => f.n != null && !f.dup);
    const fileTxt = files.length > 1 || before.length || bad.length ? `<div class="m-card" style="margin-top:8px;font-size:12.5px">${rd.info.map(f => `<div style="padding:3px 0">${esc(f.name)} — <span class="m-sub">${f.err ? '읽지 못함' : f.dup === 'before' ? '이미 올린 파일 · 건너뜀' : f.dup === 'twice' ? '같은 파일 두 번 · 한 번만' : `카드 ${f.n}장${f.fail ? ` · 못 모은 ${f.fail}` : ''}`}</span></div>`).join('')}${before.length ? '<button class="m-btn block" style="margin-top:6px" data-force>이미 올린 파일도 다시 올리기</button>' : ''}</div>` : '';
    const body = M.sheet(`<div class="cx-head"><div><div class="cx-name">② 수집 결과 올리기</div><div class="m-sub">${files.length > 1 ? `파일 ${files.length}개` : esc(files[0].name)}</div></div><button class="m-icon" data-x aria-label="닫기">${I.close}</button></div>
      ${fileTxt}
      <div class="m-card" style="margin-top:10px"><p style="margin:0">${yms.map(C.ymLabel).join(' · ') || '-'} 기록 · 카드 <b>${pl.length}장</b></p>
        <p class="m-sub" style="margin:6px 0 0">새 호가 <b class="m-gold">${cnt('nw')}</b> · 오름 <b class="m-up">${cnt('up')}</b> · 내림 <b class="m-down">${cnt('dn')}</b> · 같음 ${cnt('same')}${cnt('gone') ? ` · 빈칸 ${cnt('gone')}` : ''} · 억대 칸 바뀜 ${moves}${rd.miss.length + rd.add.length ? ` · 판에 없는 단지 ${rd.miss.length + rd.add.length}줄은 건너뜀(PC에서 넣을 수 있어요)` : ''}</p>
        ${rd.fail.length ? `<p class="m-sub" style="margin:6px 0 0;color:#f59e0b">⚠ 수집 버튼이 못 모은 카드 ${rd.fail.length}장은 지난 호가 그대로 · "수집 실패" 표시</p>` : ''}
        ${had ? `<p class="m-sub" style="margin:6px 0 0">이 달 기록이 이미 있는 카드 ${had}장은 새 것으로 바꿔요.</p>` : ''}${later ? `<p class="m-sub" style="margin:6px 0 0">더 최근 달 기록이 있는 카드 ${later}장은 화면 값이 그대로예요.</p>` : ''}
        <p class="m-sub" style="margin:6px 0 0">올리기 직전 상태는 복구 지점으로 자동 저장돼요. 흐린 줄 = 1% 미만 변동이거나 매물 1개뿐인 값</p></div>
      <div style="margin-top:8px">${rows || '<p class="m-empty">바뀌는 호가가 없어요. (수집일만 새로 적어요)</p>'}</div>
      <button class="m-btn pri block" style="margin-top:12px" data-apply>한판에 올리기</button>`);
    body.addEventListener('click', async (e) => {
      if (e.target.closest('[data-force]')) { M.close(); upload(files, true); return; }
      const b = e.target.closest('[data-apply]'); if (!b || b.disabled) return;
      b.disabled = true; b.textContent = '올리는 중…';
      if (typeof Safety !== 'undefined' && Safety.point) {
        const ok = await Safety.point('한판정리 호가 올리기 직전', `${okF.map(f => f.name).join(', ').slice(0, 120)} · ${pl.length}장`);
        if (!ok && !confirm('복구 지점을 저장하지 못했어요. 그래도 올릴까요?')) { b.disabled = false; b.textContent = '한판에 올리기'; return; }
      }
      C.applyMany(rd, pm);
      M.close(); redraw();
      toast(`호가를 올렸어요: 파일 ${okF.length}개 · ${pl.length}장 (억대 칸 바뀐 카드 ${moves}장)${rd.fail.length ? ` · 수집 실패 ${rd.fail.length}장` : ''}`);
    });
  }
  function openMore() {
    const o = S.opts;
    const body = M.sheet(`<div class="cx-head"><div class="cx-name">한판정리</div><button class="m-icon" data-x aria-label="닫기">${I.close}</button></div>
      <div class="mo-grp" style="margin-top:10px">
        <button class="mo-it" data-m="add"><span class="mo-ic">＋</span><span class="m-grow">단지 넣기</span><span class="m-sub">›</span></button>
        ${o.trk || !(typeof Access === 'undefined' || Access.canCollect()) ? '' : `<button class="mo-it" data-m="up"><span class="mo-ic">⬆</span><span class="m-grow">② 수집 결과 올리기 <span class="m-sub">.xlsx · .json</span></span><span class="m-sub">›</span></button>`}
        <button class="mo-it" data-m="regs"><span class="mo-ic">${I.pin}</span><span class="m-grow">지역 고르기</span><span class="m-sub">›</span></button>
        <button class="mo-it" data-m="pc"><span class="mo-ic">${I.pc}</span><span class="m-grow">PC 화면에서 열기 <span class="m-sub">${(typeof Access === 'undefined' || Access.canCollect()) ? '수집용 엑셀·' : ''}한판 엑셀/이미지·설정</span></span><span class="m-sub">›</span></button></div>
      ${(typeof Access === 'undefined' || Access.canCollect()) ? '<p class="m-note" style="margin-top:12px">① 수집용 엑셀 받기는 PC에서 해요. 수집 버튼으로 모은 결과 파일(.xlsx 또는 .json)을 휴대폰에 받아 두었다면 여기서 바로 올릴 수 있어요.</p>' : '<p class="m-note" style="margin-top:12px">호가는 시세트래킹에 직접 적고 <b>트래킹 단지</b>로 보면 한판으로 정리돼요.</p>'}`);
    body.addEventListener('click', (e) => {
      const b = e.target.closest('[data-m]'); if (!b) return;
      const k = b.dataset.m; M.close();
      setTimeout(() => { if (k === 'add') openAdd(); if (k === 'up') { const fi = $('#mOpFile'); if (fi) fi.click(); } if (k === 'regs') openRegs(); if (k === 'pc') M.toPc('onepan'); }, 80);
    });
  }

  M.register('onepan', {
    mount(el) {
      root = el;
      el.innerHTML = '<p class="m-empty" style="padding-top:60px">한판정리를 여는 중…</p>';
      ensure().then(draw).catch((e) => { el.innerHTML = `<p class="m-empty">한판정리를 열지 못했어요: ${esc(e.message || e)}</p>`; });
      el.addEventListener('click', (e) => {
        const t = e.target; let b;
        if ((b = t.closest('[data-pg]')) && !t.closest('.m-sheet')) return go(+b.dataset.pg);
        if (t.closest('[data-regs]')) return openRegs();
        if ((b = t.closest('[data-lay]'))) { Store.set(LKEY, b.dataset.lay); draw(); window.scrollTo(0, 0); const v = $('#mView'); if (v) v.scrollTop = 0; return; }
        if ((b = t.closest('[data-fgr]'))) { FV.grp = b.dataset.fgr; FV.rg = ''; return drawFlow(); }
        if (t.closest('[data-frgx]')) { FV.rg = ''; return drawFlow(); }
        if ((b = t.closest('[data-fsk]'))) { const k = b.dataset.fsk; FV.sd = FV.sk === k ? -FV.sd : 1; FV.sk = k; return drawFlow(); }
        if ((b = t.closest('[data-fgo]'))) { const k = b.dataset.fgo; if (FV.grp === 'rg') { FV.grp = 'gu'; FV.rg = k; drawFlow(); } else { if (S.opts.trk) { S.opts.trk = false; C.saveOpts(); dirty(); } Store.set(CKEY, k); Store.set(LKEY, 'reg'); draw(); } const v = $('#mView'); if (v) v.scrollTop = 0; return; }
        if ((b = t.closest('[data-sg]'))) {                // 시·도 칩: 여러 개 고르기 · 칩 줄은 그대로 두고 색만 바꿈
          const B = board(), k = b.dataset.sg; let sel = getSel(B);
          const hadSg = !!(TEMP && TEMP.sg);
          if (hadSg) TEMP = TEMP.filt ? { filt: true, sg: null } : null;    // 직접 고르면 검색 때 잠깐 푼 시·도 선택은 끝
          if (!k) sel = []; else sel = sel.includes(k) ? sel.filter(x => x !== k) : [...sel, k];
          if (sel.length >= B.sgs.length) sel = [];
          setSel(sel);
          if (hadSg) return draw();                          // 안내 줄이 바뀌므로 위쪽도 다시 (칩 줄 위치는 그대로 기억)
          root.querySelectorAll('[data-sg]').forEach(x => x.classList.toggle('on', x.dataset.sg ? sel.includes(x.dataset.sg) : !sel.length));
          drawBody(B); return;
        }
        if ((b = t.closest('[data-jb]'))) { const i = R ? R.secs.findIndex(s => s.id === b.dataset.jb) : -1; if (i >= 0) { more(0, i); watch(); } const sct = $('#opb-' + b.dataset.jb, el); if (sct) sct.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
        if ((b = t.closest('[data-ms]'))) { expand(b.dataset.ms); return; }
        if (t.closest('[data-osearch]')) return openFind();
        if (t.closest('[data-undo]')) { endTemp(); return redraw(); }
        if (t.closest('[data-filter]')) return openFilter();
        if (t.closest('[data-more]')) return openMore();
        if (t.closest('[data-add]')) return openAdd();
        if (t.closest('[data-up]')) { const fi = $('#mOpFile', el); if (fi) fi.click(); return; }
        if ((b = t.closest('[data-ps]'))) { const n = +b.dataset.ps, s = new Set(S.opts.f.ps || []); if (s.has(n)) s.delete(n); else s.add(n); S.opts.f.ps = [...s]; endTemp(); C.saveOpts(); return redraw(); }
        if (t.closest('[data-trk]')) { S.opts.trk = !S.opts.trk; endTemp(); C.saveOpts(); return redraw(); }
        if (t.closest('[data-cmp]')) { S.opts.cmp = !S.opts.cmp; C.saveOpts(); return redraw(); }
        if ((b = t.closest('.op-card'))) return chipFor(b, b.dataset.n, +b.dataset.g);
      });
      el.addEventListener('change', (e) => { if (e.target.id === 'mOpFile') { const fs = [...(e.target.files || [])]; e.target.value = ''; if (fs.length) upload(fs); } });
      // 옆으로 밀어 다음 지역
      // 2026.12 고침: 칩 줄(가로로 미는 줄)을 밀 때나 억대별 보기에서는 넘기지 않음 — 칩 줄이 왼쪽으로 튀어 돌아가던 원인
      let sx = 0, sy = 0, t0 = 0, sw = false;
      el.addEventListener('touchstart', (e) => { const p = e.touches[0]; sx = p.clientX; sy = p.clientY; t0 = Date.now(); sw = layout() === 'reg' && !e.target.closest('.m-chips'); }, { passive: true });
      el.addEventListener('touchend', (e) => {
        if (!sw) return;
        const p = e.changedTouches[0], dx = p.clientX - sx, dy = p.clientY - sy;
        if (Date.now() - t0 < 600 && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1);
      }, { passive: true });
    },
    leave() { root = null; R = null; stopIo(); if (TEMP) { endTemp(); dirty(); } },
  });
  /* 다른 기기에서 한판정리 기록이 바뀌면(자동 동기화) 다시 읽음 — autosync.js 가 OnePan.reload() 를 부름 */
  if (typeof window.OnePan === 'undefined') window.OnePan = { reload() { if (loaded) { C.load(); dirty(); if (root && root.isConnected && !M.stackOpen()) draw(); } } };
})();
