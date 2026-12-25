/* ─────────────────────────────────────────────────────────
   rules.js — 토지거래허가구역 표시와 취득세 (2026.12.24) · 필요할 때 켜는 선택 기능 (처음엔 꺼져 있음)
   · 켜면: 투자금 · 조건으로 단지 찾기 · 시세트래킹 · 단지 한 장 요약 · 실거래 조회 · 지도 · 앞마당에 [허가] 표시가 붙고,
           갈아타기 계산기·투자금에 "사고 나면 집이 몇 채인지"에 맞춘 취득세가 들어감
   · 지역 목록은 js/rulesdata.js 한 곳. 지정이 바뀌면 그 파일만 고침
   · 세율: 6억 이하 1% · 6~9억 (억×2/3−3)% · 9억 초과 3% / 조정대상지역 2채 8%·3채부터 12% / 그 밖 3채 8%·4채부터 12%
           + 지방교육세(기본세율의 1/10, 중과는 0.4%) + 농어촌특별세(전용 85㎡ 초과: 0.2%, 8%면 0.6%, 12%면 1.0%)
     일시적 2주택·저가주택 같은 예외는 넣지 않음 → 참고용
   쓰는 법: Rules.on() · Rules.permit(지역코드) · Rules.badge(지역코드) · Rules.tax(만원, 전용㎡, 지역코드) · Rules.chip()
   ───────────────────────────────────────────────────────── */
