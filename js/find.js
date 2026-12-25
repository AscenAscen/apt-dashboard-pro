/* ─────────────────────────────────────────────────────────
   find.js — 조건으로 단지 찾기 (2026.12.24, PC·휴대폰 공용)
   · 시도 하나 · 수도권 · 전국의 모든 단지·평형을 조건으로 거름 (자료: data/cx 단지 요약, data/down 하락장 성적, data/kaptx 주차)
   · 매매·전세는 ⚙ 계산 기준(신규 전세 · 저층 빼기)을 따름. 적어 둔 호가가 아니라 실거래 기준
   · 조건은 화면을 닫으면 처음 값으로 돌아감 (저장하지 않음)
   쓰는 법: Find.open(담을 요소, { mobile, onOpen(id) })
   ───────────────────────────────────────────────────────── */
const Find = (() => {
  const CAP = ['11', '28', '41'], esc = (s) => U.esc(s);
  /* 조건: [이름, 화면 글자, 단위, 값, 풀이] — 값은 계산된 줄(o)에서 꺼냄 */
  const F = [
    ['gap', '투자금', '억', o => (o.gap == null ? null : o.gap / 10000), '매매 − 전세'],
    ['sale', '매매가', '억', o => o.sale / 10000],
    ['ratio', '전세가율', '%', o => o.ratio],
    ['drop', '전고점 대비', '%', o => o.drop, '최근 월평균이 2021~2022년 전고점보다 얼마나 낮은지. 10% 넘게 떨어진 단지는 오른쪽 칸에 −10'],
    ['g', '전용면적', '㎡', o => o.g],
    ['hh', '세대수', '세대', o => o.hh],
    ['year', '준공연도', '년', o => o.year],
    ['n12', '1년 매매', '건', o => o.n12],
    ['s6', '석 달 매매 변화', '%', o => o.s6, '최근 석 달 평균 ÷ 그 앞 석 달 평균'],
    ['d2', '2022년 하락장 때', '%', o => o.d2, '2022년 하락장에서 떨어진 정도. 20%보다 덜 떨어진 단지는 왼쪽 칸에 −20'],
    ['park', '세대당 주차', '대', o => o.park],
  ];
  const BASE = { gap: ['', 2], ratio: [60, ''], drop: ['', -10], hh: [300, ''], g: [55, 86] };
  const PRE = [
    ['적은 투자금', BASE],
    ['많이 떨어진 큰 단지', { drop: ['', -20], hh: [1000, ''], g: [55, 86], n12: [5, ''] }],
    ['지난 하락장에 잘 버틴 단지', { d2: [-18, ''], hh: [500, ''], g: [55, 86], n12: [5, ''] }],
    ['신축·준신축', { year: [new Date().getFullYear() - 10, ''], hh: [500, ''], g: [55, 86], ratio: [50, ''] }],
    ['조건 지우기', {}],
  ];
  let q = {}, scope = 'cap', sgg = '', permit = 'all', sort = ['gap', 1], pre = 0, rows = [], hit = [], regs = null, root = null, opt = {}, seq = 0, loaded = '', chk = new Set(), page = 100, odd = false, oddN = 0;
  const need = () => (scope === 'cap' ? CAP : scope === 'all' ? [...new Set([...regs.keys()].map(c => c.slice(0, 2)))] : [scope]);

  /** 고른 범위의 단지 요약을 읽어 줄로 만듦 */
  async function load() {
    const key = scope, my = ++seq; if (loaded === key) return true;
    const sds = need(), files = await Promise.all(sds.map(sd => Data.cx(sd).catch(() => null))); if (my !== seq) return false;
    const downs = await Promise.all(sds.map(sd => Data.down(sd + '000').catch(() => null))), out = []; if (my !== seq) return false;
    for (let i = 0; i < files.length; i++) {
      const j = files[i]; if (!j || !Array.isArray(j.rows)) continue;
      const c = {}; (j.cols || []).forEach((k, n) => { c[k] = n; }); const dm = downs[i];
      for (const r of j.rows) {
        const v = Real.cxVals(r, c); if (!v.sale) continue;
        const pk = r[c.peak ?? 8] || null, tr = c.trough != null ? r[c.trough] || null : null, now = v.recent || v.sale, id = `${r[0]}|${r[1]}#${r[2]}`, d = dm && dm.get(id);
        out.push({ id, code: r[0], key: r[1], g: r[2], year: r[3] || null, hh: r[4] || null, sale: v.sale, saleD: v.saleD, rent: v.rent || null, rk: v.rk, rentD: v.rentD, peak: pk, n12: r[c.n12 ?? 9] || 0,
          gap: v.rent ? v.sale - v.rent : null, ratio: v.rent ? v.rent / v.sale * 100 : null, drop: pk ? (now / pk - 1) * 100 : null, rise: tr ? (now / tr - 1) * 100 : null, s6: c.s6 != null ? r[c.s6] ?? null : null, d2: d ? d.d2 : null, r2: d ? d.r2 : null, park: null });
      }
    }
    rows = out; loaded = key; parked = false; return true;
  }
  let parked = false;
  /** 주차 조건을 쓸 때만 읽음 */
  async function parks() {
    if (parked) return; const fn = new Map();
    await Promise.all([...new Set(rows.map(r => r.code))].map(async c => { fn.set(c, await Data.kaptx(c).catch(() => null)); }));
    for (const r of rows) { const f = fn.get(r.code), p = f && f(r.key); r.park = p ? p.per : null; } parked = true;
  }
  const num = (v) => (v === '' || v == null || isNaN(parseFloat(v)) ? null : parseFloat(v));
  async function run() {
    const out = root.querySelector('#fdOut'), btn = root.querySelector('#fdGo'); if (!out) return;
    if (loaded !== scope) out.innerHTML = `<p class="hint">${scope === 'all' ? '전국 단지를 읽는 중이에요. 처음 한 번은 몇 초 걸려요…' : '단지를 읽는 중이에요…'}</p>`;
    if (btn) btn.disabled = true;
    try {
      if (!(await load())) return;
      const act = F.map(f => ({ f, lo: num((q[f[0]] || [])[0]), hi: num((q[f[0]] || [])[1]) })).filter(x => x.lo != null || x.hi != null);
      if (act.some(x => x.f[0] === 'park')) await parks();
      await Rules.load();
      oddN = 0; const money = act.some(x => x.f[0] === 'gap' || x.f[0] === 'ratio');
      hit = rows.filter(o => {
        if (permit !== 'all' && Rules.on()) { const p = !!Rules.until(o.code); if (permit === 'no' ? p : !p) return false; }
        for (const x of act) { const v = x.f[3](o); if (v == null) return false; if (x.lo != null && v < x.lo) return false; if (x.hi != null && v > x.hi) return false; }
        if (money && o.ratio > 100) { oddN++; if (!odd) return false; }      // 전세가 매매보다 비싸게 잡힌 곳: 분양전환·특이 거래일 때가 많아 따로
        return true;
      });
      page = 100; chk.clear(); draw();
    } catch (e) { console.error(e); out.innerHTML = `<p class="hint">단지를 읽지 못했어요. 잠시 뒤 다시 눌러 주세요. (${esc(e.message || e)})</p>`; } finally { if (btn) btn.disabled = false; }
  }
  const COL = [['name', '단지'], ['g', '전용'], ['year', '연식'], ['hh', '세대수'], ['sale', '매매'], ['rent', '전세'], ['gap', '투자금'], ['ratio', '전세가율'], ['drop', '전고점 대비'], ['d2', '2022년 하락장'], ['n12', '1년 매매']];
  const nameOf = (o) => Nm.text(o.id, Data.parseKey(o.key).name), pc = (v, d = 1) => (v == null ? '-' : `<span class="${U.cls(+v.toFixed(d))}">${U.pct(v, d)}</span>`);
  function sorted(list) {
    const [k, dir] = sort, val = k === 'name' ? (o) => nameOf(o) : (o) => o[k];
    return [...list].sort((a, b) => { const x = val(a), y = val(b); if (x == null || y == null) return (x == null) - (y == null); return (typeof x === 'string' ? x.localeCompare(y, 'ko') : x - y) * dir || a.sale - b.sale; });
  }
  const shown = () => sorted(sgg ? hit.filter(o => o.code === sgg) : hit);
  function draw() {
    const out = root.querySelector('#fdOut'); if (!out) return;
    const by = new Map(); hit.forEach(o => by.set(o.code, (by.get(o.code) || 0) + 1)); if (sgg && !by.has(sgg)) sgg = '';
    const top = [...by].sort((a, b) => b[1] - a[1]), list = shown(), cut = list.slice(0, page), rn = (c) => (regs.get(c) || [])[2] || c;
    const chips = top.length > 1 ? `<div class="chips fdrg"><button type="button" class="mini${sgg ? '' : ' on'}" data-fdr="">모든 지역 ${hit.length.toLocaleString()}</button>${top.slice(0, opt.mobile ? 12 : 24).map(([c, n]) => `<button type="button" class="mini${sgg === c ? ' on' : ''}" data-fdr="${c}">${scope === 'all' ? esc(((regs.get(c) || [])[1] || '').slice(0, 2)) + ' ' : ''}${esc(rn(c))} ${n}</button>`).join('')}${top.length > (opt.mobile ? 12 : 24) ? `<span class="hint" style="margin:0">외 ${top.length - (opt.mobile ? 12 : 24)}곳</span>` : ''}</div>` : '';
    const note = `<p class="hint">${rows.length.toLocaleString()}개 평형 가운데 <b>${hit.length.toLocaleString()}개</b>가 맞아요. 매매·전세는 최근 2년 실거래(${Basis.text()}) 기준이라 지금 호가와 다를 수 있어요.${loaded && !rows.some(o => o.d2 != null) && q.d2 ? ' 하락장 성적 자료가 아직 없어 그 조건에는 맞는 단지가 없어요.' : ''}${oddN ? ` 전세가 매매보다 비싸게 잡힌 ${oddN.toLocaleString()}개는 임대 뒤 분양하거나 특이한 거래일 때가 많아 ${odd ? '함께 보여 드리고 있어요' : '뺐어요'}. <button type="button" class="rllink" data-fdodd>${odd ? '빼고 보기' : '함께 보기'}</button>` : ''}</p>`;
    if (!hit.length) { out.innerHTML = note + '<p class="empty">조건에 맞는 단지가 없어요. 칸 하나를 비우거나 값을 넓혀 보세요.</p>'; return; }
    const tx = (o) => { const t = o.gap != null ? Rules.tax(o.sale, o.g, o.code) : null; return t ? `<small title="${esc(Rules.taxText(t))}">취득세 더하면 ${U.price(o.gap + t.won)}</small>` : ''; };
    const rent = (o) => (o.rent == null ? '-' : `${U.price(o.rent)}${Basis.newOnly() && o.rk !== 'n' ? '<span class="bsm" title="1년 안에 확인된 신규 계약이 없어 갱신일 수도 있는 값이에요">?</span>' : ''}`);
    const where = (o) => `${scope === 'all' || scope === 'cap' ? esc(((regs.get(o.code) || [])[1] || '').replace(/특별시|광역시|특별자치시/, '').slice(0, 3)) + ' ' : ''}${esc(rn(o.code))} ${esc(Data.parseKey(o.key).dong)}`;
    if (opt.mobile) {
      out.innerHTML = note + chips + `<div class="fdcards">${cut.map(o => `<button type="button" class="fdcard" data-fdo="${esc(o.id)}"><b>${esc(nameOf(o))}${Rules.badge(o.code)}</b><small>${where(o)} · ${o.g}㎡ · ${o.year || '?'}년 · ${o.hh ? o.hh.toLocaleString() + '세대' : '세대수 모름'}</small>
        <span class="r"><i>투자금 <b>${U.price(o.gap)}</b></i><i>매매 ${U.price(o.sale)}</i><i>전세가율 ${o.ratio == null ? '-' : o.ratio.toFixed(0) + '%'}</i><i>전고점 ${pc(o.drop, 0)}</i></span></button>`).join('')}</div>`;
    } else {
      const th = COL.map(([k, t]) => `<th class="sortable${k === 'name' ? ' l' : ''}" data-fds="${k}">${t}${sort[0] === k ? (sort[1] > 0 ? ' ▲' : ' ▼') : ''}</th>`).join('');
      out.innerHTML = note + chips + `<div class="bar fdbar"><button type="button" id="fdAdd" class="mini">★ 체크한 단지 시세트래킹에 담기</button><button type="button" id="fdXl" class="mini">엑셀 (${list.length.toLocaleString()}줄)</button></div>
        <div class="tablewrap"><table id="fdTable"><thead><tr><th class="c"><input type="checkbox" id="fdAll" title="보이는 줄 모두"></th>${th}</tr></thead><tbody>${cut.map(o => `<tr data-fdo="${esc(o.id)}"><td class="c"><input type="checkbox" data-fdc="${esc(o.id)}"${chk.has(o.id) ? ' checked' : ''}></td><td class="l"><b>${esc(nameOf(o))}</b>${Rules.badge(o.code)}${Tracking.has(o.id) ? ' <span title="시세트래킹에 있어요">★</span>' : ''}<small>${where(o)}</small></td><td>${o.g}㎡<small>${CONFIG.toPyeong(o.g)}평</small></td><td>${o.year || '-'}</td><td>${o.hh ? o.hh.toLocaleString() : '-'}</td><td class="sale">${U.price(o.sale)}<small>${U.date(o.saleD)}</small></td><td class="rent">${rent(o)}</td><td><b>${U.price(o.gap)}</b>${tx(o)}</td><td>${o.ratio == null ? '-' : o.ratio.toFixed(0) + '%'}</td><td>${pc(o.drop)}</td><td>${pc(o.d2)}${o.d2 != null ? `<small>${o.r2 ? '되찾음' : '아직'}</small>` : ''}</td><td>${o.n12}건</td></tr>`).join('')}</tbody></table></div>`;
    }
    if (list.length > page) out.insertAdjacentHTML('beforeend', `<p style="text-align:center;margin:10px 0 0"><button type="button" id="fdMore">${Math.min(100, list.length - page)}개 더 보기 (${page.toLocaleString()} / ${list.length.toLocaleString()})</button></p>`);
    const my = seq; Nm.want(cut.map(o => o.id), () => { if (my === seq && root && root.querySelector('#fdOut')) { const y = scrollY; draw(); scrollTo(0, y); } });
  }
  function form() {
    const sd = [...new Map([...regs.values()].map(r => [r[0].slice(0, 2), r[1]])).entries()];
    root.innerHTML = `<section class="${opt.mobile ? 'm-card' : 'panel'} fdp">
      ${opt.mobile ? '' : '<div class="bar"><strong>🧭 조건으로 단지 찾기</strong><span class="hint" style="margin:0 0 0 8px">— 칸에 숫자를 적으면 그 범위에 드는 단지만 보여 줘요. 비운 칸은 보지 않아요</span></div>'}
      <div class="fdtop"><label>어디서 <select id="fdScope"><option value="cap">수도권</option><option value="all">전국</option>${sd.map(([c, n]) => `<option value="${c}">${esc(n)}</option>`).join('')}</select></label>
        ${Rules.on() ? `<label>허가구역 <select id="fdPermit"><option value="all">모두 보기</option><option value="no">빼고 보기</option><option value="only">허가구역만</option></select></label>` : ''}
        <span class="fdpre">${PRE.map((p, i) => `<button type="button" class="mini${pre === i ? ' on' : ''}" data-fdp="${i}">${p[0]}</button>`).join('')}</span></div>
      <div class="fdgrid">${F.map(([k, t, u, , tip]) => `<div class="fdf" title="${esc(tip || '')}"><span>${t} <small>${u}</small></span><input type="text" inputmode="decimal" data-fq="${k}" data-i="0" value="${(q[k] || [])[0] ?? ''}" placeholder="부터" aria-label="${t} 부터"><i>~</i><input type="text" inputmode="decimal" data-fq="${k}" data-i="1" value="${(q[k] || [])[1] ?? ''}" placeholder="까지" aria-label="${t} 까지"></div>`).join('')}</div>
      <div class="fdgo"><button type="button" class="primary" id="fdGo">찾기</button>${Basis.chip()}${Rules.chip()}</div></section>
      <section class="${opt.mobile ? 'm-card' : 'panel'}" id="fdOut"><p class="hint">단지를 읽는 중이에요…</p></section>`;
    root.querySelector('#fdScope').value = scope; const pm = root.querySelector('#fdPermit'); if (pm) pm.value = permit;
  }
  function wire() {
    root.addEventListener('click', (e) => {
      const p = e.target.closest('[data-fdp]'); if (p) { pre = +p.dataset.fdp; q = JSON.parse(JSON.stringify(PRE[pre][1])); sgg = ''; sort = pre === 1 ? ['drop', 1] : pre === 2 ? ['d2', -1] : ['gap', 1]; form(); return run(); }
      if (e.target.closest('#fdGo')) return run();
      const r = e.target.closest('[data-fdr]'); if (r) { sgg = r.dataset.fdr; page = 100; return draw(); }
      if (e.target.closest('#fdMore')) { page += 100; return draw(); }
      if (e.target.closest('[data-fdodd]')) { odd = !odd; return run(); }
      const s = e.target.closest('[data-fds]'); if (s) { const k = s.dataset.fds; sort = [k, sort[0] === k ? -sort[1] : ['name', 'gap', 'drop', 'sale'].includes(k) ? 1 : -1]; return draw(); }
      if (e.target.closest('#fdXl')) return excel(); if (e.target.closest('#fdAdd')) return addTrack();
      if (e.target.closest('input')) return;
      const o = e.target.closest('[data-fdo]'); if (o) { if (opt.onOpen) opt.onOpen(o.dataset.fdo); else if (typeof CxView !== 'undefined') CxView.open(o.dataset.fdo); }
    });
    root.addEventListener('change', (e) => {
      const t = e.target;
      if (t.id === 'fdScope') { scope = t.value; sgg = ''; return run(); } if (t.id === 'fdPermit') { permit = t.value; return run(); }
      if (t.dataset.fdc != null) { t.checked ? chk.add(t.dataset.fdc) : chk.delete(t.dataset.fdc); return; }
      if (t.id === 'fdAll') { root.querySelectorAll('[data-fdc]').forEach(c => { c.checked = t.checked; t.checked ? chk.add(c.dataset.fdc) : chk.delete(c.dataset.fdc); }); return; }
      if (t.dataset.fq) { const v = t.value.replace(/,/g, '').trim(); if (v !== '' && isNaN(parseFloat(v))) { U.toast('숫자로 적어 주세요. (예: 2 또는 −10)'); t.value = ''; }
        const a = q[t.dataset.fq] = (q[t.dataset.fq] || ['', '']).slice(); a[+t.dataset.i] = t.value.replace(/−/g, '-').replace(/,/g, '').trim(); pre = -1; root.querySelectorAll('[data-fdp]').forEach(b => b.classList.remove('on')); if (loaded === scope) run(); }
    });
    root.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.dataset && e.target.dataset.fq) { e.preventDefault(); e.target.blur(); run(); } });
  }
  const recOf = (o) => { const p = Data.parseKey(o.key), r = regs.get(o.code) || []; return { id: o.id, code: o.code, key: o.key, ...p, g: o.g, sido: r[1] || '', sgg: r[2] || '', buildYear: o.year || '', st: { last: { price: o.sale, d: o.saleD } } }; };
  function addTrack() {
    const l = hit.filter(o => chk.has(o.id)); if (!l.length) return U.toast('담을 단지를 먼저 체크해 주세요.');
    Tracking.add(l.map(recOf)); chk.clear(); draw();
  }
  function excel() {
    const l = shown(); if (!l.length) return;
    U.download(`조건으로찾기_${U.stamp()}`, [{ name: '단지', rows: [['시/도', '시/군/구', '동', '단지', '전용㎡', '평', '준공연도', '세대수', '매매(만원)', '매매 계약일', '전세(만원)', '투자금(만원)', '전세가율%', '전고점 대비%', '2022 하락장%', '1년 매매 건수', '허가구역'], ...l.map(o => { const r = regs.get(o.code) || [], p = Data.parseKey(o.key), f = (v, d = 1) => (v == null ? '' : +v.toFixed(d)); return [r[1], r[2], p.dong, nameOf(o), o.g, CONFIG.toPyeong(o.g), o.year || '', o.hh || '', o.sale, U.date(o.saleD), o.rent || '', o.gap ?? '', f(o.ratio), f(o.drop), f(o.d2), o.n12, Rules.until(o.code) ? '허가구역' : '']; })] }], 'xlsx');
  }
  function css() {
    if (document.getElementById('fdCss')) return; const e = document.createElement('style'); e.id = 'fdCss';
    e.textContent = `.fdtop{display:flex;flex-wrap:wrap;gap:10px 14px;align-items:center;margin:6px 0 12px}.fdpre{display:flex;flex-wrap:wrap;gap:6px}.fdpre .on,.fdrg .on,.msgrp .on{border-color:var(--accent,var(--acc,#4f9cff));color:var(--accent,var(--acc,#4f9cff));font-weight:700}
.fdgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(285px,1fr));gap:8px 20px}.fdf{display:grid;grid-template-columns:1fr 68px 10px 68px;align-items:center;gap:6px;font-size:13px}.fdf small{color:var(--sub,#9aa6b4)}.fdf i{font-style:normal;text-align:center;color:var(--sub,#9aa6b4)}.fdf input{width:100%;min-width:0;text-align:right;padding:6px 8px;box-sizing:border-box}
.fdgo{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:12px}.fdrg{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}.fdbar{gap:8px;margin:6px 0}#fdTable td small{display:block;margin-left:0;color:var(--sub,#9aa6b4);font-size:11px;font-weight:400}#fdTable tbody tr{cursor:pointer}
.fdcards{display:grid;gap:8px}.fdcard{display:block;width:100%;text-align:left;padding:12px 14px;border-radius:14px;border:1px solid var(--line,#2c3644);background:var(--card,var(--panel,#151b24));color:inherit;font:inherit}.fdcard small{display:block;color:var(--sub,#9aa6b4);font-size:12.5px;margin:2px 0 6px}.fdcard .r{display:flex;flex-wrap:wrap;gap:4px 12px;font-size:13px}.fdcard .r i{font-style:normal}`;
    document.head.appendChild(e);
  }
  async function open(el, o = {}) {
    css(); opt = o; if (root === el && el.querySelector('#fdOut')) return;
    root = el; regs = await Kit.regions(); q = JSON.parse(JSON.stringify(BASE)); pre = 0; form(); wire(); run();
  }
  return { open, run, _set: (o) => { q = o; }, _hit: () => hit };
})();
