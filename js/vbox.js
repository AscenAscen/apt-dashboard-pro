/* ─────────────────────────────────────────────────────────
   vbox.js — 보이는 부분만 그리기 (2026.12.25 속도)
   줄·카드가 아주 많은 판을 전부 그려 두면 화면 요소가 수만 개가 되어, 넘길 때마다 버벅입니다.
   → 묶음마다 높이만 잡은 빈 상자를 놓고, 화면 가까이 온 상자만 채웁니다. 멀어지면 다시 비웁니다.

   const v = VBox.create({ base: 표, boxes: [스크롤되는 상자들], items: [{ el, fill(), clear() }], near: [위아래, 좌우], far: [위아래, 좌우] })
   · 상자의 자리는 처음 한 번만 재고(크기가 바뀌면 다시) 그 뒤로는 계산만 합니다 → 스크롤하는 동안 화면 배치를 다시 하지 않음
   · v.keep(item) : 곧 그 자리로 옮길 상자를 미리 채워 둠   · v.stale() : 높이가 바뀌었으니 자리를 다시 잼   · v.stop() : 그만
   · VBox.rows({ table, box, rows, html(줄, 번호), per }) : 표 줄용. 줄 높이가 모두 같아야 함 (tbody 를 per 줄씩 나눔)
   · VBox.table(표, { head, rows, html(줄, 번호), after }) : 탭의 큰 표 통째로. 줄이 적으면(min 줄 미만) 평소처럼 모두 그리고, 많으면 보이는 줄만.
     줄 높이가 서로 달라도 되고, 칸 너비는 모든 줄을 그렸을 때와 같게 맞춤. 표 안에서 Ctrl+F 를 누르면 안 그린 줄까지 찾는 칸이 뜸 (한 번 더 누르면 브라우저 찾기)
   ───────────────────────────────────────────────────────── */
