/* ─────────────────────────────────────────────────────────
   market.js — [시장 신호] 탭
   · 신고가·급락 알림판, 지역 온도 점수, 히트맵  ← data/signals.json (자동 수집 때 계산)
   · 가격지수 흐름: 한국부동산원 R-ONE (data/rone.json) + KB 시세 엑셀(직접 올림, 이 브라우저에만 저장)
   온도 점수 공식은 js/config.js 의 TEMP 에서 바꿉니다.
   ───────────────────────────────────────────────────────── */
const Market = (() => {
  const $ = (id) => document.getElementById(id);
  const KBKEY = 'apt.kb.v1', KBWKEY = 'apt.kbw.v1';
  const SHORT = { 서울특별시: '서울', 부산광역시: '부산', 대구광역시: '대구', 인천광역시: '인천', 광주광역시: '광주', 대전광역시: '대전', 울산광역시: '울산', 세종특별자치시: '세종',
    경기도: '경기', 강원특별자치도: '강원', 강원도: '강원', 충청북도: '충북', 충청남도: '충남', 전북특별자치도: '전북', 전라북도: '전북', 전라남도: '전남', 경상북도: '경북', 경상남도: '경남', 제주특별자치도: '제주' };
  const SCOPES = [['pin', '📌 핀한 지역'], ['seoul', '서울'], ['gg', '경기·인천'], ['metro', '광역시'], ['etc', '그 외 지역'], ['all', '전체']];
  let regions = [], sig = null, rone = null, kind = 'highs', chart = null, opened = false, roneMap = null, kbBook = null;

  const inScope = (r, sc) => {
    const s = SHORT[r[1]] || r[1];
    if (sc === 'pin') return Pins.has(r[0]);
    if (sc === 'seoul') return s === '서울';
    if (sc === 'gg') return s === '경기' || s === '인천';
    if (sc === 'metro') return ['부산', '대구', '광주', '대전', '울산'].includes(s);
    if (sc === 'etc') return !['서울', '경기', '인천', '부산', '대구', '광주', '대전', '울산'].includes(s);
    return true;
  };
  const scoped = () => regions.filter(r => sig?.regions[r[0]] && inScope(r, $('mkScope').value));
  const avg = (a) => { const v = a.filter(x => x != null); return v.length ? v.reduce((x, y) => x + y, 0) / v.length : null; };
  const clamp = (v) => Math.max(-1, Math.min(1, v));

  /** 지역 온도 점수 (0~100, 50 = 보통). 이번 달(맨 끝)은 신고가 덜 끝나 계산에서 뺌 */
  function temp(x) {
    const T = CONFIG.TEMP, n = x.v.length - 1;
    const v3 = avg(x.v.slice(n - 3, n)), v12 = avg(x.v.slice(Math.max(0, n - 15), n - 3));
    if (!v12) return null;
    const vol = v3 / v12 - 1;
    const p3 = avg(x.p.slice(n - 3, n)), p0 = avg(x.p.slice(n - 6, n - 3));
    const price = p3 && p0 ? p3 / p0 - 1 : null;
    const high = x.n90 >= 10 ? x.nh90 / x.n90 : null;
    let score = 50 + T.vol * clamp(vol);
    if (price != null) score += T.price * clamp(price / T.priceFull);
    if (high != null) score += T.high * clamp(high / T.highFull - 1);
    return { score: Math.max(0, Math.min(100, Math.round(score))), vol, price, high, v3 };
  }

  async function init() {
    $('mkScope').innerHTML = SCOPES.map(([k, n]) => `<option value="${k}">${n}</option>`).join('');
    $('mkScope').value = Store.get('apt.mkScope', Pins.list().length ? 'pin' : 'seoul');
    $('mkScope').onchange = () => { Store.set('apt.mkScope', $('mkScope').value); render(); };
    $('mkHh').innerHTML = HhOf.opts(HhOf.min()); $('mkHh').onchange = () => { HhOf.setMin($('mkHh').value); alerts(); };
    $('mkKind').onclick = (e) => { const k = e.target.dataset.k; if (!k) return; kind = k; $('mkKind').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.k === k)); alerts(); };
    $('mkMetric').onchange = heat;
    ['mkIdxRegion', 'mkIdxUnit', 'mkIdxNames', 'mkIdxKind', 'mkIdxSpan', 'mkIdxBase', 'kbwShow', 'kbwNames', 'kbwUnit'].forEach(id => { $(id).onchange = indexChart; });
    $('btnMkExcel').onclick = excel;
    $('mkAlert').onclick = (e) => { const tr = e.target.closest('tr[data-code]'); if (tr) { App.showTab('search'); Search.openRegion(tr.dataset.code); } };
    $('kbwFile').onchange = kbwRead;
    $('kbsScope').onchange = kbSignals;
    $('btnKbwJson').onclick = () => {                                       // 브라우저 변환본 → 저장소에 올릴 data/kb_weekly.json (scripts/kb_weekly.py 결과와 같은 모양)
      const kb = Store.get(KBWKEY, null); if (!kb) return;
      const t = new Date(), p2 = (n) => String(n).padStart(2, '0');
      const { local, at, ...rest } = kb, out = { ...rest, base: '2026.1.12=100', updated: `${t.getFullYear()}-${p2(t.getMonth() + 1)}-${p2(t.getDate())} ${p2(t.getHours())}:${p2(t.getMinutes())}` };
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(out)], { type: 'application/json' })); a.download = 'kb_weekly.json'; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      U.toast('kb_weekly.json 을 받았습니다. 자료 저장소(apt-data)의 data 폴더에 올리면(덮어쓰기) 모든 기기에서 보입니다.');
    };
    $('kbsTable').onclick = (e) => {
      const th = e.target.closest('th[data-sort]'); if (th) { const k = th.dataset.sort; kbsSort = kbsSort === k ? '-' + k : k; return kbSignals(); }
      const tr = e.target.closest('tr[data-k]'); if (!tr) return;
      const o = [...$('kbwNames').options].find(x => x.value === tr.dataset.k); if (!o) return;
      [...$('kbwNames').options].forEach(x => { x.selected = x === o; }); $('kbwUnit').value = 'w'; indexChart();
      $('mkIdxChart').scrollIntoView({ behavior: 'smooth', block: 'center' });
    };
    $('btnKbwClear').onclick = () => { if (!confirm('올려 둔 KB 주간 자료를 지울까요?')) return; Store.remove(KBWKEY); kbwFill().then(indexChart); };
    $('kbFile').onchange = kbRead;
    $('kbSheet').onchange = kbPickSheet;
    $('kbCol').onchange = () => { const kb = Store.get(KBKEY, null); if (kb) { kb.sel = $('kbCol').value; Store.set(KBKEY, kb); } indexChart(); };
    $('btnKbClear').onclick = () => { if (!confirm('올려 둔 KB 자료를 지울까요?')) return; Store.remove(KBKEY); kbBook = null; $('kbSheet').innerHTML = ''; kbFill(); indexChart(); };
  }

  async function open() {
    if (!opened) {
      opened = true;
      [regions, sig, rone] = await Promise.all([Data.regions(), Data.signals(), Data.rone()]);
      kbFill(); await kbwFill();
      Promise.all([Data.roneWeek(), Data.macro(), Data.wolse(), Rules.load()]).then(([w, m, o]) => { rw = w && w.weeks && w.weeks.length > 4 ? w : null; mac = m; wol = o; more = 1; if (!$('mkBody').hidden) { weekTable(); macro(); if (['ws', 'wr', 'wol'].includes($('mkMetric').value)) heat(); indexChart(); alerts(); } }).catch(console.error);      // 새 자료(주간 지수·금리·미분양·월세)는 뒤이어
    }
    render();
  }

  /* ── 부동산원 주간 신호 · 금리·미분양 (2026.12.24) ── */
  let rw = null, mac = null, wol = null, more = 0, wSort = ['s4', -1], mChart = null; const nameMap = {};
  /** 우리 지역 → 부동산원 자료의 지역 이름 (주간·월 공용) */
  function nameIn(dict, tag, reg) {
    const ck = tag + reg[0]; if (ck in nameMap) return nameMap[ck]; const short = SHORT[reg[1]] || reg[1], sgg = norm(reg[2]);
    return (nameMap[ck] = Object.keys(dict || {}).filter(n => { const x = norm(n); return x.endsWith(sgg) && (x.includes(short) || x.includes(norm(reg[1]))); }).sort((a, b) => a.length - b.length)[0] || null);
  }
  const chg = (a, n) => { const i = a.length - 1; return i >= n && a[i] != null && a[i - n] ? (a[i] / a[i - n] - 1) * 100 : null; };
  const runs = (a) => { let n = 0, s = 0; for (let i = a.length - 1; i > 0 && a[i] != null && a[i - 1] != null; i--) { const d = Math.sign(+(a[i] - a[i - 1]).toFixed(4)); if (!d || (s && d !== s)) break; s = d; n++; } return s * n; };
  function weekTable() {
    const wk = !!rw, step = wk ? 4 : 3, U1 = wk ? '이번 주' : '이번 달', U4 = wk ? '4주' : '3달', un = wk ? '주' : '달'; if (!more) return;
    if (!wk && !(rone && Object.keys(rone.sale || {}).length)) { $('mkWeekPanel').hidden = true; return; } $('mkWeekPanel').hidden = false;
    const get = (r, k) => { if (wk) { const n = nameIn(rw[k], 'w' + k, r); return n ? rw[k][n] : null; } const n = roneName(r, k); return n ? rone[k][n].map(x => x[1]) : null; };
    const rows = scoped().map(r => { const s = get(r, 'sale'), t = get(r, 'rent'); return s || t ? { r, name: `${SHORT[r[1]] || r[1]} ${r[2]}`, s1: s ? chg(s, 1) : null, s4: s ? chg(s, step) : null, sr: s ? runs(s) : null, r1: t ? chg(t, 1) : null, r4: t ? chg(t, step) : null, rr: t ? runs(t) : null, gap: s && t && chg(s, step) != null && chg(t, step) != null ? chg(t, step) - chg(s, step) : null, sp: s ? s.slice(-13) : [] } : null; }).filter(Boolean);
    const [k, d] = wSort; rows.sort((a, b) => { const x = a[k], y = b[k]; if (x == null || y == null) return (x == null) - (y == null); return (typeof x === 'string' ? x.localeCompare(y, 'ko') : x - y) * d; });
    const L = wk ? String(rw.last) : String((rone.sale[Object.keys(rone.sale)[0]] || []).slice(-1)[0]?.[0] || '');
    $('mkWeekTitle').textContent = wk ? '부동산원 주간 신호' : '부동산원 월 신호'; $('mkWeekAsOf').textContent = wk ? `${+L.slice(4, 6)}월 ${+L.slice(6, 8)}일 기준 · 매주 자동으로 새로 받아요` : `${L.slice(0, 4)}년 ${+L.slice(4, 6)}월 기준 · 주간 자료가 들어오기 전까지 월 지수로 보여 드려요`;
    const p = (v) => (v == null ? '-' : `<span class="${U.cls(+v.toFixed(2))}">${v > 0 ? '+' : ''}${v.toFixed(2)}</span>`), q = (v) => (!v ? '-' : `<span class="${U.cls(v)}">${v > 0 ? '▲' : '▼'}${Math.abs(v)}${un}</span>`), th = (c, t) => `<th class="sortable${c === 'name' ? ' l' : ''}" data-ws="${c}">${t}${k === c ? (d > 0 ? ' ▲' : ' ▼') : ''}</th>`;
    $('mkWeek').innerHTML = `<thead><tr>${th('name', '지역')}${th('s1', `매매 ${U1}`)}${th('s4', `매매 ${U4}`)}${th('sr', '매매 연속')}${th('r1', `전세 ${U1}`)}${th('r4', `전세 ${U4}`)}${th('rr', '전세 연속')}${th('gap', '전세 강세')}<th>매매 흐름</th></tr></thead><tbody>${rows.map(o => `<tr data-code="${o.r[0]}"><td class="l">${U.esc(o.name)}${Rules.badge(o.r[0])}</td><td>${p(o.s1)}</td><td><b>${p(o.s4)}</b></td><td>${q(o.sr)}</td><td>${p(o.r1)}</td><td><b>${p(o.r4)}</b></td><td>${q(o.rr)}</td><td>${p(o.gap)}</td><td>${Kit.spark(o.sp)}</td></tr>`).join('') || '<tr><td colspan="9" class="l">이 범위에는 부동산원 지수가 있는 지역이 없어요.</td></tr>'}</tbody>`;
    $('mkWeek').onclick = (e) => { const h = e.target.closest('[data-ws]'); if (h) { const c = h.dataset.ws; wSort = [c, wSort[0] === c ? -wSort[1] : c === 'name' ? 1 : -1]; return weekTable(); } const tr = e.target.closest('tr[data-code]'); if (tr) { $('mkIdxRegion').value = tr.dataset.code; if (rw) $('mkIdxUnit').value = 'w'; indexChart(); $('mkIdxChart').scrollIntoView({ behavior: 'smooth', block: 'center' }); } };
  }
  function macro() {
    if (!more) return; const ok = mac && mac.rate; $('mkMacBody').hidden = !ok; $('mkMacAsOf').textContent = ok ? `${mac.asOf} 확인` : '아직 자료가 없어요. 자료 저장소를 새 파일로 바꾸면 화요일마다 자동으로 채워져요.'; if (!ok) return;
    const last = (a) => (a && a.length ? a[a.length - 1] : null), ago = (a, n) => { const l = last(a); if (!l) return null; const t = Data.ymAdd(l[0], -n), x = a.find(v => v[0] === t); return x ? x[1] : null; }, ym = (m) => `${m % 100}월`;
    const card = (t, v, s) => `<div class="card"><div class="k">${t}</div><div class="v">${v}</div><div class="s">${s}</div></div>`, dp = (a, n, u, f) => { const l = last(a), b = ago(a, n); if (!l || b == null) return ''; const d = l[1] - b; return `${n === 12 ? '1년 전' : n + '달 전'}보다 ${Math.abs(d) < 1e-9 ? '그대로' : `<span class="${U.cls(d)}">${d > 0 ? '+' : '−'}${f(Math.abs(d))}${u}</span>`}`; };
    const B = mac.rate.base || [], M = mac.rate.mort || [], un = (mac.unsold || {})['전국'] || [], af = (mac.after || {})['전국'] || [], pf = (v) => v.toFixed(2).replace(/0$/, ''), nf = (v) => Math.round(v).toLocaleString();
    $('mkMacCards').innerHTML = [M.length ? card(`주택담보대출 금리 (${ym(last(M)[0])})`, `${pf(last(M)[1])}%`, [dp(M, 3, '%p', pf), dp(M, 12, '%p', pf)].filter(Boolean).join(' · ')) : '', B.length ? card(`기준금리 (${ym(last(B)[0])})`, `${pf(last(B)[1])}%`, dp(B, 12, '%p', pf)) : '',
      un.length ? card(`전국 미분양 (${ym(last(un)[0])})`, `${nf(last(un)[1])}호`, [dp(un, 3, '호', nf), dp(un, 12, '호', nf)].filter(Boolean).join(' · ')) : '', af.length ? card(`전국 준공 후 미분양 (${ym(last(af)[0])})`, `${nf(last(af)[1])}호`, dp(af, 12, '호', nf)) : ''].join('');
    if (mChart) mChart.destroy(); const css = getComputedStyle(document.documentElement), col = (n) => css.getPropertyValue(n).trim(), X = (m) => Math.floor(m / 100) * 12 + m % 100 - 1, P = (a) => a.map(([m, v]) => ({ x: X(m), y: v }));
    mChart = new Chart($('mkMacChart'), { type: 'line', data: { datasets: [{ label: '주택담보대출 금리', data: P(M), borderColor: col('--accent'), backgroundColor: col('--accent'), borderWidth: 2.5, pointRadius: 0, tension: .2, yAxisID: 'y' }, { label: '기준금리', data: P(B), borderColor: col('--rent'), backgroundColor: col('--rent'), borderWidth: 2, pointRadius: 0, stepped: true, yAxisID: 'y' }, { label: '전국 미분양 (만 호, 오른쪽)', data: P(un).map(p => ({ x: p.x, y: p.y / 10000 })), type: 'bar', backgroundColor: col('--sub') + '44', yAxisID: 'y2', ckNoEnd: true }].filter(s => s.data.length) },
      options: { responsive: true, maintainAspectRatio: false, animation: false, interaction: { mode: 'index', intersect: false }, scales: { x: { type: 'linear', ticks: { color: col('--sub'), stepSize: 6, callback: (v) => `${String(Math.floor(v / 12)).slice(2)}.${String(Math.floor(v % 12) + 1).padStart(2, '0')}` }, grid: { color: col('--line') } }, y: { ticks: { color: col('--sub'), callback: (v) => +v.toFixed(2) + '%' }, grid: { color: col('--line') } }, y2: { position: 'right', beginAtZero: true, ticks: { color: col('--sub'), callback: (v) => +v.toFixed(1) + '만' }, grid: { display: false } } },
        plugins: { ckEnd: { unit: '%', dec: 2 }, legend: { labels: { color: col('--text') } }, tooltip: { callbacks: { title: (it) => { const v = it[0].parsed.x; return `${Math.floor(v / 12)}년 ${Math.floor(v % 12) + 1}월`; }, label: (c) => (c.dataset.yAxisID === 'y2' ? `전국 미분양 ${nf(c.raw.y * 10000)}호` : `${c.dataset.label} ${pf(c.raw.y)}%`) } } } } });
    const seen = new Set(), rows = scoped().map(r => { const n = (mac.map || {})[r[0]], a = n && mac.unsold[n]; if (!a || !a.length || seen.has(n)) return null; seen.add(n); const f = (mac.after || {})[n]; return { r, n, v: last(a)[1], d3: ago(a, 3), d12: ago(a, 12), f: f && f.length ? last(f)[1] : null, sp: a.slice(-13).map(x => x[1]) }; }).filter(Boolean).sort((a, b) => b.v - a.v), df = (v, b) => (b == null ? '-' : v === b ? '0' : `<span class="${U.cls(v - b)}">${v > b ? '+' : '−'}${nf(Math.abs(v - b))}</span>`);
    $('mkMacTable').innerHTML = `<thead><tr><th class="l">지역</th><th>미분양${un.length ? `<small>${ym(last(un)[0])}</small>` : ''}</th><th>3달 전보다</th><th>1년 전보다</th><th>준공 후 미분양</th><th>1년 흐름</th></tr></thead><tbody>${rows.map(o => `<tr><td class="l">${U.esc(o.n)}</td><td><b>${nf(o.v)}</b>호</td><td>${df(o.v, o.d3)}</td><td>${df(o.v, o.d12)}</td><td>${o.f == null ? '-' : nf(o.f) + '호'}</td><td>${Kit.spark(o.sp)}</td></tr>`).join('') || '<tr><td colspan="6" class="l">이 범위에는 미분양 통계가 없어요.</td></tr>'}</tbody>`;
  }

  function render() {
    const has = !!sig && Object.keys(sig.regions).length > 0;
    $('mkEmpty').hidden = has; $('mkBody').hidden = !has;
    if (!has) return;
    const list = scoped(), part = list.filter(r => !sig.regions[r[0]].full).length;
    $('mkAsOf').textContent = `자료 기준 ${sig.asOf} · ${list.length}개 지역`;
    $('mkWarn').hidden = !part && list.length > 0;
    $('mkWarn').innerHTML = !list.length ? ($('mkScope').value === 'pin' ? '핀한 지역이 없습니다. [실거래 조회]에서 <b>📌 이 지역 핀</b>을 누르거나, 위에서 다른 범위를 고르세요.' : '이 범위에는 아직 수집된 지역이 없습니다.')
      : `<b>수집 중 · 참고용</b> — ${list.length}개 지역 중 ${part}곳은 2020년 이후 자료를 아직 다 받지 못했습니다. 그 지역의 신고가·온도 점수는 실제와 다를 수 있습니다. (표에 <span class="tag prov">수집 중</span> 표시)`;
    alerts(); temps(); heat(); fillIndexRegions(); indexChart(); weekTable(); macro();
  }

  /* ── 신고가·급락 알림판 ── */
  let hhOk = false;
  function alerts() {
    const map = new Map(scoped().map(r => [r[0], r]));
    const all0 = (sig[kind] || []).filter(x => map.has(x[0])), hhMin = +$('mkHh').value || 0;
    if (!hhOk) HhOf.load(new Set([...(sig.highs || []), ...(sig.drops || [])].map(x => x[0]))).then(() => { hhOk = true; alerts(); }).catch(console.error);      // 세대수는 뒤이어 붙임
    const list = all0.filter(x => !hhOk || !hhMin || (HhOf.of(x[0], x[1], x[2]) || 0) >= hhMin);
    const high = kind === 'highs';
    list.sort((a, b) => (high ? b[4] / (b[6] || b[4]) - a[4] / (a[6] || a[4]) : a[4] / a[6] - b[4] / b[6]));
    $('mkAlertNote').textContent = list.length !== all0.length ? `${all0.length}건 중 ${list.length}건 (${hhMin.toLocaleString()}세대↑)` : `${list.length}건`;
    $('mkAlert').innerHTML = `<thead><tr><th class="l">지역</th><th class="l">단지</th><th>세대수</th><th>평형</th><th>거래가</th><th class="c">거래일</th><th>${high ? '직전 최고가' : '바로 앞 거래'}</th><th>차이</th></tr></thead><tbody>` +
      (list.length ? list.slice(0, 300).map(x => {
        const r = map.get(x[0]), pct = x[6] ? (x[4] / x[6] - 1) * 100 : null;
        return `<tr data-code="${x[0]}"><td class="l">${U.esc(r[2])} ${U.esc(x[1])}${Rules.badge(x[0])}${sig.regions[x[0]].full ? '' : ' <span class="tag prov">수집 중</span>'}</td><td class="l">${U.esc(x[2])}</td><td>${(HhOf.of(x[0], x[1], x[2]) || '-').toLocaleString()}</td><td>${x[3]}㎡<small>${CONFIG.toPyeong(x[3])}평</small></td>` +
          `<td class="sale">${U.price(x[4])}</td><td class="c">${U.date(x[5])}${Kit.badge(x[5])}</td><td>${U.price(x[6])}${x[7] ? `<small>${U.date(x[7])}</small>` : ''}</td><td class="${U.cls(pct)}">${U.pct(pct)}<small>${U.diff(x[4] - x[6])}</small></td></tr>`;
      }).join('') : `<tr><td colspan="8" style="color:var(--sub);padding:20px">${all0.length ? '고른 세대수에 맞는 거래가 없습니다. 세대수를 낮춰 보세요.' : '최근 30일에 해당하는 거래가 없습니다.'}</td></tr>`) + '</tbody>';
  }

  /* ── 지역 온도 점수 ── */
  function tempRows() {
    return scoped().map(r => ({ r, x: sig.regions[r[0]], t: temp(sig.regions[r[0]]) })).filter(o => o.t).sort((a, b) => b.t.score - a.t.score);
  }
  function temps() {
    const rows = tempRows();
    $('mkTemp').innerHTML = '<thead><tr><th class="l">지역</th><th class="l" style="min-width:170px">온도 점수</th><th>거래량<small>최근 3개월 월평균</small></th><th>거래량 변화</th><th>가격 변화</th><th>신고가 비율</th><th>12개월 거래량</th></tr></thead><tbody>' +
      (rows.length ? rows.map(({ r, x, t }) => `<tr><td class="l">${U.esc(SHORT[r[1]] || r[1])} ${U.esc(r[2])}${x.full ? '' : ' <span class="tag prov">수집 중</span>'}</td>` +
        `<td class="l"><div class="tbar"><i style="width:${t.score}%;background:${heatColor((t.score - 50) / 50)}"></i><b>${t.score}</b> <small>${CONFIG.tempLabel(t.score)}</small></div></td>` +
        `<td>${t.v3.toFixed(0)}건</td><td class="${U.cls(t.vol)}">${U.pct(t.vol * 100, 0)}</td><td class="${U.cls(t.price)}">${t.price == null ? '-' : U.pct(t.price * 100)}</td>` +
        `<td>${t.high == null ? '<small>거래 적음</small>' : (t.high * 100).toFixed(0) + '%'}<small>${x.nh90}/${x.n90}건</small></td><td>${Kit.spark(x.v.slice(-13, -1))}</td></tr>`).join('')
        : '<tr><td colspan="7" style="color:var(--sub);padding:20px">점수를 계산할 만큼 자료가 쌓인 지역이 없습니다.</td></tr>') + '</tbody>';
  }
  function excel() {
    const rows = tempRows();
    if (!rows.length) return U.toast('내려받을 내용이 없습니다.');
    U.download(`지역온도_${U.stamp()}`, [{ name: '온도 점수', rows: [['시도', '시군구', '온도 점수', '구분', '최근 3개월 월평균 거래', '거래량 변화(%)', '가격 변화(%)', '신고가 비율(%)', '2020년 이후 수집 완료'],
      ...rows.map(({ r, x, t }) => [r[1], r[2], t.score, CONFIG.tempLabel(t.score), +t.v3.toFixed(1), +(t.vol * 100).toFixed(1), t.price == null ? '' : +(t.price * 100).toFixed(2), t.high == null ? '' : +(t.high * 100).toFixed(1), x.full ? 'O' : '수집 중'])] }]);
  }

  /* ── 히트맵 ── */
  /** -1(파랑) ~ 0 ~ +1(빨강) → 색 */
  function heatColor(v) {
    if (v == null || isNaN(v)) return 'transparent';
    const a = Math.min(1, Math.abs(v));
    return v >= 0 ? `rgba(255,92,92,${(0.12 + a * 0.6).toFixed(2)})` : `rgba(79,156,255,${(0.12 + a * 0.6).toFixed(2)})`;
  }
  const norm = (s) => String(s).replace(/[^가-힣0-9A-Za-z]/g, '');
  /** 우리 지역 → R-ONE 지역 이름 찾기 (예: 경기도 / 안양시 동안구 → "경기>안양시>동안구") */
  function roneName(reg, kindKey) {
    if (!rone || !rone[kindKey]) return null;
    roneMap = roneMap || {};
    const ck = kindKey + reg[0];
    if (ck in roneMap) return roneMap[ck];
    const short = SHORT[reg[1]] || reg[1], sgg = norm(reg[2]);
    const cand = Object.keys(rone[kindKey]).filter(n => { const x = norm(n); return x.endsWith(sgg) && (x.includes(short) || x.includes(norm(reg[1]))); })
      .sort((a, b) => a.length - b.length);
    return (roneMap[ck] = cand[0] || null);
  }
  function heat() {
    const metric = $('mkMetric').value, list = scoped();
    const isRone = metric === 'rs' || metric === 'rr', rk = metric === 'rs' ? 'sale' : 'rent';
    let months = sig.months.slice(-12), rows = [], weeksHead = null;
    const mom = (arr) => arr.map((v, i) => (i && v != null && arr[i - 1] ? (v / arr[i - 1] - 1) * 100 : null));
    if (metric === 'ws' || metric === 'wr') {
      const k = metric === 'ws' ? 'sale' : 'rent'; if (!rw) { $('mkHeatNote').textContent = more ? '부동산원 주간 지수가 아직 없어요. 자료 저장소를 새 파일로 바꾸면 매주 자동으로 채워져요. 그동안은 R-ONE 월 지수를 골라 보세요.' : '읽는 중이에요…'; $('mkHeat').innerHTML = ''; return; }
      weeksHead = rw.weeks.slice(-12); months = weeksHead; rows = list.map(r => { const n = nameIn(rw[k], 'w' + k, r); return n ? { r, vals: mom(rw[k][n].slice(-13)).slice(-12), kind: 'pct', full: 0.3 } : null; }).filter(Boolean);
      $('mkHeatNote').textContent = `한국부동산원 주간 아파트 ${k === 'sale' ? '매매' : '전세'}가격지수의 전주 대비 변동률(%)입니다. 빨강 = 상승, 파랑 = 하락.`;
    } else if (metric === 'wol') {
      if (!wol || !wol.r) { $('mkHeatNote').textContent = more ? '월세 건수 자료가 아직 없어요. 자료 저장소를 새 파일로 바꾸면 자동 수집 때 함께 세요.' : '읽는 중이에요…'; $('mkHeat').innerHTML = ''; return; }
      rows = list.map(r => { const w = wol.r[r[0]]; return w ? { r, vals: months.map(m => { const v = w[m]; return v && v[0] + v[1] >= 10 ? v[1] / (v[0] + v[1]) * 100 : null; }), kind: 'share' } : null; }).filter(Boolean);
      $('mkHeatNote').textContent = '그 달에 신고된 아파트 전월세 계약 가운데 월세(보증금 있는 월세 포함)의 비중입니다. 높아질수록 전세가 줄고 월세로 바뀌는 지역이에요. 10건 미만인 달은 비워 둡니다. 맨 오른쪽(이번 달)은 신고가 덜 끝났습니다.';
    } else if (isRone) {
      if (!rone || !Object.keys(rone[rk] || {}).length) { $('mkHeatNote').innerHTML = 'R-ONE 자료가 아직 없습니다. <b>가이드·설정 → 점검</b>에서 상태를 확인하세요.'; $('mkHeat').innerHTML = ''; return; }
      const all = new Set(); list.forEach(r => { const n = roneName(r, rk); if (n) rone[rk][n].forEach(([ym]) => all.add(ym)); });
      months = [...all].sort((a, b) => a - b).slice(-12);
      rows = list.map(r => { const n = roneName(r, rk); if (!n) return null; const m = new Map(rone[rk][n]); const ext = [...all].sort((a, b) => a - b).slice(-13).map(ym => m.get(ym) ?? null); return { r, vals: mom(ext).slice(-months.length), kind: 'pct', full: 0.8 }; }).filter(Boolean);
      $('mkHeatNote').textContent = `한국부동산원 아파트 ${rk === 'sale' ? '매매' : '전세'}가격지수의 전월 대비 변동률(%)입니다. 빨강 = 상승, 파랑 = 하락. (기준 ${rone.asOf})`;
    } else if (metric === 'p') {
      rows = list.map(r => { const x = sig.regions[r[0]]; return { r, vals: mom(x.p.slice(-13)), kind: 'pct', full: 4, part: !x.full }; });
      $('mkHeatNote').textContent = '그 달에 거래된 아파트의 ㎡당 가격 중앙값이 전달보다 얼마나 변했는지(%)입니다. 그 달에 어떤 집이 팔렸느냐에 따라 출렁이므로 흐름만 보세요. 거래 5건 미만인 달은 비워 둡니다. 맨 오른쪽(이번 달)은 집계 중입니다.';
    } else {
      rows = list.map(r => { const x = sig.regions[r[0]]; return { r, vals: x[metric].slice(-12), kind: 'cnt', part: !x.full }; });
      $('mkHeatNote').textContent = `${metric === 'v' ? '매매' : '전세'} 거래 건수입니다. 색이 진할수록 그 지역의 12개월 중 거래가 많았던 달입니다. 맨 오른쪽(이번 달)은 신고가 덜 끝나 적게 보입니다.`;
    }
    $('mkHeat').innerHTML = '<thead><tr><th class="l">지역</th>' + months.map((m, i) => `<th>${weeksHead ? `${Math.floor(m / 100) % 100}/${m % 100}` : Kit.ymText(m)}${!isRone && !weeksHead && i === months.length - 1 ? '<small>집계 중</small>' : ''}</th>`).join('') + '</tr></thead><tbody>' +
      (rows.length ? rows.map(o => {
        const max = Math.max(1, ...o.vals.filter(v => v != null));
        return `<tr><td class="l">${U.esc(SHORT[o.r[1]] || o.r[1])} ${U.esc(o.r[2])}${o.part ? ' <span class="tag prov">수집 중</span>' : ''}</td>` + o.vals.map(v => (v == null ? '<td class="none">·</td>'
          : o.kind === 'share' ? `<td style="background:rgba(245,167,66,${Math.max(0, Math.min(.7, (v - 25) / 55 * .7)).toFixed(2)})">${v.toFixed(0)}%</td>` : o.kind === 'cnt' ? `<td style="background:rgba(79,156,255,${(v / max * 0.7).toFixed(2)})">${v.toLocaleString()}</td>` : `<td style="background:${heatColor(v / o.full)}">${v > 0 ? '+' : ''}${v.toFixed(o.full < 1 ? 2 : 1)}</td>`)).join('') + '</tr>';
      }).join('') : `<tr><td colspan="${months.length + 1}" style="color:var(--sub);padding:20px">보여 줄 지역이 없습니다.</td></tr>`) + '</tbody>';
  }

  /* ── 가격지수 흐름 (R-ONE + KB) ── */
  function fillIndexRegions() {
    const cur = $('mkIdxRegion').value, list = scoped();
    $('mkIdxRegion').innerHTML = '<option value="">(R-ONE 지역 고르기)</option>' + list.map(r => `<option value="${r[0]}">${U.esc(SHORT[r[1]] || r[1])} ${U.esc(r[2])}</option>`).join('');
    $('mkIdxRegion').value = list.some(r => r[0] === cur) ? cur : (list[0]?.[0] || '');
    // R-ONE 에 있는 지역 이름을 그대로 고르기 (전국·시도·권역 포함). 여러 개를 Ctrl/⌘ 로 함께 고를 수 있음
    const names = [...new Set([...Object.keys(rone?.sale || {}), ...Object.keys(rone?.rent || {})])].sort((a, b) => a.split('>').length - b.split('>').length || a.localeCompare(b, 'ko'));
    const keep = new Set([...$('mkIdxNames').selectedOptions].map(o => o.value));
    $('mkIdxNames').innerHTML = names.map(n => `<option value="${U.esc(n)}" ${keep.has(n) ? 'selected' : ''}>${U.esc(n.replace(/>/g, ' '))}</option>`).join('');
  }
  function indexChart() {
    const css = getComputedStyle(document.documentElement), col = (n) => css.getPropertyValue(n).trim();
    const reg = regions.find(r => r[0] === $('mkIdxRegion').value), sets = [], notes = [];
    const toX = (ym, day = 15) => Math.floor(ym / 100) * 12 + (ym % 100 - 1) + day / 31;
    const want = $('mkIdxKind').value, span = +$('mkIdxSpan').value, rebase = $('mkIdxBase').checked;
    const kinds = [['sale', '매매지수', '--accent'], ['rent', '전세지수', '--rent']].filter(k => want === 'both' || want === k[0]);
    const nowYm = new Date().getFullYear() * 100 + new Date().getMonth() + 1, fromYm = span ? (Math.floor(nowYm / 100) * 12 + nowYm % 100 - 1 - span) : 0;
    const cutW = (arr) => { const a = arr.filter(([d]) => !span || Math.floor(d / 10000) * 12 + Math.floor(d / 100) % 100 - 1 >= fromYm); const b0 = a[0]?.[1]; return a.map(([d, v]) => ({ x: toX(Math.floor(d / 100), d % 100), y: rebase && b0 ? +(v / b0 * 100).toFixed(2) : v })); };
    const cut = (arr) => { const a = arr.filter(([ym]) => !span || Math.floor(ym / 100) * 12 + ym % 100 - 1 >= fromYm); const b0 = a[0]?.[1]; return a.map(([ym, v]) => ({ x: toX(ym), y: rebase && b0 ? +(v / b0 * 100).toFixed(2) : v })); };
    const picked = [...$('mkIdxNames').selectedOptions].map(o => o.value), PAL = ['#ff9500', '#af52de', '#5ac8fa', '#ff2d55', '#ffcc00', '#30d158', '#64d2ff', '#bf5af2'];
    let pi = 0;
    if (rone) for (const n of picked) for (const [k, name] of kinds) {             // 직접 고른 지역들
      if (!rone[k]?.[n]) continue; const c = PAL[pi++ % PAL.length];
      sets.push({ label: `${n.replace(/>/g, ' ')} ${name}`, data: cut(rone[k][n]), borderColor: c, backgroundColor: c, borderWidth: 2, pointRadius: 0, tension: 0.2, borderDash: k === 'rent' ? [6, 3] : [] });
    }
    if (reg && rone) {
      const wkU = $('mkIdxUnit').value === 'w' && rw;
      for (const [k, name, c] of kinds) {
        if (wkU) { const n = nameIn(rw[k], 'w' + k, reg); if (n) sets.push({ label: `부동산원 주간 ${name} (${n.replace(/>/g, ' ')})`, data: cutW(rw.weeks.map((d, i) => [d, rw[k][n][i]]).filter(x => x[1] != null)), borderColor: col(c), backgroundColor: col(c), borderWidth: 2, pointRadius: 0, tension: 0.2 }); continue; }
        const n = roneName(reg, k);
        if (n && !picked.includes(n)) sets.push({ label: `R-ONE ${name} (${n})`, data: cut(rone[k][n]), borderColor: col(c), backgroundColor: col(c), borderWidth: 2, pointRadius: 0, tension: 0.2 });
      }
      if ($('mkIdxUnit').value === 'w') notes.push(rw ? `부동산원 주간 지수 (기준 ${ymdText(rw.last)})` : '부동산원 주간 자료가 아직 없어 월 지수로 그렸어요');
      if (rebase) notes.push('기간의 첫 달을 100으로 맞춰 견줍니다');
      if (!sets.length) notes.push(`R-ONE 에서 "${reg[2]}" 지역을 찾지 못했습니다. (R-ONE 은 시·구 단위 일부만 제공합니다)`);
    } else if (!rone) notes.push('R-ONE 자료가 아직 없습니다. 점검 화면(가이드·설정)에서 상태를 볼 수 있습니다.');
    if (kbw && $('kbwShow').checked) {                                          // KB 지수 (주간 또는 월 평균)
      const weekly = $('kbwUnit').value === 'w';
      const KP = ['#34c759', '#ffd60a', '#0a84ff', '#ff6482', '#bf5af2', '#ff9f0a'], names = [];
      if (reg) { const k = `${reg[1]} ${reg[2]}`; if (kbw.keys.includes(k)) names.push(k); }
      for (const o of $('kbwNames').selectedOptions) if (!names.includes(o.value)) names.push(o.value);
      let ki = 0;
      for (const n of names) for (const [k, name] of kinds) {
        const arr = (weekly ? kbw['w' + k] : kbw[k])?.[n]; if (!arr) continue;
        const c = KP[ki++ % KP.length];
        const pts = weekly ? cutW(kbw.weeks.map((d, i) => [d, arr[i]]).filter(x => x[1] != null)) : cut(kbw.months.map((m, i) => [m, arr[i]]).filter(x => x[1] != null));
        sets.push({ label: `KB ${name}${weekly ? ' 주간' : ''} (${n})`, data: pts, borderColor: c, backgroundColor: c, borderWidth: 2, pointRadius: 0, tension: 0.2, borderDash: [2, 3] });
      }
      notes.push(`KB 자료: ${kbw.file} (${kbw.local ? kbw.at + ' 이 브라우저에 올림' : '저장소 자동 변환 ' + kbw.updated}, 기준 ${ymdText(kbw.last)})` + (weekly ? ' · 주간은 최근 3년까지' : ''));
      if (reg && !kbw.keys.includes(`${reg[1]} ${reg[2]}`)) notes.push(`KB 에서 "${reg[2]}" 지역을 찾지 못했습니다 (위 KB 지역 목록에서 직접 고를 수 있습니다)`);
    }
    const kb = Store.get(KBKEY, null);
    if (kb && kb.sel && kb.cols[kb.sel]) {
      sets.push({ label: `KB ${kb.sheet} · ${kb.sel}`, data: kb.cols[kb.sel].map(([d, v]) => ({ x: toX(Math.floor(d / 100), d % 100), y: v })), borderColor: col('--c3') || '#34c759', backgroundColor: col('--c3') || '#34c759', borderWidth: 2, pointRadius: 0, tension: 0.2, borderDash: [5, 3] });
      notes.push(`KB 자료: ${kb.file} (${kb.at} 올림)`);
    }
    $('mkIdxNote').textContent = notes.join(' · ');
    if (chart) chart.destroy();
    chart = new Chart($('mkIdxChart'), { type: 'line', data: { datasets: sets },
      options: { responsive: true, maintainAspectRatio: false, animation: false, interaction: { mode: 'nearest', intersect: false },
        scales: { x: { type: 'linear', ticks: { color: col('--sub'), callback: (v) => `${String(Math.floor(v / 12)).slice(2)}.${String(Math.floor(v % 12) + 1).padStart(2, '0')}`, stepSize: 6 }, grid: { color: col('--line') } },
          y: { ticks: { color: col('--sub') }, grid: { color: col('--line') } } },
        plugins: { ckCross: true, ckEnd: { dec: 1 }, legend: { labels: { color: col('--text') } }, tooltip: { callbacks: { title: (items) => { const v = items[0].parsed.x; return `${Math.floor(v / 12)}년 ${Math.floor(v % 12) + 1}월`; } } } } } });
  }

  /* ── KB 엑셀: 날짜가 세로, 지역이 가로로 놓인 표를 읽음 ── */
  const isDate = (v) => v instanceof Date || (typeof v === 'number' && v > 30000 && v < 60000) || (typeof v === 'string' && /^\s*(19|20)\d{2}\s*[.\-\/년]\s*\d{1,2}/.test(v));
  function toYmd(v) {
    if (v instanceof Date) { const t = new Date(v.getTime() + 12 * 3600e3); return t.getFullYear() * 10000 + (t.getMonth() + 1) * 100 + t.getDate(); }   // 엑셀 날짜가 전날 23:59 로 읽히는 문제 보정
    if (typeof v === 'number') { const d = new Date(Math.round((v - 25569) * 864e5)); return d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate(); }
    const m = String(v).match(/((?:19|20)\d{2})\D+(\d{1,2})(?:\D+(\d{1,2}))?/);
    return m ? +m[1] * 10000 + +m[2] * 100 + (+m[3] || 15) : 0;
  }
  function kbRead(e) {
    const file = e.target.files[0];
    if (!file) return;
    const fr = new FileReader();
    fr.onload = async () => {
      try { await needXLSX(); } catch (err) { return U.toast(err.message); }
      try {
        kbBook = { file: file.name, wb: XLSX.read(fr.result, { type: 'array', cellDates: true }) };
        const names = kbBook.wb.SheetNames;
        $('kbSheet').innerHTML = names.map(n => `<option>${U.esc(n)}</option>`).join('');
        const guess = names.find(n => /매매/.test(n) && /아파트|APT/i.test(n)) || names.find(n => /매매/.test(n)) || names[0];
        $('kbSheet').value = guess;
        kbPickSheet();
      } catch (err) { console.error(err); U.toast('엑셀 파일을 읽지 못했습니다: ' + (err.message || err)); }
    };
    fr.readAsArrayBuffer(file);
    e.target.value = '';
  }
  function kbPickSheet() {
    if (!kbBook) return;
    const sheet = $('kbSheet').value, rows = XLSX.utils.sheet_to_json(kbBook.wb.Sheets[sheet], { header: 1, raw: true, defval: null });
    const r0 = rows.findIndex((r, i) => i > 0 && r && isDate(r[0]));
    if (r0 < 1) return U.toast('이 시트에서 날짜 줄을 찾지 못했습니다. 다른 시트를 골라 보세요. (첫 열이 날짜인 표여야 합니다)');
    const head = rows.slice(0, r0), width = Math.max(...rows.slice(0, r0 + 3).map(r => (r || []).length)), cols = {};
    const data = rows.slice(r0).filter(r => r && isDate(r[0])).slice(-130);
    for (let c = 1; c < width; c++) {
      let name = '';
      for (const h of head) { const v = h?.[c]; if (typeof v === 'string' && v.trim()) name = v.replace(/\s+/g, ' ').trim(); }
      if (!name) continue;
      const series = data.map(r => [toYmd(r[0]), typeof r[c] === 'number' ? +r[c].toFixed(3) : null]).filter(x => x[0] && x[1] != null);
      if (series.length < 3) continue;
      let key = name, k = 2; while (cols[key]) key = `${name} (${k++})`;
      cols[key] = series;
    }
    if (!Object.keys(cols).length) return U.toast('이 시트에서 숫자 열을 찾지 못했습니다.');
    const old = Store.get(KBKEY, null), t = new Date();
    const kb = { file: kbBook.file, sheet, at: `${t.getMonth() + 1}/${t.getDate()}`, cols, sel: old?.sel && cols[old.sel] ? old.sel : Object.keys(cols)[0] };
    if (!Store.set(KBKEY, kb)) return;
    kbFill(); indexChart();
    U.toast(`KB 자료 ${Object.keys(cols).length}개 지역(열)을 읽었습니다.`);
  }
  function kbFill() {
    const kb = Store.get(KBKEY, null);
    $('kbCol').innerHTML = kb ? Object.keys(kb.cols).map(n => `<option>${U.esc(n)}</option>`).join('') : '';
    if (kb) { $('kbCol').value = kb.sel; if (!kbBook) $('kbSheet').innerHTML = `<option>${U.esc(kb.sheet)}</option>`; }
    $('btnKbClear').hidden = !kb;
  }

  /* ── KB 주간 시계열 (3.매매지수 · 4.전세지수): 날짜 세로 · 지역 가로 → 월 평균 지수 ── */
  const KB_SIDO = { 서울특별시: '서울특별시', 부산광역시: '부산광역시', 대구광역시: '대구광역시', 인천광역시: '인천광역시', '(구)광주광역시': '광주광역시', 대전광역시: '대전광역시', 울산광역시: '울산광역시',
    세종특별자치시: '세종특별자치시', 경기도: '경기도', 강원특별자치도: '강원특별자치도', 충청북도: '충청북도', 충청남도: '충청남도', 전북특별자치도: '전북특별자치도', '(구)전라남도': '전라남도',
    경상북도: '경상북도', 경상남도: '경상남도', 제주특별자치도: '제주특별자치도' };
  /** 헤더(구분 줄)로 열마다 "시도 [시] 구" 이름을 만듦. 중구·동구·서구처럼 이름이 겹쳐도 시도·시 단위로 구분됨. 묶음 열(전국·6개광역시 등)은 null */
  function kbwKeys(head) {
    const out = []; let sido = '', city = '';
    const names = head.map(h => (h == null ? '' : String(h).replace(/\s+/g, ' ').trim()));
    for (let c = 0; c < names.length; c++) {
      const n = names[c]; let key = null;
      if (c === 0 || !n) { out.push(null); continue; }
      if (KB_SIDO[n]) { sido = KB_SIDO[n]; city = ''; key = sido; }
      else if (/^(전국|강북14개구|강남11개구|\d개광역시|수도권|기타지방|제주도|전남광주통합특별시)$/.test(n)) key = null;
      else if (!sido) key = null;
      else if (/시$/.test(n) && /구$/.test(names[c + 1] || '') && !/(남구|북구|동구|서구|중구)$/.test(n)) { city = n; key = `${sido} ${n}`; }
      else if (/시$|군$/.test(n)) { city = ''; key = `${sido} ${n}`; }
      else key = `${sido} ${city ? city + ' ' : ''}${n}`;
      out.push(key);
    }
    return out;
  }
  function kbwSheet(wb, re) {
    const name = wb.SheetNames.find(n => re.test(n) && !/증감/.test(n));
    if (!name) return null;
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: null });
    const r0 = rows.findIndex((r, i) => i > 0 && r && isDate(r[0]));
    if (r0 < 2) return null;
    const keys = kbwKeys(rows[1] || rows[r0 - 1]), weekly = new Map();   // 날짜 → 열별 값
    for (const r of rows.slice(r0)) {
      if (!r || !isDate(r[0])) continue;
      const d = toYmd(r[0]); if (!d) continue;
      const v = []; for (let c = 1; c < keys.length; c++) if (keys[c] && typeof r[c] === 'number') v[c] = r[c];
      weekly.set(d, v);
    }
    return { keys, weekly };
  }
  /** 엑셀 → { weeks, months, sale/rent(월 평균), wsale/wrent(주간), keys, last } — scripts/kb_weekly.py 와 같은 모양 */
  function kbwParse(wb, file) {
    const S = kbwSheet(wb, /매매.*지수/), R = kbwSheet(wb, /전세.*지수/);
    if (!S && !R) return null;
    const days = [...new Set([...(S?.weekly.keys() || []), ...(R?.weekly.keys() || [])])].sort((a, b) => a - b);
    const weeks = days.slice(-156), months = [...new Set(days.map(d => Math.floor(d / 100)))].slice(-150);
    const t = new Date();
    const out = { file, at: `${t.getMonth() + 1}/${t.getDate()}`, local: true, last: days[days.length - 1], weeks, months, sale: {}, rent: {}, wsale: {}, wrent: {}, keys: [] };
    for (const [k, X] of [['sale', S], ['rent', R]]) if (X) {
      const byM = new Map(); for (const [d, v] of X.weekly) { const m = Math.floor(d / 100); if (!byM.has(m)) byM.set(m, []); byM.get(m).push(v); }
      X.keys.forEach((key, c) => {
        if (!key || out[k][key]) return;                                    // 같은 이름이 또 나오면 처음 것을 유지
        const mon = months.map(m => { const a = (byM.get(m) || []).map(v => v[c]).filter(x => x != null); return a.length ? +(a.reduce((p, q) => p + q, 0) / a.length).toFixed(2) : null; });
        if (mon.filter(v => v != null).length < 3) return;
        out[k][key] = mon; out['w' + k][key] = weeks.map(d => { const x = X.weekly.get(d)?.[c]; return x == null ? null : +x.toFixed(2); });
        if (!out.keys.includes(key)) out.keys.push(key);
      });
    }
    return out;
  }
  /** 쓸 KB 자료: 저장소 자동 변환본(data/kb_weekly.json)과 이 브라우저에 올린 것 중 더 최근 것 */
  let kbServer;
  async function kbData() {
    if (kbServer === undefined) kbServer = (Data.kbWeekly ? await Data.kbWeekly() : null) || null;
    const loc = Store.get(KBWKEY, null), okLoc = loc && loc.weeks ? loc : null;          // 예전(월 평균만) 형식은 무시
    if (okLoc && (!kbServer || okLoc.last > kbServer.last)) return okLoc;
    return kbServer || okLoc;
  }
  let kbw = null;                                                           // 지금 쓰는 KB 자료 (차트·신호표가 같이 씀)
  function kbwRead(e) {
    const file = e.target.files[0]; if (!file) return;
    const fr = new FileReader();
    fr.onload = async () => {
      try { await needXLSX(); } catch (err) { return U.toast(err.message); }
      try {
        const wb = XLSX.read(fr.result, { type: 'array', cellDates: true }), kb = kbwParse(wb, file.name);
        if (!kb) return U.toast('"3.매매지수" / "4.전세지수" 시트를 찾지 못했습니다. KB 주간 시계열 파일이 맞는지 확인해 주세요.');
        if (!Store.set(KBWKEY, kb)) return;
        kbwFill().then(indexChart);
        U.toast(`KB 주간 자료 ${kb.keys.length}개 지역을 월 평균으로 저장했습니다. (기준 ${kb.last})`);
      } catch (err) { console.error(err); U.toast('엑셀 파일을 읽지 못했습니다: ' + (err.message || err)); }
    };
    fr.readAsArrayBuffer(file); e.target.value = '';
  }
  const ymdText = (d) => d ? `${String(d).slice(0, 4)}.${String(d).slice(4, 6)}.${String(d).slice(6, 8)}` : '';
  async function kbwFill() {
    kbw = await kbData();
    const kb = kbw, keep = new Set([...$('kbwNames').selectedOptions].map(o => o.value));
    $('kbwNames').innerHTML = kb ? kb.keys.map(n => `<option value="${U.esc(n)}" ${keep.has(n) ? 'selected' : ''}>${U.esc(n)}</option>`).join('') : '';
    $('btnKbwClear').hidden = $('btnKbwJson').hidden = !Store.get(KBWKEY, null);
    if (kb) {
      kbSignals();
      const have = new Set(kb.keys), miss = regions.filter(r => !have.has(`${r[1]} ${r[2]}`)).length;
      $('kbwNote').textContent = `${kb.local ? '이 브라우저에 올린 자료' : '저장소 자동 변환 자료(' + kb.updated + ')'} · ${kb.file} · 지역 ${kb.keys.length}개 · 주간 ${kb.weeks.length}주 · 월 평균 ${kb.months.length}개월 (기준 ${ymdText(kb.last)}) · 이 대시보드 지역 중 KB 에서 못 찾은 곳 ${miss}곳 (KB 는 주요 시·구만 제공해 군 단위는 없습니다). KB 지수는 2026.1.12 = 100 기준이라 R-ONE 과 견줄 때는 [첫 달 = 100] 을 켜세요.`;
    }
  }

  /** 지역 하나의 주간 신호: 이번 주·4주·12주 변동률(%), 연속 상승/하락 주 수 */
  function kbStat(kb, key) {
    const one = (arr) => {
      if (!arr) return null;
      const a = arr.filter(v => v != null); if (a.length < 13) return null;
      const n = a.length, ch = (k) => +((a[n - 1] / a[n - 1 - k] - 1) * 100).toFixed(2);
      let streak = 0; for (let i = n - 1; i > 0; i--) { const d = a[i] - a[i - 1]; if (d > 0 && streak >= 0) streak++; else if (d < 0 && streak <= 0) streak--; else break; }
      return { w1: ch(1), w4: ch(4), w12: ch(12), streak, v: a[n - 1] };
    };
    return { s: one(kb.wsale[key]), r: one(kb.wrent[key]) };
  }
  let kbsSort = '-s.w4';
  function kbSignals() {
    const kb = kbw, sc = $('kbsScope');
    if (!kb) { $('kbsTable').innerHTML = '<tbody><tr><td class="hint" style="padding:16px">KB 자료가 없습니다. 위에서 엑셀을 고르면 이 브라우저에서 볼 수 있어요.</td></tr></tbody>'; $('kbsAsOf').textContent = ''; return; }
    const sidos = [...new Set(kb.keys.map(k => k.split(' ')[0]))], cur = sc.value || Store.get('apt.kbsScope', '서울특별시');
    if (sc.options.length !== sidos.length + 2) sc.innerHTML = '<option value="*">전국 (시·도만)</option><option value="">전체 지역</option>' + sidos.map(x => `<option>${U.esc(x)}</option>`).join('');
    sc.value = [...sc.options].some(o => o.value === cur) ? cur : '서울특별시'; Store.set('apt.kbsScope', sc.value);
    const keys = kb.keys.filter(k => sc.value === '*' ? !k.includes(' ') : !sc.value || k === sc.value || k.startsWith(sc.value + ' '));
    const rows = keys.map(k => ({ k, ...kbStat(kb, k) })).filter(r => r.s || r.r);
    rows.forEach(r => { r.gap = r.s && r.r ? +(r.r.w4 - r.s.w4).toFixed(2) : null; });
    const get = (r, p) => p === 'gap' ? r.gap : p === 'k' ? null : p.split('.').reduce((o, x) => o?.[x], r);
    const desc = kbsSort.startsWith('-'), key = kbsSort.replace('-', '');
    rows.sort((a, b) => { if (key === 'k') return a.k.localeCompare(b.k, 'ko') * (desc ? -1 : 1); const x = get(a, key), y = get(b, key); if (x == null) return 1; if (y == null) return -1; return desc ? y - x : x - y; });
    const pct = (v) => v == null ? '<td class="none">·</td>' : `<td class="r ${v > 0 ? 'up' : v < 0 ? 'down' : ''}">${v > 0 ? '+' : ''}${v.toFixed(2)}%</td>`;
    const stk = (v) => v == null ? '<td class="none">·</td>' : `<td class="r ${v > 0 ? 'up' : v < 0 ? 'down' : ''}">${v > 0 ? v + '주 연속 ▲' : v < 0 ? -v + '주 연속 ▼' : '보합'}</td>`;
    const ar = (k) => key === k ? (desc ? ' ▼' : ' ▲') : '';
    const th = (k, t, tip) => `<th data-sort="${k}" style="cursor:pointer" title="${tip || '눌러서 정렬'}">${t}${ar(k)}</th>`;
    $('kbsTable').innerHTML = `<thead><tr><th rowspan="2" data-sort="k" style="cursor:pointer">지역${ar('k')}</th><th colspan="4">매매지수</th><th colspan="4">전세지수</th>${th('gap', '전세 강세', '최근 4주 전세 변동률 − 매매 변동률. 플러스면 전세가 더 빨리 올라 투자금이 줄어드는 쪽').replace('<th', '<th rowspan="2"')}</tr><tr>` +
      ['s', 'r'].map(x => th(x + '.w1', '이번 주') + th(x + '.w4', '4주') + th(x + '.w12', '12주') + th(x + '.streak', '연속')).join('') + '</tr></thead><tbody>' +
      rows.map(r => `<tr data-k="${U.esc(r.k)}" style="cursor:pointer" title="눌러서 아래 차트에 주간으로 그리기"><td class="l">${U.esc(r.k)}</td>${pct(r.s?.w1)}${pct(r.s?.w4)}${pct(r.s?.w12)}${stk(r.s?.streak)}${pct(r.r?.w1)}${pct(r.r?.w4)}${pct(r.r?.w12)}${stk(r.r?.streak)}${pct(r.gap)}</tr>`).join('') + '</tbody>';
    const kd = String(kb.last), old = Math.floor((Date.now() - new Date(+kd.slice(0, 4), +kd.slice(4, 6) - 1, +kd.slice(6, 8))) / 6048e5);
    $('kbsAsOf').textContent = `기준 ${ymdText(kb.last)} · ${rows.length}개 지역${old >= 3 ? ` · ${old}주째 새 KB 자료가 없어요. 위 [부동산원 주간 신호]가 매주 자동으로 새로워져요` : ''}`;
  }
  /** 다른 탭(투자금)에서 쓰는: 지역의 최근 4주 매매·전세 변동률(%). 매주 새로 받는 부동산원 주간이 있으면 그 값, 없으면 올려 둔 KB 주간 */
  let wkP = null;
  async function weekSrc() { return wkP || (wkP = Data.roneWeek().then(async w => { if (w && w.weeks && w.weeks.length > 4) return { src: '부동산원', last: w.last, w }; const kb = kbw || (kbw = await kbData()); return kb ? { src: 'KB', last: kb.last, kb } : null; })); }
  async function weekStatOf(code, sido, sgg) {
    const q = await weekSrc(); if (!q) return null; let s4 = null, r4 = null;
    if (q.w) { const r = [code, sido, sgg], a = nameIn(q.w.sale, 'wsale', r), b = nameIn(q.w.rent, 'wrent', r); s4 = a ? chg(q.w.sale[a], 4) : null; r4 = b ? chg(q.w.rent[b], 4) : null; }
    else if (q.kb.keys.includes(`${sido} ${sgg}`)) { const k = kbStat(q.kb, `${sido} ${sgg}`); s4 = k.s?.w4 ?? null; r4 = k.r?.w4 ?? null; }
    const f = (v) => (v == null ? null : +v.toFixed(2)); return { src: q.src, last: q.last, s4: f(s4), r4: f(r4), gap: s4 != null && r4 != null ? f(r4 - s4) : null };
  }

  /** 다른 탭(리포트)에서 쓰는: 지역코드 → 온도 점수 */
  async function tempOf(code) {
    sig = sig || await Data.signals();
    const x = sig?.regions[code];
    return x ? { ...temp(x), full: x.full } : null;
  }
  return { init, open, tempOf, weekStatOf };
})();
