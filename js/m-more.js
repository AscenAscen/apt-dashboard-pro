/* ─────────────────────────────────────────────────────────
   m-more.js — 휴대폰 새 화면의 [더보기] (2026.12 · M5)
   찾아보기
   · 단지 검색 · 실거래 (M.openSearch)
   · 공급: 지역(시도 › 시군구)을 고르면 연도별 입주 물량 막대 + 적정 수요선(인구 × 0.5%) + 입주 예정 단지 목록
           막대를 누르면 그 해 입주 단지만 · 단지를 누르면 평형별 분양가 (자료: data/movein.json 부동산원 전체 세대 · supply.json 청약홈 일반분양 · population.json)
   · 전수조사 보기: 지역 × 달 묶음별로 적어 둔 호가 (Tracking.allRecords — PC [전수조사] ① 내 조사 기록과 같은 묶음)
           조사 이름·메모·완료 표시는 PC 에서 적은 것을 보여 줌 · 단지를 누르면 단지 상세
   · 알림: 텔레그램 실거래 알림 상태와 최근 보낸 알림 (Google 로그인 · 보기 전용, 단지 등록은 PC)
   설정
   · 화면 밝기 (어둡게 · 밝게 · 기기 설정 따라) · 색 (그린 · 블루) · 글씨 크기 (보통 · 크게 — 2026.12.21) · 하단 메뉴 (가운데 3칸 고르기) · 홈 카드
   · 찾아보기에는 하단 메뉴에 없는 메뉴만 나옵니다 (예: 기록을 하단에서 빼면 여기에 '기록'이 생김)
   · 동기화 · 백업 · PC 화면
   저장: apt.m.ui (밝기·색·하단 메뉴) · apt.m.sup (공급에서 고른 지역) — 이 기기
   ───────────────────────────────────────────────────────── */
