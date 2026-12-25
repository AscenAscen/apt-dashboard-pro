/* ───────────── 월간 요약 ─────────────
   data/monthly_summary.json (scripts/monthly_summary.py 가 자동 수집 때 만듦) 을 보여줍니다.
   2026.12.24  전월 대비는 "같은 단지·같은 평형"끼리만 견줌(짝이 5쌍 미만이면 부족 표시) · 투자금은 신규 전세 기준 · 신고가·급락은 세대수로 먼저 나눔 · 취소된 신고가 따로
   예전 모양 자료(v 없음)면 예전처럼 평균끼리 견준 값을 보여 줌 */
const Monthly = (() => {
  const $ = (id) => document.getElementById(id);
  let J = null, ready = false, grp = 'a', hhOk = false, MINP = 5;
  const GRP = [['a', '300세대 이상'], ['b', '100~299세대'], ['c', '100세대 미만·모름'], ['o', '직전 거래가 2년 넘음'], ['', '모두']];
  const lab = (m) => `${String(m).slice(0, 4)}년 ${+String(m).slice(4)}월`;
  const eok = (v) => (v == null ? '-' : (v / 10000).toFixed(2).replace(/\.?0+$/, '') + '억');
  const dif = (v) => (v == null ? '-' : Math.abs(v) < 50 ? '<span class="msz">0</span>' :      // 0.005억 미만 = 변화 없음 (회색)
     `<span class="${v > 0 ? 'up' : 'down'}">${v > 0 ? '+' : '−'}${Math.abs(v / 10000).toFixed(2).replace(/\.?0+$/, '')}억</span>`);
  /** 같은 단지끼리 변화 (n = 짝 수) */
  const pc = (v, n) => (n >= MINP && v != null ? `<span class="${U.cls(v)}" title="지난달과 이번 달에 모두 거래된 같은 단지·평형 ${n}쌍의 가운데 값">${v > 0 ? '+' : ''}${v.toFixed(1)}%</span><small> ${n}쌍</small>` : `<span class="msz" title="두 달 모두 거래된 같은 단지·평형이 ${n || 0}쌍뿐이라 견주기 어려워요">비교할 단지 부족</span>`);
  const idOf = (x) => (x.j != null ? `${x.code}|${x.dong}|${x.j}|${x.name}` : ''), nm = (x) => (idOf(x) ? Nm.html(idOf(x), x.name) : U.esc(x.name));
  const hh = (x) => x.hh ?? (HhOf.of(x.code, x.dong, x.name) || null);
  const pass = (x) => { const v = +$('msHh').value || 0; return !v || (hh(x) || 0) >= v; };
  function render() {
    const m = $('msMonth').value, d = J && J.months[m], out = $('msOut');
    if (!d) { out.innerHTML = '<p class="hint">이 달 요약이 없습니다.</p>'; return; }
    const v2 = d.v >= 2;
    if (!v2 && !hhOk) HhOf.load(Object.values(J.months).flatMap(z => [...z.highs, ...z.drops]).map(x => x.code)).then(() => { hhOk = true; render(); }).catch(console.error);
    $('msHh').closest('label').hidden = v2;                                  // 새 자료는 아래 묶음 단추로 거름
    const rg = Object.entries(d.regions).map(([code, r]) => ({ code, ...r })).filter(r => r.n > 0).sort((a, b) => b.n - a.n).slice(0, 40);
    const side = (list, tot, kind) => {
      const show = v2 ? (grp ? list.filter(x => x.t === grp) : list) : hhOk ? list.filter(pass) : list, all = v2 ? (grp ? (tot || {})[grp] || show.length : Object.values(tot || {}).reduce((s, n) => s + n, 0)) : list.length;
      const rows = show.slice(0, 60).map(x => `<tr${idOf(x) ? ` data-ms="${U.esc(idOf(x))}" data-g="${x.g}"` : ''}><td class="l">${U.esc(x.sgg)} ${U.esc(x.dong)} <b>${nm(x)}</b>${Rules.badge(x.code)}</td><td>${(hh(x) || '-').toLocaleString()}</td><td>${x.g}㎡</td><td>${eok(x.price)}</td><td>${eok(x.prev)}${x.pd ? `<small>${U.date(x.pd)}</small>` : ''}</td><td class="${kind === 'h' ? 'up' : 'down'}">${x.pct > 0 ? '+' : ''}${x.pct}%</td><td>${U.date(x.d)}</td></tr>`).join('');
      return { all, n: Math.min(60, show.length), html: `<div class="tablewrap short"><table class="grid"><thead><tr><th class="l">단지</th><th>세대수</th><th>평형</th><th>거래가</th><th>${kind === 'h' ? '그전 최고가' : '직전 거래가'}</th><th>변화</th><th>거래일</th></tr></thead><tbody>${rows || '<tr><td colspan="7" class="l">고른 묶음에 맞는 거래가 없습니다.</td></tr>'}</tbody></table></div>` };
    };
    const H = side(d.highs, d.highsN, 'h'), D = side(d.drops, d.dropsN, 'd'), num = (a) => `${a.all.toLocaleString()}건${a.n < a.all ? ` 중 ${a.n}건 표시` : ''}`;
    const sd = v2 ? Object.entries(d.sido || {}).filter(([, s]) => s.m84n >= MINP).map(([k, s]) => `<span class="mssd"><b>${U.esc(k.replace(/특별자치도|특별자치시|특별시|광역시/, '').replace('충청', '충').replace('전라', '전').replace('경상', '경').replace(/^(충|전|경)(.)도$/, '$1$2'))}</b> 매매 ${pcOnly(s.m84)} · 전세 ${s.q84n >= MINP ? pcOnly(s.q84) : '-'}</span>`).join('') : '';
    out.innerHTML = `<p class="hint">갱신 ${U.esc(J.updated)} · ${v2 ? `<b>전월 대비</b>는 두 달 모두 거래된 <b>같은 단지·같은 평형</b>끼리 견준 값이에요. 평균 매매가는 그달 팔린 집의 평균이라, 비싼 집이 많이 팔린 달에는 저절로 올라가요. 투자금 = 평균 매매가 − 평균 <b>신규</b> 전세가.` : '금액은 평균(만원 단위 자료). 투자금 = 평균 매매가 − 평균 전세가. 다음 자동 수집 뒤에는 전월 대비가 "같은 단지끼리"로 바뀝니다.'}</p>
      ${sd ? `<h4>시도별 전월 대비 (전용 84㎡, 같은 단지끼리)</h4><div class="mssds">${sd}</div>` : ''}
      <h4>지역별 (거래 많은 순 40곳)</h4><div class="tablewrap short"><table class="grid"><thead><tr><th class="l">지역</th><th>매매 건수</th><th>84㎡ 평균</th><th>매매 전월 대비</th>${v2 ? '<th>전세 전월 대비</th>' : ''}<th>84㎡ 투자금</th>${v2 ? '' : '<th>전월 대비</th>'}<th>59㎡ 평균</th>${v2 ? '<th>매매 전월 대비</th>' : ''}<th>59㎡ 투자금</th></tr></thead><tbody>` +
      rg.map(r => `<tr><td class="l">${U.esc(r.name)}${Rules.badge(r.code)}</td><td>${r.n.toLocaleString()}</td><td>${eok(r.s84)}</td><td>${v2 ? pc(r.m84, r.m84n) : dif(r.ds84)}</td>${v2 ? `<td>${pc(r.q84, r.q84n)}</td>` : ''}<td>${eok(r.inv84)}</td>${v2 ? '' : `<td>${dif(r.dinv84)}</td>`}<td>${eok(r.s59)}</td>${v2 ? `<td>${pc(r.m59, r.m59n)}</td>` : ''}<td>${eok(r.inv59)}</td></tr>`).join('') + '</tbody></table></div>' +
      (v2 ? `<div class="chips msgrp" role="group" aria-label="세대수 묶음">${GRP.map(([k, t]) => `<button type="button" data-msg="${k}" class="mini${grp === k ? ' on' : ''}">${t}</button>`).join('')}</div>` : '') +
      `<h4>신고가 (${num(H)}, 상승률 큰 순)</h4>${H.html}<h4>급락 거래 (${num(D)}, 직전보다 10%↓)</h4>${D.html}` +
      (v2 && (d.gone || []).length ? `<details class="msgone"><summary>신고가였다가 취소된 거래 ${d.gone.length}건</summary><p class="hint">높은 값에 신고했다가 나중에 취소된 거래예요. 위 신고가 표에서는 이미 뺐어요.</p><div class="tablewrap short"><table class="grid"><thead><tr><th class="l">단지</th><th>평형</th><th>취소된 거래가</th><th>그전 최고가</th><th>거래일</th><th>취소일</th></tr></thead><tbody>${d.gone.slice(0, 80).map(x => `<tr><td class="l">${U.esc(x.sgg)} ${U.esc(x.dong)} <b>${nm(x)}</b></td><td>${x.g}㎡</td><td><s>${eok(x.price)}</s></td><td>${eok(x.prev)}</td><td>${U.date(x.d)}</td><td>${U.date(x.cd)}</td></tr>`).join('')}</tbody></table></div></details>` : '');
    const ids = [...d.highs, ...d.drops].filter(x => !grp || x.t === grp).slice(0, 160).map(idOf).filter(Boolean); if (ids.length) Nm.want(ids, () => { if ($('msMonth').value === m) render(); });
  }
  const pcOnly = (v) => (v == null ? '-' : `<span class="${U.cls(v)}">${v > 0 ? '+' : ''}${v.toFixed(1)}%</span>`);
  async function open() {
    if (!$('msMonth')) return;
    if (!ready) {
      ready = true; $('msHh').innerHTML = HhOf.opts(HhOf.min()); $('msHh').onchange = () => { HhOf.setMin($('msHh').value); render(); };
      J = await Data.monthly(); const nd = new Date(), nowYm = nd.getFullYear() * 100 + nd.getMonth() + 1;
      if (!J || !J.months) { $('msOut').innerHTML = '<p class="hint">아직 월간 요약이 없습니다. 자동 수집이 한 번 돌고 나면 생깁니다. (scripts/monthly_summary.py)</p>'; $('msMonth').innerHTML = ''; return; }
      $('msMonth').innerHTML = Object.keys(J.months).sort().reverse().map(m => `<option value="${m}">${lab(m)}${+m === nowYm ? ' (집계 중)' : ''}</option>`).join('');
      const done = Object.keys(J.months).filter(m => +m < nowYm).sort().pop(); if (done) $('msMonth').value = done;      // 이번 달은 신고가 덜 끝나 지난달부터 보여 줌
      $('msMonth').onchange = render;
      $('msOut').addEventListener('click', (e) => {
        const b = e.target.closest('[data-msg]'); if (b) { grp = b.dataset.msg; const y = scrollY; render(); scrollTo(0, y); return; }
        const r = e.target.closest('tr[data-ms]'); if (r && typeof CxView !== 'undefined') CxView.open(`${r.dataset.ms}#${r.dataset.g}`);
      });
      $('btnMsExcel').onclick = () => {
        const d = J.months[$('msMonth').value]; if (!d) return; const v2 = d.v >= 2, t = Object.fromEntries(GRP);
        const line = (x) => [x.sgg, x.dong, idOf(x) ? Nm.text(idOf(x), x.name) : x.name, x.g, x.hh ?? '', t[x.t] || '', x.price, x.prev, x.pct, x.d];
        U.download(`월간요약_${$('msMonth').value}`, [
          { name: '지역별', rows: v2 ? [['지역', '매매건수', '84㎡ 평균매매(만원)', '84 매매 전월대비%(같은 단지)', '짝 수', '84 전세 전월대비%(같은 단지)', '짝 수', '84 신규전세(만원)', '84 투자금(만원)', '59㎡ 평균매매(만원)', '59 매매 전월대비%', '짝 수', '59 투자금(만원)'], ...Object.values(d.regions).map(r => [r.name, r.n, r.s84, r.m84, r.m84n, r.q84, r.q84n, r.k84, r.inv84, r.s59, r.m59, r.m59n, r.inv59])]
            : [['지역', '매매건수', '84㎡매매', '84전월대비', '84투자금', '84투자금변화', '59㎡매매', '59투자금'], ...Object.values(d.regions).map(r => [r.name, r.n, r.s84, r.ds84, r.inv84, r.dinv84, r.s59, r.inv59])] },
          { name: '신고가', rows: [['지역', '동', '단지', '평형', '세대수', '묶음', '거래가', '직전최고', '변화%', '거래일'], ...d.highs.map(line)] },
          { name: '급락', rows: [['지역', '동', '단지', '평형', '세대수', '묶음', '거래가', '직전가', '변화%', '거래일'], ...d.drops.map(line)] },
          ...(v2 && (d.gone || []).length ? [{ name: '취소된 신고가', rows: [['지역', '동', '단지', '평형', '거래가', '그전 최고', '거래일', '취소일'], ...d.gone.map(x => [x.sgg, x.dong, x.name, x.g, x.price, x.prev, x.d, x.cd])] }] : [])], 'xlsx');
      };
    }
    if ($('msHh').value !== String(HhOf.min())) $('msHh').value = HhOf.min();
    render();
  }
  return { open };
})();