const Rules = (() => {
  const K = 'apt.rules.v1'; let mem = null, P = null, A = null, unknown = [], ready = null;
  const st = () => mem || (mem = Object.assign({ on: 0, n: 1 }, Store.get(K, null) || {}));
  const on = () => !!st().on, count = () => Math.min(4, Math.max(1, +st().n || 1));
  const D = typeof RULE_AREAS !== 'undefined' ? RULE_AREAS : { asOf: '', permit: [], adjust: [], tenant: '', src: [] };
  const day = (n) => `${Math.floor(n / 10000)}.${Math.floor(n / 100) % 100}.${n % 100}`;
  /** 이름 목록 → 지역코드 */
  function load() {
    return ready || (ready = Data.regions().then(rs => {
      P = new Map(); A = new Set(); unknown = []; const today = U.today();
      const codes = (t) => { const m = /^(\S+)\s+(.+)$/.exec(t.trim()); const r = m ? rs.filter(x => x[1] === m[1] && (m[2] === '*' || x[2] === m[2])) : []; if (!r.length) unknown.push(t); return r.map(x => x[0]); };
      D.permit.forEach(p => { if (p.until >= today) p.areas.forEach(t => codes(t).forEach(c => P.set(c, p.until))); });
      D.adjust.forEach(t => codes(t).forEach(c => A.add(c)));
    }).catch(e => { console.warn(e); P = new Map(); A = new Set(); }));
  }
  /** 허가구역이면 끝나는 날(숫자), 아니면 0. 켜져 있지 않아도 답함 */
  const until = (code) => (P && P.get(String(code))) || 0;
  const permit = (code) => (on() ? until(code) : 0);
  const adj = (code) => !!(A && A.has(String(code)));
  /** 작은 [허가] 표시 (꺼져 있으면 빈 글자) */
  const badge = (code) => { const u = permit(code); return u ? `<span class="rlb" title="토지거래허가구역 (~${day(u)})\n살 때 구청 허가가 필요하고, 들어가서 2년을 살아야 해요. 전세를 끼고 사기 어려운 곳이에요.">허가</span>` : ''; };
  const pctR = (r) => +r.toFixed(2);
  /** 취득세 합계. price 만원, area 전용㎡, n 사고 나면 몇 채 → { rate, edu, farm, total(%), won(만원), heavy } */
  function calc(price, area, code, n) {
    if (!(price > 0)) return null; n = n || count();
    const a = adj(code), h = a ? (n >= 3 ? 12 : n === 2 ? 8 : 0) : (n >= 4 ? 12 : n === 3 ? 8 : 0), e = price / 10000;
    const rate = h || (e <= 6 ? 1 : e <= 9 ? Math.round((e * 2 / 3 - 3) * 10000) / 10000 : 3), big = +area > 85;
    const edu = h ? 0.4 : rate / 10, farm = !big ? 0 : h === 12 ? 1 : h === 8 ? 0.6 : 0.2, total = rate + edu + farm;
    return { rate, edu, farm, total: pctR(total), won: Math.round(price * total / 100), heavy: !!h, adj: a, n };
  }
  /** 켜져 있을 때만 계산 (꺼져 있으면 null) */
  const tax = (price, area, code) => (on() ? calc(price, area, code) : null);
  const nText = (n) => (n >= 4 ? '4채 이상' : `${n}채`);
  const wonT = (v) => (v >= 10000 ? U.price(v) : v.toLocaleString() + '만원');
  const taxText = (t) => (t ? `취득세 ${wonT(t.won)} (${t.total}%${t.heavy ? ' 중과' : ''})` : '');
  /** 단지 한 곳에 붙이는 설명 한 줄 (꺼져 있으면 빈 글자) */
  function line(code, price, area) {
    if (!on()) return '';
    const u = until(code), t = price ? calc(price, area, code) : null;
    return `<div class="rlline">${u ? `<b class="rlb">허가</b> 토지거래허가구역이에요 (~${day(u)}). 구청 허가를 받고 들어가 2년을 살아야 해서 전세를 끼고 사기 어려워요.` : '토지거래허가구역이 아니에요.'}${t ? ` 사고 나면 ${nText(t.n)}일 때 <b>${taxText(t)}</b>` : ''} <button type="button" class="rllink" data-rules>바꾸기</button></div>`;
  }
  const chip = () => `<button type="button" class="bschip rlchip${on() ? ' on' : ''}" data-rules title="토지거래허가구역 표시와 취득세 계산을 켜고 끕니다">${on() ? `🏛 허가구역·취득세 켜짐 · 사고 나면 ${nText(count())} ▾` : '🏛 허가구역·취득세 표시 켜기'}</button>`;

  /* ── 켜고 끄는 창 ── */
  let box = null, tmp = null;
  function css() {
    if (document.getElementById('rlCss')) return; const e = document.createElement('style'); e.id = 'rlCss';
    e.textContent = `.rlb{display:inline-block;margin-left:4px;padding:0 5px;border-radius:6px;font-size:10.5px;line-height:1.6;font-weight:700;color:#d48806;border:1px solid rgba(212,136,6,.55);background:rgba(212,136,6,.12);vertical-align:1px;white-space:nowrap}
.rlchip.on{color:#d48806;border-color:rgba(212,136,6,.6)}.rlline{margin:6px 0 0;font-size:12.5px;line-height:1.65;color:var(--sub,#9aa6b4)}.rlline b:not(.rlb){color:var(--text,#eee)}.rllink{border:0;background:transparent;color:var(--accent,var(--acc,#4f9cff));font:inherit;padding:0 2px;cursor:pointer;text-decoration:underline}
#rlBox{position:fixed;inset:0;z-index:9600;display:flex;align-items:center;justify-content:center;padding:14px;background:rgba(0,0,0,.55)}#rlBox[hidden]{display:none}#rlBox>div{width:min(560px,100%);max-height:88vh;overflow:auto;padding:16px 18px;border-radius:14px;background:var(--panel,var(--card,#151b24));color:var(--text,#eee);border:1px solid var(--line,#333);font-size:13.5px;line-height:1.65}
#rlBox h4{margin:14px 0 6px;font-size:14px}#rlBox p{margin:0 0 6px;color:var(--sub,#9aa6b4);font-size:12.5px}#rlBox .r{display:flex;gap:6px;flex-wrap:wrap}#rlBox button{font:inherit;padding:8px 14px;border-radius:10px;border:1px solid var(--line,#333);background:transparent;color:inherit;cursor:pointer}#rlBox .r button{flex:1;min-width:92px}#rlBox button.on{border-color:var(--accent,var(--acc,#4f9cff));box-shadow:inset 0 0 0 1px var(--accent,var(--acc,#4f9cff));font-weight:700}#rlBox .go{background:var(--accent,var(--acc,#4f9cff));color:var(--on-accent,var(--acc-ink,#fff));border-color:transparent;font-weight:700}#rlBox ul{margin:4px 0 0;padding-left:18px;font-size:12.5px;color:var(--sub,#9aa6b4)}#rlBox a{color:var(--accent,var(--acc,#4f9cff))}`;
    document.head.appendChild(e);
  }
  function draw(regs) {
    const o = tmp, names = (list) => { const s = {}; list.forEach(t => { const [a, ...b] = t.split(' '); (s[a] = s[a] || []).push(b.join(' ')); }); return Object.entries(s).map(([a, b]) => (b[0] === '*' ? `${a.replace(/특별시$/, '')} 전체` : b.join(', '))).join(' · '); };
    const ex = [80000, 120000].map(p => { const t = calc(p, 84, '41173', o.n); return t ? `${p / 10000}억 → ${wonT(t.won)} (${t.total}%)` : ''; }).join(' · ');
    box.firstChild.innerHTML = `<div style="display:flex;align-items:center;gap:8px"><b style="flex:1;font-size:15px">🏛 토지거래허가구역 · 취득세</b><button type="button" data-x>닫기 ✕</button></div>
      <h4>표시</h4><div class="r"><button type="button" data-on="0" class="${o.on ? '' : 'on'}">끄기</button><button type="button" data-on="1" class="${o.on ? 'on' : ''}">켜기</button></div>
      <p style="margin-top:6px">켜면 허가구역 단지·지역에 <span class="rlb" style="margin:0">허가</span> 표시가 붙고, 갈아타기 계산기와 투자금에 취득세가 들어가요.</p>
      <h4>이 집을 사고 나면 집이 모두 몇 채인가요?</h4><div class="r">${[1, 2, 3, 4].map(n => `<button type="button" data-n="${n}" class="${o.n === n ? 'on' : ''}">${nText(n)}</button>`).join('')}</div>
      <p style="margin-top:6px">조정대상지역은 2채 8%, 3채부터 12%예요. 그 밖의 지역은 3채 8%, 4채부터 12%예요. 예) 안양 동안구 전용 84㎡ ${ex}</p>
      <h4>지금 허가구역 <small style="font-weight:400;color:var(--sub,#9aa6b4)">${U.esc(D.asOf)} 기준</small></h4>
      <ul>${D.permit.map(p => `<li>~${day(p.until)}: ${U.esc(names(p.areas))}</li>`).join('')}</ul>
      <p style="margin-top:6px">허가를 받으면 들어가서 2년을 살아야 해요. ${U.esc(D.tenant)}</p>
      ${unknown.length ? `<p style="color:#ff7a7a">앱에 없는 이름: ${U.esc([...new Set(unknown)].join(', '))} — js/rulesdata.js 를 확인해 주세요.</p>` : ''}
      <p>일시적 2주택·공시가격이 낮은 집 같은 예외는 계산에 넣지 않았어요. 지정은 몇 달마다 바뀔 수 있으니 <b>실제 허가와 세금은 관할 구청에서 꼭 확인</b>하세요.</p>
      <p>${D.src.map(([t, u]) => `<a href="${U.esc(u)}" target="_blank" rel="noopener">${U.esc(t)}</a>`).join(' · ')}</p>
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:8px"><button type="button" data-x>취소</button><button type="button" class="go" data-go>적용</button></div>`;
  }
  async function open() {
    css(); await load(); tmp = Object.assign({}, st(), { n: count() });
    if (!box) { box = document.createElement('div'); box.id = 'rlBox'; box.setAttribute('role', 'dialog'); box.innerHTML = '<div></div>'; document.body.appendChild(box);
      box.onclick = (e) => {
        if (e.target === box || e.target.closest('[data-x]')) { box.hidden = true; return; }
        const a = e.target.closest('[data-on]'), n = e.target.closest('[data-n]');
        if (a) { tmp.on = +a.dataset.on; return draw(); } if (n) { tmp.n = +n.dataset.n; tmp.on = 1; return draw(); }
        if (e.target.closest('[data-go]')) { box.hidden = true; set(tmp); }
      };
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && box) box.hidden = true; }); }
    draw(); box.hidden = false;
  }
  function set(o) {
    const a = st(); if (!!a.on === !!o.on && +a.n === +o.n) return;
    mem = { on: o.on ? 1 : 0, n: +o.n || 1 }; Store.set(K, mem);
    U.toast(mem.on ? '허가구역·취득세 표시를 켰어요. 화면을 다시 엽니다.' : '허가구역·취득세 표시를 껐어요. 화면을 다시 엽니다.'); setTimeout(() => location.reload(), 600);
  }
  document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('[data-rules]')) { e.preventDefault(); e.stopPropagation(); open(); } }, true);
  css(); load();
  return { on, count, load, until, permit, adj, badge, calc, tax, taxText, nText, line, chip, open, day, asOf: D.asOf, reload: () => { mem = null; }, _unknown: () => unknown };
})();
