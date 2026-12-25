/* ─────────────────────────────────────────────────────────
   naverlink.js — 🔗 네이버 단지 연결 (2026-12, 2단계)
   네이버부동산 단지 목록(아틀라스 수집 버튼 → "단지 목록" 파일)을 아틀라스 실거래 단지와 짝지어
   GitHub에 올릴 파일(data/naver/<지역코드>.json + data/naver/index.json)을 만듭니다.

   짝짓기 순서 (위에서 걸리면 그걸로 정함)
     ① 직접 정한 연결 (apt.naverLink.v1 · 기기 간 동기화 · 안전 보관 대상)
     ② 같은 동 + 같은 지번(본번-부번)            → 자동 연결 (지번)
     ③ 같은 동 + 이름 거의 같음 + 연식 ±1년       → 자동 연결 (이름)
     ④ 같은 시군구 + 이름 비슷                    → 확인 필요 (후보 3개)
     ⑤ 못 찾음                                    → 네이버에만 (분양권·실거래 없는 단지 등)
   · 한 네이버 단지에 아틀라스 단지 여러 개(옛 이름·새 이름)를 연결할 수 있음
   · 아틀라스 기록(트래킹 등)은 이 파일이 바꾸지 않습니다. 검색 교체·번호 붙이기는 다음 단계.
   파일 모양 (data/naver/41173.json)
     { v:1, code, asOf, n, items:[ { n:네이버번호, nm, t:'A01|B01|A04', d:법정동10자리, dn:동, j:지번, rd, x, y, hh, dc, ua, hf,
                                     p:[[평형번호, 전용, 공급, 타입이름, 세대수, 방, 욕실, 현관]], a:[[아틀라스코드, '동|지번|이름'], …], m:'j|n|u|' } ] }
   ───────────────────────────────────────────────────────── */