const VBox = (() => {
  const live = new Set(); let raf = 0;
  const kick = () => { if (!raf && live.size) raf = requestAnimationFrame(tick); };
  function tick() { raf = 0; let more = false; for (const v of [...live]) if (v.paint()) more = true; if (more) kick(); }
  addEventListener('scroll', kick, { capture: true, passive: true });
  addEventListener('resize', () => { for (const v of live) v.stale(); });
  const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver((es) => { for (const v of live) if (es.some(e => v.watch.includes(e.target))) v.stale(); });
  /** 한 프레임에 화면 둘레(아직 안 보이는 곳)를 채우는 데 쓰는 시간(ms). 보이는 상자는 이 시간과 상관없이 바로 채움 */
  const BUDGET = 5;
  function create({ base, boxes = [], items, near = [900, 500], far = [2600, 1500] }) {
    let old = true, dead = false;
    const watch = [base, ...boxes];
    function measure(t) {
      old = false;
      for (const k of items) { const r = k.el.getBoundingClientRect(); k.x0 = r.left - t.left; k.x1 = r.right - t.left; k.y0 = r.top - t.top; k.y1 = r.bottom - t.top; }
    }
    /** 지금 보이는 상자를 채움. 화면 둘레에 더 채울 것이 남았으면 true (다음 프레임에 이어서) */
    function paint() {
      if (dead) return false;
      if (!base.isConnected) { stop(); return false; }
      const t = base.getBoundingClientRect(); if (!t.width) return false;                       // 탭이 숨어 있음
      if (old) measure(t);
      let x0 = 0, y0 = 0, x1 = innerWidth, y1 = innerHeight;
      for (const b of boxes) { const r = b.getBoundingClientRect(); if (r.left > x0) x0 = r.left; if (r.top > y0) y0 = r.top; if (r.right < x1) x1 = r.right; if (r.bottom < y1) y1 = r.bottom; }
      const seen = y1 > y0 && x1 > x0; x0 -= t.left; x1 -= t.left; y0 -= t.top; y1 -= t.top;
      const soon = [], gone = [], T = performance.now(); let n = 0;
      for (const k of items) {
        const dy = k.y0 > y1 ? k.y0 - y1 : k.y1 < y0 ? y0 - k.y1 : 0, dx = k.x0 > x1 ? k.x0 - x1 : k.x1 < x0 ? x0 - k.x1 : 0;
        if (k.on) { if ((dy > far[0] || dx > far[1]) && !(k.till > T)) gone.push(k); }
        else if (!seen) continue;
        else if (!dy && !dx) { k.on = true; k.fill(); n++; }
        else if (dy < near[0] && dx < near[1]) { k.d = dy + dx * 1.5; soon.push(k); }
      }
      if (n > 40) return soon.length > 0;                                                        // 한꺼번에 많이 채운 프레임은 여기까지 (멀리 건너뛴 직후)
      soon.sort((a, b) => a.d - b.d);
      let i = 0; const T2 = performance.now();
      while (i < soon.length && (!i || performance.now() - T2 < BUDGET)) { const k = soon[i++]; k.on = true; k.fill(); }
      for (let j = 0; j < gone.length && j < 60; j++) { const k = gone[j]; k.on = false; if (k.clear() === false) { k.on = true; k.till = performance.now() + 3000; } }      // clear 가 false 를 주면(적는 중인 칸 등) 비우지 않음
      return i < soon.length || gone.length > 60;
    }
    const stale = () => { old = true; kick(); };
    function stop() { dead = true; live.delete(me); if (ro) watch.forEach(e => { if (![...live].some(v => v.watch.includes(e))) ro.unobserve(e); }); }
    const keep = (k, ms = 4000) => { k.till = performance.now() + ms; if (!k.on) { k.on = true; k.fill(); } };
    const me = { paint, stale, stop, keep, items, base, watch, soon: kick };
    live.add(me); if (ro) watch.forEach(e => ro.observe(e));
    if (paint()) kick();
    return me;
  }
  /** 줄이 많은 표: table 의 tbody 들을 per 줄씩 묶음으로 다시 만들고 보이는 묶음만 그림. 첫 묶음으로 줄 높이를 잼 */
  function rows({ table, box, rows, html, per = 40, cols, keep = null }) {
    for (const b of [...table.tBodies]) if (b !== keep) b.remove();
    if (!rows.length) return null;
    const n = cols || (table.rows[0] ? table.rows[0].cells.length : 1), items = [];
    const text = (k) => { let s = ''; for (let i = k.a; i < k.b; i++) s += html(rows[i], i); return s; };
    for (let a = 0; a < rows.length; a += per) { const el = document.createElement('tbody'); items.push({ el, a, b: Math.min(rows.length, a + per), on: false }); }
    items[0].el.innerHTML = text(items[0]); items[0].on = true; table.appendChild(items[0].el);
    const z = table.offsetWidth ? table.getBoundingClientRect().width / table.offsetWidth : 1, rh = items[0].el.getBoundingClientRect().height / z / (items[0].b - items[0].a) || 26;
    const fr = document.createDocumentFragment();
    items.forEach((k, i) => {
      const blank = `<tr class="vb-gap" aria-hidden="true"><td colspan="${n}" style="height:${((k.b - k.a) * rh).toFixed(2)}px;padding:0;border:0"></td></tr>`;
      k.fill = () => { k.el.innerHTML = text(k); }; k.clear = () => { if (k.el.contains(document.activeElement)) return false; k.el.innerHTML = blank; };
      if (i) { k.el.innerHTML = blank; fr.appendChild(k.el); }
    });
    table.appendChild(fr);
    const v = create({ base: table, boxes: [].concat(box || []), items, near: [700, 9999], far: [2400, 99999] });
    /** i번째 줄(번호)의 요소 — 아직 안 그렸으면 그려서 */
    v.row = (i) => { const k = items[Math.floor(i / per)]; if (!k) return null; v.keep(k); return k.el.rows[i - k.a] || null; };
    return v;
  }
  /* ── 탭의 큰 표 ── */
  /** 줄 글자들에서 칸마다 글자가 가장 긴 것을 모아, 높이 0 인 줄로 만듦 → 일부만 그려도 칸 너비가 전부 그렸을 때와 같음
      (한 줄로 이어 쓰는 칸과 <small> 이 다음 줄로 내려가는 칸이 있어서 두 가지로 셈) */
  function sizer(all) {
    const A = [], B = [];
    for (const s of all) {
      let i = s.indexOf('<td'), c = 0;
      while (i >= 0) {
        let e = s.indexOf('</td>', i); if (e < 0) e = s.length; const o = s.indexOf('>', i) + 1; let sum = 0, run = 0, mx = 0;
        for (let j = o; j < e; j++) {
          const ch = s.charCodeAt(j);
          if (ch === 60) { const k = s.charCodeAt(j + 1); if (k === 115 || k === 98 || k === 100) { if (s.startsWith('<small', j) || s.startsWith('<br', j) || s.startsWith('<div', j)) { if (run > mx) mx = run; run = 0; } } j = s.indexOf('>', j); if (j < 0) break; }
          else { const w = ch > 0x2e7f ? 1.8 : ch === 32 || ch === 46 || ch === 44 ? .5 : 1; sum += w; run += w; }
        }
        if (run > mx) mx = run;
        if (!A[c] || sum > A[c].w) A[c] = { w: sum, s, i, o, e }; if (!B[c] || mx > B[c].w) B[c] = { w: mx, s, i, o, e };
        c++; i = s.indexOf('<td', e);
      }
    }
    const line = (L) => '<tr>' + L.map(x => (x.s.slice(x.i, x.o - 1) + '><div>' + x.s.slice(x.o, x.e) + '</div></td>').replace(/ (?:data-[\w-]+|id|name|title|for)(?:="[^"]*")?/g, '')).join('') + '</tr>';
    return `<tbody class="vb-sz" aria-hidden="true">${line(A)}${line(B)}</tbody>`;
  }
  let cssDone = false;
  function css() {
    if (cssDone) return; cssDone = true; const c = document.createElement('style'); c.id = 'vboxCss';
    c.textContent = `.vb-sz{visibility:hidden;pointer-events:none}.vb-sz tr{border:0!important}.vb-sz td{padding-top:0!important;padding-bottom:0!important;border-top:0!important;border-bottom:0!important;height:0!important;line-height:0!important;position:static!important}.vb-sz td>div{height:0;overflow:hidden}
.vb-gap td{padding:0!important;border:0!important;background:none!important}tr.vb-hit>td{background:rgba(250,204,21,.28)!important}
#vbFind{position:fixed;top:10px;right:18px;z-index:9200;display:flex;align-items:center;gap:6px;padding:7px 8px;border-radius:12px;background:var(--panel,#1b222d);border:1px solid var(--line,#333);box-shadow:0 8px 28px rgba(0,0,0,.35);color:var(--text,#eee);font-size:13px}#vbFind[hidden]{display:none}
#vbFind input{width:190px;min-height:32px}#vbFind button{min-height:32px;min-width:32px}#vbFind span{min-width:58px;text-align:center;color:var(--sub,#999)}`;
    document.head.appendChild(c);
  }
  const tables = new Map();                                       // 표 → 지금 그림
  function table(t, { head, rows, html, after, per = 30, min = 90, cols }) {
    css(); const wrap = t.closest('.tablewrap'), was = tables.get(t); if (was && was.v) was.v.stop();
    const N = rows.length, S = rows.map((r, i) => html(r, i)), me = { t, n: N, v: null };
    if (N < min) {
      t.innerHTML = head + `<tbody>${S.join('')}</tbody>`; tables.delete(t); if (after) after(t.tBodies[0], 0, N);
      me.row = (i) => t.tBodies[0].rows[i] || null; me.show = (i) => { const r = me.row(i); if (r) r.scrollIntoView({ block: 'center' }); return r; }; return me;
    }
    const top = wrap ? wrap.scrollTop : 0, left = wrap ? wrap.scrollLeft : 0, rh0 = was && was.v ? was.rh : 34, at = Math.min(Math.floor(top / rh0 / per), Math.ceil(N / per) - 1);
    const items = [], blank = (h) => `<tr class="vb-gap" aria-hidden="true"><td colspan="${n}" style="height:${h.toFixed(2)}px"></td></tr>`;
    let n = cols || (S[0].match(/<td/g) || []).length || 1;
    for (let a = 0; a < N; a += per) items.push({ a, b: Math.min(N, a + per), on: false });
    items.forEach((k, i) => { k.on = i === at; k.h = (k.b - k.a) * rh0; });
    t.innerHTML = head + items.map(k => `<tbody>${k.on ? S.slice(k.a, k.b).join('') : blank(k.h)}</tbody>`).join('') + sizer(S);
    items.forEach((k, i) => { k.el = t.tBodies[i]; });
    const px = (el) => el.getBoundingClientRect().height, other = items[at ? 0 : 1], z = other ? px(other.el) / other.h || 1 : 1;     // z: 화면 배율 (표 크기 조절)
    me.rh = px(items[at].el) / z / (items[at].b - items[at].a) || rh0;
    if (Math.abs(me.rh - rh0) > .4) items.forEach(k => { if (!k.on) { k.h = (k.b - k.a) * me.rh; k.el.innerHTML = blank(k.h); } });
    const text = (k) => { let s = ''; for (let i = k.a; i < k.b; i++) s += html(rows[i], i); return s; };
    items.forEach(k => {
      k.fill = () => { k.el.innerHTML = text(k); if (after) after(k.el, k.a, k.b); };
      k.clear = () => { if (k.el.contains(document.activeElement)) return false; k.h = px(k.el) / z || k.h; k.el.innerHTML = blank(k.h); };
    });
    if (after) after(items[at].el, items[at].a, items[at].b);
    if (wrap) { if (wrap.scrollTop !== top) wrap.scrollTop = top; if (wrap.scrollLeft !== left) wrap.scrollLeft = left; }
    me.v = create({ base: t, boxes: wrap ? [wrap] : [], items, near: [600, 9999], far: [2200, 99999] });
    me.row = (i) => { const k = items[Math.floor(i / per)]; if (!k) return null; me.v.keep(k); return k.el.rows[i - k.a] || null; };
    me.show = (i) => { const r = me.row(i); if (r) r.scrollIntoView({ block: 'center' }); return r; };
    me.all = () => items.forEach(k => { if (!k.on) { k.on = true; k.fill(); } });
    me.text = (i) => { const d = document.createElement('div'); d.innerHTML = html(rows[i], i).replace(/<\/?t[dr][^>]*>/g, ' ').replace(/<(select|option)[^>]*>[^<]*<\/option>/g, ' '); return d.textContent; };
    me.wrap = wrap; tables.set(t, me); return me;
  }
  /** 이 안에 있는 큰 표를 모두 그려 둠 (그림으로 저장·인쇄하기 전) */
  function fillAll(root) { tables.forEach((m, t) => { if (t.isConnected && (!root || root.contains(t) || t.contains(root))) m.all(); }); }
  addEventListener('beforeprint', () => fillAll());
  /* ── 표에서 찾기 (Ctrl+F) — 안 그린 줄까지 ── */
  let fb = null, F = null;
  const seen = () => { let best = null, area = 0; tables.forEach((m, t) => { if (!t.isConnected || !t.offsetParent) return; const r = (m.wrap || t).getBoundingClientRect(), h = Math.min(r.bottom, innerHeight) - Math.max(r.top, 0), a = h > 60 ? h * r.width : 0; if (a > area) { area = a; best = m; } }); return best; };
  function openFind(m) {
    css();
    if (!fb) {
      fb = document.createElement('div'); fb.id = 'vbFind'; fb.setAttribute('role', 'search'); fb.innerHTML = '<input type="search" placeholder="표에서 찾기" aria-label="표에서 찾기" autocomplete="off"><span></span><button type="button" class="mini" data-p title="이전 (Shift+Enter)">▲</button><button type="button" class="mini" data-n title="다음 (Enter)">▼</button><button type="button" class="mini" data-x aria-label="닫기">✕</button>';
      document.body.appendChild(fb); const inp = fb.firstChild; let tm = null;
      inp.oninput = () => { clearTimeout(tm); tm = setTimeout(() => run(true), 160); };
      inp.onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); if (F.q !== inp.value.trim()) run(true); else go(e.shiftKey ? -1 : 1); } else if (e.key === 'Escape') { e.stopPropagation(); shut(); } };
      fb.onclick = (e) => { const b = e.target.closest('button'); if (!b) return; if ('x' in b.dataset) shut(); else go('p' in b.dataset ? -1 : 1); };
    }
    fb.hidden = false; F = { m, q: '', hits: [], at: -1, txt: null }; const inp = fb.firstChild; inp.focus(); inp.select(); if (inp.value) run(true); else fb.children[1].textContent = '';
  }
  const shut = () => { if (!fb) return; fb.hidden = true; mark(null); F = null; };
  const mark = (tr) => { document.querySelectorAll('tr.vb-hit').forEach(x => x.classList.remove('vb-hit')); if (tr) tr.classList.add('vb-hit'); };
  function run(first) {
    if (!F) return; const cur = tables.get(F.m.t); if (!cur) return shut(); if (cur !== F.m) { F.m = cur; F.txt = null; }
    const q = F.q = fb.firstChild.value.trim(), ws = q.toLowerCase().split(/\s+/).filter(Boolean), out = fb.children[1];
    if (!ws.length) { F.hits = []; out.textContent = ''; return mark(null); }
    if (!F.txt) F.txt = Array.from({ length: F.m.n }, (_, i) => F.m.text(i).toLowerCase().replace(/\s+/g, ' '));
    F.hits = []; F.txt.forEach((s, i) => { if (ws.every(w => s.includes(w))) F.hits.push(i); }); F.at = -1;
    if (!F.hits.length) { out.textContent = '없음'; return mark(null); }
    if (first) go(1);
  }
  function go(d) {
    if (!F || !F.hits.length) return; if (tables.get(F.m.t) !== F.m) return run(true);
    F.at = (F.at + d + F.hits.length) % F.hits.length; fb.children[1].textContent = `${F.at + 1} / ${F.hits.length}`; mark(F.m.show(F.hits[F.at]));
  }
  document.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || (e.key || '').toLowerCase() !== 'f' && e.code !== 'KeyF') return;
    if (fb && !fb.hidden && document.activeElement === fb.firstChild) { shut(); return; }                 // 한 번 더 누르면 브라우저 찾기
    if (e.defaultPrevented || document.querySelector('.modal:not([hidden])')) return; const m = seen(); if (!m) return; e.preventDefault(); openFind(m);
  });
  return { create, rows, table, fillAll, tables, _live: live };
})();
