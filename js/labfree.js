/* ─────────────────────────────────────────────────────────
   labfree.js — 단지 라벨을 "하나도 숨기지 않고, 서로 겹치지 않게" 놓기 (2026.12.23)
   쓰는 곳: PC 홈 지도(js/start.js) · 휴대폰 지도(js/m-map.js) — 기존 라벨·새 라벨 모두
   규칙
     ① 라벨끼리는 겹치지 않음. 자리가 없으면 점으로 줄이지 않고 빈자리로 옮기고, 단지 위치의 점과 가는 선으로 이음
     ② 다 들어가지 않으면 라벨을 짧게: 0 모든 평형 → 1 단지명 + 대표 평형 한 줄 → 2 단지명만 (중요한 단지부터 길게 남김)
     ③ 단지명만 적어도 자리가 없거나, 멀리서 봐서 라벨이 단지에서 너무 떨어지면 동별로 묶음 ("성사동 12개" → 누르면 확대)
     ④ 직접 끌어 옮긴 라벨은 그 자리를 지키고 다른 라벨이 피함
   층: 단지 경계 · 동 번호 < 점과 선(LINE_Z) < 단지 라벨(LAB_Z)
   라벨 요소에는 data-md="0|1|2" 만 붙임 → 모양은 아래 CSS 와 각 라벨 파일이 정함
   ───────────────────────────────────────────────────────── */