const NaverLink = (() => {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const LKEY = 'apt.naverLink.v1';                    // 직접 정한 연결 { 네이버번호: { a:[[code,key],…] } | { none:1 } }
  const COLLECTOR = '#atlas-collector';   // 가이드·설정 탭의 수집 버튼 카드
  const KIND = { A01: '아파트', B01: '분양권', A04: '재건축' };
  const HH_MIN = 200;

  /* ── 이름 맞추기 (검색 Finder 와 같은 표기 정리) ── */
  const BRAND = [
    [/e-?편한/g, '이편한'], [/이-편한/g, '이편한'], [/i-?park/g, '아이파크'], [/아이-파크/g, '아이파크'],
    [/sk-?view/g, 'sk뷰'], [/에스케이/g, 'sk'], [/sk-뷰/g, 'sk뷰'], [/the-?sharp|더#/g, '더샵'],
    [/hill-?state/g, '힐스테이트'], [/raemian/g, '래미안'], [/prugio/g, '푸르지오'], [/lotte-?castle/g, '롯데캐슬'], [/we'?ve/g, '위브'],
    [/(^|[^a-z])xi(?![a-z])/g, '$1자이'], [/맨숀/g, '맨션'], [/ⅰ/g, '1'], [/ⅱ/g, '2'], [/ⅲ/g, '3'],
  ];
  function norm(t) {
    let s = String(t || '').toLowerCase().replace(/\s+/g, '');
    for (const [re, to] of BRAND) s = s.replace(re, to);
    return s.replace(/아파트|apt|[·.,()\[\]_\-]/g, '').replace(/(\d+)차/g, '$1').replace(/(\d+)단지/g, '$1');
  }
  /** 이름 닮은 정도 0~1 (같으면 1, 한쪽이 다른 쪽을 품으면 0.9, 그 밖에는 두 글자씩 겹치는 비율) */
  function sim(a, b) {
    const x = norm(a), y = norm(b);
    if (!x || !y) return 0;
    if (x === y) return 1;
    if (Math.min(x.length, y.length) >= 3 && (x.includes(y) || y.includes(x))) return 0.9;   // 두 글자 이름(예: 캐슬)은 품기만으로 같다고 보지 않음
    const bg = (s) => { const m = new Map(); for (let i = 0; i < s.length - 1; i++) { const k = s.slice(i, i + 2); m.set(k, (m.get(k) || 0) + 1); } return m; };
    const A = bg(x), B = bg(y); let hit = 0;
    A.forEach((n, k) => { hit += Math.min(n, B.get(k) || 0); });
    return (2 * hit) / Math.max(1, (x.length - 1) + (y.length - 1));
  }
  const jnorm = (j) => String(j || '').replace(/\s+/g, '').replace(/외\d*필지|일원|일대|번지$/g, '').replace(/^0+/, '').replace(/-0+$/, '').replace(/-0*/, '-');
  const jmain = (j) => jnorm(j).replace(/^산/, '').split('-')[0];
  const year = (s) => { const m = String(s || '').match(/(19|20)\d\d/); return m ? +m[0] : null; };

  /* ── 기록 ── */
  const overrides = () => Store.get(LKEY, {});
  function setOverride(n, val) {
    const o = overrides();
    if (val == null) delete o[n]; else o[n] = val;
    Store.set(LKEY, o);
  }

  /* ── 아틀라스 쪽 단지 (지역코드 여러 개) ── */
  let bjdP = null;
  const bjd = () => bjdP || (bjdP = Data.json('bjd.json', { c: {}, alias: {} }));
  /** 네이버 지역코드 → 아틀라스에서 볼 지역코드들 (행정구역 개편: 새 코드 ↔ 옛 코드 모두) */
  async function atlasCodes(nCode) {
    const b = await bjd(), regs = await Kit.regions(), out = new Set();
    if (regs.has(nCode)) out.add(nCode);
    for (const [nw, olds] of Object.entries(b.alias || {})) {
      if (nw === nCode) olds.forEach(c => regs.has(c) && out.add(c));
      if (olds.includes(nCode) && regs.has(nw)) out.add(nw);
    }
    return [...out];
  }
  async function atlasOf(codes) {
    const names = await Data.names(), regs = await Kit.regions(), list = [];
    for (const code of codes) {
      const [idx, kp] = await Promise.all([Data.index(code), Data.kapt(code).catch(() => ({ m: {} }))]);
      const reg = regs.get(code) || [code, '', ''];
      for (const key of (names && names.r && names.r[code]) || []) {
        const p = Data.parseKey(key), k = kp && kp.m ? kp.m[key] : null;
        list.push({ code, key, sido: reg[1], sgg: reg[2], dong: p.dong, jibun: p.jibun, name: p.name, yr: (idx.c && idx.c[key]) || null, hh: k && k[0] ? +k[0] : null });
      }
    }
    return list;
  }

  /* ── 짝짓기 ── */
  const aid = (a) => a.code + '|' + a.key;
  function matchRegion(items, atlas) {
    const ov = overrides(), byDong = new Map();
    atlas.forEach(a => { const k = a.dong; if (!byDong.has(k)) byDong.set(k, []); byDong.get(k).push(a); });
    const res = items.map(it => {
      const o = ov[it.n];
      if (o) return { it, st: o.none ? 'none' : 'user', a: o.none ? [] : (o.a || []).map(([c, k]) => atlas.find(x => x.code === c && x.key === k) || { code: c, key: k, ...Data.parseKey(k) }), how: '직접' };
      const same = byDong.get(it.dn) || [], iy = year(it.ua);
      const jHit = same.filter(a => a.jibun && jnorm(a.jibun) === jnorm(it.j));
      if (jHit.length) {
        const good = jHit.filter(a => sim(a.name, it.nm) >= 0.3);
        return { it, st: 'auto', a: good.length ? good : jHit, how: '지번', score: Math.max(...jHit.map(a => sim(a.name, it.nm))) };
      }
      const nHit = same.filter(a => sim(a.name, it.nm) >= 0.85 && (!iy || !a.yr || Math.abs(a.yr - iy) <= 1));
      if (nHit.length) return { it, st: 'auto', a: nHit, how: '이름', score: Math.max(...nHit.map(a => sim(a.name, it.nm))) };
      const cand = atlas.map(a => {
        let s = sim(a.name, it.nm);
        if (a.dong === it.dn) s += 0.15;
        if (it.j && a.jibun && jmain(a.jibun) === jmain(it.j) && a.dong === it.dn) s += 0.3;
        if (iy && a.yr && Math.abs(a.yr - iy) <= 1) s += 0.1;
        return { a, s };
      }).filter(x => x.s >= 0.45).sort((x, y) => y.s - x.s).slice(0, 3);
      if (cand.length) return { it, st: 'check', a: [], cand: cand.map(x => x.a), how: '' };
      return { it, st: 'none', a: [], how: '' };
    });
    /* 같은 아틀라스 단지를 자동으로 두 곳 이상이 가져가면 이름이 더 닮은 쪽만 남김 (1단지·2단지가 같은 지번일 때 등) */
    const claim = new Map();
    res.forEach((r, i) => { if (r.st !== 'auto') return; r.a.forEach(a => { const k = aid(a), s = sim(a.name, r.it.nm); const c = claim.get(k); if (!c || s > c.s) claim.set(k, { i, s }); }); });
    res.forEach((r, i) => {
      if (r.st !== 'auto') return;
      const keep = r.a.filter(a => claim.get(aid(a)).i === i);
      if (keep.length) r.a = keep; else { r.cand = r.a; r.a = []; r.st = 'check'; }
    });
    const used = new Set(res.flatMap(r => r.a.map(aid)));
    const onlyAtlas = atlas.filter(a => !used.has(aid(a)));
    return { res, onlyAtlas };
  }

  /* ── 작업 상태 ── */
  let work = new Map();        // 지역코드 → { code, label, items, atlas, out, src, at }
  let cur = '', tab = 'check', big = true;
  async function addItems(code, items, src, at) {
    const codes = await atlasCodes(code), atlas = await atlasOf(codes.length ? codes : [code]);
    const regs = await Kit.regions(), reg = regs.get(code) || regs.get(codes[0]) || [code, '', code];
    const w = { code, label: `${reg[1]} ${reg[2]}`.trim(), items, atlas, src, at };
    w.out = matchRegion(items, atlas);
    work.set(code, w);
    return w;
  }
  function rematch(code) { const w = work.get(code); if (w) w.out = matchRegion(w.items, w.atlas); }
  async function openFiles(files) {
    let n = 0;
    for (const f of files) {
      let j; try { j = JSON.parse(await f.text()); } catch (e) { U.toast(`${f.name}: 읽을 수 없는 파일이에요.`); continue; }
      if (j && j.type === 'atlas-naver-complexes' && Array.isArray(j.items)) {
        const groups = new Map();
        j.items.forEach(it => { const c = String(it.d || '').slice(0, 5); if (!c) return; if (!groups.has(c)) groups.set(c, []); groups.get(c).push(it); });
        for (const [c, list] of groups) {
          const old = await Data.json(`naver/${c}.json`, null);       // 이미 올린 파일의 다른 단지도 지키기 (같은 번호는 새 것으로)
          const merged = new Map(((old && old.items) || []).map(x => [x.n, x])); list.forEach(x => merged.set(x.n, x));
          await addItems(c, [...merged.values()], f.name, j.local || j.at); n++;
        }
      } else if (j && j.v && Array.isArray(j.items) && j.code) { await addItems(j.code, j.items, f.name, j.asOf); n++; }
      else U.toast(`${f.name}: 아틀라스 수집 버튼의 "단지 목록" 파일이 아니에요.`);
    }
    if (n) { cur = [...work.keys()].pop(); tab = 'check'; }
    render();
  }
  async function openUploaded(code) {
    const j = await fetch(`${CONFIG.DATA_URL}/naver/${code}.json?t=${Date.now()}`, { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).catch(() => null);
    if (!j) return U.toast('올라간 파일을 읽지 못했어요.');
    await addItems(code, j.items, 'GitHub', j.asOf); cur = code; render();
  }

  /* ── 내보내기 ── */
  function regionFile(w) {
    const out = w.out.res.map(r => {
      const o = Object.assign({}, r.it); delete o.a; delete o.m;
      if (r.a.length) { o.a = r.a.map(a => [a.code, a.key]); o.m = r.st === 'user' ? 'u' : r.how === '지번' ? 'j' : 'n'; }
      return o;
    }).sort((x, y) => String(x.nm).localeCompare(String(y.nm), 'ko'));
    const t = new Date(), pad = (n) => String(n).padStart(2, '0');
    return { v: 1, code: w.code, label: w.label, asOf: `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`, n: out.length, linked: out.filter(x => x.a).length, items: out };
  }
  function saveFile(name, obj) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(obj)], { type: 'application/json' }));
    a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  async function exportAll() {
    if (!work.size) return U.toast('먼저 네이버 목록 파일을 여세요.');
    const idx = await fetch(`${CONFIG.DATA_URL}/naver/index.json?t=${Date.now()}`, { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).catch(() => null) || { v: 1, r: {} };
    let k = 0;
    for (const w of work.values()) {
      const f = regionFile(w);
      idx.r[w.code] = { label: w.label, n: f.n, linked: f.linked, big: f.items.filter(x => (x.hh || 0) >= HH_MIN).length, at: f.asOf };
      setTimeout(() => saveFile(`${w.code}.json`, f), 400 * k++);
    }
    idx.asOf = regionFile([...work.values()][0]).asOf;
    setTimeout(() => saveFile('index.json', idx), 400 * k);
    U.toast(`파일 ${k + 1}개를 받습니다. 모두 자료 저장소(apt-data)의 data/naver 폴더에 올리세요. (화면 저장소 apt-dashboard-pro 가 아니에요)`);
  }

  /* ── 화면 ── */
  function css() {
    if ($('nlCss')) return;
    const s = document.createElement('style'); s.id = 'nlCss';
    s.textContent = `
#nlModal .nlbox{width:min(980px,100%);max-height:92vh;overflow:auto}
#nlModal .nlsec{margin:10px 0;padding:10px 12px;border:1px solid var(--line);border-radius:10px}
#nlModal table{width:100%;border-collapse:collapse;font-size:13px}#nlModal td,#nlModal th{padding:5px 6px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}
#nlModal td.n,#nlModal th.n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
#nlModal .nlrow{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:6px}
#nlModal .nltabs{display:flex;gap:6px;flex-wrap:wrap;margin:8px 0}
#nlModal .nltabs button.on{background:var(--accent,#e5b84b);color:#111;border-color:transparent;font-weight:700}
#nlModal .sub{color:var(--muted,#9aa1a8);font-size:12px}
#nlModal select{max-width:100%;min-height:32px}
#nlModal .k{display:inline-block;border-radius:999px;padding:0 8px;font-size:11.5px;font-weight:700;border:1px solid var(--line)}
#nlModal .k-auto{color:#16a34a;border-color:rgba(34,197,94,.5)}#nlModal .k-check{color:#a16207;border-color:rgba(234,179,8,.6)}#nlModal .k-none{color:#9aa1a8}#nlModal .k-user{color:#2563eb;border-color:rgba(37,99,235,.5)}
#nlModal .meter{height:8px;border-radius:4px;background:var(--line);overflow:hidden;min-width:80px}#nlModal .meter i{display:block;height:100%;background:#16a34a}
`;
    document.head.appendChild(s);
  }
  function modal() {
    let m = $('nlModal'); if (m) return m;
    css();
    m = document.createElement('div'); m.className = 'modal'; m.id = 'nlModal'; m.hidden = true;
    m.addEventListener('click', onClick); m.addEventListener('change', onChange);
    document.body.appendChild(m);
    return m;
  }
  async function open() { const m = modal(); m.hidden = false; await render(); }
  const atxt = (a) => `${a.name} · ${a.dong} ${a.jibun}${a.yr ? ' · ' + a.yr : ''}${a.hh ? ' · ' + a.hh + '세대' : ''}`;
  const ntxt = (it) => `${it.dn || ''} ${it.j || ''}${year(it.ua) ? ' · ' + year(it.ua) : ''}${it.hh ? ' · ' + it.hh + '세대' : ''} · ${KIND[it.t] || it.t || ''}`;
  const nlink = (it) => `<a href="https://fin.land.naver.com/complexes/${encodeURIComponent(it.n)}" target="_blank" rel="noopener">${esc(it.nm)}</a>`;
  function options(w, it, list, selected) {
    const pool = list && list.length ? list : [];
    const extra = w.atlas.map(a => ({ a, s: sim(a.name, it.nm) + (a.dong === it.dn ? 0.15 : 0) })).sort((x, y) => y.s - x.s).slice(0, 12).map(x => x.a).filter(a => !pool.includes(a));
    const sel = new Set((selected || []).map(aid));
    return `<select data-pick="${esc(it.n)}"><option value="">— 고르세요 —</option>${pool.length ? `<optgroup label="후보">${pool.map(a => `<option value="${esc(aid(a))}" ${sel.has(aid(a)) ? 'selected' : ''}>${esc(atxt(a))}</option>`).join('')}</optgroup>` : ''}<optgroup label="같은 지역 비슷한 이름">${extra.map(a => `<option value="${esc(aid(a))}" ${sel.has(aid(a)) ? 'selected' : ''}>${esc(atxt(a))}</option>`).join('')}</optgroup><option value="__none">연결 안 함 (네이버에만 있는 단지)</option></select>`;
  }
  /* ── 목록이 없는 지역 (2026.12.24): 급한 순서로 — ① 내 기록이 있는 곳 ② 앞마당 판에서 켠 곳 ③ 앞마당 판에 있는 곳. 300세대 이상 단지 수는 실거래 요약(data/cx)에서 셈 ── */
  let missOnly = 1;
  async function missing(idx) {
    const have = new Set(Object.keys((idx && idx.r) || {})), regs = await Data.regions(), byName = new Map(regs.map(r => [`${r[1]}|${r[2]}`, r])), M = new Map();
    const put = (code, k, n = 1) => { code = String(code || '').slice(0, 5); if (!/^\d{5}$/.test(code) || have.has(code)) return; const o = M.get(code) || M.set(code, { code, mine: 0, on: 0, board: 0, big: null }).get(code); o[k] += n; };
    for (const x of Tracking.all()) put(x.code, 'mine'); for (const k of Object.keys(Store.get('apt.yard.v1', {}) || {})) put(k.split('|')[0], 'mine'); for (const k of Object.keys(Store.get('apt.land.v1', {}) || {})) put(k.split('|')[0], 'mine'); for (const v of Object.values(Store.get('apt.hold.v1', {}) || {})) put(v.code, 'mine');
    const groups = (typeof YardMap !== 'undefined' && YardMap.groups && YardMap.groups()) || (Store.get('apt.yardmap.v1', null) || {}).groups || []; for (const g of groups) for (const b of g.boxes || []) { const r = byName.get(`${b.sido}|${b.sgg}`); if (r) put(r[0], b.on ? 'on' : 'board'); }
    const list = [...M.values()], sds = [...new Set(list.map(o => o.code.slice(0, 2)))];
    for (const j of await Promise.all(sds.map(s => Data.cx(s).catch(() => null)))) { if (!j || !j.rows) continue; const c = new Map(); for (const r of j.rows) if (r[4] >= HH_MIN && M.has(r[0])) (c.get(r[0]) || c.set(r[0], new Set()).get(r[0])).add(r[1]); c.forEach((s, k) => { M.get(k).big = s.size; }); }
    const nm = new Map(regs.map(r => [r[0], `${r[1]} ${r[2]}`])); list.forEach(o => { o.label = nm.get(o.code) || o.code; });
    return list.sort((a, b) => (b.mine > 0) - (a.mine > 0) || (b.on > 0) - (a.on > 0) || (b.big || 0) - (a.big || 0));
  }
  async function missHtml(idx) {
    const L = await missing(idx).catch(e => { console.warn(e); return []; }); if (!L.length) return '';
    const top = missOnly ? L.slice(0, 12) : L;
    return `<div class="nlsec"><b>아직 목록이 없는 지역 ${L.length}곳</b> <span class="sub">— 앞마당 판과 내 기록에 있는 지역 가운데, 급한 순서예요</span>
      <p class="sub">목록이 없으면 한판정리의 [지역 전체 넣기]와 네이버 이름 맞추기를 쓸 수 없어요. 위 순서대로 지역마다 한 번만 모으면 되고, 단지가 새로 생기지 않는 한 다시 할 일은 없어요.</p>
      <table><tr><th>순서</th><th>지역</th><th class="n">내 기록</th><th>앞마당 판</th><th class="n">${HH_MIN}세대 이상 단지</th></tr>${top.map((o, i) => `<tr><td>${i + 1}</td><td><b>${esc(o.label)}</b></td><td class="n">${o.mine || '-'}</td><td>${o.on ? '켜 둔 곳' : o.board ? '있음' : '-'}</td><td class="n">${o.big == null ? '-' : o.big}</td></tr>`).join('')}</table>
      <div class="nlrow">${L.length > 12 ? `<button data-missall>${missOnly ? `모두 보기 (${L.length}곳)` : '앞 12곳만 보기'}</button>` : ''}<button data-misscopy="${esc(L.map((o, i) => `${i + 1}. ${o.label}`).join('\n'))}">📋 지역 이름 복사</button></div></div>`;
  }
  async function render() {
    const m = $('nlModal'); if (!m || m.hidden) return;
    const idx = await fetch(`${CONFIG.DATA_URL}/naver/index.json?t=${Math.floor(Date.now() / 60000)}`).then(r => (r.ok ? r.json() : null)).catch(() => null);
    const up = idx && idx.r ? Object.entries(idx.r) : [];
    const w = work.get(cur);
    let body = '';
    if (w) {
      const rs = w.out.res.filter(r => !big || (r.it.hh || 0) >= HH_MIN || r.st === 'user');
      const cnt = (s) => rs.filter(r => (s === 'auto' ? r.st === 'auto' || r.st === 'user' : r.st === s)).length;
      const onlyA = w.out.onlyAtlas.filter(a => !big || (a.hh || 0) >= HH_MIN);
      const linked = cnt('auto'), pct = rs.length ? Math.round(linked / rs.length * 100) : 0;
      const rows = tab === 'onlyA' ? '' : rs.filter(r => (tab === 'auto' ? r.st === 'auto' || r.st === 'user' : r.st === tab));
      body = `<div class="nlsec"><div class="nlrow"><b>${esc(w.label)}</b><span class="sub">${esc(w.code)} · 네이버 단지 ${w.items.length}개 · 아틀라스 실거래 단지 ${w.atlas.length}개 · ${esc(w.src || '')} ${esc(w.at || '')}</span></div>
        <div class="nlrow"><span>연결 <b>${linked}</b> / ${rs.length} (${pct}%)</span><span class="meter" style="flex:1"><i style="width:${pct}%"></i></span><label class="inline"><input type="checkbox" data-big ${big ? 'checked' : ''}> ${HH_MIN}세대 이상만 보기</label></div>
        <div class="nltabs"><button data-tab="check" class="${tab === 'check' ? 'on' : ''}">확인 필요 ${cnt('check')}</button><button data-tab="none" class="${tab === 'none' ? 'on' : ''}">네이버에만 ${cnt('none')}</button><button data-tab="auto" class="${tab === 'auto' ? 'on' : ''}">연결됨 ${linked}</button><button data-tab="onlyA" class="${tab === 'onlyA' ? 'on' : ''}">아틀라스에만 ${onlyA.length}</button></div>
        ${tab === 'onlyA'
          ? (onlyA.length ? `<p class="sub">네이버 목록에서 짝을 못 찾은 아틀라스 단지예요. 대부분 소규모·오래된 단지거나 네이버 이름이 많이 달라요. 연결하려면 [네이버에만] 칸에서 그 네이버 단지를 골라 이 단지를 지정하세요.</p><table>${onlyA.map(a => `<tr><td>${esc(a.name)}</td><td>${esc(a.dong)} ${esc(a.jibun)}</td><td class="n">${a.yr || ''}</td><td class="n">${a.hh ? a.hh + '세대' : ''}</td></tr>`).join('')}</table>` : '<p class="sub">없어요. 👍</p>')
          : (rows.length ? `<table><tr><th>네이버 단지</th><th>아틀라스 단지</th><th></th></tr>${rows.map(r => `<tr><td>${nlink(r.it)}<div class="sub">${esc(ntxt(r.it))}</div></td><td>${
              r.st === 'auto' || r.st === 'user'
                ? `${r.a.map(a => `<div>${esc(a.name)} <span class="sub">${esc(a.dong)} ${esc(a.jibun)}${a.yr ? ' · ' + a.yr : ''}</span></div>`).join('')}<span class="k ${r.st === 'user' ? 'k-user' : 'k-auto'}">${r.st === 'user' ? '직접 정함' : '자동 · ' + r.how}</span>`
                : options(w, r.it, r.cand, r.a)
            }</td><td class="n">${r.st === 'auto' ? `<button class="mini" data-change="${esc(r.it.n)}">바꾸기</button>` : ''}${r.st === 'user' ? `<button class="mini" data-reset="${esc(r.it.n)}">자동으로</button>` : ''}${r.st === 'check' ? '<span class="k k-check">확인</span>' : ''}</td></tr>`).join('')}</table>`
            : '<p class="sub">이 칸에는 단지가 없어요.</p>')}
      </div>`;
    }
    m.innerHTML = `<div class="modalbox nlbox">
      <div class="bar"><strong>🔗 네이버 단지 연결</strong><span class="grow"></span><button data-close>닫기</button></div>
      <p class="hint" style="margin:6px 0">네이버부동산 단지를 아틀라스 실거래 단지와 짝지어요. 대부분은 <b>지번</b>으로 자동 연결되고, 애매한 것만 직접 고르면 돼요. 정한 내용은 자동 저장되고 PC·휴대폰에 함께 동기화돼요.</p>
      <div class="nlsec"><b>순서</b>
        <ol class="hint" style="margin:6px 0 0 18px;padding:0;line-height:1.7">
          <li>네이버부동산에서 <a href="${COLLECTOR}">아틀라스 수집 버튼</a>의 <b>[단지 목록]</b>으로 지역을 모아 파일을 받아요.</li>
          <li>아래 <b>[네이버 목록 파일 열기]</b>로 그 파일을 열어요. (여러 개 한꺼번에 가능)</li>
          <li><b>확인 필요</b> 칸에서 맞는 단지를 골라요. 나머지는 확인만 해도 돼요.</li>
          <li><b>[GitHub용 파일 받기]</b>를 눌러 받은 파일(지역코드.json, index.json)을 자료 저장소(<b>apt-data</b>)의 <b>data/naver</b> 폴더에 올려요.</li>
        </ol>
        <div class="nlrow"><input type="file" id="nlFile" accept=".json,application/json" multiple hidden><button class="primary" data-openfile>📂 네이버 목록 파일 열기</button>
          <button data-export ${work.size ? '' : 'disabled'}>⬇ GitHub용 파일 받기 (${work.size}개 지역)</button></div>
      </div>
      ${work.size > 1 ? `<div class="nltabs">${[...work.values()].map(x => `<button data-region="${esc(x.code)}" class="${x.code === cur ? 'on' : ''}">${esc(x.label || x.code)}</button>`).join('')}</div>` : ''}
      ${body}
      ${await missHtml(idx)}
      <div class="nlsec"><b>이미 올린 지역</b> <span class="sub">— 자료 저장소(apt-data) data/naver 폴더 기준</span>
        ${up.length ? `<table><tr><th>지역</th><th class="n">네이버 단지</th><th class="n">연결</th><th class="n">${HH_MIN}세대 이상</th><th>날짜</th><th></th></tr>${up.sort((a, b) => String(a[1].label).localeCompare(String(b[1].label), 'ko')).map(([c, x]) => `<tr><td>${esc(x.label || c)}</td><td class="n">${x.n}</td><td class="n">${x.linked} (${x.n ? Math.round(x.linked / x.n * 100) : 0}%)</td><td class="n">${x.big ?? ''}</td><td>${esc(x.at || '')}</td><td><button class="mini" data-open-up="${esc(c)}">다시 보기</button></td></tr>`).join('')}</table>` : '<p class="sub">아직 없어요. 첫 지역을 올리면 여기에 보여요.</p>'}
      </div>
    </div>`;
    const fi = $('nlFile'); if (fi) fi.onchange = (e) => { const fs = [...e.target.files]; e.target.value = ''; if (fs.length) openFiles(fs); };
  }
  function onChange(e) {
    const t = e.target;
    if (t.dataset.big != null) { big = t.checked; return render(); }
    if (t.dataset.pick != null) {
      const n = t.dataset.pick, v = t.value; if (!v) return;
      if (v === '__none') setOverride(n, { none: 1 });
      else { const i = v.indexOf('|'); setOverride(n, { a: [[v.slice(0, i), v.slice(i + 1)]] }); }
      rematch(cur); render();
    }
  }
  function onClick(e) {
    const m = $('nlModal'), t = e.target;
    if (t === m || t.closest('[data-close]')) { m.hidden = true; return; }
    const b = t.closest('button'); if (!b) return;
    const d = b.dataset;
    if (d.tab) { tab = d.tab; return render(); }
    if (d.region) { cur = d.region; return render(); }
    if ('openfile' in d) { const fi = $('nlFile'); if (fi) fi.click(); return; }
    if ('export' in d) return exportAll();
    if ('missall' in d) { missOnly = missOnly ? 0 : 1; return render(); }
    if ('misscopy' in d) { navigator.clipboard.writeText(d.misscopy).then(() => U.toast('지역 이름을 복사했어요.')).catch(() => U.toast('복사하지 못했어요.')); return; }
    if (d.openUp) return openUploaded(d.openUp);
    if (d.reset) { setOverride(d.reset, null); rematch(cur); return render(); }
    if (d.change) {
      const w = work.get(cur), r = w && w.out.res.find(x => String(x.it.n) === d.change); if (!r) return;
      r.cand = r.a; r.st = 'check'; tab = 'check'; return render();
    }
  }

  /* ── [가이드·설정] 탭 패널 ── */
  function guidePanel() {
    const tabEl = $('tab-guide'); if (!tabEl || $('nlGuide')) return;
    const s = document.createElement('section'); s.className = 'panel'; s.id = 'nlGuide';
    s.innerHTML = '<div class="bar"><strong>🔗 네이버 단지 연결</strong><span class="grow"></span><button id="nlFill" title="시세트래킹·전수조사·랜드마크·1등뽑기 기록 중 네이버 번호가 없는 것에 붙여요">번호 붙이기</button><button id="nlOpen" class="primary">열기</button></div>' +
      `<p class="hint" style="margin:6px 0 0">네이버부동산 단지 목록을 아틀라스 실거래 단지와 짝지어요. <a href="${COLLECTOR}">아틀라스 수집 버튼</a>으로 모은 파일을 열고, 확인한 뒤 GitHub에 올리면 돼요.</p>`;
    tabEl.appendChild(s); $('nlOpen').onclick = open;
    $('nlFill').onclick = async () => { const r = await fillIds(); if (r && !(r.T + r.L + r.Y)) U.toast('네이버 번호를 붙일 기록이 더 없어요. (네이버 단지 목록이 올라간 지역의 기록만 붙일 수 있어요)'); };
  }

  /* ── (2-5) 기록에 네이버 번호 붙이기: 시세트래킹·전수조사·랜드마크·1등뽑기 (앞마당은 이 기록들을 그대로 씀)
     이미 번호가 있는 기록은 건드리지 않음 · 네이버 단지 목록(data/naver)이 올라간 지역만 · 켤 때 한 번 자동으로 */
  /** 1등뽑기 탭 파일(js/yard.js)을 아직 안 받았을 때: 저장된 기록에 바로 붙임 (Yard.fillNv 와 같은 규칙) */
  function fillYard() {
    const cx = Store.get('apt.yard.v1', {}) || {}; let n = 0;
    for (const [cid, c] of Object.entries(cx)) { if (!c || c.nv) continue; const v = Finder.nvNo(c.code || cid.slice(0, 5), c.key || cid.slice(6)); if (v) { c.nv = v; n++; } }
    if (n) Store.set('apt.yard.v1', cx);
    return n;
  }
  async function fillIds(quiet) {
    if (typeof Vault !== 'undefined' && Vault.isLocked && Vault.isLocked()) return null;
    if (typeof Finder === 'undefined') return null;
    if (quiet) {                                                      // 접속할 때 저절로: 번호 없는 기록이 있을 때만, 그 지역 파일만 받음 (2026.12.25: 예전엔 늘 전국 목록 4MB 로 검색표를 만들었음)
      const miss = noIds(); if (!miss.length) return null;
      await Finder.learn(miss); tried(miss);
    } else await Finder.load();
    if (!Finder.nvReady()) { if (!quiet) U.toast('올라간 네이버 단지 목록이 없어요. 먼저 🔗 네이버 단지 연결에서 지역 목록을 만들어 올려 주세요.'); return null; }
    const r = {
      T: typeof Tracking !== 'undefined' && Tracking.fillNv ? Tracking.fillNv() : 0,
      L: typeof Land !== 'undefined' && Land.fillNv ? Land.fillNv() : 0,
      Y: typeof Yard !== 'undefined' && Yard.fillNv ? Yard.fillNv() : fillYard(),
    };
    if (r.T + r.L + r.Y) U.toast(`🔗 네이버 번호를 붙였어요 — 시세트래킹·전수조사 ${r.T}개 · 랜드마크 ${r.L}개 · 1등뽑기 ${r.Y}개`);
    return r;
  }
  const TRYK = 'atlasNvTry.v1';                                       // 찾아봤지만 네이버에 없던 단지 → 2주 동안은 다시 찾지 않음 (이 기기에만 기억)
  const tryMap = () => { try { return JSON.parse(localStorage.getItem(TRYK) || '{}') || {}; } catch (e) { return {}; } };
  function noIds() {
    const out = new Set(), t = tryMap(), lim = Date.now() - 14 * 864e5, add = (id) => { const c = String(id).split('#')[0]; if (!(t[c] > lim)) out.add(c); };
    if (typeof Tracking !== 'undefined' && Tracking.allRecords) Tracking.allRecords().forEach(({ id, rec }) => { if (rec && !rec.nv) add(id); });
    if (typeof Land !== 'undefined' && Land.all) Land.all().forEach(l => { if (!l.nv) add(l.id); });
    Object.entries(Store.view('apt.yard.v1', {}) || {}).forEach(([id, c]) => { if (c && !c.nv) add(id); });
    return [...out];
  }
  function tried(ids) { const t = tryMap(), lim = Date.now() - 14 * 864e5, now = Date.now(); for (const k of Object.keys(t)) if (!(t[k] > lim)) delete t[k]; ids.forEach(id => { if (!Finder.nvNo(id.slice(0, 5), id.slice(6))) t[id] = now; }); try { localStorage.setItem(TRYK, JSON.stringify(t)); } catch (e) { /* 무시 */ } }
  function autoFill() {
    const run = () => { fillIds(true).catch(e => console.warn('[naverlink] 번호 붙이기', e)); };
    setTimeout(() => (window.requestIdleCallback ? requestIdleCallback(run, { timeout: 20000 }) : run()), 9000);   // 첫 화면이 다 뜬 뒤 조용히
  }
  function init() { guidePanel(); autoFill(); }
  if (typeof document !== 'undefined') { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else setTimeout(init, 0); }

  return { open, fillIds, norm, sim, matchRegion, atlasCodes, _addItems: addItems, _work: () => work, _regionFile: regionFile, LKEY };
})();