(() => {
  const { esc, I } = M;
  const $ = (s, r = document) => r.querySelector(s);
  const toast = (t) => U.toast(t);
  const DEMAND = 0.005;
  const nowYm = () => { const t = new Date(); return t.getFullYear() * 100 + t.getMonth() + 1; };
  const ymTxt = (m) => `${String(Math.floor(m / 100)).slice(2)}.${String(m % 100).padStart(2, '0')}`;
  const eok = (v) => (v == null ? '-' : `${+(v / 10000).toFixed(2)}억`);
  let regsP = null;
  const regions = () => (regsP || (regsP = Data.regions().catch(() => [])));
  const regName = (list, c) => { const r = list.find(x => x[0] === c); return r ? `${r[1].replace(/(특별시|광역시|특별자치시|특별자치도|도)$/, '')} ${r[2]}` : c; };

  /* ═════════ 공급 ═════════ */
  async function openSupply() {
    const body = M.sheet('<p class="m-empty">공급 자료를 불러오는 중…</p>', { full: true });
    const [regs, sp0, pp, mvj] = await Promise.all([regions(), Data.json('supply.json', null).catch(() => null), Data.json('population.json', null).catch(() => null), Data.movein().catch(() => null)]), sp = sp0 || {};
    if (!body.isConnected) return;
    const api = (sp.items || []).filter(it => it.mv && it.hh), mv = mvj && mvj.items && mvj.items.length ? mvj : null;      // 부동산원: 조합원 몫·임대까지 든 전체 세대 (PC 공급 탭과 같은 자료)
    if (!api.length && !mv) { body.innerHTML = `<div class="cx-head"><div class="cx-name">공급</div><button class="m-icon" data-x aria-label="닫기">${I.close}</button></div><p class="m-empty">공급 자료(data/supply.json)를 불러오지 못했어요.</p>`; return; }
    const pop = (pp && pp.byCode) || {};
    const sidos = [...new Set(regs.map(r => r[1]))];
    const st = Object.assign({ sido: '서울특별시', sgg: '', year: 0, src: 'all' }, Store.get('apt.m.sup', null) || {});
    const nz = (s) => String(s || '').replace(/[\s·,()\-]/g, ''), same = new Map(); api.forEach(a => same.set(a.c + nz(a.nm), a));      // 이름이 같은 청약홈 공고 → 분양가 붙이기
    const twin = (it) => { const a = same.get(it.c + nz(it.nm)); return a && Math.abs(Math.floor(a.mv / 100) * 12 + a.mv % 100 - Math.floor(it.mv / 100) * 12 - it.mv % 100) <= 12 ? a : null; };
    if (!sidos.includes(st.sido)) st.sido = sidos[0];
    const draw = () => {
      const sggs = regs.filter(r => r[1] === st.sido);
      if (st.sgg && !sggs.some(r => r[0] === st.sgg)) st.sgg = '';
      const codes = new Set(st.sgg ? [st.sgg] : sggs.map(r => r[0]));
      const all = !!mv && st.src !== 'api' || !api.length, items = all ? mv.items : api, mine = items.filter(it => codes.has(it.c));
      const Y = Math.floor(nowYm() / 100), ys = []; for (let y = Y - 2; y <= Y + 4; y++) if (!all || (y >= Math.floor(mv.from / 100) && y <= Math.floor(mv.to / 100))) ys.push(y);
      const part = (y) => (!all ? '' : y === Math.floor(mv.from / 100) && mv.from % 100 > 1 ? `${mv.from % 100}월~` : y === Math.floor(mv.to / 100) && mv.to % 100 < 12 ? `~${mv.to % 100}월` : '');
      const sum = new Map(ys.map(y => [y, 0])); mine.forEach(it => { const y = Math.floor(it.mv / 100); if (sum.has(y)) sum.set(y, sum.get(y) + it.hh); });
      const cs = [...codes], pk = cs.filter(c => pop[c] && pop[c].pop), people = pk.reduce((t, c) => t + pop[c].pop, 0);
      const demand = pk.length === cs.length && people ? Math.round(people * DEMAND) : null;
      // 막대 (SVG)
      const W = 360, H = 190, padL = 8, padR = 8, top = 22, bot = 30, bw = (W - padL - padR) / ys.length;
      const max = Math.max(1, demand || 0, ...sum.values()) * 1.12;
      const yOf = (v) => top + (H - top - bot) * (1 - v / max);
      const bars = ys.map((y, i) => {
        const v = sum.get(y), x = padL + i * bw + bw * 0.16, w = bw * 0.68, yy = yOf(v), past = y < Y, sel = st.year === y;
        const fill = past ? 'var(--line2)' : y === Y ? 'var(--acc)' : 'var(--acc-line)';
        const over = demand && v > demand;
        return `<g class="sp-b" data-y="${y}"><rect x="${padL + i * bw}" y="0" width="${bw}" height="${H}" fill="transparent"/>
          <rect x="${x.toFixed(1)}" y="${yy.toFixed(1)}" width="${w.toFixed(1)}" height="${Math.max(0, H - bot - yy).toFixed(1)}" rx="4" fill="${fill}" opacity="${st.year && !sel ? 0.35 : 1}"/>
          <text x="${(x + w / 2).toFixed(1)}" y="${(yy - 6).toFixed(1)}" text-anchor="middle" font-size="10.5" fill="${over ? 'var(--up)' : 'var(--text2)'}">${v ? (v >= 10000 ? (v / 10000).toFixed(1) + '만' : v.toLocaleString()) : ''}</text>
          <text x="${(x + w / 2).toFixed(1)}" y="${H - 10}" text-anchor="middle" font-size="11.5" fill="${sel ? 'var(--acc-text)' : 'var(--sub)'}" font-weight="${sel || y === Y ? 700 : 400}">${String(y).slice(2)}년${part(y) ? `<tspan font-size="9.5" dx="2">${part(y)}</tspan>` : ''}</text></g>`;
      }).join('');
      const dl = demand ? `<line x1="${padL}" x2="${W - padR}" y1="${yOf(demand).toFixed(1)}" y2="${yOf(demand).toFixed(1)}" stroke="var(--text)" stroke-dasharray="5 4" stroke-width="1.2" opacity=".7"/>
        <text x="${W - padR}" y="${(yOf(demand) - 5).toFixed(1)}" text-anchor="end" font-size="10.5" fill="var(--text2)">적정 수요 ${demand.toLocaleString()}</text>` : '';
      // 목록: 고른 해 / 아니면 입주 예정(이번 달부터)
      const now = nowYm();
      const list = (st.year ? mine.filter(it => Math.floor(it.mv / 100) === st.year) : mine.filter(it => it.mv >= now)).sort((a, b) => a.mv - b.mv || b.hh - a.hh);
      const nextY = sum.get(Y + 1) || 0, thisY = sum.get(Y) || 0;
      body.innerHTML = `<div class="cx-head"><div class="m-grow"><div class="cx-name">공급 · 입주 물량</div><div class="m-sub">${all ? `부동산원 입주예정 · ${esc(String(mv.base || '').replace(/.*_(\d{4})(\d\d)(\d\d)$/, '$1.$2.$3 조사'))}` : `청약홈 자료${sp.asOf ? ` · ${esc(String(sp.asOf).slice(0, 10))} 기준` : ''}`}</div></div><button class="m-icon" data-x aria-label="닫기">${I.close}</button></div>
        <div class="m-row" style="margin-top:12px"><select class="m-input" data-sido aria-label="시도">${sidos.map(s => `<option${s === st.sido ? ' selected' : ''}>${esc(s)}</option>`).join('')}</select>
          <select class="m-input" data-sgg aria-label="시군구"><option value="">전체</option>${sggs.map(r => `<option value="${r[0]}"${r[0] === st.sgg ? ' selected' : ''}>${esc(r[2])}</option>`).join('')}</select></div>
        ${mv && api.length ? `<div class="m-chips" style="margin-top:10px"><button class="m-chip${all ? ' on' : ''}" data-src="all">전체 세대</button><button class="m-chip${all ? '' : ' on'}" data-src="api">일반분양만</button></div>` : ''}
        <div class="sp-sum"><div><span>${Y}년 입주</span><b>${thisY.toLocaleString()}</b></div><div><span>${Y + 1}년 입주</span><b>${nextY.toLocaleString()}</b></div><div><span>적정 수요(1년)</span><b>${demand ? demand.toLocaleString() : '-'}</b></div></div>
        <svg class="sp-bars" viewBox="0 0 ${W} ${H}" role="img" aria-label="연도별 입주 물량">${bars}${dl}</svg>
        <p class="m-note" style="margin:2px 0 8px">막대를 누르면 그 해 입주 단지만 보여요.${demand ? ' 빨간 숫자는 적정 수요보다 많은 해예요.' : ' (인구 자료가 없는 지역은 적정 수요선이 없어요)'} ${all ? `조합원 몫과 임대까지 든 30세대 이상 단지의 전체 세대수예요. ${Math.floor(mv.to / 100)}년 ${mv.to % 100}월 입주분까지 있어요.` : '세대수는 청약홈 공고 기준이라 조합원 몫과 공고 없이 짓는 단지는 빠져요.'}</p>
        <div class="m-row" style="justify-content:space-between"><b style="font-size:15px">${st.year ? `${st.year}년 입주 단지` : '입주 예정 단지'} <span class="m-sub">${list.length}곳</span></b>${st.year ? '<button class="m-btn sm" data-all>입주 예정 전체 보기</button>' : ''}</div>
        <div>${list.slice(0, 150).map((it, i) => `<button class="sp-row" data-i="${i}"><span class="sp-mv${it.mv < now ? ' past' : ''}">${ymTxt(it.mv)}</span>
            <span class="sp-nm"><b>${esc(it.nm)}${it.reb ? '<span class="sp-tag">정비</span>' : ''}</b><span class="m-sub">${esc([st.sgg ? '' : it.sg, it.dg].filter(Boolean).join(' '))}</span></span>
            <span class="sp-hh">${it.hh.toLocaleString()}<small>세대</small></span></button>`).join('') || '<p class="m-empty">이 지역에 해당하는 단지가 없어요.</p>'}
          ${list.length > 150 ? `<p class="m-note" style="text-align:center">앞 150곳만 보여요. 지역을 좁혀 보세요.</p>` : ''}</div>`;
      body.onclick = (e) => {
        const t = e.target, b = t.closest('.sp-b');
        if (b) { const y = +b.dataset.y; st.year = st.year === y ? 0 : y; Store.set('apt.m.sup', st); return draw(); }
        const sr = t.closest('[data-src]'); if (sr) { st.src = sr.dataset.src; st.year = 0; Store.set('apt.m.sup', st); return draw(); }
        if (t.closest('[data-all]')) { st.year = 0; Store.set('apt.m.sup', st); return draw(); }
        const r = t.closest('.sp-row'); if (r) { const it = list[+r.dataset.i]; supplyItem(it, all ? twin(it) : null); }
      };
      body.onchange = (e) => {
        const t = e.target;
        if (t.dataset.sido != null) { st.sido = t.value; st.sgg = ''; st.year = 0; }
        else if (t.dataset.sgg != null) { st.sgg = t.value; st.year = 0; }
        else return;
        Store.set('apt.m.sup', st); draw();
      };
    };
    draw();
  }
  function supplyItem(it, tw) {
    const mvIt = !it.m, src = it; if (tw) it = Object.assign({}, tw, { hh: src.hh, mv: src.mv });
    const rows = (it.m || []).map(m => ({ ty: String(m[0]).replace(/^0+/, ''), a: m[1], n: m[2], p: m[3] })).sort((a, b) => a.a - b.a);
    M.sheet(`<div class="cx-head"><div class="m-grow"><div class="cx-name">${esc(it.nm)}</div><div class="m-sub">${esc(it.ad || [it.sd, it.sg, it.dg].join(' '))}</div></div><button class="m-icon" data-x aria-label="닫기">${I.close}</button></div>
      <div class="sp-sum"><div><span>입주</span><b>${ymTxt(it.mv)}</b></div><div><span>세대수</span><b>${it.hh.toLocaleString()}</b></div><div><span>${mvIt ? '종류' : '모집 공고'}</span><b>${mvIt ? esc((src.r && !/임대/.test(src.ty || '') ? '임대 ' : '') + String(src.ty || '-').replace('민간분양', '분양')) : it.pub ? `${String(it.pub).slice(2, 4)}.${String(it.pub).slice(4, 6)}` : '-'}</b></div></div>
      ${tw ? `<p class="m-sub" style="margin:4px 0 0">아래 평형과 분양가는 일반분양 공고 기준이에요.</p>` : ''}
      ${it.bd ? `<p class="m-sub" style="margin:4px 0 0">시공 ${esc(it.bd)}</p>` : ''}
      ${rows.length ? `<table class="mt-t"><thead><tr><th>주택형</th><th>전용</th><th>공급</th><th>분양가(최고)</th></tr></thead><tbody>${rows.map(r => `<tr><td>${esc(r.ty)}</td><td>${r.a}㎡ <span class="m-sub">${CONFIG.toPyeong(r.a)}평</span></td><td>${r.n ?? '-'}</td><td>${r.p ? eok(r.p) : '-'}</td></tr>`).join('')}</tbody></table>` : `<p class="m-empty">${!mvIt ? '주택형 정보가 없어요.' : src.r ? '임대 단지라 분양가가 없어요.' : '이름이 같은 청약홈 공고가 없어 평형과 분양가는 보여 드리지 못해요.'}</p>`}
      ${it.url ? `<a class="m-btn block" style="margin-top:14px" href="${esc(it.url)}" target="_blank" rel="noopener">청약홈 공고 보기 ${I.ext}</a>` : ''}`);
  }

  /* ═════════ 전수조사 보기 ═════════ */
  async function openSurvey() {
    const body = M.sheet('<p class="m-empty">조사 기록을 모으는 중…</p>', { full: true });
    const regs = await regions();
    if (!body.isConnected) return;
    const groups = new Map();
    for (const { id, rec, tracked } of Tracking.allRecords()) {
      const p = Kit.parseId(id);
      for (const m of Object.keys(rec.quotes || {})) {
        const q = rec.quotes[m]; if (!q || (q.s == null && q.r == null)) continue;
        const k = `${p.code}|${m}`;
        if (!groups.has(k)) groups.set(k, { code: p.code, ym: +m, list: [] });
        groups.get(k).list.push({ id, p, q, rec, tracked, at: (rec.qt || {})[m] || '' });
      }
    }
    const meta = Store.get('apt.surveyMeta.v1', {}) || {};
    const all = [...groups.values()].sort((a, b) => b.ym - a.ym || regName(regs, a.code).localeCompare(regName(regs, b.code), 'ko'));
    const ymL = (ym) => `${String(Math.floor(ym / 100)).slice(2)}년 ${ym % 100}월`;
    const open = new Set();
    let fReg = '';
    const draw = () => {
      const codes = [...new Set(all.map(g => g.code))];
      const list = all.filter(g => !fReg || g.code === fReg);
      body.innerHTML = `<div class="cx-head"><div class="m-grow"><div class="cx-name">전수조사 기록</div><div class="m-sub">지역 ${codes.length}곳 · 달 ${new Set(all.map(g => g.ym)).size}개 · 보기 전용</div></div><button class="m-icon" data-x aria-label="닫기">${I.close}</button></div>
        ${codes.length > 1 ? `<select class="m-input" data-reg style="margin:12px 0 8px"><option value="">전체 지역</option>${codes.map(c => `<option value="${c}"${c === fReg ? ' selected' : ''}>${esc(regName(regs, c))}</option>`).join('')}</select>` : '<div style="height:12px"></div>'}
        ${list.map((g, gi) => {
          const k = `${g.code}|${g.ym}`, mk = `${g.code}||${g.ym}`, mt = meta[mk] || {}, s = g.list.map(x => x.q.s).filter(v => v != null);
          const avg = s.length ? s.reduce((a, b) => a + b, 0) / s.length : null, last = g.list.map(x => x.at).sort().pop() || '';
          const dongs = new Map(); g.list.forEach(x => { const d = x.p.dong || ''; if (!dongs.has(d)) dongs.set(d, []); dongs.get(d).push(x); });
          return `<div class="sv-g${mt.done ? ' done' : ''}"><button class="sv-gh" data-g="${esc(k)}"><span class="m-grow"><b>${esc(regName(regs, g.code))}</b><small>${ymL(g.ym)}${mt.name ? ` · ${esc(mt.name)}` : ''} · ${g.list.length}개 · 동 ${dongs.size}곳${last ? ` · ${esc(last.slice(5).replace('-', '.'))}` : ''}</small></span>
            <span class="sv-avg">${avg != null ? eok(avg) : '-'}<small>평균 매매</small></span><span class="m-sub">${open.has(k) ? '▲' : '▼'}</span></button>
            ${open.has(k) ? `<div class="sv-dl">${mt.memo ? `<p class="m-note" style="padding:8px 14px;margin:0">📝 ${esc(mt.memo)}</p>` : ''}${[...dongs.entries()].sort((a, b) => a[0].localeCompare(b[0], 'ko')).map(([d, xs]) => `<div class="sv-dong">${esc(d || '동 없음')} · ${xs.length}개</div>` +
              xs.sort((a, b) => (a.q.s ?? 1e12) - (b.q.s ?? 1e12)).map(x => `<button class="sv-cx" data-cx="${gi}|${esc(x.id)}"><span class="m-grow">${x.tracked ? '★ ' : ''}${esc(Nm.n(x.p))} <small>${x.p.g}㎡</small></span><span class="v"><b>${x.q.s != null ? eok(x.q.s) : '-'}</b><small>전 ${x.q.r != null ? eok(x.q.r) : '-'}${x.q.sn != null ? ` · 매물 ${x.q.sn}` : ''}</small></span></button>`).join('')).join('')}</div>` : ''}</div>`;
        }).join('') || '<p class="m-empty">아직 조사 기록이 없어요.<br>PC [전수조사] 탭에서 지역을 불러와 호가를 적으면 여기에 쌓여요.</p>'}
        <p class="m-note" style="text-align:center;margin-top:12px">★ = 시세트래킹에 담은 단지 · 조사 이름·메모·완료 표시는 PC [전수조사]에서 적어요</p>`;
    };
    draw();
    body.addEventListener('click', (e) => {
      const t = e.target, g = t.closest('[data-g]');
      if (g) { const k = g.dataset.g; if (open.has(k)) open.delete(k); else open.add(k); return draw(); }
      const c = t.closest('[data-cx]');
      if (c) { const id = c.dataset.cx.split('|').slice(1).join('|'), p = Kit.parseId(id), rec = Tracking.rec(id) || {}; M.openComplex({ code: p.code, key: p.key, name: p.name, sgg: p.sgg, dong: p.dong, jibun: p.jibun, g: p.g, nv: rec.nv }); }
    });
    body.addEventListener('change', (e) => { if (e.target.dataset.reg != null) { fReg = e.target.value; draw(); } });
  }

  /* ═════════ 알림 (보기 전용) ═════════ */
  async function openAlerts() {
    const body = M.sheet('<p class="m-empty">알림 상태를 불러오는 중…</p>', { full: true });
    const head = `<div class="cx-head"><div class="m-grow"><div class="cx-name">알림</div><div class="m-sub">새 실거래가 신고되면 텔레그램으로 알려 줘요</div></div><button class="m-icon" data-x aria-label="닫기">${I.close}</button></div>`;
    const parse = (t) => { try { return typeof t === 'string' ? JSON.parse(t) : t || null; } catch (e) { return null; } };
    if (typeof FbSync === 'undefined' || !FbSync.configured()) { body.innerHTML = head + '<p class="m-empty">Google 로그인(Firebase) 설정이 없어 알림을 볼 수 없어요.</p>'; return; }
    let data = null;
    try {
      await FbSync.load();
      const u = await FbSync.user();
      if (u) {
        const col = firebase.firestore().collection('users').doc(u.uid).collection('autosync');
        const [a, as, b, bs] = await Promise.all(['alerts', 'alertstate', 'alerts2', 'alert2state'].map(n => col.doc(n).get()));
        data = { a: a.exists ? parse(a.data().json) : null, p: as.exists ? parse(as.data().pub) : null, b: b.exists ? parse(b.data().json) : null, q: bs.exists ? parse(bs.data().pub) : null };
      }
    } catch (e) { body.innerHTML = head + `<p class="m-empty">알림 상태를 불러오지 못했어요.<br>${esc(e.message || e)}</p>`; return; }
    if (!body.isConnected) return;
    if (!data) { body.innerHTML = head + `<div class="m-card m-soon" style="margin:16px 0"><b>Google 로그인이 필요해요</b><p class="m-note">PC 에서 등록한 알림 단지와 보낸 알림 기록을 보려면 같은 Google 계정으로 로그인해요.</p><button class="m-btn pri" data-sync>로그인 · 동기화 설정</button></div>`; body.onclick = (e) => { if (e.target.closest('[data-sync]')) { M.close(); M.openSync(); } }; return; }
    const pill = (pub, on) => { if (on === 0) return '<span class="al-pill bad"><i></i>꺼져 있음</span>'; if (!pub || !pub.lastRun) return '<span class="al-pill wait"><i></i>서버가 아직 확인하지 않음</span>'; return `<span class="al-pill ok"><i></i>마지막 확인 ${esc(String(pub.lastRun).slice(5, 16))}</span>`; };
    const nA = (data.a && Array.isArray(data.a.items)) ? data.a.items.length : 0, nB = data.b && Array.isArray(data.b.items) ? data.b.items.length : 0;
    const logs = [...((data.p && data.p.log) || []).map(l => ({ ...l, k: '보유' })), ...((data.q && data.q.log) || []).map(l => ({ ...l, k: '트래킹' }))]
      .sort((x, y) => String(y.at || '').localeCompare(String(x.at || ''))).slice(0, 40);
    body.innerHTML = head + `
      <div class="m-card" style="margin-top:14px"><div class="m-row" style="justify-content:space-between"><b>🏠 보유 단지 알림</b>${pill(data.p, data.a ? (data.a.on ? 1 : 0) : null)}</div><p class="m-sub" style="margin:6px 0 0">등록 단지 ${nA}곳</p></div>
      <div class="m-card" style="margin-top:8px"><div class="m-row" style="justify-content:space-between"><b>📈 트래킹 단지 알림</b>${pill(data.q, data.b ? (data.b.on === 0 ? 0 : 1) : null)}</div><p class="m-sub" style="margin:6px 0 0">${data.b ? `감시 단지 ${nB}곳` : '아직 설정하지 않았어요'}</p></div>
      <div class="mo-gt" style="margin-top:16px">최근 보낸 알림</div>
      <div class="al-log">${logs.map(l => `<div class="al-li"><b>${esc(l.name || l.k)}</b> <span class="m-sub" style="display:inline">${esc(l.k)}</span><span class="m-sub">${esc(l.at || '')}</span><div>${esc(l.text || '')}</div></div>`).join('') || '<p class="m-empty">아직 보낸 알림이 없어요.</p>'}</div>
      <p class="m-note" style="margin-top:12px">알림 단지 등록·빼기와 폴더 고르기는 PC [알림] 탭에서 해요.</p>
      <button class="m-btn block" data-pc>${I.pc} PC 알림 탭 열기</button>`;
    body.onclick = (e) => { if (e.target.closest('[data-pc]')) M.toPc('alerts'); };
  }

  /* 하단 메뉴·더보기에서 여는 창 (m-shell.js 의 M.acts) */
  M.acts.supply = () => openSupply();
  M.acts.survey = () => openSurvey();
  M.acts.alerts = () => ((typeof Access === 'undefined' || Access.isOwner()) ? openAlerts() : null);   // 🔔 알림은 주인만 (js/access.js)

  /* ═════════ 하단 메뉴 설정 (가운데 3칸 고르기 · 홈·더보기 고정) ═════════ */
  function openNav() {
    const body = M.sheet('<div id="nvBox"></div>');
    const after = () => { if (M.cur() === 'more') M.show('more', true); else M.markNav(); };      // 더보기 › 찾아보기 목록도 바로 바뀜
    const draw = () => {
      const s = M.navSlots(), P = M.pool();
      const opts = (cur) => P.map(p => `<option value="${p.id}"${p.id === cur ? ' selected' : ''}>${esc(p.full)}</option>`).join('');
      const fixed = (sc) => `<div class="nv-row"><span class="ic">${I[sc.ic]}</span><span class="nm">${esc(sc.name)}</span><span class="m-sub">고정</span></div>`;
      $('#nvBox', body).innerHTML = `<div class="cx-head"><div><div class="cx-name">하단 메뉴</div><div class="m-sub">가운데 3칸에 넣을 메뉴를 골라요</div></div><button class="m-icon" data-x aria-label="닫기">${I.close}</button></div>
        <div style="margin-top:8px">${fixed(M.SCREENS[0])}
          ${s.map((id, i) => { const p = M.poolItem(id); return `<div class="nv-row"><span class="ic">${I[p.ic]}</span><span class="nm">${i + 1}번째 칸</span>
            <select class="m-input" data-slot="${i}" style="width:auto;min-width:150px;max-width:58%" aria-label="${i + 1}번째 칸 메뉴">${opts(id)}</select></div>`; }).join('')}
          ${fixed(M.SCREENS[M.SCREENS.length - 1])}</div>
        <p class="m-note" style="margin:10px 0 0">· 이미 다른 칸에 있는 메뉴를 고르면 두 칸이 자리를 바꿔요.<br>· 하단에서 뺀 메뉴는 더보기 › 찾아보기에 나와요.<br>· 이 휴대폰에만 저장돼요 (PC와 따로).</p>
        <button class="m-btn block" style="margin-top:12px" data-reset>기본값으로 (한판 · 지도 · 검색)</button>`;
    };
    draw();
    body.addEventListener('change', (e) => {
      const sel = e.target.closest('[data-slot]'); if (!sel) return;
      const i = +sel.dataset.slot, id = sel.value, s = M.navSlots(), j = s.indexOf(id);
      if (j === i) return;
      if (j >= 0) { s[j] = s[i]; toast('두 칸의 자리를 서로 바꿨어요.'); }
      s[i] = id;
      M.setNavSlots(s); after(); draw();
    });
    body.addEventListener('click', (e) => {
      if (!e.target.closest('[data-reset]')) return;
      M.setNavSlots(M.DEF_SLOTS.slice()); after(); draw(); toast('기본값(한판 · 지도 · 검색)으로 돌렸어요.');
    });
  }

  /* ═════════ 앱으로 설치 (2026.12) ═════════
     안드로이드 크롬·삼성 인터넷: 브라우저가 준 설치 창을 바로 띄움 / 그 밖(아이폰 사파리 등): 메뉴에서 하는 법 안내 */
  const standalone = () => (window.matchMedia && (matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches)) || navigator.standalone === true;
  function install() {
    const ev = window.__atlasInstall;
    if (ev) { ev.prompt(); ev.userChoice.then((r) => { window.__atlasInstall = null; if (r && r.outcome === 'accepted') toast('설치했어요. 홈 화면의 아틀라스 아이콘으로 열어 주세요.'); }).catch(() => {}); return; }
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    M.sheet(`<div class="cx-head"><div class="cx-name">앱으로 설치</div><button class="m-icon" data-x aria-label="닫기">${I.close}</button></div>
      <div class="m-card" style="margin-top:10px"><p class="m-note" style="margin:0;line-height:1.8">${ios
        ? '① 사파리 아래쪽 <b>공유 버튼</b>(네모에 위 화살표)을 눌러요<br>② <b>홈 화면에 추가</b>를 눌러요<br>③ 오른쪽 위 <b>추가</b>를 누르면 끝이에요'
        : '① 브라우저 오른쪽 위(삼성 인터넷은 아래) <b>⋮ 메뉴</b>를 눌러요<br>② <b>홈 화면에 추가</b> 또는 <b>앱 설치</b>를 눌러요<br>③ <b>설치</b>를 누르면 끝이에요'}
        <br><br>설치하면 홈 화면의 <b>아틀라스</b> 아이콘으로 주소창 없이 바로 열려요. 기록·동기화는 지금과 똑같아요.</p></div>`);
  }

  /* ═════════ 더보기 화면 ═════════ */
  const item = (act, ic, name, sub, right = '›') => `<button class="mo-it" data-act="${act}"><span class="mo-ic">${ic}</span><span class="m-grow">${name}${sub ? ` <span class="m-sub">${sub}</span>` : ''}</span><span class="m-sub">${right}</span></button>`;
  M.register('more', {
    mount(el) {
      const u = M.ui(), a = u.accent || 'green', th = u.theme || 'dark';
      const onNav = new Set(M.navSlots()), browse = M.pool().filter(p => !onNav.has(p.id));      // 하단 메뉴에 없는 것만 (하단에 넣으면 여기서 빠짐)
      el.innerHTML = `<div class="m-top"><h1>더보기</h1><span data-syncpill>${''}</span></div><div class="m-pad">
        <div class="mo-gt">찾아보기</div><div class="mo-grp">
          ${browse.map(p => item('go:' + p.id, I[p.ic], esc(p.full), esc(p.sub || ''))).join('') || '<p class="m-note" style="padding:12px 14px;margin:0">모든 메뉴가 하단에 있어요.</p>'}</div>
        <div class="mo-gt">설정</div><div class="mo-grp">
          <div class="mo-it" style="cursor:default"><span class="mo-ic">${I.gear}</span><span class="m-grow">화면 밝기</span>
            <div class="seg mo-seg">${[['dark', '어둡게'], ['light', '밝게'], ['auto', '자동']].map(([k, n]) => `<button data-thm="${k}" class="${th === k ? 'on' : ''}">${n}</button>`).join('')}</div></div>
          <div class="mo-it" style="cursor:default"><span class="mo-ic">${I.gear}</span><span class="m-grow">색</span>
            <div class="seg mo-seg">${[['green', '그린'], ['blue', '블루']].map(([k, n]) => `<button data-acc="${k}" class="${a === k ? 'on' : ''}">${n}</button>`).join('')}</div></div>
          <div class="mo-it" style="cursor:default"><span class="mo-ic">${I.gear}</span><span class="m-grow">글씨 크기</span>
            <div class="seg mo-seg">${[['m', '보통'], ['l', '크게']].map(([k, n]) => `<button data-fnt="${k}" class="${(u.font || 'm') === k ? 'on' : ''}">${n}</button>`).join('')}</div></div>
          ${item('nav', I.menu, '하단 메뉴', '가운데 3칸 고르기')}
          ${item('home', I.home, '홈 카드', '켜고 끄기 · 순서')}
          ${item('loc', I.pin, '내 위치 표시', '모양·색 · 화면 켜 두기 · 절전')}
          <button class="mo-it" data-act="sync"><span class="mo-ic">${I.cloud}</span><span class="m-grow">동기화 · 백업</span><span data-syncpill="in"></span></button>
          ${item('undo', '↶', '고친 것 되돌리기', '최근 30번')}
          ${item('basis', '🎚', '계산 기준', esc(Basis.text()))}
          ${item('rules', '🏛', '허가구역 · 취득세', Rules.on() ? `켜짐 · 사고 나면 ${Rules.nText(Rules.count())}` : '꺼짐')}
          ${item('errlog', '🐞', '문제 알리기', '오류 기록 복사')}
          ${standalone() ? '' : item('install', I.home, '앱으로 설치', '홈 화면 아이콘 · 주소창 없이')}</div>
        <div class="mo-gt">PC에서만 쓰는 기능</div><div class="mo-grp" style="padding:12px 14px">
          <p class="m-note" style="margin:0">단지 추가·정리 · 원페이지 · 비교 · 시세그룹핑 · 단지 수 · 위성지도 · 내분석 · 공급지도 엑셀 올리기${(typeof Access === 'undefined' || Access.canCollect()) ? ' · 수집용 엑셀 받기' : ''}</p>
          <button class="m-btn block" style="margin-top:10px" data-topc>${I.pc} PC 화면으로 보기</button>
          <p class="m-note" style="margin:8px 0 0">PC 화면에서 휴대폰 새 화면으로 돌아오려면 주소를 <b>…/m.html</b> 로 열면 돼요.</p></div>
        <p class="m-note" style="text-align:center;margin:18px 0">휴대폰 화면 ${esc(window.MBUILD || '')}</p></div>`;
      M.paintPills();
      el.addEventListener('click', (e) => {
        const t = e.target;
        const th2 = t.closest("[data-thm]"); if (th2) { M.setUi({ theme: th2.dataset.thm }); M.applyAccent(); return M.show('more', true); }
        const fn = t.closest('[data-fnt]'); if (fn) { M.setUi({ font: fn.dataset.fnt }); M.applyAccent(); return M.show('more', true); }   // 글씨 크기 (이 기기에만)
        const ac = t.closest('[data-acc]'); if (ac) { M.setUi({ accent: ac.dataset.acc }); M.applyAccent(ac.dataset.acc); return M.show('more', true); }
        if (t.closest('[data-topc]')) { if (confirm('PC 화면으로 바꿀까요?\n다시 휴대폰 화면을 쓰려면 주소를 …/m.html 로 열면 돼요.')) M.toPc('', true); return; }
        const b = t.closest('[data-act]'); if (!b) return;
        const act = b.dataset.act;
        if (act.startsWith('go:')) return M.openItem(act.slice(3));
        if (act === 'search') return M.openSearch();
        if (act === 'supply') return openSupply();
        if (act === 'survey') return openSurvey();
        if (act === 'alerts') return (typeof Access === 'undefined' || Access.isOwner()) ? openAlerts() : null;   // 🔔 알림은 주인만 (js/access.js)
        if (act === 'nav') return openNav();
        if (act === 'home') return M.homeManage ? M.homeManage() : M.go('home');
        if (act === 'loc') return M.Loc ? M.Loc.openSettings() : null;
        if (act === 'sync') return M.openSync();
        if (act === 'install') return install();
        if (act === 'undo') return Undo.open();
        if (act === 'basis') return Basis.open(b);
        if (act === 'rules') return Rules.open();
        if (act === 'errlog') return ErrLog.open();
      });
    },
  });
})();
