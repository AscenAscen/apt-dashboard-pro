/* ─────────────────────────────────────────────────────────
   labfree.js — 단지 라벨을 "하나도 숨기지 않고, 서로 겹치지 않게" 놓기 (2026.12.24 자리 계산을 새로 만듦)
   쓰는 곳: PC 홈 지도(js/start.js) · 휴대폰 지도(js/m-map.js) · 시세지도(js/sisemap2.js — 자리 계산 arrange 만 함께 씀)
   규칙
     ① 라벨끼리는 겹치지 않음. 자리가 없으면 점으로 줄이지 않고 빈자리로 옮기고, 단지 위치의 점과 가는 선으로 이음
     ② 선이 다른 라벨을 지나가거나 선끼리 엇갈리지 않는 자리를 고름 (한 번에 다 못 풀면 가만히 있는 동안 조금 더 다듬음)
     ③ 붐비는 곳만 라벨을 짧게: 0 모든 평형 → 1 단지명 + 대표 평형 한 줄 → 2 단지명만 → 3 단지명만 작게 (중요한 단지일수록 길게 남김 · 고른 단지는 늘 길게)
     ④ 단지명만 적어도 자리가 없거나, 멀리서 봐서 라벨이 단지에서 너무 떨어지면 동별로 묶음 ("성사동 12개" → 누르면 확대)
     ⑤ 직접 끌어 옮긴 라벨은 그 자리를 지키고 다른 라벨이 피함
     ⑥ 확대·축소하는 순간과 새로 생긴 라벨은 자리를 정한 뒤에 보여 줌 (잠깐 겹쳐 보이지 않게)
     ⑦ 자리 계산은 화면과 따로(Worker) 돌림 — 계산하는 동안에도 지도가 멈추지 않음 (2026.12.25 · ask). Worker 를 못 쓰는 브라우저는 예전처럼 화면에서 계산
   층: 단지 경계 · 동 번호 < 점과 선(LINE_Z) < 단지 라벨(LAB_Z)
   라벨 요소에는 data-md="0|1|2" (작게면 data-sm="1") 만 붙임 → 모양은 아래 CSS 와 각 라벨 파일이 정함
   ───────────────────────────────────────────────────────── */
