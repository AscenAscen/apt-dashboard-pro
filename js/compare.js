/* ─────────────────────────────────────────────────────────
   compare.js — [단지 비교] 탭
   단지 4개까지: 시세 그래프 겹쳐 보기 + 호가 흐름 + 수익률 + 지도·직선거리 + 입지 비교 + 월별 실거래 비교표
   화면에 보일 항목은 "표시 항목 고르기"에서 켜고 끕니다. (아래 OPTIONS 에 줄을 추가/삭제하면 목록이 바뀝니다)
   ───────────────────────────────────────────────────────── */
const Compare = (() => {
  const $ = (id) => document.getElementById(id);
  const NAMES = ['A', 'B', 'C', 'D'], COLORS = ['--accent', '--rent', '--c3', '--c4'];
  const CLS = ['sale', 'rent', 'c3', 'c4'];        // 단지별 글자색
  const OKEY = 'apt.cmpOpts.v1';
  // 표시 항목 목록: [저장 이름, 화면 이름, 처음 값]
  const OPTIONS = [
    ['@', '위쪽 — 위치'], ['map', '위치와 역 직선거리 (지도)', true],      /* 입지 비교 표(교통·학군·환경·호재)는 2026.12 [비교표]·[한 단지 입지]로 옮김 */
    ['@', '그래프'], ['vol', '거래 건수 막대', true], ['peak', '전고·전저 표시', true],
    ['@', '거래 걸러내기'], ['noDirect', '직거래 숨김', true], ['noLow', '1~3층 제외', false],
    ['@', '그래프 아래 표'], ['quote', '호가 흐름과 투자금', true], ['ret', '수익률 표', true], ['basic', '기본 비교표', true], ['monthly', '월별 실거래 비교표', true],
  ];
  let regions = [], chart = null, kmap = null, shapes = [], placeSeq = 0, last = null;
  const slots = [];
  let opt = {};

  const dateText = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const toNum = (text) => +text.replace(/-/g, '');
  const eokText = (v) => +(v / 10000).toFixed(2) + '억';
  const CPKEY = 'apt.cmpPrice.v1';                                  // 직접 적은 현재 가격 { 단지번호#평형: { p: 만원 } }
  const curPrice = (id) => Store.get(CPKEY, {})[id]?.p ?? null;

  async function init() {
    // 표시 항목 체크 상자
    const saved = Store.get(OKEY, {});
    OPTIONS.forEach(([k, , def]) => { if (k !== '@') opt[k] = saved[k] ?? def; });
    $('cmpOpts').innerHTML = OPTIONS.map(([k, name]) => (k === '@' ? `<div class="ogroup">${name}</div>` : `<label><input type="checkbox" data-k="${k}" ${opt[k] ? 'checked' : ''}> ${name}</label>`)).join('');
    $('cmpOpts').onchange = (e) => { const k = e.target.dataset.k; if (!k) return; opt[k] = e.target.checked; Store.set(OKEY, opt); if (last) run(); };

    regions = await Data.regions();
    const sidos = [...new Set(regions.map(r => r[1]))];
    const savedReg = Store.get('apt.lastRegion', null);
    document.querySelectorAll('#tab-compare .slot').forEach((el, i) => {
      const s = { el, i, idx: { c: {} }, q: (c) => el.querySelector(c) };
      slots.push(s);
      s.q('.cSido').innerHTML = sidos.map(x => `<option>${U.esc(x)}</option>`).join('');
      if (savedReg && sidos.includes(savedReg.sido)) s.q('.cSido').value = savedReg.sido;
      s.q('.cSido').onchange = () => fillSgg(s);
      s.q('.cSgg').onchange = () => fillApt(s, true);
      s.q('.cFind').oninput = () => fillApt(s, false);
      s.q('.cApt').onchange = () => fillArea(s);
      fillSgg(s, savedReg?.code);
    });
    setPreset(5);
    $('cmpPresets').onclick = (e) => { const y = +e.target.dataset.y; if (y) { setPreset(y); if (last) run(); } };
    $('cmpFrom').onchange = $('cmpTo').onchange = () => { markPreset(0); if (last) run(); };
    $('cmpKind').onchange = $('cmpMode').onchange = () => { if (last) run(); };
    $('btnCompare').onclick = run;
    fillStations();
    $('cmpStations').onchange = () => { Store.set(SKEY, [...$('cmpStations').querySelectorAll('input:checked')].map(x => x.value)); if (last) { place(last); fillLoc(); } };
    Stations.onChange(async () => { await fillStations(); if (last) { place(last); fillLoc(); } });
    Saves.register('compare', { name: '단지 비교', get: getState, set: setState, note: noteOf, hint: '고른 단지·기간·역을 저장합니다. 불러오면 그 단지로 다시 비교합니다.' });
    // 전국 검색: 이름을 치면 고른 단지를 빈 칸(또는 고른 칸)에 넣어 줌
    Finder.attach($('cmpNat'), async (x) => {
      const want = $('cmpNatSlot').value;
      let i = want === 'auto' ? slots.findIndex(s => !s.q('.cApt').value) : +want;
      if (i < 0) i = 0;
      if (i >= 2) $('cmpMore').open = true;
      const s = slots[i];
      s.q('.cSido').value = x.sido;
      await fillSgg(s, x.code);
      s.q('.cFind').value = '';
      s.q('.cApt').value = x.key;
      await fillArea(s);
      U.toast(`단지 ${NAMES[i]} 칸에 ${x.name} 을(를) 넣었습니다. [비교하기]를 누르세요.`);
    });
  }

  function markPreset(y) { $('cmpPresets').querySelectorAll('button').forEach(b => b.classList.toggle('on', +b.dataset.y === y)); }
  function setPreset(y) {
    const now = new Date();
    $('cmpTo').value = dateText(now);
    $('cmpFrom').value = dateText(new Date(now.getFullYear() - y, now.getMonth(), now.getDate()));
    $('cmpFrom').min = $('cmpTo').min = dateText(new Date(now.getFullYear() - 20, now.getMonth(), now.getDate()));
    $('cmpFrom').max = $('cmpTo').max = dateText(now);
    markPreset(y);
  }

  function fillSgg(s, code) {
    const list = regions.filter(r => r[1] === s.q('.cSido').value);
    s.q('.cSgg').innerHTML = list.map(r => `<option value="${r[0]}">${U.esc(r[2])}</option>`).join('');
    if (code && list.some(r => r[0] === code)) s.q('.cSgg').value = code;
    return fillApt(s, true);
  }

  async function fillApt(s, reload) {
    const code = s.q('.cSgg').value;
    if (reload) { s.idx = await Data.index(code); if (code !== s.q('.cSgg').value) return; }
    const find = s.q('.cFind').value.trim().toLowerCase();
    const keys = Object.keys(s.idx.c).map(k => ({ k, ...Data.parseKey(k) }))
      .filter(x => Alias.hit(code, x.k, x.name, x.dong, find))
      .sort((a, b) => a.name.localeCompare(b.name, 'ko'));
    s.q('.cApt').innerHTML = `<option value="">${keys.length ? `선택하세요 (${keys.length}개)` : (Object.keys(s.idx.c).length ? '검색 결과 없음' : '수집된 자료 없음')}</option>` +
      keys.slice(0, 800).map(x => `<option value="${U.esc(x.k)}">${U.esc(x.name)} (${U.esc(x.dong)})</option>`).join('');
    if (find && keys.length === 1) s.q('.cApt').value = keys[0].k;
    fillArea(s);
  }

  /** 고른 단지의 평형 목록 (거래가 많은 평형이 기본) */
  async function fillArea(s) {
    const code = s.q('.cSgg').value, key = s.q('.cApt').value, sel = s.q('.cArea');
    if (!key) { sel.innerHTML = ''; return; }
    sel.innerHTML = '<option>불러오는 중…</option>';
    const y = new Date().getFullYear();
    let tr = await Data.complexTrades(code, key, null, y - 5, y);
    if (!tr.sale.length && !tr.rent.length) tr = await Data.complexTrades(code, key, null, y - 20, y);
    if (key !== s.q('.cApt').value) return;
    const cnt = new Map();
    [...tr.sale, ...tr.rent].forEach(t => cnt.set(t.g, (cnt.get(t.g) || 0) + 1));
    const best = [...cnt.entries()].sort((a, b) => b[1] - a[1])[0];
    sel.innerHTML = [...cnt.keys()].sort((a, b) => a - b).map(g => `<option value="${g}">${g}㎡ (${CONFIG.toPyeong(g)}평) · ${cnt.get(g)}건</option>`).join('');
    if (best) sel.value = best[0];
  }

  /** 월평균 [{x, y, n, ym}] */
  function monthly(arr) {
    const m = new Map();
    for (const t of arr) { const ym = Math.floor(t.d / 100); const v = m.get(ym) || [0, 0]; v[0] += t.price; v[1]++; m.set(ym, v); }
    return [...m.entries()].sort((a, b) => a[0] - b[0]).map(([ym, v]) => ({ x: new Date(Math.floor(ym / 100), ym % 100 - 1, 15).getTime(), y: v[0] / v[1] / 10000, n: v[1], ym }));
  }

  async function run() {
    let a = toNum($('cmpFrom').value || ''), b = toNum($('cmpTo').value || '');
    if (!a || !b) return U.toast('시작일과 종료일을 고르세요.');
    if (a > b) [a, b] = [b, a];
    const picked = slots.filter(s => s.q('.cApt').value && s.q('.cArea').value && !isNaN(+s.q('.cArea').value));
    if (!picked.length) return U.toast('비교할 단지를 고르세요. (단지와 평형까지)');
    const btn = $('btnCompare');
    btn.disabled = true; btn.textContent = '불러오는 중…';
    try {
      const kind = $('cmpKind').value, nowY = new Date().getFullYear(), peakY = Math.floor(CONFIG.PEAK_FROM / 10000);
      const keep = (t) => !(opt.noLow && t.floor >= 1 && t.floor <= 3);
      const res = [];
      for (const s of picked) {
        const code = s.q('.cSgg').value, key = s.q('.cApt').value, g = +s.q('.cArea').value;
        const reg = regions.find(r => r[0] === code);
        const tr = await Data.complexTrades(code, key, g, Math.min(Math.floor(a / 10000), peakY), nowY);
        const sale = tr.sale.filter(t => keep(t) && !(opt.noDirect && t.direct)), rent = tr.rent.filter(keep);
        const inP = (t) => t.d >= a && t.d <= b;
        res.push({ s, i: s.i, id: `${code}|${key}#${g}`, code, key, g, sido: reg[1], sgg: reg[2], ...Data.parseKey(key), buildYear: s.idx.c[key] || null,
          sale, rent, saleP: sale.filter(inP), rentP: rent.filter(inP),
          main: (kind === 'sale' ? sale : rent).filter(inP), st: Data.stats(sale.filter(t => !t.direct), rent, false) });
      }
      await Promise.all([Nm.ready(res.map(r => r.id)), Rules.load()]);
      res.forEach(r => { r.mon = monthly(r.main); r.monAll = monthly(kind === 'sale' ? r.sale : r.rent); });
      last = res;
      $('cmpEmpty').hidden = true; $('cmpBody').hidden = false;
      document.querySelectorAll('#cmpBody [data-opt]').forEach(el => {
        const k = el.dataset.opt;
        el.hidden = k === 'loc' ? !(opt.traffic || opt.school || opt.env || opt.hoje) : !opt[k];
      });
      draw(res, kind); drawGap(res);
      CmpShare.put('compare', res);
      if (opt.quote) quoteTable(res);
      if (opt.ret) returnTable(res, kind, a);
      if (opt.basic) basicTable(res, kind, a, b);
      if (opt.monthly) monthlyTable(res);
      fillLoc();
      if (opt.map) place(res);
    } catch (e) {
      console.error(e); U.toast('비교 중 오류가 났습니다: ' + (e.message || e));
    } finally {
      btn.disabled = false; btn.textContent = '비교하기';
    }
  }

  /** 입지 비교 표 (위치·교통·학군·환경·호재). 지도 밑에서 체크한 역(강남역 빼고)은 교통 칸에 직접 입력 줄로 더해짐 */
  function fillLoc() {
    if (!last || !$('cmpLoc')) return;                                   // 2026.12: 입지 비교 표는 없앰 ([비교표] 탭의 입지 양식이 맡음)
    const extra = pickedStations().filter(h => !/^강남/.test(h.name));
    Loc.fill($('cmpLoc'), last.map(r => ({ r, title: `${NAMES[r.i]} · ${r.name}`, cls: CLS[r.i] })), ['place', 'traffic', 'school', 'env', 'hoje'].filter(k => opt[k === 'place' ? 'traffic' : k]), { stations: extra });      // 📍 위치는 교통 체크를 따라감
  }

  /* ── 그래프 ── */
  function draw(res, kind) {
    const css = getComputedStyle(document.documentElement), col = (n) => css.getPropertyValue(n).trim();
    const mode = $('cmpMode').value;
    const toX = (d) => new Date(Math.floor(d / 10000), Math.floor(d / 100) % 100 - 1, d % 100).getTime();
    const sets = [], marks = [];
    let maxN = 1;
    res.forEach(r => {
      const c = col(COLORS[r.i]), label = `${NAMES[r.i]} ${Nm.n(r)} ${r.g}㎡`;
      if (mode !== 'point') sets.push({ label: label + ' (월평균)', data: r.mon, borderColor: c, backgroundColor: c, showLine: true, borderWidth: 2.5, pointRadius: 2, tension: 0.15, yAxisID: 'y', order: 1, endLabel: NAMES[r.i] });
      if (mode !== 'month') sets.push({ label: label + ' (실거래)', data: r.main.map(t => ({ x: toX(t.d), y: t.price / 10000, t })), backgroundColor: c + (mode === 'both' ? '66' : ''), borderColor: 'transparent', pointRadius: 2.5, pointStyle: r.i ? 'rect' : 'circle', yAxisID: 'y', order: 2 });
      if (opt.vol && r.mon.length) {
        maxN = Math.max(maxN, ...r.mon.map(p => p.n));
        sets.push({ type: 'bar', label: `${NAMES[r.i]} 거래 건수`, data: r.mon.map(p => ({ x: p.x, y: p.n, ym: p.ym })), backgroundColor: c + '55', barThickness: 3, yAxisID: 'y2', order: 3 });
      }
      if (opt.peak && r.main.length && kind === 'sale') {      // 전고점·전저점 (월평균 기준, 그래프 기간 안에 있을 때만)
        const d0 = r.main[0].d, d1 = r.main[r.main.length - 1].d, inR = (t) => t && t.d >= Math.floor(d0 / 100) * 100 && t.d <= d1;
        if (inR(r.st.peak)) marks.push({ x: toX(r.st.peak.d + 14), y: r.st.peak.price / 10000, text: `${NAMES[r.i]} 전고 ${eokText(r.st.peak.price)}`, c, up: true });
        if (inR(r.st.trough)) marks.push({ x: toX(r.st.trough.d + 14), y: r.st.trough.price / 10000, text: `${NAMES[r.i]} 전저 ${eokText(r.st.trough.price)}`, c, up: false });
      }
    });
    const xs = sets.flatMap(d => d.data.map(p => p.x));
    const shortSpan = xs.length && Math.max(...xs) - Math.min(...xs) < 400 * 864e5;
    if (chart) chart.destroy();
    chart = new Chart($('cmpChart'), {
      type: 'scatter', data: { datasets: sets },
      options: {
        maintainAspectRatio: false, animation: false,
        scales: {
          x: { type: 'linear', ticks: { color: col('--sub'), maxTicksLimit: 12, callback: (v) => { const d = new Date(v); const ym = `${String(d.getFullYear()).slice(2)}.${String(d.getMonth() + 1).padStart(2, '0')}`; return shortSpan ? `${ym}.${String(d.getDate()).padStart(2, '0')}` : ym; } }, grid: { color: col('--line') } },
          y: { ticks: { color: col('--sub'), callback: (v) => v + '억' }, grid: { color: col('--line') } },
          y2: { display: false, beginAtZero: true, max: maxN * 5 },      // 막대가 아래쪽 1/5 만 차지하게
        },
        plugins: {
          legend: { labels: { color: col('--text'), usePointStyle: true, filter: (it, d) => d.datasets[it.datasetIndex].type !== 'bar' } },
          ckEnd: { unit: '억', dec: 2 },
          tooltip: { callbacks: { label: (c) => (c.dataset.type === 'bar' ? `${c.dataset.label} ${c.raw.y}건 · ${String(c.raw.ym).slice(2, 4)}.${String(c.raw.ym).slice(4)}` : c.raw.t ? `${c.dataset.label} ${U.price(c.raw.t.price)} · ${U.date(c.raw.t.d)} · ${c.raw.t.floor}층` : `${c.dataset.label} ${U.price(Math.round(c.raw.y * 10000))} · ${String(c.raw.ym).slice(2, 4)}.${String(c.raw.ym).slice(4)} · ${c.raw.n}건`) } },
        },
      },
      plugins: [{   // 전고·전저 표시
        id: 'peakMarks',
        afterDatasetsDraw(ch) {
          const ctx = ch.ctx, X = ch.scales.x, Y = ch.scales.y;
          ctx.save(); ctx.font = '700 11px system-ui, sans-serif'; ctx.textAlign = 'center';
          for (const m of marks) {
            const px = X.getPixelForValue(m.x), py = Y.getPixelForValue(m.y);
            ctx.fillStyle = m.c; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
            ctx.beginPath(); ctx.arc(px, py, 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            const w = ctx.measureText(m.text).width + 10, tx = Math.min(Math.max(px, ch.chartArea.left + w / 2), ch.chartArea.right - w / 2), ty = m.up ? py - 14 : py + 20;
            ctx.fillStyle = '#000c'; ctx.fillRect(tx - w / 2, ty - 11, w, 16);
            ctx.fillStyle = '#fff'; ctx.fillText(m.text, tx, ty + 1);
          }
          ctx.restore();
        },
      }],
    });
    const kname = kind === 'sale' ? '매매' : '전세';
    $('cmpCards').innerHTML = res.map(r => {
      const lastP = r.mon[r.mon.length - 1], first = r.mon[0];
      const chg = lastP && first && r.mon.length > 1 ? (lastP.y / first.y - 1) * 100 : null;
      return `<div class="card"><div class="k">${NAMES[r.i]} · ${U.esc(Nm.n(r))}${Rules.badge(r.code)} ${r.g}㎡ · ${kname}</div><div class="v ${CLS[r.i]}">${lastP ? U.price(Math.round(lastP.y * 10000)) : '-'}</div><div class="s">기간 중 <span class="${U.cls(chg)}">${U.pct(chg)}</span> · ${r.main.length}건</div></div>`;
    }).join('') + (res.length === 2 && res[0].mon.length && res[1].mon.length
      ? (() => { const x = res[0].mon[res[0].mon.length - 1].y, y = res[1].mon[res[1].mon.length - 1].y; return `<div class="card"><div class="k">최근 월평균 차이 (A - B)</div><div class="v">${U.diff(Math.round((x - y) * 10000))}</div><div class="s">A 가 B 의 ${(x / y * 100).toFixed(0)}%</div></div>`; })() : '');
  }

  /* ── 가격 차이 그래프 (2026.12.24): 기준 단지와 나머지의 차이(억)나 비율(%)을 달마다. 점선 = 이 기간의 가운데값("평소") ── */
  let gChart = null; const gSt = { base: 0, mode: 'diff' };
  const mi = (ym) => Math.floor(ym / 100) * 12 + ym % 100 - 1, midOf = (a) => { const b = [...a].sort((x, y) => x - y), n = b.length >> 1; return b.length % 2 ? b[n] : (b[n - 1] + b[n]) / 2; };
  /** 앞뒤 석 달을 합친 월평균 (거래가 뜸한 달에도 선이 이어지게) */
  function smooth(mon) { const m = new Map(mon.map(p => [mi(p.ym), p])), out = new Map(); if (!mon.length) return out; for (let k = mi(mon[0].ym); k <= mi(mon[mon.length - 1].ym); k++) { let s = 0, n = 0; for (let j = k - 1; j <= k + 1; j++) { const p = m.get(j); if (p) { s += p.y * p.n; n += p.n; } } if (n) out.set(k, s / n); } return out; }
  function drawGap(res) {
    let box = $('cmpGapBox'); const host = $('cmpChart').closest('.chartbox') || $('cmpChart').parentElement;
    if (!box) { box = document.createElement('div'); box.id = 'cmpGapBox'; host.after(box); box.addEventListener('click', (e) => { const m = e.target.closest('[data-gm]'), b = e.target.closest('[data-gb]'); if (m) gSt.mode = m.dataset.gm; else if (b) gSt.base = +b.dataset.gb; else return; if (last) drawGap(last); }); }
    if (gChart) { gChart.destroy(); gChart = null; }
    const ok = res.filter(r => r.mon.length >= 2); box.hidden = ok.length < 2; if (box.hidden) return;
    if (!ok.some(r => r.i === gSt.base)) gSt.base = ok[0].i;
    const base = ok.find(r => r.i === gSt.base), B = smooth(base.mon), pctMode = gSt.mode === 'pct', css = getComputedStyle(document.documentElement), col = (n) => css.getPropertyValue(n).trim(), nm = (r) => Nm.text(r.id, r.name), sets = [], says = [];
    for (const r of ok) { if (r === base) continue; const S = smooth(r.mon), pts = [];
      for (const [k, v] of S) if (B.has(k)) pts.push({ x: new Date(Math.floor(k / 12), k % 12, 15).getTime(), y: pctMode ? v / B.get(k) * 100 : v - B.get(k), k });
      pts.sort((a, b) => a.k - b.k); if (pts.length < 3) { says.push(`${NAMES[r.i]} ${U.esc(nm(r))}: 같은 때 거래가 적어 견주기 어려워요.`); continue; }
      const m = midOf(pts.map(p => p.y)), now = pts[pts.length - 1].y, c = col(COLORS[r.i]);
      sets.push({ label: `${NAMES[r.i]} ${nm(r)}`, data: pts, borderColor: c, backgroundColor: c, showLine: true, borderWidth: 2.5, pointRadius: 0, pointHitRadius: 8, tension: .2, endLabel: NAMES[r.i] },
        { label: `${NAMES[r.i]} 평소`, data: [{ x: pts[0].x, y: m }, { x: pts[pts.length - 1].x, y: m }], borderColor: c + '88', backgroundColor: 'transparent', showLine: true, borderWidth: 1.5, borderDash: [6, 5], pointRadius: 0, ckNoEnd: true, usual: 1 });
      const eokT = (v) => `${Math.abs(v).toFixed(2).replace(/\.?0+$/, '')}억 ${v >= 0 ? '비쌌' : '쌌'}`, eokN = (v) => `${Math.abs(v).toFixed(2).replace(/\.?0+$/, '')}억 ${v >= 0 ? '비싸요' : '싸요'}`;
      says.push(`<b>${NAMES[r.i]} ${U.esc(nm(r))}</b>: ${pctMode ? `평소 ${NAMES[base.i]}의 ${m.toFixed(0)}% → 지금 <b>${now.toFixed(0)}%</b>` : `${NAMES[base.i]}보다 평소 ${eokT(m)}는데 지금은 <b>${eokN(now)}</b>`} <span class="${U.cls(+(now - m).toFixed(pctMode ? 0 : 2))}">(평소보다 ${pctMode ? `${now - m > 0 ? '+' : ''}${(now - m).toFixed(0)}%p` : `${now - m > 0 ? '+' : '−'}${Math.abs(now - m).toFixed(2).replace(/\.?0+$/, '')}억`})</span>`); }
    box.innerHTML = `<div class="bar" style="margin-top:14px"><strong>가격 차이</strong><span class="hint" style="margin:0 0 0 8px">기준</span>${ok.map(r => `<button type="button" class="mini${r === base ? ' on' : ''}" data-gb="${r.i}">${NAMES[r.i]} ${U.esc(nm(r))}</button>`).join('')}<span class="grow"></span><span class="seg"><button type="button" data-gm="diff" class="${pctMode ? '' : 'on'}">차이 (억)</button><button type="button" data-gm="pct" class="${pctMode ? 'on' : ''}">비율 (%)</button></span></div>
      <p class="hint">${says.join('<br>')}</p><div class="chartbox" style="height:220px"><canvas id="cmpGap"></canvas></div><p class="hint">점선은 고른 기간의 가운데값(평소)이에요. 앞뒤 석 달 실거래 평균으로 그렸고, 층·향은 맞추지 않았어요.</p>`;
    if (!sets.length) return;
    gChart = new Chart($('cmpGap'), { type: 'scatter', data: { datasets: sets }, options: { maintainAspectRatio: false, animation: false,
      scales: { x: { type: 'linear', ticks: { color: col('--sub'), maxTicksLimit: 12, callback: (v) => { const d = new Date(v); return `${String(d.getFullYear()).slice(2)}.${String(d.getMonth() + 1).padStart(2, '0')}`; } }, grid: { color: col('--line') } }, y: { ticks: { color: col('--sub'), callback: (v) => +v.toFixed(2) + (pctMode ? '%' : '억') }, grid: { color: (c) => (c.tick && c.tick.value === (pctMode ? 100 : 0) ? col('--sub') : col('--line')) } } },
      plugins: { legend: { display: false }, ckEnd: { unit: pctMode ? '%' : '억', dec: pctMode ? 0 : 2 }, tooltip: { filter: (t) => !t.dataset.usual, callbacks: { label: (c) => `${c.dataset.label} ${pctMode ? c.raw.y.toFixed(0) + '%' : U.diff(Math.round(c.raw.y * 10000))} · ${Math.floor(c.raw.k / 12)}.${String(c.raw.k % 12 + 1).padStart(2, '0')}` } } } } });
  }

  const th = (res) => '<thead><tr><th class="l">항목</th>' + res.map(r => `<th class="${CLS[r.i]}">${NAMES[r.i]} · ${U.esc(Nm.n(r))} ${r.g}㎡</th>`).join('') + '</tr></thead>';
  const rowsHtml = (res, defs) => '<tbody>' + defs.map(([name, fn]) => `<tr><td class="l">${name}</td>${res.map(r => `<td>${fn(r)}</td>`).join('')}</tr>`).join('') + '</tbody>';

  /* ── 호가 흐름과 투자금 (시세트래킹·전수조사에 적은 값) ── */
  function quoteTable(res) {
    const flow = (r, f) => {
      const rc = Tracking.rec(r.id); if (!rc) return null;
      const ms = Object.keys(rc.quotes).map(Number).sort((a, b) => a - b).filter(m => rc.quotes[m][f] != null);
      return ms.length ? { ms, vals: ms.map(m => rc.quotes[m][f]) } : null;
    };
    const show = (r, f) => {
      const x = flow(r, f);
      if (!x) return '<small>적어 둔 호가 없음</small>';
      const lastV = x.vals[x.vals.length - 1];
      return `<b>${eokText(lastV)}</b>` + (x.vals.length > 1 ? ` <small>(${x.vals.map(v => +(v / 10000).toFixed(2)).join(' → ')})</small>` : '') + `<br><small>${x.ms.map(m => `${String(m).slice(2, 4)}.${String(m).slice(4)}`).join(' → ')}</small>`;
    };
    $('cmpQuote').innerHTML = th(res) + rowsHtml(res, [
      ['매매 호가', r => show(r, 's')],
      ['전세 호가', r => show(r, 'r')],
      ['투자금 (매-전)', r => { const s = flow(r, 's'), x = flow(r, 'r'); return s && x ? `<b>${U.price(s.vals[s.vals.length - 1] - x.vals[x.vals.length - 1])}</b>` : (r.st.last && r.st.rentLast ? `${U.price(r.st.last.price - r.st.rentLast.price)} <small>실거래 기준</small>` : '-'); }],
      ['트래킹', r => (Tracking.has(r.id) ? '★ 담겨 있음' : `<button class="mini" data-track="${r.i}">시세트래킹에 담기</button>`)],
    ]);
    $('cmpQuote').onclick = (e) => { const i = e.target.dataset.track; if (i == null) return; const r = res.find(x => x.i === +i); Tracking.add([r]); quoteTable(res); };
  }

  /* ── 수익률 표: 과거 시점 월평균 → 최근 월평균 ── */
  function returnTable(res, kind, a) {
    const at = (r, ym) => {      // 그 달에서 가장 가까운 월평균 (앞뒤 3개월 안)
      let best = null;
      for (const p of r.monAll) { const gap = Math.abs((Math.floor(p.ym / 100) * 12 + p.ym % 100) - (Math.floor(ym / 100) * 12 + ym % 100)); if (gap <= 3 && (!best || gap < best.gap)) best = { ...p, gap }; }
      return best;
    };
    const now = new Date(), back = (y) => (now.getFullYear() - y) * 100 + now.getMonth() + 1;
    const cell = (r, ym) => {
      const cur = r.monAll[r.monAll.length - 1], old = at(r, ym);
      if (!cur || !old || old.ym === cur.ym) return '-';
      const pct = (cur.y / old.y - 1) * 100;
      return `<span class="${U.cls(pct)}"><b>${U.pct(pct)}</b></span> <small>${eokText(old.y * 10000)} → ${eokText(cur.y * 10000)}</small>`;
    };
    $('cmpRet').innerHTML = th(res) + rowsHtml(res, [
      [`최근 월평균 (${kind === 'sale' ? '매매' : '전세'})`, r => { const c = r.monAll[r.monAll.length - 1]; return c ? `<b>${eokText(c.y * 10000)}</b> <small>${String(c.ym).slice(2, 4)}.${String(c.ym).slice(4)}</small>` : '-'; }],
      ['1년 전 대비', r => cell(r, back(1))], ['3년 전 대비', r => cell(r, back(3))], ['5년 전 대비', r => cell(r, back(5))],
      ['조회 시작 시점 대비', r => cell(r, Math.floor(a / 100))],
    ]);
  }

  /* ── 기본 비교표 ── */
  function basicTable(res, kind, a, b) {
    $('cmpTable').innerHTML = th(res) + rowsHtml(res, [
      ['위치', r => `${U.esc(r.sgg)} ${U.esc(r.dong)} <button class="mini" data-map="${r.i}">지도</button>${typeof View3D !== 'undefined' ? ` <button class="mini" data-v3d="${r.i}">3D</button>` : ''}`],
      ['연식', r => (r.buildYear ? `${r.buildYear}년 (${CONFIG.toAge(r.buildYear)}년차)` : '-')],
      ['평형', r => `전용 ${r.g}㎡ (${CONFIG.toPyeong(r.g)}평)`],
      [`기간 내 ${kind === 'sale' ? '매매' : '전세'} 건수`, r => r.main.length + '건'],
      ['기간 최고가 / 최저가', r => (r.main.length ? `${U.price(Math.max(...r.main.map(t => t.price)))} / ${U.price(Math.min(...r.main.map(t => t.price)))}` : '-')],
      ['최근 매매 실거래', r => (r.st.last ? `${U.price(r.st.last.price)}<small>${U.date(r.st.last.d)}</small>` : '-')],
      ['전고점 (2021~2022 월평균)', r => (r.st.peak ? `${U.price(r.st.peak.price)}<small>${U.ptdn(r.st.peak)}</small>` : '-') + (r.st.warn || r.st.hot ? `<small>${U.ptMark(r.st)}</small>` : '')],
      ['전고 대비 (최근 월평균)', r => `<span class="${U.cls(r.st.drop)}">${U.pct(r.st.drop)}</span>${r.st.recent ? `<small>${U.ptdn(r.st.recent)}</small>` : ''}`],
      ['현재 가격 (직접 입력, 억)', r => { const p = curPrice(r.id), q = Kit.quote(Tracking.rec(r.id)); return `<input class="cur num" inputmode="decimal" data-cur="${U.esc(r.id)}" value="${p == null ? '' : +(p / 10000).toFixed(4)}" placeholder="${q?.s != null ? '호가 ' + +(q.s / 10000).toFixed(2) : '예: 15.3'}">`; }],
      ['현재가 기준 전고점 대비', r => {
        const p = curPrice(r.id);
        if (p == null || !r.st.peak) return '<small>현재 가격을 적으면 계산됩니다</small>';
        const pct = (p / r.st.peak.price - 1) * 100;
        return `<b class="${U.cls(pct)}">${U.pct(pct)}</b><small>${U.diff(p - r.st.peak.price)} · 전고점 ${U.price(r.st.peak.price)} (${U.ptd(r.st.peak)})</small>`;
      }],
      ['전저점 (전고점 이후~2024)', r => (r.st.trough ? `${U.price(r.st.trough.price)}<small>${U.ptdn(r.st.trough)}</small>` : '-')],
      ['전저 대비 (최근 월평균)', r => `<span class="${U.cls(r.st.rise)}">${U.pct(r.st.rise)}</span>`],
      ['최근 전세 실거래', r => (r.st.rentLast ? `${U.price(r.st.rentLast.price)}<small>${U.date(r.st.rentLast.d)}</small>` : '-')],
      ['전세가율 / 매-전', r => (r.st.ratio == null ? '-' : `${r.st.ratio.toFixed(0)}% / ${U.price(r.st.last.price - r.st.rentLast.price)}`)],
    ]);
    $('cmpTable').onclick = (e) => { const i = e.target.dataset.map; if (i != null) App.showMap(res.find(r => r.i === +i));
      const j = e.target.dataset.v3d; if (j != null && typeof View3D !== 'undefined') { const r = res.find(x => x.i === +j); if (r) { App.showTab('v3d'); View3D.show(r); } } };
    $('cmpTable').onchange = (e) => {              // 현재 가격을 적으면 저장하고 하락률을 다시 계산
      const id = e.target.dataset.cur; if (!id) return;
      const all = Store.get(CPKEY, {}), v = parseFloat(String(e.target.value).replace(/,/g, ''));
      if (isNaN(v) || v <= 0) delete all[id]; else all[id] = { p: Math.round(v * 10000) };
      Store.set(CPKEY, all); basicTable(res, kind, a, b);
    };
    $('cmpNote').textContent = `기간: ${U.date(a)} ~ ${U.date(b)}` + (opt.noDirect ? ' · 직거래 숨김' : '') + (opt.noLow ? ' · 1~3층 제외' : '');
  }

  /* ── 월별 실거래 비교표: 달(세로) × 단지별 매매·전세(가로) ── */
  function monthlyTable(res) {
    const yms = new Set();
    res.forEach(r => [...r.saleP, ...r.rentP].forEach(t => yms.add(Math.floor(t.d / 100))));
    const list = [...yms].sort((a, b) => b - a);
    const cell = (arr, ym, cls) => arr.filter(t => Math.floor(t.d / 100) === ym).sort((x, y) => y.d - x.d)
      .map(t => `<div>${t.d % 100}일 <b class="${cls}">${(t.price / 10000).toFixed(2)}억</b><small>${t.floor}층${t.direct ? ' · 직' : ''}</small></div>`).join('') || '<small>·</small>';
    $('cmpMonthly').innerHTML = '<thead><tr><th>연월</th>' + res.map(r => `<th class="sale">${NAMES[r.i]} ${U.esc(Nm.n(r))} 매매</th>`).join('') + res.map(r => `<th class="rent">${NAMES[r.i]} ${U.esc(Nm.n(r))} 전세</th>`).join('') + '</tr></thead><tbody>' +
      (list.length ? list.map(ym => `<tr><td class="ym">${String(ym).slice(2, 4)}.${String(ym).slice(4)}</td>` + res.map(r => `<td>${cell(r.saleP, ym, 'sale')}</td>`).join('') + res.map(r => `<td>${cell(r.rentP, ym, 'rent')}</td>`).join('') + '</tr>').join('')
        : `<tr><td colspan="${res.length * 2 + 1}" style="color:var(--sub);padding:20px">기간 안에 거래가 없습니다.</td></tr>`) + '</tbody>';
  }

  const isCapital = (r) => /^(서울|경기|인천)/.test(r.sido);

  /* ── 카카오맵: 단지 위치(빨간 점), 단지 간·강남역까지 직선거리(점선) ── */
  /* ── 위치와 역 직선거리 (역은 [역 관리] 목록에서 골라 체크) ── */
  const SKEY = 'apt.cmpStations.v1';
  let stList = [];
  async function fillStations() {
    stList = await Stations.hubs();
    let on = Store.get(SKEY, null);
    if (!on || !stList.some(h => on.includes(h.name))) on = stList.slice(0, 1).map(h => h.name);
    $('cmpStations').innerHTML = stList.map(h => `<label class="chk"><input type="checkbox" value="${U.esc(h.name)}" ${on.includes(h.name) ? 'checked' : ''}> <span style="color:${h.color}">●</span> ${U.esc(h.name)}</label>`).join('') ||
      '<span class="hint" style="margin:0">체크된 역이 없습니다. [역 관리]에서 역을 체크하세요.</span>';
  }
  const pickedStations = () => { const on = [...$('cmpStations').querySelectorAll('input:checked')].map(x => x.value); return stList.filter(h => on.includes(h.name)); };
  const route = (r, h) => `https://map.kakao.com/link/from/${encodeURIComponent(r.name)},${r.pos.lat},${r.pos.lng}/to/${encodeURIComponent(h.name)},${h.lat},${h.lng}`;
  async function place(res) {
    const seq = ++placeSeq, msg = KMap.note('cmpMapMsg', $('cmpMap')), cards = $('cmpDist');
    const say = (html) => { msg.innerHTML = html; msg.hidden = false; cards.innerHTML = ''; $('cmpStTable').innerHTML = ''; shapes.forEach(x => x.remove()); shapes = []; };
    if (!KMap.ready()) return say(KMap.needKeyHtml);
    if (!res.length) return say('단지를 고르면 지도와 거리가 표시됩니다.');
    try {
      await KMap.load();
      if (!stList.length) await fillStations();
      for (const r of res) r.pos = await KMap.geocode(r);
    } catch (e) { return say(U.esc(e.message || String(e))); }
    if (seq !== placeSeq) return;
    const ok = res.filter(r => r.pos), hubs = pickedStations();
    if (!ok.length) return say('단지 위치를 찾지 못했습니다.');
    msg.hidden = true;
    if (!kmap) kmap = KMap.create($('cmpMap'), hubs[0] || ok[0].pos, 8);
    shapes.forEach(x => x.remove()); shapes = [];
    hubs.forEach(h => shapes.push(KMap.dot(kmap, h, h.name, h.color || '#1c1c1e')));
    ok.forEach(r => {
      shapes.push(KMap.dot(kmap, r.pos, `${NAMES[r.i]} ${Nm.n(r)}`, '#ff3b30'));
      r.km = {};
      hubs.forEach(h => { const l = KMap.line(kmap, r.pos, h, h.color || '#ff3b30', ok.length > 1 ? `${NAMES[r.i]} ${KMap.km(r.pos, h).toFixed(1)}km` : ''); r.km[h.name] = l.km; shapes.push(l); });
    });
    let between = null;
    if (ok.length === 2) { between = KMap.line(kmap, ok[0].pos, ok[1].pos, '#1c1c1e', `${NAMES[ok[0].i]}↔${NAMES[ok[1].i]} ${KMap.km(ok[0].pos, ok[1].pos).toFixed(1)}km`); shapes.push(between); }
    kmap.relayout();
    KMap.fit(kmap, [...hubs, ...ok.map(r => r.pos)]);
    // 표: 단지(가로) × 역(세로) 직선거리 + 카카오맵 길찾기(새 창)
    $('cmpStTable').innerHTML = hubs.length ? '<thead><tr><th class="l">역 (직선거리)</th>' + ok.map(r => `<th>${NAMES[r.i]} · ${U.esc(Nm.n(r))}${r.pos.exact ? '' : '<small>동 중심 기준</small>'}</th>`).join('') + '</tr></thead><tbody>' +
      hubs.map(h => { const min = Math.min(...ok.map(r => r.km[h.name])); return `<tr><td class="l"><span style="color:${h.color}">●</span> ${U.esc(h.name)}</td>` +
        ok.map(r => `<td>${ok.length > 1 && r.km[h.name] === min ? '<b>' : ''}${r.km[h.name].toFixed(1)}km${ok.length > 1 && r.km[h.name] === min ? '</b>' : ''} <a class="btn mini" target="_blank" rel="noopener" href="${route(r, h)}" title="카카오맵 길찾기 화면이 새 창으로 열립니다 (대중교통·자동차 소요시간 확인)">길찾기</a></td>`).join('') + '</tr>'; }).join('') + '</tbody>' : '';
    cards.innerHTML = (hubs.length ? '' : '<p class="hint">위에서 역을 체크하면 직선거리와 길찾기 버튼이 나옵니다.</p>') +
      (between ? `<div class="card"><div class="k">단지 간 직선거리 (A ↔ B)</div><div class="v">${between.km.toFixed(1)}km</div><div class="s">${hubs[0] ? `${U.esc(hubs[0].name)}까지 거리 차이 ${Math.abs(ok[0].km[hubs[0].name] - ok[1].km[hubs[0].name]).toFixed(1)}km` : ''}</div></div>` : '');
  }

  /* ── 저장함용: 지금 고른 단지·기간을 값으로 / 값을 화면으로 ── */
  function getState() {
    return { slots: slots.map(s => ({ code: s.q('.cSgg').value, key: s.q('.cApt').value, g: s.q('.cArea').value })), from: $('cmpFrom').value, to: $('cmpTo').value, kind: $('cmpKind').value, mode: $('cmpMode').value,
      stations: [...$('cmpStations').querySelectorAll('input:checked')].map(x => x.value), opt: { ...opt } };
  }
  async function setState(st) {
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i], v = st.slots?.[i];
      if (!v || !v.key) { s.q('.cApt').value = ''; s.q('.cArea').innerHTML = ''; continue; }
      const reg = regions.find(r => r[0] === v.code); if (!reg) continue;
      if (i >= 2) $('cmpMore').open = true;
      s.q('.cSido').value = reg[1]; await fillSgg(s, v.code);
      s.q('.cFind').value = ''; s.q('.cApt').value = v.key; await fillArea(s);
      if (v.g) s.q('.cArea').value = v.g;
    }
    if (st.from) $('cmpFrom').value = st.from; if (st.to) $('cmpTo').value = st.to; markPreset(0);
    if (st.kind) $('cmpKind').value = st.kind; if (st.mode) $('cmpMode').value = st.mode;
    if (st.stations) { Store.set(SKEY, st.stations); await fillStations(); }
    await run();
  }
  /** 고른 단지들 (비교 세 화면 함께 쓰기 — js/common.js CmpShare) */
  const items = () => slots.filter(s => s.q('.cApt').value).map(s => ({ code: s.q('.cSgg').value, key: s.q('.cApt').value, g: +s.q('.cArea').value || null }));
  async function fill(list) { for (let i = 0; i < 60 && !slots.length; i++) await new Promise(r => setTimeout(r, 100)); if (!slots.length) return; await setState({ slots: list.slice(0, 4).map(c => ({ code: c.code, key: c.key, g: c.g })) }); }
  function noteOf() { return slots.map(s => s.q('.cApt').selectedOptions[0]?.text).filter(t => t && !/선택하세요|검색 결과|자료 없음/.test(t)).join(' · ').slice(0, 80); }

  return { init, getState, setState, noteOf, items, fill, ready: () => slots.length > 0 };
})();
