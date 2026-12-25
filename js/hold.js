/* ─────────────────────────────────────────────────────────
   hold.js — 보유 단지 장부 (2026.12.24, PC·휴대폰 공용)
   · 산 가격·부대비용·대출·전세 보증금·전세 만기를 적어 두면 지금 시세와 견줘 보여 줌
   · 지금 시세 = 내가 적은 호가(시세트래킹, 석 달 안)가 있으면 그 값, 없으면 최근 실거래
   · 만기: 6개월 전 ~ 2개월 전은 계속 살지 정하는 때라 따로 표시 (주택임대차보호법 6조)
   저장: 'apt.hold.v1' { 번호: { id:'코드|단지키#평형', code,key,g,name,sido,sgg,dong, buy, buyD, cost, loan, dep, end, memo, t } }  금액은 만원 · 날짜는 'YYYY-MM-DD'
         기기 동기화는 js/autosync.js. 텔레그램 알림(js/alerts3.js)에는 단지 이름과 만기일만 보내고 금액은 보내지 않음
   ───────────────────────────────────────────────────────── */
const Hold = (() => {
  const K = 'apt.hold.v1', esc = (s) => U.esc(s); let mem = null, root = null, opt = {}, seq = 0;
  const all = () => mem || (mem = Store.get(K, {}) || {}), list = () => Object.entries(all()).map(([hid, v]) => ({ hid, ...v })).filter(v => v.code && v.key);
  const save = () => { Store.set(K, all()); badge(); document.dispatchEvent(new CustomEvent('atlas:hold')); };
  const dt = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
  const days = (s) => { const d = dt(s); if (!d) return null; const n = new Date(); return Math.round((d - new Date(n.getFullYear(), n.getMonth(), n.getDate())) / 864e5); };
  const addM = (s, k) => { const d = dt(s); if (!d) return ''; const day = d.getDate(), x = new Date(d.getFullYear(), d.getMonth() + k, 1), last = new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate(); x.setDate(Math.min(day, last)); return `${x.getFullYear()}.${x.getMonth() + 1}.${x.getDate()}`; };
  const dot = (s) => (s ? s.split('-').map(Number).join('.') : ''), eokIn = (v) => (v == null ? '' : String(+(v / 10000).toFixed(4))), toMan = (s) => { const v = parseFloat(String(s).replace(/[,\s억]/g, '')); return isNaN(v) ? null : Math.round(v * 10000); };
  const name = (x) => Nm.text(x.id, x.name);
  /** 만기가 n일 안으로 다가온 것 (지난 지 60일 안의 것 포함) */
  const due = (n = 180) => list().map(x => ({ ...x, left: days(x.end) })).filter(x => x.left != null && x.left <= n && x.left >= -60).sort((a, b) => a.left - b.left);
  function stage(left) {
    if (left == null) return null;
    if (left < 0) return { c: 'bad', t: `만기 ${-left}일 지남`, s: '계약을 이어 갔다면 새 만기일로 고쳐 주세요.' };
    if (left <= 60) return { c: 'bad', t: `만기 ${left}일 남음`, s: '나가고 들어오는 날과 보증금 돌려줄 돈을 챙길 때예요.' };
    if (left <= 183) return { c: 'warn', t: `만기 ${left}일 남음`, s: '' };
    return { c: '', t: left > 730 ? `만기 ${(left / 365).toFixed(1)}년 남음` : `만기 ${Math.round(left / 30.4)}달 남음`, s: '' };
  }
  /** 지금 시세 */
  function now(x) {
    const qs = (Tracking.rec(x.id) || {}).quotes || {}, rl = Real.any(x.id) || {}, t = new Date(), lim = Data.ymAdd(t.getFullYear() * 100 + t.getMonth() + 1, -3);
    const pick = (f, r) => { const m = Object.keys(qs).map(Number).filter(y => y >= lim && qs[y] && qs[y][f] > 0).sort((a, b) => b - a)[0]; return m ? { v: qs[m][f], s: `내 호가 ${m % 100}월` } : r && r.price ? { v: r.price, s: `실거래${r.d ? ' ' + U.date(r.d) : ''}` } : null; };
    return { s: pick('s', rl.sale), r: pick('r', rl.rent) };
  }
  const sum = (a, f) => a.reduce((s, x) => s + (f(x) || 0), 0), diff = (v) => (v == null ? '-' : `<span class="${U.cls(v)}">${v > 0 ? '+' : v < 0 ? '−' : ''}${U.price(Math.abs(v))}</span>`);

  async function draw() {
    if (!root) return; const my = ++seq, L = list();
    const head = `<section class="${opt.mobile ? 'm-card' : 'panel'} hdp"><div class="bar">${opt.mobile ? '' : '<strong>🏡 보유 단지 장부</strong><span class="hint" style="margin:0 0 0 8px">— 산 가격과 전세 만기를 적어 두면 지금 시세와 견줘 드려요</span>'}<span class="grow"></span><button type="button" class="primary" data-hd="add">＋ 보유 단지 넣기</button></div>`;
    if (!L.length) { root.innerHTML = head + `<p class="empty">아직 적은 단지가 없어요.<br>[＋ 보유 단지 넣기]를 눌러 산 가격과 전세 만기일을 적어 보세요.</p></section>`; return; }
    if (!root.querySelector('.hdc')) root.innerHTML = head + '<p class="hint">시세를 읽는 중이에요…</p></section>';
    await Promise.all([Real.quick(L).then(miss => (miss.length ? Real.load(miss) : null)).catch(() => {}), Nm.want(L.map(x => x.id)).catch(() => {}), Rules.load()]); if (my !== seq || !root) return;
    const R = L.map(x => ({ ...x, n: now(x), left: days(x.end) })).sort((a, b) => (a.left ?? 1e9) - (b.left ?? 1e9) || a.name.localeCompare(b.name, 'ko'));
    const both = R.filter(x => x.buy && x.n.s), own = R.filter(x => x.n.s), gain = sum(both, x => x.n.s.v) - sum(both, x => x.buy);
    const box = (k, v, s) => `<div class="card"><div class="k">${k}</div><div class="v">${v}</div><div class="s">${s}</div></div>`;
    root.innerHTML = head + `<div class="cards">${box('보유', `${R.length}채`, due(183).length ? `6개월 안 만기 ${due(183).length}건` : '6개월 안에 끝나는 전세 없음')}
      ${box('지금 시세 합계', U.price(sum(own, x => x.n.s.v)), own.length < R.length ? `시세를 모르는 ${R.length - own.length}채 빼고` : '적은 호가 또는 최근 실거래')}
      ${box('산 가격보다', both.length ? diff(gain) : '-', both.length ? `${U.pct(gain / sum(both, x => x.buy) * 100)} · 세금·중개료를 내기 전 값` : '산 가격을 적으면 나와요')}
      ${box('전세 보증금 + 대출', U.price(sum(R, x => (x.dep || 0) + (x.loan || 0))), `보증금 ${U.price(sum(R, x => x.dep))} · 대출 ${U.price(sum(R, x => x.loan))}`)}
      ${box('빚을 뺀 값', own.length ? U.price(sum(own, x => x.n.s.v - (x.dep || 0) - (x.loan || 0))) : '-', '지금 시세 − 보증금 − 대출')}</div></section>
      <div class="hdcs">${R.map(card).join('')}</div>
      <section class="${opt.mobile ? 'm-card' : 'panel'}"><p class="hint" style="margin:0">지금 시세는 내가 시세트래킹에 적은 호가(석 달 안)를 먼저 쓰고, 없으면 최근 실거래를 써요. 양도세·중개료·보유세는 계산에 넣지 않았어요. 금액은 이 브라우저와 내 Google 계정에만 저장돼요.${opt.mobile ? '' : ' 만기 알림을 텔레그램으로 받으려면 <button type="button" class="rllink" data-hd="tg">알림 › 주간 요약·목표가</button>에서 켜세요.'}</p></section>`;
  }
  function card(x) {
    const s = x.n.s, r = x.n.r, d = s && x.buy ? s.v - x.buy : null, put = x.buy ? x.buy + (x.cost || 0) - (x.dep || 0) - (x.loan || 0) : null, st = stage(x.left), gap = r && x.dep ? r.v - x.dep : null, cap = x.dep ? Math.floor(x.dep * 1.05 / 10) * 10 : null;
    const row = (k, v, sm = '') => `<div class="hdr"><span>${k}</span><b>${v}</b>${sm ? `<small>${sm}</small>` : ''}</div>`;
    return `<section class="${opt.mobile ? 'm-card' : 'panel'} hdc"><div class="hdh"><div><b class="hdn" data-hdcx="${esc(x.id)}">${esc(name(x))}</b>${Rules.badge(x.code)}<small>${esc(x.sgg || '')} ${esc(x.dong || '')} · ${x.g}㎡ (${CONFIG.toPyeong(x.g)}평)${x.buyD ? ` · ${dot(x.buyD)} 삼` : ''}</small></div><button type="button" class="mini" data-hd="edit" data-id="${x.hid}">고치기</button></div>
      ${row('지금 시세', s ? U.price(s.v) : '-', s ? s.s : '최근 거래와 적은 호가가 없어요')}
      ${row('산 가격', x.buy ? U.price(x.buy) : '-', d == null ? '' : `지금 ${diff(d)} (${U.pct(d / x.buy * 100)})`)}
      ${put == null ? '' : row('들어간 돈', U.price(put), `산 가격${x.cost ? ' + 부대비용' : ''}${x.dep ? ' − 보증금' : ''}${x.loan ? ' − 대출' : ''}${d != null && put >= 3000 && Math.abs(d / put) < 10 ? ` · 들어간 돈의 ${U.pct(d / put * 100, 0)}` : ''}`)}
      ${x.dep ? row('전세 보증금', U.price(x.dep), gap == null ? '' : gap >= 0 ? `지금 새로 놓으면 ${U.price(r.v)} (${diff(gap)})` : `지금 전세 시세 ${U.price(r.v)} · <span class="down">${U.price(-gap)} 돌려줘야 할 수 있어요</span>`) : ''}
      ${x.end ? `<div class="hde ${st ? st.c : ''}"><b>${st ? st.t : ''}</b> <span>${dot(x.end)}</span>${x.left > 60 ? `<small>계속 살지 정하는 때: ${addM(x.end, -6)} ~ ${addM(x.end, -2)}${cap ? ` · 5% 올리면 ${U.price(cap)}` : ''}</small>` : st && st.s ? `<small>${st.s}</small>` : ''}</div>` : x.dep ? '<div class="hde"><small>전세 만기일을 적으면 때맞춰 알려 드려요.</small></div>' : ''}
      ${x.memo ? `<p class="hdm">${esc(x.memo)}</p>` : ''}</section>`;
  }

  /* ── 넣기·고치기 창 ── */
  let dlg = null;
  function form(hid, x) {
    if (dlg) dlg.remove(); dlg = document.createElement('div'); dlg.id = 'hdDlg'; let c = x ? { ...x } : null;
    const f = (k, t, ph, type = 'text', tip = '') => `<label title="${esc(tip)}">${t}<input type="${type}" data-k="${k}" ${type === 'text' && k !== 'memo' ? 'inputmode="decimal"' : ''} placeholder="${ph}" value="${esc(x && x[k] != null ? (['buy', 'cost', 'loan', 'dep'].includes(k) ? eokIn(x[k]) : x[k]) : '')}"></label>`;
    dlg.innerHTML = `<div role="dialog" aria-label="보유 단지"><div class="hdh"><b style="font-size:15px">${x ? '보유 단지 고치기' : '보유 단지 넣기'}</b><button type="button" class="mini" data-x>닫기 ✕</button></div>
      <div class="hdpick">${x ? `<b>${esc(name(x))}</b> <small>${x.g}㎡</small>` : '<label>단지<span class="hdfind"><input type="search" id="hdFind" placeholder="단지 이름 두 글자 이상 (예: 관악성원)"></span></label><label>평형<select id="hdG" disabled><option>단지를 먼저 고르세요</option></select></label>'}</div>
      <div class="hdf">${f('buy', '산 가격 (억)', '예: 6.3')}${f('buyD', '산 날', '', 'date')}${f('cost', '취득세 등 부대비용 (억)', '예: 0.08', 'text', '취득세·중개보수·수리비 등')}${f('loan', '남은 대출 (억)', '없으면 비움')}${f('dep', '전세 보증금 (억)', '없으면 비움')}${f('end', '전세 만기일', '', 'date')}</div>
      ${f('memo', '메모', '세입자 갱신 여부, 수리 이력 등')}
      <p class="hint">금액은 억 단위로 적어요. 6억 3천이면 6.3이에요.</p>
      <div class="hdb">${x ? '<button type="button" data-del>지우기</button>' : ''}<span class="grow"></span><button type="button" class="primary" data-ok>저장</button></div></div>`;
    document.body.appendChild(dlg);
    const q = (s) => dlg.querySelector(s), close = () => { if (dlg) dlg.remove(); dlg = null; };
    if (!x) { Finder.attach(q('#hdFind'), async (p) => {
      c = { code: p.code, key: p.key, name: p.name, sido: p.sido, sgg: p.sgg, dong: p.dong, jibun: p.jibun }; const g = q('#hdG'); g.disabled = true; g.innerHTML = '<option>평형을 읽는 중…</option>';
      const a = await Finder.areas(p.code, p.key).catch(() => null); if (!dlg || !c || c.key !== p.key) return; g.innerHTML = (a && a.html) || '<option value="">평형 정보 없음</option>'; if (a && a.best) g.value = a.best; g.disabled = false; }); q('#hdFind').focus(); }
    dlg.onclick = (e) => {
      if (e.target === dlg || e.target.closest('[data-x]')) return close();
      if (e.target.closest('[data-del]')) { if (!confirm(`${name(x)} 기록을 장부에서 지울까요?`)) return; delete all()[hid]; save(); close(); return draw(); }
      if (!e.target.closest('[data-ok]')) return;
      const g = x ? x.g : +(q('#hdG').value || 0); if (!c || !c.key || !g) return U.toast('단지와 평형을 먼저 골라 주세요.');
      const o = { ...(x || {}), ...c, g, id: `${c.code}|${c.key}#${g}`, t: Date.now() }; delete o.hid; delete o.n; delete o.left; let bad = '';
      dlg.querySelectorAll('[data-k]').forEach(i => { const k = i.dataset.k, v = i.value.trim(); if (['buy', 'cost', 'loan', 'dep'].includes(k)) { const m = v ? toMan(v) : null; if (v && m == null) bad = i.parentElement.textContent; if (m == null) delete o[k]; else o[k] = m; } else if (v) o[k] = v; else delete o[k]; });
      if (bad) return U.toast(`${bad.trim()} 칸은 숫자로 적어 주세요.`);
      const rl = Real.any(o.id) || {};
      if (o.buy && o.buy >= 1000000 && !confirm(`산 가격이 ${U.price(o.buy)}이 맞나요? 억 단위로 적는 칸이에요.`)) return;
      if (o.dep && !Ask.ok(o.dep, { id: o.id, f: 'r', name: name(o), real: rl.rent && rl.rent.price })) return;
      all()[hid || 'h' + Date.now().toString(36)] = o; save(); close(); U.toast('장부에 적었어요.'); draw();
    };
    dlg.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  }
  function css() {
    if (document.getElementById('hdCss')) return; const e = document.createElement('style'); e.id = 'hdCss';
    e.textContent = `.hdcs{margin-bottom:14px;display:grid;grid-template-columns:repeat(auto-fill,minmax(330px,1fr));gap:12px}.hdcs .panel{margin:0}.hdh{display:flex;gap:10px;align-items:flex-start;justify-content:space-between;margin-bottom:8px}.hdh small{display:block;color:var(--sub,#9aa6b4);font-size:12px}.hdn{font-size:15px;cursor:pointer;text-decoration:underline dotted;text-underline-offset:3px}
.hdr{display:grid;grid-template-columns:84px 1fr;gap:2px 8px;padding:6px 0;border-top:1px solid var(--line,#2c3644);font-size:13.5px}.hdr span{color:var(--sub,#9aa6b4)}.hdr b{text-align:right}.hdr small{grid-column:1/3;text-align:right;color:var(--sub,#9aa6b4);font-size:12px}.hde{margin-top:8px;padding:8px 10px;border-radius:10px;border:1px solid var(--line,#2c3644);font-size:13px}.hde small{display:block;color:var(--sub,#9aa6b4);font-size:12px;margin-top:2px}.hde.warn{border-color:rgba(212,136,6,.7);background:rgba(212,136,6,.09)}.hde.bad{border-color:rgba(255,92,92,.7);background:rgba(255,92,92,.09)}.hdm{margin:8px 0 0;font-size:12.5px;color:var(--sub,#9aa6b4);white-space:pre-wrap}
#hdDlg{position:fixed;inset:0;z-index:9300;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:12px}#hdDlg>div{width:min(540px,100%);max-height:92vh;overflow:auto;background:var(--panel,var(--card,#151b24));color:var(--text,var(--fg,#eee));border:1px solid var(--line,#333);border-radius:16px;padding:16px 18px;font-size:13.5px}#hdDlg label{display:grid;gap:4px;font-size:12.5px;color:var(--sub,#9aa6b4)}#hdDlg input,#hdDlg select{width:100%;box-sizing:border-box;font-size:15px;padding:9px 10px;border-radius:10px;border:1px solid var(--line,#333);background:var(--bg,#0d1117);color:inherit}#hdDlg input{color:var(--text,var(--fg,#eee))}#hdDlg button{padding:9px 14px;border-radius:10px;border:1px solid var(--line,#333);background:transparent;color:inherit;font:inherit;cursor:pointer}#hdDlg .primary{background:var(--accent,var(--acc,#4f9cff));color:var(--on-accent,var(--acc-ink,#fff));border-color:transparent;font-weight:700}.hdpick{display:grid;grid-template-columns:1.4fr 1fr;gap:10px;margin-bottom:10px}.hdfind{position:relative;display:block}#hdDlg .fdrop{position:absolute;left:0;right:0;top:100%;z-index:3;max-height:260px;overflow:auto;background:var(--panel,var(--card,#151b24));border:1px solid var(--line,#333);border-radius:10px}#hdDlg .fdrop button{display:block;width:100%;text-align:left;border:0;border-radius:0}#hdDlg .fdrop small{display:block;color:var(--sub,#9aa6b4)}.hdf{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px}.hdb{display:flex;gap:8px;margin-top:12px}.hdb .grow{flex:1}
@media (max-width:520px){.hdpick{grid-template-columns:1fr}}`;
    document.head.appendChild(e);
  }
  /** 메뉴 단추에 "곧 만기" 개수 */
  function badge() { const n = due(90).length; document.querySelectorAll('[data-holdn]').forEach(e => { e.textContent = n ? String(n) : ''; e.hidden = !n; }); }
  function open(el, o = {}) {
    css(); opt = o; if (root !== el) { root = el; root.addEventListener('click', (e) => {
      const b = e.target.closest('[data-hd]'), n = e.target.closest('[data-hdcx]');
      if (n) { if (opt.onOpen) opt.onOpen(n.dataset.hdcx); else if (typeof CxView !== 'undefined') CxView.open(n.dataset.hdcx); return; }
      if (!b) return; if (b.dataset.hd === 'add') return form(null, null); if (b.dataset.hd === 'edit') { const x = list().find(v => v.hid === b.dataset.id); return x && form(b.dataset.id, x); }
      if (b.dataset.hd === 'tg' && typeof App !== 'undefined') return App.showTab('alerts3', { exact: true });
    }); }
    draw();
  }
  /** 하루 한 번: 석 달 안에 만기가 오면 알림 띠 */
  function remind() {
    badge(); const l = due(90); if (!l.length) return; const t = String(U.today()); if (Store.get('apt.holdSeen', '') === t) return; Store.set('apt.holdSeen', t);
    U.toast(`🏡 ${name(l[0])} 전세 ${stage(l[0].left).t}${l.length > 1 ? ` 외 ${l.length - 1}건` : ''} — ${window.MBUILD || opt.mobile ? '더보기 › 보유 단지 장부' : '내 분석 › 보유 장부'}에서 보세요.`);
  }
  setTimeout(remind, 5000);
  return { open, draw, list, due, stage, days, now, badge, reload: () => { mem = null; badge(); if (root && root.isConnected && !dlg) draw(); }, KEY: K };
})();