const LabFree = (() => {
  const LAB_Z = 20, LINE_Z = 6, SMALL = .8;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  /** 점에서 라벨 상자의 가장 가까운 곳까지 (12px 안이면 선 없음) */
  function seg(p, r) { const x = Math.max(r.x0, Math.min(p.x, r.x1)), y = Math.max(r.y0, Math.min(p.y, r.y1)); return Math.hypot(x - p.x, y - p.y) < 12 ? null : { x1: p.x, y1: p.y, x2: x, y2: y }; }

  /** 카카오 확대·축소 버튼 자리 (라벨이 피함). 지도 안에서 버튼을 찾아 재고, 못 찾으면 오른쪽 위·오른쪽 가운데를 둘 다 비워 둠 */
  function zoomZones(map, W, H) {
    if (!map || !map._zc) return [];
    const c0 = map._zz; if (c0 && c0.W === W && c0.H === H) return c0.z;
    const nd = map._el || (map.getNode ? map.getNode() : null), z = [];
    if (nd) {
      const B = nd.getBoundingClientRect();
      for (const c of nd.children) {
        const all = c.getElementsByTagName('*'); if (all.length > 60) continue;                       // 지도 그림·라벨이 든 칸은 건너뜀
        for (const e of [c, ...all]) {
          if (/[가-힣0-9]/.test(e.textContent)) continue; const r = e.getBoundingClientRect(), x1 = r.right - B.left;
          if (r.width >= 18 && r.width <= 60 && r.height >= 50 && r.height <= 260 && x1 > W - 70 && x1 < W + 3) { z.push({ x0: r.left - B.left, y0: r.top - B.top, x1: W, y1: r.bottom - B.top }); break; }
        }
        if (z.length) break;
      }
    }
    if (!z.length) z.push({ x0: W - 44, y0: 0, x1: W, y1: 96 }, { x0: W - 44, y0: H / 2 - 90, x1: W, y1: H / 2 + 90 });
    map._zz = { W, H, z }; return z;
  }

  /* 아래 Engine 은 밖의 것을 아무것도 쓰지 않음 (글자 그대로 Worker 로 보내서 화면과 따로 돌림 — ask). 이 안에서 바깥 변수·함수를 쓰면 안 됨 */
  function Engine() {
  /* ═════════ 자리 계산 (2026.12.24 새로 만듦) ═════════
     라벨마다 "둘 수 있는 자리 지도"(8px 눈금)를 만들어 가장 좋은 빈자리를 고르고, 얽힌 라벨은 이웃과 함께 들어냈다가 다시 놓음.
     절대 안 됨: 라벨끼리 겹침(여백 3px) · 버튼 자리 · 화면 밖
     되도록 안 함(값이 큰 순): 선이 다른 라벨을 지나감 · 선끼리 엇갈림 · 다른 단지 점을 덮음 · 라벨을 짧게 줄임 · 긴 선 */
  const GAP = 3, V_LINE = 600, V_CROSS = 200, V_DOT = 160, V_NEAR = 20, CELL = 72, LATS = {};
  /** 찾아볼 자리(가까운 순) — 한 번만 만들어 둠 */
  function lattice(R, S) {
    const key = R + '|' + S; if (LATS[key]) return LATS[key];
    const m = Math.round(R / S), N = 2 * m + 1, a = [];
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) { const dx = (c - m) * S, dy = (r - m) * S, d = Math.hypot(dx, dy); if (d <= R) a.push([d, r * N + c, dx, dy]); }
    a.sort((p, q) => p[0] - q[0]);
    const f = { m, N, S, R, n: a.length, idx: new Int32Array(a.length), dx: new Int16Array(a.length), dy: new Int16Array(a.length), d: new Float32Array(a.length), cm: new Int32Array(N * N) };
    a.forEach((q, k) => { f.d[k] = q[0]; f.idx[k] = q[1]; f.dx[k] = q[2]; f.dy[k] = q[3]; });
    return LATS[key] = f;
  }
  /** 선분 (ax,ay)→(bx,by) 이 상자를 지나가는지 */
  function segBox(ax, ay, bx, by, X0, Y0, X1, Y1) {
    if ((ax < X0 && bx < X0) || (ax > X1 && bx > X1) || (ay < Y0 && by < Y0) || (ay > Y1 && by > Y1)) return false;
    const dx = bx - ax, dy = by - ay; let t0 = 0, t1 = 1, t, u;
    if (dx) { t = (X0 - ax) / dx; u = (X1 - ax) / dx; if (t > u) { const v = t; t = u; u = v; } if (t > t0) t0 = t; if (u < t1) t1 = u; if (t0 >= t1) return false; }
    if (dy) { t = (Y0 - ay) / dy; u = (Y1 - ay) / dy; if (t > u) { const v = t; t = u; u = v; } if (t > t0) t0 = t; if (u < t1) t1 = u; if (t0 >= t1) return false; }
    return true;
  }
  const ccw = (ax, ay, bx, by, cx, cy) => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  /**
   * items = [{ x, y (단지 점), f: [[너비, 높이, 줄인 값]…] (긴 모양부터), fix?: {x0,y0} (그 자리 고정), pin?: [x0, y0, 모양] (비어 있으면 그 자리, 아니면 가장 가까운 빈자리), at?: [x0, y0, 모양] (지금 자리), mid?: 점 가운데에 놓는 묶음 }] — 중요한 순
   * → { at: [{x0,y0,x1,y1,k}…], cost, bad(선이 라벨과 겹치거나 점을 덮은 곳), far(멀리 밀린 비율) } · 자리가 없으면 null
   */
  function arrange({ W, H, zones = [], items, up = 8, ms = 90, near = 0, len = 70, cross = V_CROSS }) {
    const vLine = (L) => 8 + L * .6 + (L > len ? (L - len) * (L - len) * .012 : 0);
    const n = items.length, T0 = performance.now(), F64 = () => new Float64Array(n), px = F64(), py = F64(), w = F64(), h = F64(), hx = F64(), hy = F64(), x = F64(), y = F64(), ex = F64(), ey = F64(), ln = F64();
    const on = new Uint8Array(n), kd = new Uint8Array(n), lock = new Uint8Array(n), mid = new Uint8Array(n), stamp = new Int32Array(n); let tick = 0;
    const size = (i, k) => { const s = items[i].f[k]; kd[i] = k; w[i] = s[0]; h[i] = s[1]; hx[i] = px[i] - s[0] / 2; hy[i] = mid[i] ? py[i] - s[1] / 2 : py[i] - up - s[1]; };
    for (let i = 0; i < n; i++) { const it = items[i]; px[i] = it.x; py[i] = it.y; mid[i] = it.mid ? 1 : 0; lock[i] = it.fix ? 1 : 0; size(i, 0); }
    /* 가까운 것만 비교하려고 화면을 칸으로 나눔 (라벨 · 선 · 점) */
    const nc = Math.max(1, Math.ceil(W / CELL)), nr = Math.max(1, Math.ceil(H / CELL)), cC = (v) => (v < 0 ? 0 : v >= nc ? nc - 1 : v | 0), cR = (v) => (v < 0 ? 0 : v >= nr ? nr - 1 : v | 0), mk = () => Array.from({ length: nc * nr }, () => []);
    const gR = mk(), gL = mk(), gD = mk(), cut = (g, i) => { const k = g.indexOf(i); if (k >= 0) { g[k] = g[g.length - 1]; g.pop(); } };
    if (!items[0] || !items[0].mid) for (let i = 0; i < n; i++) gD[cR(py[i] / CELL) * nc + cC(px[i] / CELL)].push(i);
    const eachR = (i, fn) => { const a = cC(x[i] / CELL), b = cC((x[i] + w[i]) / CELL), c = cR(y[i] / CELL), d = cR((y[i] + h[i]) / CELL); for (let r = c; r <= d; r++) for (let q = a; q <= b; q++) fn(gR[r * nc + q], i); };
    const addTo = (g, i) => { g.push(i); }, PATH = new Int32Array(400); let PN = 0;
    const walk = (ax, ay, bx, by) => {                                  // 선이 지나는 칸
      PN = 0; let c = cC(ax / CELL), r = cR(ay / CELL); const c1 = cC(bx / CELL), r1 = cR(by / CELL);
      if (c === c1 && r === r1) { PATH[PN++] = r * nc + c; return; }
      const a0 = Math.min(c, c1), a1 = Math.max(c, c1), b0 = Math.min(r, r1), b1 = Math.max(r, r1);
      if ((a1 - a0 + 1) * (b1 - b0 + 1) <= 4) { for (let j = b0; j <= b1; j++) for (let q = a0; q <= a1; q++) PATH[PN++] = j * nc + q; return; }
      const dx = bx - ax, dy = by - ay, sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1, ddx = dx ? Math.abs(CELL / dx) : 1e9, ddy = dy ? Math.abs(CELL / dy) : 1e9;
      let tx = dx ? ((sx > 0 ? (c + 1) * CELL : c * CELL) - ax) / dx : 1e9, ty = dy ? ((sy > 0 ? (r + 1) * CELL : r * CELL) - ay) / dy : 1e9;
      PATH[PN++] = r * nc + c;
      while ((c !== c1 || r !== r1) && PN < 390) { if (tx < ty) { c += sx; tx += ddx; } else { r += sy; ty += ddy; } if (c < 0 || r < 0 || c >= nc || r >= nr) break; PATH[PN++] = r * nc + c; }
    };
    let EX = 0, EY = 0;
    const lead = (i, X, Y) => { if (mid[i]) return 0; const p = px[i], q = py[i]; EX = p < X ? X : p > X + w[i] ? X + w[i] : p; EY = q < Y ? Y : q > Y + h[i] ? Y + h[i] : q; const dx = EX - p, dy = EY - q, d = Math.sqrt(dx * dx + dy * dy); return d < 12 ? 0 : d; };
    const put = (i, X, Y) => { x[i] = X; y[i] = Y; ln[i] = lead(i, X, Y); ex[i] = EX; ey[i] = EY; on[i] = 1; eachR(i, addTo); if (ln[i]) { walk(px[i], py[i], EX, EY); for (let k = 0; k < PN; k++) gL[PATH[k]].push(i); } };
    const lift = (i) => { if (ln[i]) { walk(px[i], py[i], ex[i], ey[i]); for (let k = 0; k < PN; k++) cut(gL[PATH[k]], i); } eachR(i, cut); on[i] = 0; };
    const own = (i, X, Y, L) => (L ? vLine(L) : Math.hypot(X - hx[i], Y - hy[i]) * (mid[i] ? .5 : .05));
    const segX = (ax, ay, bx, by, j) => { const cx = px[j], cy = py[j], dx = ex[j], dy = ey[j]; return ccw(ax, ay, bx, by, cx, cy) * ccw(ax, ay, bx, by, dx, dy) < 0 && ccw(cx, cy, dx, dy, ax, ay) * ccw(cx, cy, dx, dy, bx, by) < 0; };
    /** 내 선이 다른 라벨·선·점과 얽히는 값 (lim 을 넘으면 그만) */
    const vMine = (i, L, ax, ay, bx, by, lim) => {
      let c = 0; walk(ax, ay, bx, by); const pn = PN, T = ++tick;
      for (let k = 0; k < pn; k++) { const g = gR[PATH[k]]; for (let m = 0; m < g.length; m++) { const j = g[m]; if (j === i || stamp[j] === T) continue; if (segBox(ax, ay, bx, by, x[j] + 1.5, y[j] + 1.5, x[j] + w[j] - 1.5, y[j] + h[j] - 1.5)) { stamp[j] = T; c += V_LINE; if (c >= lim) return c; } } }
      const T2 = ++tick;
      for (let k = 0; k < pn; k++) {
        const g = gL[PATH[k]]; for (let m = 0; m < g.length; m++) { const j = g[m]; if (j === i || stamp[j] === T2) continue; stamp[j] = T2; if (segX(ax, ay, bx, by, j)) { c += cross; if (c >= lim) return c; } }
        const d = gD[PATH[k]]; for (let m = 0; m < d.length; m++) { const j = d[m]; if (j === i) continue; const dx = bx - ax, dy = by - ay, t = ((px[j] - ax) * dx + (py[j] - ay) * dy) / (L * L); if (t > .02 && t < 1) { const qx = ax + t * dx - px[j], qy = ay + t * dy - py[j]; if (qx * qx + qy * qy < 25) { c += V_NEAR; if (c >= lim) return c; } } }
      }
      return c;
    };
    /** 내 상자가 다른 단지 점·다른 선을 덮는 값 */
    const vBox = (i, X, Y) => {
      let c = 0; const X1 = X + w[i], Y1 = Y + h[i], a = cC((X - 4) / CELL), b = cC((X1 + 4) / CELL), r0 = cR((Y - 4) / CELL), r1 = cR((Y1 + 4) / CELL), T = ++tick;
      for (let r = r0; r <= r1; r++) for (let q = a; q <= b; q++) {
        const gd = gD[r * nc + q], gl = gL[r * nc + q];
        for (let m = 0; m < gd.length; m++) { const j = gd[m]; if (j !== i && px[j] > X - 3 && px[j] < X1 + 3 && py[j] > Y - 3 && py[j] < Y1 + 3) c += V_DOT; }
        for (let m = 0; m < gl.length; m++) { const j = gl[m]; if (j === i || stamp[j] === T) continue; if (segBox(px[j], py[j], ex[j], ey[j], X + 1.5, Y + 1.5, X1 - 1.5, Y1 - 1.5)) { stamp[j] = T; c += V_LINE; } }
      }
      return c;
    };
    const vNow = (i) => items[i].f[kd[i]][2] + own(i, x[i], y[i], ln[i]) + vBox(i, x[i], y[i]) + (ln[i] ? vMine(i, ln[i], px[i], py[i], ex[i], ey[i], 1e9) : 0);
    /** 지금 크기로 놓을 가장 좋은 자리 (lim 보다 나은 자리가 없으면 Infinity) → BX, BY */
    let BX = 0, BY = 0, BK = 0, SEAL = false; const NO = 1e8;      // SEAL = 더 넓게 찾아도 이보다 나은 자리가 없음
    const scan = (i, lim, LT) => {
      const { m, N, S, cm } = LT, wi = w[i], hi = h[i], ox = hx[i] - m * S, oy = hy[i] - m * S; cm.fill(0);
      const area = (X0, Y0, X1, Y1, v) => {                             // 라벨 왼쪽 위가 이 안이면 v 를 더함 (NO = 못 둠)
        let c0 = Math.floor((X0 - ox) / S) + 1, c1 = Math.ceil((X1 - ox) / S) - 1, r0 = Math.floor((Y0 - oy) / S) + 1, r1 = Math.ceil((Y1 - oy) / S) - 1;
        if (c0 < 0) c0 = 0; if (c1 >= N) c1 = N - 1; if (r0 < 0) r0 = 0; if (r1 >= N) r1 = N - 1; if (c0 > c1) return;
        for (let r = r0; r <= r1; r++) { const b = r * N; if (v === NO) cm.fill(NO, b + c0, b + c1 + 1); else for (let c = c0; c <= c1; c++) cm[b + c] += v; }
      };
      const xa = ox - 4, xb = ox + N * S + wi + 4, ya = oy - 4, yb = oy + N * S + hi + 4;
      if (!mid[i]) for (let j = 0; j < n; j++) {
        if (j === i) continue; const X = px[j], Y = py[j]; if (X > xa && X < xb && Y > ya && Y < yb) area(X - 3 - wi, Y - 3 - hi, X + 3, Y + 3, V_DOT);
        if (!on[j] || !ln[j]) continue;                                 // 다른 선을 덮는 자리
        let x1 = X, y1 = Y, x2 = ex[j], y2 = ey[j]; if (y1 > y2) { let t = x1; x1 = x2; x2 = t; t = y1; y1 = y2; y2 = t; }
        const mn = x1 < x2 ? x1 : x2, mx = x1 < x2 ? x2 : x1; if (mx < xa || mn > xb || y2 < ya || y1 > yb) continue;
        let r0 = Math.floor((y1 + 1.5 - hi - oy) / S) + 1, r1 = Math.ceil((y2 - 1.5 - oy) / S) - 1; if (r0 < 0) r0 = 0; if (r1 >= N) r1 = N - 1; const dy = y2 - y1, sl = dy > 1e-6 ? (x2 - x1) / dy : 0;
        for (let r = r0; r <= r1; r++) {
          const Y0 = oy + r * S + 1.5, Y1 = Y0 + hi - 3; let a, b; if (dy < 1e-6) { a = mn; b = mx; } else { a = x1 + ((Y0 > y1 ? Y0 : y1) - y1) * sl; b = x1 + ((Y1 < y2 ? Y1 : y2) - y1) * sl; if (a > b) { const t = a; a = b; b = t; } }
          let c0 = Math.floor((a + 1.5 - wi - ox) / S) + 1, c1 = Math.ceil((b - 1.5 - ox) / S) - 1; if (c0 < 0) c0 = 0; if (c1 >= N) c1 = N - 1; const q = r * N; for (let c = c0; c <= c1; c++) cm[q + c] += V_LINE;
        }
      }
      for (let j = 0; j < n; j++) if (j !== i && on[j] && x[j] <= xb && x[j] + w[j] >= xa && y[j] <= yb && y[j] + h[j] >= ya) area(x[j] - wi - GAP, y[j] - hi - GAP, x[j] + w[j] + GAP, y[j] + h[j] + GAP, NO);
      if (!mid[i]) area(px[i] - 5 - wi, py[i] - 5 - hi, px[i] + 5, py[i] + 5, NO);      // 제 점을 덮는 자리
      for (const z of zones) area(z.x0 - wi - GAP, z.y0 - hi - GAP, z.x1 + GAP, z.y1 + GAP, NO);
      const c0 = Math.max(0, Math.ceil((2 - ox) / S)), c1 = Math.min(N - 1, Math.floor((W - 2 - wi - ox) / S)), r0 = Math.max(0, Math.ceil((2 - oy) / S)), r1 = Math.min(N - 1, Math.floor((H - 2 - hi - oy) / S));      // 화면 밖
      for (let r = 0; r < N; r++) { const b = r * N; if (r < r0 || r > r1 || c0 > c1) { cm.fill(NO, b, b + N); continue; } if (c0 > 0) cm.fill(NO, b, b + c0); if (c1 < N - 1) cm.fill(NO, b + c1 + 1, b + N); }
      let b = lim, ok = false; SEAL = false; const diag = Math.hypot(wi / 2, hi + up) + 2, { n: LN, idx, dx: DX, dy: DY, d: DD } = LT;
      for (let k = 0; k < LN; k++) {
        const r = DD[k]; if (near && r > near) { SEAL = true; break; }
        if (mid[i]) { if (r * .5 >= b) { SEAL = true; break; } } else if (r > diag) { const l = r - diag; if (l > 12 && vLine(l) >= b) { SEAL = true; break; } }      // 더 멀리 가도 나아질 수 없으면 그만
        const v = cm[idx[k]]; if (v >= b) continue;
        const X = hx[i] + DX[k], Y = hy[i] + DY[k], L = lead(i, X, Y), u = own(i, X, Y, L) + v; if (u >= b) continue;
        const c = L ? u + vMine(i, L, px[i], py[i], EX, EY, b - u) : u; if (c < b) { b = c; BX = X; BY = Y; ok = true; if (c < .5) { SEAL = true; break; } }
      }
      return ok ? b : Infinity;
    };
    /* 가까운 곳(반경 136 → 248px)부터 찾아보고, 더 멀리 가도 나아질 수 없으면 거기서 끝 (2026.12.25 · 고르는 자리는 440px 를 다 볼 때와 같음) */
    const L1 = lattice(440, 8), RS = [136, 248], hitN = [0, 0];
    const seek = (i, lim, LT) => {
      if (LT === L1) { const d = Math.hypot(w[i] / 2, h[i] + up); for (let q = 0; q < 2; q++) if (d + 24 < RS[q] && hitN[q] > -24) { const c = scan(i, lim, lattice(RS[q], 8)); if (SEAL) { if (hitN[q] < 200) hitN[q] += 2; return c; } hitN[q]--; } }      // 너무 붐벼서 자주 헛걸음이면 가까운 곳만 보는 단계는 건너뜀
      return scan(i, lim, LT);
    };
    const far1 = (i, lim) => { const c = seek(i, lim, L1); return c === Infinity && lim >= 1e8 && !near ? seek(i, lim, lattice(1280, 16)) : c; };
    /** 모양까지 바꿔 가며 가장 좋은 자리 → BX, BY, BK */
    const best = (i, lim) => {
      const F = items[i].f, k0 = kd[i]; let b = lim, bx = 0, by = 0, bk = -1;
      for (let k = 0; k < F.length; k++) { const p = F[k][2]; if (p >= b) break; size(i, k); const c = seek(i, b - p, L1); if (c + p < b) { b = c + p; bx = BX; by = BY; bk = k; } }
      if (bk < 0 && lim >= 1e8 && !near) { const k = F.length - 1; size(i, k); const c = seek(i, lim, lattice(1280, 16)); size(i, k0); BK = k; return c + F[k][2]; }
      size(i, k0); if (bk < 0) return Infinity; BX = bx; BY = by; BK = bk; return b;
    };
    /* ① 처음 놓기: 고정 → 전에 있던 자리 → 나머지(중요한 순). 처음 모양은 화면이 붐비는 정도에 맞춤 */
    const NF = Math.max(0, ...items.map(it => it.f.length)); let room = W * H, k0 = NF - 1; for (const z of zones) room -= Math.max(0, Math.min(W, z.x1) - Math.max(0, z.x0)) * Math.max(0, Math.min(H, z.y1) - Math.max(0, z.y0));
    const need = (k) => items.reduce((s, it) => { const f = it.f[Math.min(k, it.f.length - 1)]; return s + (f[0] + GAP) * (f[1] + GAP); }, 0);
    if (need(NF - 1) > room * .94) return null;
    for (let k = 0; k < NF; k++) if (need(k) <= room * .42) { k0 = k; break; }
    const free = (i, X, Y) => {
      if (X < 2 || Y < 2 || X + w[i] > W - 2 || Y + h[i] > H - 2 || (X < px[i] + 5 && X + w[i] > px[i] - 5 && Y < py[i] + 5 && Y + h[i] > py[i] - 5)) return false;
      for (const z of zones) if (X < z.x1 + GAP && X + w[i] > z.x0 - GAP && Y < z.y1 + GAP && Y + h[i] > z.y0 - GAP) return false;
      for (let j = 0; j < n; j++) if (on[j] && j !== i && X < x[j] + w[j] + GAP && X + w[i] > x[j] - GAP && Y < y[j] + h[j] + GAP && Y + h[i] > y[j] - GAP) return false;
      return true;
    };
    for (let i = 0; i < n; i++) if (lock[i]) put(i, items[i].fix.x0, items[i].fix.y0);
    for (let i = 0; i < n; i++) {                                     // 끌어 옮긴 라벨: 그 자리, 다른 라벨이 있으면 가장 가까운 빈자리
      const q = items[i].pin; if (!q || on[i]) continue; const LT = lattice(440, 8); size(i, Math.min(q[2] || 0, items[i].f.length - 1));
      for (let k = 0; k < LT.n; k++) { const X = q[0] + LT.dx[k], Y = q[1] + LT.dy[k]; if (free(i, X, Y)) { put(i, X, Y); lock[i] = 1; break; } }
    }
    let warm = 0;
    for (let i = 0; i < n; i++) { const a = items[i].at; if (on[i] || !a || a[2] >= items[i].f.length) continue; size(i, a[2]); if (free(i, a[0], a[1])) { put(i, a[0], a[1]); warm++; } }
    for (let i = 0; i < n; i++) {
      if (on[i]) continue; const K = items[i].f.length - 1; let k = Math.min(k0, K), c;
      for (;;) { size(i, k); c = far1(i, 1e8); if (c < Infinity || k >= K) break; k++; }
      if (c === Infinity) return null; put(i, BX, BY);
    }
    /* ② 하나씩 더 좋은 자리·더 긴 모양으로 */
    const late = () => performance.now() - T0 > ms, hold = warm > n * .5 ? 30 : .5;      // 지도를 조금 움직였을 땐 많이 나아질 때만 옮김 (라벨이 덜 흔들리게)
    const byCost = (min) => { const a = []; for (let i = 0; i < n; i++) if (!lock[i]) { const c = vNow(i); if (c > min) a.push([c, i]); } return a.sort((p, q) => q[0] - p[0]); };
    for (let p = 0; p < 8 && !late(); p++) {
      let g = 0;
      for (const [, i] of byCost(hold)) {
        if (late()) break; const c0 = vNow(i), X = x[i], Y = y[i], K = kd[i]; if (c0 <= hold) continue;
        lift(i); const c = best(i, c0 - hold); if (c < c0 - hold) { size(i, BK); put(i, BX, BY); g += c0 - c; } else { size(i, K); put(i, X, Y); }
      }
      if (g < 5) break;
    }
    /* ③ 얽힌 라벨: 얽힌 상대(또는 이웃)와 함께 들어냈다가 다시 놓아 봄 — 더 좋아질 때만 받아들임 */
    let seed = 12345; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    const redo = (set, order) => {
      const old = set.map(j => [x[j], y[j], kd[j]]); let c0 = 0, c1 = 0, ok = true; const got = [];
      for (const j of set) { c0 += vNow(j); lift(j); }
      for (const j of order) { const c = best(j, Math.min(1e7, c0 - c1)); if (c === Infinity) { ok = false; break; } size(j, BK); put(j, BX, BY); got.push(j); c1 += c; if (c1 >= c0 - .5) { ok = false; break; } }
      if (!ok) { for (const j of got) lift(j); set.forEach((j, a) => { size(j, old[a][2]); put(j, old[a][0], old[a][1]); }); }
      return ok;
    };
    const foes = (i) => {
      const a = [], X = x[i], Y = y[i], X1 = X + w[i], Y1 = Y + h[i];
      for (let j = 0; j < n; j++) {
        if (j === i || lock[j]) continue; let v = 0;
        if (ln[i] && segBox(px[i], py[i], ex[i], ey[i], x[j] + 1.5, y[j] + 1.5, x[j] + w[j] - 1.5, y[j] + h[j] - 1.5)) v += 2;
        if (ln[j] && segBox(px[j], py[j], ex[j], ey[j], X + 1.5, Y + 1.5, X1 - 1.5, Y1 - 1.5)) v += 2;
        if (ln[i] && ln[j] && segX(px[i], py[i], ex[i], ey[i], j)) v++;
        if (px[j] > X - 3 && px[j] < X1 + 3 && py[j] > Y - 3 && py[j] < Y1 + 3) v++;
        if (v) a.push([v, j]);
      }
      return a.sort((p, q) => q[0] - p[0]).map(q => q[1]);
    };
    const clash = () => { for (let i = 0; i < n; i++) if (vNow(i) - items[i].f[kd[i]][2] - own(i, x[i], y[i], ln[i]) >= V_DOT) return true; return false; };
    let list = late() || (items[0] && items[0].mid) ? [] : byCost(40), li = 0, wins = 0;
    while (list.length && !late()) {
      if (li >= list.length) { if ((!wins || performance.now() - T0 > ms * .5) && !clash()) break; list = byCost(40); li = wins = 0; if (!list.length) break; }      // 얽힌 곳이 없으면 오래 붙잡지 않음
      const i = list[li++][1], f = foes(i); let won = false;
      for (let m = 1; m <= 3 && m <= f.length && !won && !late(); m++) { const set = [i, ...f.slice(0, m)]; won = redo(set, set) || (m === 1 && redo(set, [f[0], i])); }
      if (won) wins++; if (won || late()) continue;
      const cx = (px[i] + x[i] + w[i] / 2) / 2, cy = (py[i] + y[i] + h[i] / 2) / 2, nb = [];
      for (let j = 0; j < n; j++) if (j !== i && !lock[j]) nb.push([Math.min(Math.hypot(x[j] + w[j] / 2 - cx, y[j] + h[j] / 2 - cy), Math.hypot(px[j] - px[i], py[j] - py[i])) * (.7 + .6 * rnd()), j]);
      const set = [i, ...nb.sort((p, q) => p[0] - q[0]).slice(0, 2 + Math.floor(rnd() * 5)).map(q => q[1])], od = set.slice();
      for (let a = od.length - 1; a > 0; a--) { const b = Math.floor(rnd() * (a + 1)), t = od[a]; od[a] = od[b]; od[b] = t; }
      if (redo(set, od)) wins++;
    }
    let cost = 0, bad = 0, far = 0;
    for (let i = 0; i < n; i++) { const o = own(i, x[i], y[i], ln[i]), b = vBox(i, x[i], y[i]), l = ln[i] ? vMine(i, ln[i], px[i], py[i], ex[i], ey[i], 1e9) : 0; cost += items[i].f[kd[i]][2] + o + (b + l) / 2; if (b >= V_DOT || l >= V_LINE) bad++; if (ln[i] > 120) far++; }
    return { at: items.map((it, i) => ({ x0: x[i], y0: y[i], x1: x[i] + w[i], y1: y[i] + h[i], k: kd[i] })), cost, bad, far: n ? far / n : 0, ms: performance.now() - T0 };
  }
  /** a.sqs = [[배율, 다듬는 시간], …] 를 주면: 가장 짧게 줄여도 다 못 놓을 때 라벨 전체를 조금씩 더 작게 해서 다시 놓아 봄 (.6배보다 작아지면 버튼 자리는 무시) → 결과에 sq */
  function fit(a) {
    if (!a.sqs) return arrange(a);
    const { W, H, items } = a; let need = 0, room = W * H; for (const z of a.zones || []) room -= Math.max(0, Math.min(W, z.x1) - Math.max(0, z.x0)) * Math.max(0, Math.min(H, z.y1) - Math.max(0, z.y0));
    for (const it of items) { const f = it.f[it.f.length - 1]; need += (f[0] + GAP) * (f[1] + GAP); }
    for (const [q, ms] of a.sqs) {
      if (q > .45 && need * q * q > room * .72) continue;                      // 넓이만 봐도 안 들어갈 크기는 건너뜀
      const b = q === 1 ? a : { ...a, items: items.map(it => ({ x: it.x, y: it.y, f: it.f.map(f => [f[0] * q, f[1] * q, f[2]]), fix: it.fix })) };
      const r = arrange({ ...b, ms }) || (q < .6 ? arrange({ ...b, ms, zones: [] }) : null);
      if (r) { r.sq = q; return r; }
    }
    return null;
  }
  return fit;
  }
  const arrange = Engine();

  /* ═════════ 화면과 따로 계산 (2026.12.25) ═════════
     라벨이 수백 개면 자리 계산에 0.1~1초가 걸려, 그동안 지도가 멈췄음 → Engine 을 Worker(다른 일꾼)에 보내 계산하고 결과만 받음 */
  let wk = null, wkOff = false, seq = 0, busy = null; const line_ = [];        // line_ = 차례를 기다리는 부탁
  function worker() {
    if (wk || wkOff) return wk;
    try {
      const src = `const f=(${Engine.toString()})();onmessage=(e)=>{let r=null;try{r=f(e.data.a)}catch(x){r={err:String(x&&x.stack||x)}}postMessage({id:e.data.id,r})}`;
      wk = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
      wk.onmessage = (e) => { const j = busy; busy = null; if (j && j.id === e.data.id) { let r = e.data.r; if (r && r.err) { console.warn('[라벨 자리]', r.err); r = null; } j.done(r); } next(); };
      wk.onerror = (e) => { console.warn('[라벨 자리] 따로 계산하지 못해 화면에서 계산합니다', e && e.message); wkOff = true; wk = null; const j = busy; busy = null; if (j) line_.unshift(j); next(); };
    } catch (e) { wkOff = true; wk = null; }
    return wk;
  }
  function next() {
    if (busy || !line_.length) return; const j = line_.shift(), w = worker(); busy = j; j.t0 = performance.now();
    if (w) w.postMessage({ id: j.id, a: j.a });
    else setTimeout(() => { busy = null; let r = null; try { r = arrange(j.a); } catch (e) { console.warn('[라벨 자리]', e); } j.done(r); next(); }, 0);
  }
  /** 자리 계산을 부탁함 → 결과(arrange 와 같음 · 자리가 없으면 null)를 주는 약속. 같은 key 로 새로 부탁하면 앞의 것은 undefined (늦은 결과는 안 씀) */
  function ask(key, a) {
    for (let i = line_.length - 1; i >= 0; i--) if (line_[i].key === key) line_.splice(i, 1)[0].done(undefined);
    if (busy && busy.key === key) {
      const d = busy.done; busy.done = () => {}; d(undefined);
      if (wk && performance.now() - busy.t0 > 40) { wk.terminate(); wk = null; busy = null; }      // 이제 안 쓸 계산이 오래 돌고 있으면 그만두고 바로 새것 (지도를 연달아 확대·축소할 때 밀리지 않게)
    }
    return new Promise((res) => { line_.push({ id: ++seq, key, a, done: res }); next(); });
  }

  /* ═════════ 지도에 붙이기 ═════════ */
  const all = new Set(); let VER = 0;                                 // 글꼴이 늦게 오면 모두 다시 재고 다시 놓음 (VER = 글꼴 판)
  /** 지도 하나에 하나씩. opt = { map: () => 지도, box: () => 지도 칸, zones: () => [피할 요소], groupLv: 이 단계부터 멀리 떨어진 라벨은 묶음, z?: () => 라벨 층, redo?: () => 다시 놓기 } */
  function create(opt) {
    const lines = new Map(), prev = new Map(), key = {}; let groups = [], lastLv = 0, sig = '', last = null, moreT = null, waitT = null, hooked = null, now = null, tok = 0, wait_ = false;
    const LL = (p) => new kakao.maps.LatLng(p.lat, p.lng);
    const dropLines = (keep) => { for (const [id, o] of lines) if (!keep || !keep.has(id)) { o.ov.setMap(null); lines.delete(id); } };
    const dropGroups = () => { groups.forEach(o => o.setMap(null)); groups = []; sig = ''; };
    /** 자리를 정하는 동안 라벨 가림. 만약을 위해 1.5초 뒤엔 꼭 보임 (아직 계산 중이면 끝날 때까지, 길어도 6초) */
    const wait = (on) => {
      const b = opt.box(); clearTimeout(waitT); if (!b) return; b.classList.toggle('lf-wait', on); if (!on) return;
      let n = 0; const end = () => { if (wait_ && n++ < 9) waitT = setTimeout(end, 500); else b.classList.remove('lf-wait'); }; waitT = setTimeout(end, 1500);
    };
    const stop = () => { clearTimeout(moreT); moreT = null; };
    function hook(map) {
      if (hooked === map) return; hooked = map; const E = kakao.maps.event;
      E.addListener(map, 'zoom_start', () => { stop(); if (now) wait(true); });
      E.addListener(map, 'dragstart', stop);
    }
    function clear() { tok++; wait_ = false; stop(); wait(false); dropLines(); dropGroups(); prev.clear(); now = null; }
    const rectOf = (e, B) => { const r = e.getBoundingClientRect(); return { x0: r.left - B.left, y0: r.top - B.top, x1: r.right - B.left, y1: r.bottom - B.top }; };
    /** 라벨 크기(모양마다). 내용이 그대로면(el._lfH — 라벨을 그리는 쪽이 적어 둠) 전에 잰 값을 다시 씀 */
    function measure(list, box) {
      const ver = `${VER}|${box.closest('[style]') ? box.closest('[style]').getAttribute('style') : ''}`, need = [];
      for (const it of list) {
        const k = it.el._lfH == null ? null : `${ver}|${it.scale || 1}|${it.modes.join()}|${it.el.className.replace(/\blf-[\w-]+|\bhv\b/g, '').replace(/\s+/g, ' ').trim()}`, c = it.el._lfS;
        if (k && c && c.k === k) it.sz = c.sz; else { it.sz = {}; it._k = k; need.push(it); }
      }
      if (!need.length) return;
      for (const m of [0, 1, 2]) {
        const a = need.filter(it => it.modes.includes(m)); if (!a.length) continue;
        a.forEach(it => { it.el.dataset.md = m; delete it.el.dataset.sm; });
        a.forEach(it => { const s = it.scale || 1; it.sz[m] = [it.el.offsetWidth * s, it.el.offsetHeight * s]; });
      }
      need.forEach(it => { if (it._k) it.el._lfS = { k: it._k, sz: it.sz }; });
    }
    /** items = [{ id, el, ov, lat, lng, pri, modes:[0,1,2], color, dong, sgg, sido, moved?, scale? }], allCx = 묶을 때 셀 단지 전부 (없으면 items)
        자리는 조금 뒤에 정해짐 (그동안 있던 라벨은 그대로, 새 라벨은 가려 둠) */
    function run(items, allCx) {
      const T0 = performance.now(), map = opt.map(), box = opt.box(), my = ++tok; if (!map || !box) return null;
      const B = box.getBoundingClientRect(), W = B.width, H = B.height, lv = map.getLevel(), pr = map.getProjection(); if (!W || !H) return null;
      hook(map); stop();
      if (lv !== lastLv) { prev.clear(); lastLv = lv; }
      const zones = []; opt.zones().forEach(e => { if (!e || e.hidden) return; const r = rectOf(e, B); if (r.x1 > r.x0 && r.y1 > r.y0) zones.push(r); });
      if (W > 700) zones.push(...zoomZones(map, W, H));                                              // 카카오 확대·축소 버튼
      const seen = [];
      for (const it of items) { it.p = pr.containerPointFromCoords(LL(it)); it.out = !(it.p.x >= 0 && it.p.y >= 0 && it.p.x <= W && it.p.y <= H); if (!it.out) seen.push(it); }      // 단지가 화면 밖 → 라벨도 화면 밖
      const had = new Set(now && now.seen ? now.seen.map(x => x.el) : []);
      for (const it of items) { const c = it.el.classList; c.toggle('lf-new', !it.out && !had.has(it.el)); c.toggle('lf-out', it.out); }      // 아직 자리가 없는 라벨은 정해질 때까지 가림
      seen.sort((a, b) => b.pri - a.pri);
      const N = seen.length, info = { grouped: false, n: N, ms: 0, md: [0, 0, 0, 0], bad: 0, wait: true };
      if (N && N <= 400 && !allCx) {
        measure(seen, box);
        const its = seen.map((it, i) => {
          const k = 1.5 - i / N, one = it.pri >= 1e8 || it.moved; it.md = []; const f = [], add = (m, w, h, p) => { it.md.push(m); f.push([w, h, p]); };      // 줄인 값: 중요한 단지일수록 크게 (= 덜 줄임)
          it.modes.forEach(m => { const s = it.sz[m]; if (f.length && one) return; const q = f[f.length - 1]; if (q && q[0] === s[0] && q[1] === s[1]) return; add(m, s[0], s[1], f.length ? (m === 1 ? 60 : 150) * k : 0); });
          if (!one) { const s = it.sz[it.modes[it.modes.length - 1]]; add(3, s[0] * SMALL, s[1] * SMALL, 200 * k); }
          const o = { x: it.p.x, y: it.p.y, f }, q = prev.get(it.id);
          if (it.moved) { const x = it.p.x + it.moved[0], y = it.p.y - 8 + it.moved[1]; o.fix = { x0: x - f[0][0] / 2, y0: y - f[0][1] }; }
          else if (q) o.at = back(it, o, q);
          return o;
        });
        wait_ = true;
        ask(key, { W, H, zones, items: its, ms: N > 90 ? 100 : 70 }).then((r) => {
          if (r === undefined || my !== tok) return; wait_ = false;
          if (!opt.map() || !box.isConnected || map.getLevel() !== lv) return;                       // 그사이 확대·축소함 → 곧 다시 계산
          if (r && !(lv >= opt.groupLv && (r.far > .3 || r.bad > N * .5))) {
            now = { seen, its, W, H, zones, lv, n: 0, cost: r.cost }; dropGroups(); show(r); wait(false);
            Object.assign(info, { wait: false, ms: Math.round(performance.now() - T0), md: [0, 1, 2, 3].map(m => seen.filter((it, i) => it.md[r.at[i].k] === m).length), bad: r.bad });
            if (r.bad) moreT = setTimeout(more, 260);
          } else bunch(seen, null);
        });
        return info;
      }
      if (N) { bunch(seen, allCx); return info; }
      now = { g: 1 }; dropGroups(); dropLines(); wait(false); info.wait = false; return info;
      function bunch(list, all_) {
        wait_ = true;
        group(all_ || list, W, H, zones, map, pr, lv, () => my === tok && map.getLevel() === lv).then((ok) => {
          if (!ok || my !== tok) return; wait_ = false;
          list.forEach(it => { it.el.classList.add('lf-grp'); it.el.classList.remove('lf-new'); }); dropLines(); now = { g: 1 }; wait(false); Object.assign(info, { grouped: true, wait: false, ms: Math.round(performance.now() - T0) });
        });
      }
    }
    /** 전에 있던 자리 (제자리에서 옮긴 거리 → 지금 크기로) */
    const back = (it, o, q) => { const a = it.md.indexOf(q[2]); return a < 0 ? null : [it.p.x + q[0] - o.f[a][0] / 2, it.p.y + q[1] - 8 - o.f[a][1], a]; };
    /** 정한 자리를 화면에 */
    function show(res, soft) {
      const seen = now.seen || [], keep = new Set(), z = opt.z ? opt.z() : LAB_Z, B = opt.box().getBoundingClientRect(), pr = opt.map().getProjection();
      seen.forEach((it, i) => { const m = it.md[res.at[i].k], e = it.el; e.dataset.md = Math.min(m, 2); if (m === 3) { e.dataset.md = it.modes[it.modes.length - 1]; e.dataset.sm = 1; } else delete e.dataset.sm; e.classList.remove('lf-grp', 'lf-new'); it.ov.setZIndex(z + (it.pri >= 1e8 ? 2 : 0)); });
      // 자리를 재고(한꺼번에) → 옮김(한꺼번에). 계산하는 동안 지도를 끌었으면 그만큼(p - it.p) 더함
      const base = seen.map(it => { if (it.moved) return null; const r = it.el.getBoundingClientRect(), t = it.el._lfT || [0, 0], p = pr.containerPointFromCoords(LL(it)); return { x: r.left - B.left - t[0] - (p.x - it.p.x), y: r.bottom - B.top - t[1] - (p.y - it.p.y) }; });
      seen.forEach((it, i) => {
        const g = res.at[i], s = seg(it.p, g);
        if (it.moved) it.el._lfT = null;
        else {
          prev.set(it.id, [(g.x0 + g.x1) / 2 - it.p.x, g.y1 + 8 - it.p.y, it.md[g.k]]);
          const t = [Math.round(g.x0 - base[i].x), Math.round(g.y1 - base[i].y)];
          if (soft && it.el._lfT && Math.hypot(t[0] - it.el._lfT[0], t[1] - it.el._lfT[1]) > 2) fade(it.el);      // 다듬으며 옮긴 라벨은 스르륵 나타남 (미끄러지면 다른 라벨과 잠깐 겹쳐 보여서)
          it.el._lfT = t; it.el.style.translate = `${t[0]}px ${t[1]}px`; it.el._lkpx = t;
        }
        const off = !!it.moved || !!s || Math.abs(g.x0 + g.x1 - 2 * it.p.x) > 3 || Math.abs(g.y1 + 8 - it.p.y) > 3;      // 제자리(점 바로 위)면 꼬리표, 아니면 점 + 선
        it.el.classList.toggle('lf-off', off);
        if (off) { keep.add(it.id); line(it, s); }
      });
      dropLines(keep);
    }
    /** 나타나는 효과를 처음부터 다시 — 똑같은 효과 두 개를 번갈아 켬 (화면 배치를 다시 재게 하지 않음) */
    const fade = (e) => { const b = e.classList.contains('lf-in'); e.classList.toggle('lf-in', !b); e.classList.toggle('lf-in2', b); };
    /** 선이 라벨과 겹친 곳이 남았으면, 가만히 있는 동안 몇 번 더 다듬음 */
    function more() {
      moreT = null; const q = now, map = opt.map(), box = opt.box(), my = tok; if (!q || !q.its || !map || !box || q.n >= 5 || document.hidden || !box.offsetParent) return;
      const B = box.getBoundingClientRect(); if (B.width !== q.W || B.height !== q.H || map.getLevel() !== q.lv || q.seen.some(it => !it.el.isConnected || it.el.classList.contains('lk-drag'))) return;
      q.n++; q.its.forEach((o, i) => { const it = q.seen[i], p = prev.get(it.id); if (p && !o.fix) o.at = back(it, o, p); });
      ask(key, { W: q.W, H: q.H, zones: q.zones, items: q.its, ms: 80 }).then((r) => {
        if (!r || my !== tok || now !== q || map.getLevel() !== q.lv || q.seen.some(it => !it.el.isConnected || it.el.classList.contains('lk-drag'))) return;
        if (r.cost < q.cost * .99) { q.cost = r.cost; show(r, true); if (last) last.bad = r.bad; }
        if (r.bad) moreT = setTimeout(more, 320);
      });
    }
    /** 단지 위치의 점 + 라벨까지 가는 선 (라벨보다 아래층) */
    function line(it, s) {
      const map = opt.map(); let o = lines.get(it.id);
      if (!o) { const el = document.createElement('div'); el.className = 'lf-ln'; const ov = KMap.label({ position: LL(it), content: el, xAnchor: 0, yAnchor: 0, zIndex: LINE_Z }); ov.setMap(map); o = { ov, el }; lines.set(it.id, o); }
      if (!it.el._lfHv) { it.el._lfHv = 1; const hv = (v) => () => { if (it.el._lfL) it.el._lfL.classList.toggle('hv', v); }; it.el.addEventListener('mouseenter', hv(true)); it.el.addEventListener('mouseleave', hv(false)); }      // 마우스를 올리면 그 단지의 선·점을 진하게
      const L = s ? Math.hypot(s.x2 - s.x1, s.y2 - s.y1) : 0;
      o.el.innerHTML = `${L ? `<i style="width:${L.toFixed(1)}px;transform:rotate(${Math.atan2(s.y2 - s.y1, s.x2 - s.x1).toFixed(4)}rad)"></i>` : ''}<b></b>`;
      o.el.style.setProperty('--lfc', it.color || '#334155'); o.el.style.display = ''; it.el._lfL = o.el;
    }
    /** 동(→ 시군구 → 시도)별로 묶기. alive() 가 false 면(그사이 지도가 바뀜) 그만둠 → 그렸으면 true */
    async function group(list, W, H, zones, map, pr, lv, alive) {
      let gs = null;
      for (const key2 of ['dong', 'sgg', 'sido']) {
        const m = new Map();
        for (const x of list) {
          const p = x.p || pr.containerPointFromCoords(LL(x)); if (p.x < 0 || p.y < 0 || p.x > W || p.y > H) continue;
          const k = `${x.sido}|${key2 === 'sido' ? '' : x.sgg}|${key2 === 'dong' ? x.dong : ''}`; let g = m.get(k);
          if (!g) m.set(k, g = { nm: String(x[key2] || '').split(' ').pop() || '이 근처', n: 0, la: 0, ln: 0 }); g.n++; g.la += +x.lat; g.ln += +x.lng;
        }
        gs = [...m.values()].map(g => ({ ...g, by: key2, lat: g.la / g.n, lng: g.ln / g.n })).sort((a, b) => b.n - a.n);
        const r = gs.length <= 120 ? await ask(key, { W, H, zones, near: key2 === 'sido' ? 0 : 130, ms: 40, items: gs.map(g => { const p = pr.containerPointFromCoords(LL(g)); return { x: p.x, y: p.y, mid: 1, f: [[g.nm.length * 13 + String(g.n).length * 9 + 44, 32, 0]] }; }) }) : null;
        if (r === undefined || !alive()) return false;
        gs.forEach((g, i) => { const a = r && r.at[i]; g.at = a ? { x: (a.x0 + a.x1) / 2, y: (a.y0 + a.y1) / 2 } : null; });
        if (r) break;
      }
      const s2 = lv + JSON.stringify(gs.map(g => [g.nm, g.n, g.at && Math.round(g.at.x), g.at && Math.round(g.at.y), g.lat])); if (s2 === sig) return true;
      dropGroups(); sig = s2;
      for (const g of gs) {
        const el = document.createElement('button'); el.type = 'button'; el.className = 'lf-g'; el.innerHTML = `${esc(g.nm)} <b>${g.n.toLocaleString()}개</b>`; el.title = '누르면 확대해서 단지 라벨을 보여 줘요';
        el.addEventListener('click', (e) => { e.stopPropagation(); map.setLevel(Math.max(3, g.by === 'dong' ? Math.min(lv, opt.groupLv) - 1 : g.by === 'sgg' ? Math.min(lv - 1, opt.groupLv) : lv - 2)); map.setCenter(LL(g)); });
        const at = g.at ? pr.coordsFromContainerPoint(new kakao.maps.Point(g.at.x, g.at.y)) : LL(g);
        const ov = KMap.label({ position: at, content: el, xAnchor: .5, yAnchor: .5, clickable: true, zIndex: LAB_Z }); ov.setMap(map); groups.push(ov);
      }
      return true;
    }
    const me = { run: (a, b) => (last = run(a, b)), clear, last: () => last, redo: () => { const b = opt.box(); if (opt.redo && now && b && b.offsetParent) opt.redo(); }, state: () => now };
    all.add(me); return me;
  }
  /** "예전처럼 점으로 줄이기"로 돌아갈 때 라벨에 남은 표시 지우기 */
  function reset(el) { if (el._lfT) { el.style.translate = ''; el._lkpx = null; } el._lfT = null; el.classList.remove('lf-off', 'lf-out', 'lf-grp', 'lf-new'); delete el.dataset.md; delete el.dataset.sm; }
  /* 글꼴이 늦게 도착하면 라벨 너비가 달라짐 → 다시 놓음 */
  if (document.fonts && document.fonts.addEventListener) { let t = null; document.fonts.addEventListener('loadingdone', () => { clearTimeout(t); t = setTimeout(() => { VER++; all.forEach(f => f.redo()); }, 80); }); }

  const s = document.createElement('style'); s.id = 'labFreeCss';
  s.textContent = `
.lf-out,.lf-grp,.lf-new{visibility:hidden!important;pointer-events:none!important}
.lf-wait .lk,.lf-wait .mkw,.lf-wait .lf-ln,.lf-wait .lf-g{opacity:0!important;pointer-events:none!important}
@keyframes lfIn{from{opacity:0}to{opacity:1}}@keyframes lfIn2{from{opacity:0}to{opacity:1}}.lk.lf-in,.mkw.lf-in{animation:lfIn .22s ease-out}.lk.lf-in2,.mkw.lf-in2{animation:lfIn2 .22s ease-out}
.lk[data-sm],.mkw[data-sm]{scale:.8;transform-origin:50% 100%}
.lf-ln{position:relative;width:0;height:0;pointer-events:none}
.lf-ln b{position:absolute;left:-5px;top:-5px;width:10px;height:10px;box-sizing:border-box;border-radius:50%;background:var(--lfc);border:2px solid #fff;box-shadow:0 1px 3px rgba(0,0,0,.45)}
.lf-ln i{position:absolute;left:0;top:-1px;height:2px;transform-origin:0 50%;background:var(--lfc);box-shadow:0 0 0 1px rgba(255,255,255,.75);border-radius:2px}
.lf-ln.hv i{height:4px;top:-2px}.lf-ln.hv b{transform:scale(1.4)}
.lf-g{display:inline-block;height:32px;padding:0 13px;border-radius:99px;border:2px solid #fff;background:#0F6E56;color:#fff;font:700 13px/28px 'Pretendard',system-ui,sans-serif;white-space:nowrap;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.35);box-sizing:border-box}
.lf-off>.lk-tail,.lk[data-md]:not(.lk-drag)>.lk-lead{display:none}.clw.lf-x::after{display:none}
.mkw.lf-off .clw::after,.mkw.lf-off .mk::after{display:none}
.lk[data-md]{transition:none}.lk[data-md]:not(.lk-drag):hover{transform:scale(var(--lks,1))}.lk[data-md]:hover .lk-b{outline:2px solid var(--lkc,#334155);outline-offset:1px;border-radius:9px}      /* 커지면 옆 라벨과 겹쳐서, 크기는 그대로 테두리만 */
.lk-cl .cl-on,.clw .cl-on,.clw .cl-nm{display:none}
[data-md="1"] .cl-fu,[data-md="2"] .cl-fu{display:none}[data-md="1"] .cl-on,[data-md="2"] .cl-nm{display:block!important}
.lk[data-md="2"] .lk-i,.lk[data-md="2"] .lk-h,.lk[data-md="2"] .lk-b>small,.lk[data-md="2"] .lk-v{display:none}
.lk-tag[data-md="2"] .lk-n{border-radius:9px;border-bottom:3px solid var(--lkc)}
.mkw[data-md="1"] .mk>span,.mkw[data-md="1"] .mk-d,.mkw[data-md="2"] .mk>:not(b){display:none}`;
  document.head.appendChild(s);
  return { create, zoomZones, reset, arrange, ask, seg, LAB_Z, idle: () => !busy && !line_.length, ver: () => VER, _last: () => { const a = [...all].pop(); return a && a.last(); }, _all: all };
})();