const LabFree = (() => {
  const LAB_Z = 20, LINE_Z = 6, GAP = 3;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  const hit = (a, b) => a.x0 < b.x1 + GAP && a.x1 > b.x0 - GAP && a.y0 < b.y1 + GAP && a.y1 > b.y0 - GAP;
  /** 선분이 상자를 지나가는지 */
  function cross(s, r) {
    let t0 = 0, t1 = 1; const dx = s.x2 - s.x1, dy = s.y2 - s.y1;
    for (const [p, q] of [[-dx, s.x1 - r.x0], [dx, r.x1 - s.x1], [-dy, s.y1 - r.y0], [dy, r.y1 - s.y1]]) {
      if (!p) { if (q < 0) return false; continue; }
      const t = q / p; if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; } else { if (t < t0) return false; if (t < t1) t1 = t; }
    }
    return t0 < t1;
  }
  /** 점에서 라벨 상자의 가장 가까운 곳까지 (12px 안이면 선 없음) */
  function seg(p, r) { const x = Math.max(r.x0, Math.min(p.x, r.x1)), y = Math.max(r.y0, Math.min(p.y, r.y1)); return Math.hypot(x - p.x, y - p.y) < 12 ? null : { x1: p.x, y1: p.y, x2: x, y2: y }; }
  /** 찾아볼 자리: 가까운 곳부터 둥글게 (한 번만 만들어 둠) */
  const RINGS = (() => { const a = [[0, 0, 0]]; for (let r = 8; r <= 1600; r += r < 240 ? 8 : 16) { const n = Math.min(56, Math.max(10, Math.round(r / 5))); for (let k = 0; k < n; k++) { const t = -Math.PI / 2 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 2 * Math.PI / n; a.push([Math.round(r * Math.cos(t)), Math.round(r * Math.sin(t)), r]); } } return a; })();
  /** items = [{ p:{x,y}, sz:[[w,h]×3], md, fix?, prev?, mid? }] (중요한 순) → { out:[{r,d}|null], miss, far } */
  function solve(items, W, H, zones, near) {
    const done = [], out = [], maxR = Math.hypot(W, H); let far = 0, xf = 0, n = 0;
    items.forEach(it => { if (it.fix) done.push({ r: it.fix, s: seg(it.p, it.fix), it }); });
    const grid = new Map(), cells = (r, fn) => { for (let i = Math.floor((r.x0 - GAP) / 90); i <= Math.floor((r.x1 + GAP) / 90); i++) for (let j = Math.floor((r.y0 - GAP) / 90); j <= Math.floor((r.y1 + GAP) / 90); j++) if (fn(i * 1000 + j)) return true; return false; };
    const add = (r) => cells(r, k => { const a = grid.get(k); if (a) a.push(r); else grid.set(k, [r]); return false; }), taken = (r) => cells(r, k => { const a = grid.get(k); return !!a && a.some(q => hit(r, q)); });
    done.forEach(q => add(q.r));
    const dots = items.map(it => ({ x0: it.p.x - 4, x1: it.p.x + 4, y0: it.p.y - 4, y1: it.p.y + 4, it }));
    for (const it of items) {
      if (it.fix) { out.push({ r: it.fix, d: null }); continue; }
      n++;
      const [w, h] = it.sz[it.md], bx = it.p.x - w / 2, by = it.mid ? it.p.y - h / 2 : it.p.y - 8 - h;
      const rect = (d) => ({ x0: bx + d[0], y0: by + d[1], x1: bx + d[0] + w, y1: by + d[1] + h });
      const free = (r, z) => r.x0 >= 2 && r.y0 >= 2 && r.x1 <= W - 2 && r.y1 <= H - 2 && !(z && zones.some(q => hit(r, q))) && !taken(r);
      const tidy = (r) => { if (it.mid) return true; if (dots.some(q => q.it !== it && hit(r, q))) return false; const s = seg(it.p, r); return !(done.some(q => q.s && cross(q.s, r)) || (s && done.some(q => cross(s, q.r)))); };
      let got = null;
      if (it.prev && it.prev[2] >= 0 && Math.hypot(it.prev[0], it.prev[1]) <= 230) { const r = rect(it.prev); if (free(r, true) && tidy(r)) got = { r, d: [it.prev[0], it.prev[1], Math.hypot(it.prev[0], it.prev[1])] }; }     // 지도를 조금 움직였을 땐 있던 자리 그대로
      if (!got) for (const d of RINGS) { if (d[2] > 220) break; const r = rect(d); if (free(r, true) && tidy(r)) { got = { r, d }; break; } }          // 깔끔한 자리 (다른 점·선을 안 건드림)
      if (!got) for (const d of RINGS) { if (d[2] > (near || maxR)) break; const r = rect(d); if (free(r, true)) { got = { r, d }; break; } }          // 겹치지만 않는 자리
      if (!got) return { out: null, miss: 1, xf: 0, far: 1 };                 // 하나라도 자리가 없으면 이 모양은 못 씀 → 더 짧은 모양으로
      if (got.d[2] > 120) far++;
      if (got.d[2] > Math.min(300, W * .55)) xf++;                                             // 너무 멀어 선이 길어진 라벨
      done.push({ r: got.r, s: it.mid ? null : seg(it.p, got.r), it }); add(got.r); out.push(got);
    }
    return { out, miss: 0, xf, far: n ? far / n : 0 };
  }
  /** 다 놓은 뒤 옆에 빈자리가 남은 라벨은 더 긴 모양으로 (중요한 단지부터) */
  function grow(items, out, W, H, zones) {
    const box = items.map((it, i) => ({ r: out[i].r, s: seg(it.p, out[i].r) }));
    items.forEach((it, i) => {
      if (it.fix || !it.md) return;
      for (let m = 0; m < it.md; m++) {
        if (!it.modes.includes(m)) continue;
        const [w, h] = it.sz[m], bx = it.p.x - w / 2, by = it.p.y - 8 - h, lim = Math.max(48, out[i].d[2] + 16);
        for (const d of RINGS) {
          if (d[2] > lim) break;
          const r = { x0: bx + d[0], y0: by + d[1], x1: bx + d[0] + w, y1: by + d[1] + h };
          if (r.x0 < 2 || r.y0 < 2 || r.x1 > W - 2 || r.y1 > H - 2 || zones.some(q => hit(r, q)) || box.some((q, j) => j !== i && hit(r, q.r))) continue;
          if (items.some((q, j) => j !== i && q.p.x > r.x0 - 4 && q.p.x < r.x1 + 4 && q.p.y > r.y0 - 4 && q.p.y < r.y1 + 4)) continue;
          const s = seg(it.p, r); if (box.some((q, j) => j !== i && ((q.s && cross(q.s, r)) || (s && cross(s, q.r))))) continue;
          out[i] = { r, d }; box[i] = { r, s }; it.md = m; return;
        }
      }
    });
  }

  /** 지도 하나에 하나씩. opt = { map: () => 지도, box: () => 지도 칸, zones: () => [피할 요소], groupLv: 이 단계부터 멀리 떨어진 라벨은 묶음, z?: () => 라벨 층 } */
  function create(opt) {
    const lines = new Map(), prev = new Map(); let groups = [], lastLv = 0, sig = '', last = null;
    const LL = (p) => new kakao.maps.LatLng(p.lat, p.lng);
    const dropLines = (keep) => { for (const [id, o] of lines) if (!keep || !keep.has(id)) { o.ov.setMap(null); lines.delete(id); } };
    const dropGroups = () => { groups.forEach(o => o.setMap(null)); groups = []; sig = ''; };
    function clear() { dropLines(); dropGroups(); prev.clear(); }
    /** items = [{ id, el, ov, lat, lng, pri, modes:[0,1,2], color, dong, sgg, sido }], all = 묶을 때 셀 단지 전부 (없으면 items) */
    function run(items, all) {
      const T0 = performance.now(), map = opt.map(), box = opt.box(); if (!map || !box) return null;
      const B = box.getBoundingClientRect(), W = B.width, H = B.height, lv = map.getLevel(), pr = map.getProjection(); if (!W || !H) return null;
      if (lv !== lastLv) { prev.clear(); lastLv = lv; }
      const zones = [];
      opt.zones().forEach(e => { if (!e || e.hidden) return; const r = e.getBoundingClientRect(); if (r.width && r.height) zones.push({ x0: r.left - B.left, y0: r.top - B.top, x1: r.right - B.left, y1: r.bottom - B.top }); });
      const fit = (it, m) => (it.modes.includes(m) ? m : it.modes.find(x => x >= m) ?? it.modes[it.modes.length - 1]), seen = [], side = [];      // 그 라벨에 없는 모양이면 그다음 짧은 모양
      for (const it of items) { it.p = pr.containerPointFromCoords(LL(it)); (it.p.x >= 0 && it.p.y >= 0 && it.p.x <= W && it.p.y <= H ? seen : side).push(it); }
      side.forEach(it => { it.el.classList.add('lf-out'); });                              // 단지가 화면 밖 → 라벨도 화면 밖 (화면 안 라벨과 겹치지 않게)
      seen.forEach(it => it.el.classList.remove('lf-out', 'lf-grp'));
      seen.sort((a, b) => b.pri - a.pri);
      let res = null, md = null;
      if (seen.length && seen.length <= 220 && !all) {
        for (const m of [0, 1, 2]) { seen.forEach(it => { it.el.dataset.md = fit(it, m); }); seen.forEach(it => { const s = it.scale || 1; (it.sz = it.sz || [])[m] = [it.el.offsetWidth * s, it.el.offsetHeight * s]; }); }
        seen.forEach(it => { it.prev = prev.get(it.id); if (it.moved) { const [w, h] = it.sz[0], x = it.p.x + it.moved[0], y = it.p.y - 8 + it.moved[1]; it.fix = { x0: x - w / 2, x1: x + w / 2, y0: y - h, y1: y }; it.md = 0; } });
        const N = seen.length, room = W * H - zones.reduce((s, z) => s + Math.max(0, Math.min(W, z.x1) - Math.max(0, z.x0)) * Math.max(0, Math.min(H, z.y1) - Math.max(0, z.y0)), 0);
        const plan = [[1, 1], [.8, 1], [.6, 1], [.45, 1], [.3, 1], [.15, 1], [0, 1], [0, .7], [0, .45], [0, .2], [0, 0]];             // [모든 평형으로 둘 비율, 그중 대표 평형까지 둘 비율]
        let best = null; const t0 = performance.now();
        for (const [a, b] of plan) {
          seen.forEach((it, i) => { if (!it.fix) it.md = i < Math.ceil(N * a) ? 0 : i < Math.ceil(N * b) ? 1 : 2; });
          const need = seen.reduce((s, it) => s + (it.sz[it.md][0] + GAP) * (it.sz[it.md][1] + GAP), 0), last = !a && !b;
          if (need > room * (last ? .92 : .66)) continue;
          if (performance.now() - t0 > 160 && (best || a)) continue;                        // 느린 기기: 오래 걸리면 짧은 모양으로 건너뜀 (움직임이 끊기지 않게)
          const r = solve(seen, W, H, zones, 0);
          if (r.miss) continue;
          const o = { r, md: seen.map(it => it.md) };
          o.c = r.far + r.xf / N * 3;
          if (r.far <= .25 && !r.xf) { best = o; break; }
          if (!best || o.c < best.c - .04) best = o;                                     // 멀리 밀린 라벨이 가장 적은 모양
        }
        if (best && !(lv >= opt.groupLv && best.r.far > .3)) { res = best.r; seen.forEach((it, i) => { it.md = best.md[i]; }); if (lv < opt.groupLv) grow(seen, res.out, W, H, zones); md = seen.map(it => it.md); }
      }
      if (seen.length && !res) { group(all || seen, W, H, zones, map, pr, lv); seen.forEach(it => it.el.classList.add('lf-grp')); dropLines(); return { grouped: true, n: seen.length }; }
      dropGroups();
      const keep = new Set(), z = opt.z ? opt.z() : LAB_Z;
      seen.forEach((it, i) => { it.el.dataset.md = md[i] = fit(it, md[i]); it.ov.setZIndex(z + (it.pri >= 1e8 ? 2 : 0)); });
      // 자리를 재고(한꺼번에) → 옮김(한꺼번에)
      const base = seen.map(it => { const r = it.el.getBoundingClientRect(), t = it.el._lfT || [0, 0]; return it.fix ? null : { x: r.left - B.left - t[0], y: r.bottom - B.top - t[1] }; });
      seen.forEach((it, i) => {
        const g = res.out[i]; let s;
        if (it.fix) { s = seg(it.p, it.fix); it.el._lfT = null; }
        else {
          prev.set(it.id, [g.d[0], g.d[1], it.md]);
          const t = [Math.round(g.r.x0 - base[i].x), Math.round(g.r.y1 - base[i].y)];
          it.el._lfT = t; it.el.style.translate = `${t[0]}px ${t[1]}px`; it.el._lkpx = t;
          s = g.d[2] ? seg(it.p, g.r) || 0 : null;
        }
        it.el.classList.toggle('lf-off', s !== null || !!it.fix);
        if (s !== null || it.fix) { keep.add(it.id); line(it, s); }
      });
      dropLines(keep);
      return { grouped: false, n: seen.length, ms: Math.round(performance.now() - T0), md: [0, 1, 2].map(m => (md || []).filter(x => x === m).length), far: res ? res.far : 0 };
    }
    /** 단지 위치의 점 + 라벨까지 가는 선 (라벨보다 아래층) */
    function line(it, s) {
      const map = opt.map(); let o = lines.get(it.id);
      if (!o) { const el = document.createElement('div'); el.className = 'lf-ln'; const ov = new kakao.maps.CustomOverlay({ position: LL(it), content: el, xAnchor: 0, yAnchor: 0, zIndex: LINE_Z }); ov.setMap(map); o = { ov, el }; lines.set(it.id, o); }
      const L = s ? Math.hypot(s.x2 - s.x1, s.y2 - s.y1) : 0;
      o.el.innerHTML = `${L ? `<i style="width:${L.toFixed(1)}px;transform:rotate(${Math.atan2(s.y2 - s.y1, s.x2 - s.x1).toFixed(4)}rad)"></i>` : ''}<b></b>`;
      o.el.style.setProperty('--lfc', it.color || '#334155'); o.el.style.display = ''; it.el._lfL = o.el;
    }
    /** 동(→ 시군구 → 시도)별로 묶기 */
    function group(list, W, H, zones, map, pr, lv) {
      let gs = null;
      for (const key of ['dong', 'sgg', 'sido']) {
        const m = new Map();
        for (const x of list) {
          const p = x.p || pr.containerPointFromCoords(LL(x)); if (p.x < 0 || p.y < 0 || p.x > W || p.y > H) continue;
          const k = `${x.sido}|${key === 'sido' ? '' : x.sgg}|${key === 'dong' ? x.dong : ''}`; let g = m.get(k);
          if (!g) m.set(k, g = { nm: String(x[key] || '').split(' ').pop() || '이 근처', n: 0, la: 0, ln: 0 }); g.n++; g.la += +x.lat; g.ln += +x.lng;
        }
        gs = [...m.values()].map(g => ({ ...g, by: key, lat: g.la / g.n, lng: g.ln / g.n })).sort((a, b) => b.n - a.n);
        const it = gs.map(g => ({ p: pr.containerPointFromCoords(LL(g)), sz: [[g.nm.length * 13 + String(g.n).length * 9 + 44, 32]], md: 0, mid: 1 }));
        const r = gs.length <= 120 ? solve(it, W, H, zones, key === 'sido' ? 0 : 130) : { miss: 1 };
        gs.forEach((g, i) => { g.at = r.out && r.out[i] ? { x: (r.out[i].r.x0 + r.out[i].r.x1) / 2, y: (r.out[i].r.y0 + r.out[i].r.y1) / 2 } : null; });
        if (!r.miss) break;
      }
      const s2 = lv + JSON.stringify(gs.map(g => [g.nm, g.n, g.at && Math.round(g.at.x), g.at && Math.round(g.at.y), g.lat])); if (s2 === sig) return;
      dropGroups(); sig = s2;
      for (const g of gs) {
        const el = document.createElement('button'); el.type = 'button'; el.className = 'lf-g'; el.innerHTML = `${esc(g.nm)} <b>${g.n.toLocaleString()}개</b>`; el.title = '누르면 확대해서 단지 라벨을 보여 줘요';
        el.addEventListener('click', (e) => { e.stopPropagation(); map.setLevel(Math.max(3, g.by === 'dong' ? Math.min(lv, opt.groupLv) - 1 : g.by === 'sgg' ? Math.min(lv - 1, opt.groupLv) : lv - 2)); map.setCenter(LL(g)); });
        const at = g.at ? pr.coordsFromContainerPoint(new kakao.maps.Point(g.at.x, g.at.y)) : LL(g);
        const ov = new kakao.maps.CustomOverlay({ position: at, content: el, xAnchor: .5, yAnchor: .5, clickable: true, zIndex: LAB_Z }); ov.setMap(map); groups.push(ov);
      }
    }
    return { run: (a, b) => (last = run(a, b)), clear, last: () => last };
  }
  /** "예전처럼 점으로 줄이기"로 돌아갈 때 라벨에 남은 표시 지우기 */
  function reset(el) { if (el._lfT) { el.style.translate = ''; el._lkpx = null; } el._lfT = null; el.classList.remove('lf-off', 'lf-out', 'lf-grp'); delete el.dataset.md; }

  const s = document.createElement('style'); s.id = 'labFreeCss';
  s.textContent = `
.lf-out,.lf-grp{visibility:hidden!important;pointer-events:none!important}
.lf-ln{position:relative;width:0;height:0;pointer-events:none}
.lf-ln b{position:absolute;left:-5px;top:-5px;width:10px;height:10px;box-sizing:border-box;border-radius:50%;background:var(--lfc);border:2px solid #fff;box-shadow:0 1px 3px rgba(0,0,0,.45)}
.lf-ln i{position:absolute;left:0;top:-1px;height:2px;transform-origin:0 50%;background:var(--lfc);box-shadow:0 0 0 1px rgba(255,255,255,.75);border-radius:2px}
.lf-g{display:inline-block;height:32px;padding:0 13px;border-radius:99px;border:2px solid #fff;background:#0F6E56;color:#fff;font:700 13px/28px 'Pretendard',system-ui,sans-serif;white-space:nowrap;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.35);box-sizing:border-box}
.lf-off>.lk-tail,.lk[data-md]:not(.lk-drag)>.lk-lead{display:none}.clw.lf-x::after{display:none}
.mkw.lf-off .clw::after,.mkw.lf-off .mk::after{display:none}
.lk[data-md]{transition:none}
.lk-cl .cl-on,.clw .cl-on,.clw .cl-nm{display:none}
[data-md="1"] .cl-fu,[data-md="2"] .cl-fu{display:none}[data-md="1"] .cl-on,[data-md="2"] .cl-nm{display:block!important}
.lk[data-md="2"] .lk-i,.lk[data-md="2"] .lk-h,.lk[data-md="2"] .lk-b>small,.lk[data-md="2"] .lk-v{display:none}
.lk-tag[data-md="2"] .lk-n{border-radius:9px;border-bottom:3px solid var(--lkc)}
.mkw[data-md="1"] .mk>span,.mkw[data-md="1"] .mk-d,.mkw[data-md="2"] .mk>:not(b){display:none}`;
  document.head.appendChild(s);
  const made = []; const create2 = (o) => { const f = create(o); made[0] = f; return f; };
  return { create: create2, reset, LAB_Z, _last: () => made[0] && made[0].last() };
})();
