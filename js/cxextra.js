/* ─────────────────────────────────────────────────────────
   cxextra.js — 단지 창·실거래 상세에 붙는 추가 정보 (2026.12.24, PC·휴대폰 공용)
   · 지난 하락장 성적표  : 2008년·2022년 하락장 때 얼마나 떨어졌고 언제 되찾았는지 + 같은 구 가운데값 (자료 data/down)
   · 층·동별 차이        : 같은 평형의 앞뒤 석 달 평균과 견준 값 (3건 이상일 때만). 동은 등기를 마친 거래에만 나와 있음
   · 거래마다 붙는 표시  : 직거래 · 신규/갱신 · 동 · 등기 · 법인이 산/판 거래 (자료 data/salex)
   · 취소된 거래         : 신고했다가 나중에 해제된 매매 (자료 data/cancel)
   · 주차·난방           : 세대당 주차 (자료 data/kaptx)
   자료 저장소가 아직 새 자료를 만들지 않았으면 그 칸만 조용히 빠집니다
   쓰는 법: const x = await CxExtra.load(코드, 단지키, 전용㎡); x.mark(거래) · CxExtra.html(x, 매매거래) · CxExtra.info(x)
   ───────────────────────────────────────────────────────── */
const CxExtra = (() => {
  const ymT = (m) => `${Math.floor(m / 100)}.${String(m % 100).padStart(2, '0')}`, mi = (m) => Math.floor(m / 100) * 12 + m % 100 - 1;
  const med = (a) => { if (!a.length) return null; const b = [...a].sort((x, y) => x - y), n = b.length >> 1; return b.length % 2 ? b[n] : (b[n - 1] + b[n]) / 2; };
  const pc = (v, d = 1) => (v == null ? '-' : `<span class="${U.cls(+v.toFixed(d))}">${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(d)}%</span>`);
  const span = (a, b) => { const n = mi(b) - mi(a), y = Math.floor(n / 12), m = n % 12; return `${y ? y + '년' : ''}${y && m ? ' ' : ''}${m || !y ? m + '달' : ''}`; };
  const ago = (y) => { const t = new Date(); return (t.getFullYear() - y) * 10000 + (t.getMonth() + 1) * 100 + t.getDate(); };

  async function load(code, key, g) {
    const y = new Date().getFullYear(), no = (e) => { console.warn(e); return null; };
    const [down, can, ex, px] = await Promise.all([Data.down(code).catch(no), Data.cancels(code, key, g).catch(no), Data.saleExtra(code, key, 2023, y).catch(no), Data.kaptx(code).catch(no)]);
    const x = { code: String(code), key, g: +g, down: null, med: null, can: can || [], ex: ex || new Map(), park: px ? px(key) : null };
    if (down && down.size) {
      x.down = down.get(`${code}|${key}#${g}`) || null; x.hasDown = true;
      const a1 = [], a2 = []; for (const [id, v] of down) if (id.startsWith(x.code + '|') && Math.abs(+id.slice(id.lastIndexOf('#') + 1) - g) <= 8) { if (v.d1 != null) a1.push(v.d1); if (v.d2 != null) a2.push(v.d2); }
      x.med = { d1: a1.length >= 5 ? med(a1) : null, d2: a2.length >= 5 ? med(a2) : null };
    }
    x.of = (t) => x.ex.get(Data.xkey(t)) || null;
    x.mark = (t, kind) => mark(t, x, kind);
    return x;
  }

  /** 거래 한 줄에 붙이는 작은 표시 (HTML). kind = '매매' | '전세' */
  function mark(t, x, kind) {
    const o = [], b = (s, tip, c = '') => o.push(`<span class="cxm ${c}" title="${U.esc(tip)}">${U.esc(s)}</span>`);
    if (kind === '전세') { if (t.rk === 'n') b('신규', '새로 맺은 전세 계약'); if (t.rk === 'r') b('갱신', '살던 세입자가 이어서 맺은 계약. 시세보다 쌀 수 있어요', 'w'); return o.join(''); }
    if (t.direct) b('직거래', '중개사 없이 직접 한 거래. 가족 사이 거래일 수 있어요', 'w');
    const e = x && x.of(t); if (!e) return o.join('');
    if (e.dong) b(`${e.dong}동`, '등기를 마친 거래라 동이 공개됐어요');
    if (e.buy) b('법인이 삼', '산 쪽이 법인인 거래', 'c'); if (e.sell) b('법인이 팜', '판 쪽이 법인인 거래', 'c');
    if (e.reg) b('등기', '등기까지 마친 거래'); else if (t.d <= ago(0) - 0 && mi(Math.floor(U.today() / 100)) - mi(Math.floor(t.d / 100)) >= 6) b('등기 안 됨', '계약한 지 6달이 넘었는데 아직 등기가 확인되지 않았어요. 잔금이 길거나, 드물게 거짓 신고일 수 있어요', 'w');
    return o.join('');
  }

  /** 지난 하락장 성적표 */
  function downHtml(x) {
    if (!x.hasDown) return '';
    const d = x.down || {};
    const row = (t, v, p, b, r, m, end) => (v == null ? `<tr><td class="l">${t}</td><td colspan="4" class="l"><small>거래가 적거나 아직 없던 단지라 알 수 없어요</small></td></tr>`
      : `<tr><td class="l">${t}<small>${ymT(p)} → ${ymT(b)}</small></td><td><b>${pc(v)}</b></td><td>${m == null ? '-' : pc(m)}</td><td>${m == null ? '' : v > m + 1.5 ? '덜 떨어짐' : v < m - 1.5 ? '더 떨어짐' : '비슷함'}</td><td>${r ? `${ymT(r)}<small>고점부터 ${span(p, r)}</small>` : r === 0 ? `아직<small>${end}</small>` : '-'}</td></tr>`);
    const now = Math.floor(U.today() / 100);
    return `<div class="cxx"><h4>지난 하락장 성적표 <small>전용 ${x.g}㎡</small></h4><div class="tablewrap"><table class="cxxt"><thead><tr><th class="l">하락장</th><th>고점 → 바닥</th><th>같은 구<br>가운데값</th><th>견줘 보면</th><th>옛 고점을<br>되찾은 때</th></tr></thead><tbody>
      ${row('2008년', d.d1, d.p1, d.t1, d.r1, x.med && x.med.d1, '')}${row('2022년', d.d2, d.p2, d.t2, d.r2, x.med && x.med.d2, d.p2 ? `고점부터 ${span(d.p2, now)}째` : '')}</tbody></table></div>
      <p class="hint">석 달 평균(3건 이상) 기준, 1~3층과 직거래는 뺐어요. 지난 일이 다시 똑같이 일어난다는 뜻은 아니에요.</p></div>`;
  }

  /** 층·동별 차이. sale = 한 평형의 매매 거래 [{d, price, floor, direct, area}] */
  function gaps(sale, x) {
    const a = (sale || []).filter(t => !t.direct && t.price > 0).sort((p, q) => p.d - q.d), by = new Map();
    a.forEach(t => { const m = mi(Math.floor(t.d / 100)); (by.get(m) || by.set(m, []).get(m)).push(t); });
    const F = [[1, 3, '1~3층'], [4, 9, '4~9층'], [10, 19, '10~19층'], [20, 999, '20층 이상']].map(([lo, hi, t]) => ({ lo, hi, t, v: [] })), D = new Map(); let corp = [0, 0], c2 = 0; const d2 = ago(2);
    for (const t of a) {
      const m = mi(Math.floor(t.d / 100)); let s = 0, n = 0; for (let k = m - 1; k <= m + 1; k++) for (const o of by.get(k) || []) if (o !== t) { s += o.price; n++; }
      const e = x && x.of(t); if (t.d >= d2 && e) { c2++; if (e.buy) corp[0]++; if (e.sell) corp[1]++; }
      if (n < 2) continue; const r = (t.price / (s / n) - 1) * 100; if (Math.abs(r) > 45) continue;
      const f = F.find(z => t.floor >= z.lo && t.floor <= z.hi); if (f) f.v.push(r); if (e && e.dong) (D.get(e.dong) || D.set(e.dong, []).get(e.dong)).push(r);
    }
    return { floors: F.filter(f => f.v.length >= 3).map(f => ({ t: f.t, n: f.v.length, v: med(f.v) })), dongs: [...D].filter(([, v]) => v.length >= 3).map(([t, v]) => ({ t: `${t}동`, n: v.length, v: med(v) })).sort((p, q) => q.v - p.v), corp, c2 };
  }
  function gapHtml(sale, x) {
    const r = gaps(sale, x), bar = (o) => `<li><span>${U.esc(o.t)}</span><i><b class="${o.v >= 0 ? 'p' : 'm'}" style="width:${Math.min(50, Math.abs(o.v) * 3.2).toFixed(1)}%"></b></i><em>${pc(o.v)}</em><small>${o.n}건</small></li>`;
    if (!r.floors.length && !r.dongs.length) return `<div class="cxx"><h4>층·동별 차이</h4><p class="hint">같은 때 팔린 집이 적어서 층끼리 견줄 수 없어요.</p></div>`;
    const dg = r.dongs.length > 8 ? [...r.dongs.slice(0, 4), ...r.dongs.slice(-4)] : r.dongs;
    return `<div class="cxx"><h4>층·동별 차이 <small>전용 ${x.g}㎡ · 앞뒤 석 달 평균과 견준 값</small></h4><ul class="cxb">${r.floors.map(bar).join('')}</ul>${dg.length ? `<ul class="cxb">${dg.map(bar).join('')}</ul>` : ''}
      <p class="hint">${dg.length ? `동은 등기를 마친 거래에만 나와요.${r.dongs.length > 8 ? ' 비싼 4개 동과 싼 4개 동만 보여 드려요.' : ''}` : '동별 차이는 등기를 마친 거래가 동마다 3건 이상 모이면 나와요.'}${r.c2 >= 5 && (r.corp[0] || r.corp[1]) ? ` 최근 2년 ${r.c2}건 가운데 법인이 산 거래 ${r.corp[0]}건, 판 거래 ${r.corp[1]}건이에요.` : ''}</p></div>`;
  }
  /** 취소된 거래 */
  function cancelHtml(x) {
    if (!x.can.length) return '';
    return `<details class="cxx"><summary>취소된 매매 ${x.can.length}건 <small>신고했다가 나중에 해제된 거래</small></summary><div class="tablewrap short"><table class="cxxt"><thead><tr><th>계약일</th><th>층</th><th>금액</th><th>취소일</th></tr></thead><tbody>${x.can.slice(0, 40).map(t => `<tr><td>${U.date(t.d)}</td><td>${t.floor ?? ''}</td><td><s>${U.price(t.price)}</s></td><td>${U.date(t.cd)}</td></tr>`).join('')}</tbody></table></div></details>`;
  }
  /** 주차·난방 한 줄 */
  const info = (x) => { const p = x && x.park; return p ? [p.per ? `주차 세대당 ${p.per}대${p.pu != null && p.pk ? ` (지하 ${Math.round(p.pu / p.pk * 100)}%)` : ''}` : '', p.heat, p.mf ? `최고 ${p.mf}층` : ''].filter(Boolean).join(' · ') : ''; };
  const html = (x, sale) => `<div class="cxxs">${downHtml(x)}${gapHtml(sale, x)}</div>${cancelHtml(x)}`;

  if (!document.getElementById('cxxCss')) { const e = document.createElement('style'); e.id = 'cxxCss';
    e.textContent = `.cxm{display:inline-block;margin:0 3px 0 0;padding:0 5px;border-radius:5px;font-size:11px;line-height:1.55;border:1px solid var(--line,#2c3644);color:var(--sub,#9aa6b4);white-space:nowrap}.cxm.w{color:#d48806;border-color:rgba(212,136,6,.5)}.cxm.c{color:#b388ff;border-color:rgba(179,136,255,.5)}
.cxxs{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:14px 22px;margin:14px 0 0}.cxx h4{margin:0 0 6px;font-size:14px}.cxx h4 small,.cxx summary small{font-weight:400;color:var(--sub,#9aa6b4);font-size:12px}.cxx .hint{margin:6px 0 0;font-size:12px;line-height:1.6;color:var(--sub,#9aa6b4)}.cxx summary{cursor:pointer;margin:12px 0 6px;font-weight:600;font-size:13.5px}
.cxxt{width:100%;border-collapse:collapse;font-size:13px}.cxxt th{font-size:11.5px;font-weight:600;color:var(--sub,#9aa6b4);line-height:1.35}.cxxt th,.cxxt td{padding:6px 7px;text-align:right;border-bottom:1px solid var(--line,#2c3644);white-space:nowrap}.cxxt .l{text-align:left}.cxxt td small{display:block;color:var(--sub,#9aa6b4);font-size:11px}
.cxb{list-style:none;margin:0 0 8px;padding:0;display:grid;gap:4px}.cxb li{display:grid;grid-template-columns:72px 1fr 58px 40px;align-items:center;gap:8px;font-size:12.5px}.cxb i{position:relative;height:9px;border-radius:5px;background:linear-gradient(90deg,transparent calc(50% - .5px),var(--line,#2c3644) calc(50% - .5px),var(--line,#2c3644) calc(50% + .5px),transparent calc(50% + .5px))}.cxb i b{position:absolute;top:1px;height:7px;border-radius:4px}.cxb i b.p{left:50%;background:var(--up,#ff5c5c)}.cxb i b.m{right:50%;background:var(--down,#4f9cff)}.cxb em{font-style:normal;text-align:right;font-weight:600}.cxb small{color:var(--sub,#9aa6b4);text-align:right}`;
    document.head.appendChild(e); }
  return { load, mark, gaps, html, downHtml, gapHtml, cancelHtml, info };
})();
