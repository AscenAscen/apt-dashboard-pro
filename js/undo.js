/* ─────────────────────────────────────────────────────────
   undo.js — 방금 고친 것 되돌리기 (2026.12.24)
   · 호가·메모·등급처럼 직접 고친 값을 한 번 고칠 때마다 "무엇이 어떻게 바뀌었나"만 적어 둡니다 (최근 30번, 이 기기에만)
   · 고친 직후 왼쪽 아래에 [↶ 되돌리기] 가 잠깐 뜨고, ⚙(휴대폰은 더보기) › [↶ 고친 것 되돌리기] 에서 예전 것도 골라 되돌릴 수 있음
   · 전체를 되돌리는 게 아니라 그때 바뀐 칸만 원래 값으로 → 그 뒤에 고친 다른 칸은 그대로. 그 칸을 그 뒤에 또 고쳤으면 건드리지 않음
   · 동기화·백업 불러오기·자동 채움은 적지 않음 (그쪽은 🛟 안전 보관이 맡음). 한판정리처럼 아주 큰 변경도 안전 보관의 복구 지점을 씀
   · Store.set/remove 를 지켜보기만 하고 값은 바꾸지 않습니다. 이 파일이 없어도 다른 기능은 그대로 동작합니다.
   ───────────────────────────────────────────────────────── */
const Undo = (() => {
  const K = 'undo.v1', MAX = 30, BIG = 400000, GAP = 350;
  const NAMES = { 'apt.tracking.v1': '시세트래킹', 'apt.folders.v1': '트래킹 폴더', 'apt.survey.v1': '전수조사', 'apt.land.v1': '랜드마크', 'apt.yard.v1': '1등뽑기 단지', 'apt.yardSurveys.v1': '1등뽑기 조사', 'apt.yardPicks.v1': '1등뽑기 선택', 'apt.yardRank.v1': '1등뽑기 순위',
    'apt.smap.v1': '시세지도 호가', 'apt.yardmap.v1': '앞마당', 'apt.onepage.v1': '원페이지', 'apt.cmp2.v1': '비교표', 'apt.grouping.v1': '시세그룹핑', 'apt.hold.v1': '보유 단지 장부', 'apt.alias.v1': '별칭', 'apt.loc.v1': '입지 메모', 'apt.labelEdits.v1': '라벨 이름' };
  const FIELD = { s: '매매', r: '전세', sn: '매매 매물', rn: '전세 매물', n: '매물', memo: '메모', note: '메모', grade: '등급', folders: '폴더', folder: '폴더', households: '세대수', structure: '구조', rooms: '방', baths: '화장실', a: '별칭', name: '이름', buy: '매수가', dep: '전세금', end: '만기일', buyD: '매수일', loan: '대출', cost: '부대비용' };
  const AUX = new Set(['qt', 'qa', 'qn', 'qs', 't', 'at', 'seenSale', 'seenRent', 'lastSale', 'hhAuto', 'buildYear', 'nv', 'upd', 'updated', 'last']);      // 함께 따라 바뀌는 칸 (이것만 바뀌면 적지 않음)
  const AUTO = new Set(['households', 'structure', 'rooms', 'baths']);      // 비어 있을 때 자동으로 채워지는 칸
  let quietN = 0, lastAct = 0, cur = null, timer = null, list = null;
  const all = () => list || (list = Store.get(K, []) || []);
  const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x), idArr = (a) => Array.isArray(a) && a.length > 0 && a.every(x => isObj(x) && x.id != null);
  const js = (v) => (v === undefined ? undefined : JSON.stringify(v));
  /** 두 값의 다른 칸 → out 에 [길, 앞, 뒤] */
  /** 저장된 모양으로 같은지 — 글자로 만들지 않고 바로 견줌 (2026.12.25: 예전엔 칸 단계마다 전체를 글자로 만들어 견줘서, 큰 기록은 하나 고칠 때마다 멈칫했음) */
  function eq(a, b) {
    if (a === b) return true;
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return js(a) === js(b);
    const A = Array.isArray(a); if (A !== Array.isArray(b)) return false;
    if (A) { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (!eq(a[i] === undefined ? null : a[i], b[i] === undefined ? null : b[i])) return false; return true; }
    for (const k in a) if (a[k] !== undefined && (b[k] === undefined || !eq(a[k], b[k]))) return false;
    for (const k in b) if (b[k] !== undefined && a[k] === undefined) return false;
    return true;
  }
  const copy = (v) => (v && typeof v === 'object' ? JSON.parse(js(v)) : v);
  function diff(a, b, path, out, d) {
    if (eq(a, b)) return;
    if (d < 6 && isObj(a) && isObj(b)) { for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) diff(a[k], b[k], [...path, k], out, d + 1); return; }
    if (d < 6 && Array.isArray(a) && Array.isArray(b) && (idArr(a) || !a.length) && (idArr(b) || !b.length)) {
      const A = new Map(a.map(x => [x.id, x])), B = new Map(b.map(x => [x.id, x]));
      for (const id of new Set([...A.keys(), ...B.keys()])) diff(A.get(id), B.get(id), [...path, { id }], out, d + 1); return;
    }
    out.push([path, a, copy(b)]);                                 // b 는 화면이 쓰고 있는 값이라 복사해 둠
  }
  const at = (o, seg) => (o == null ? undefined : isObj(seg) ? (Array.isArray(o) ? o.find(x => x && x.id === seg.id) : undefined) : o[seg]);
  /** cur 안의 길에 앞 값을 다시 넣음. 그 칸이 뒤 값 그대로일 때만. → true 되돌림 */
  function put(root, path, prev, next) {
    let o = root; for (const seg of path.slice(0, -1)) { o = at(o, seg); if (o == null) return false; }
    const seg = path[path.length - 1];
    if (js(at(o, seg)) !== js(next)) return false;
    if (isObj(seg)) { const i = o.findIndex(x => x && x.id === seg.id); if (prev === undefined) { if (i >= 0) o.splice(i, 1); } else if (i >= 0) o[i] = prev; else o.push(prev); }
    else if (prev === undefined) delete o[seg]; else o[seg] = prev;
    return true;
  }
  const segText = (s) => (isObj(s) ? String(s.id) : String(s));
  const price = (v) => (typeof v === 'number' ? (v >= 1000 ? +(v / 10000).toFixed(3) + '억' : String(v)) : v == null || v === '' ? '빈칸' : typeof v === 'object' ? (Array.isArray(v) ? v.join(', ') : '…') : String(v).slice(0, 24));
  function nameOf(path, prev, next) {
    for (const s of path) { const t = segText(s); if (/^\d{5}\|/.test(t)) { try { const g = /#(\d+)$/.exec(t); return (typeof Nm !== 'undefined' ? Nm.text(t) : t.split('|').slice(3).join('|')) + (g ? ` ${g[1]}㎡` : ''); } catch (e) { return ''; } } }
    const v = next || prev; return isObj(v) && v.name ? String(v.name) : '';
  }
  const ymOf = (path) => { const y = path.map(segText).find(t => /^20\d{4}$/.test(t)); return y ? `${+y.slice(4)}월 ` : ''; };
  /** 한 번 고친 것을 한 줄로 */
  function say(ch) {
    const items = ch.flatMap(([k, d]) => d.map(x => [k, ...x])), main = items.filter(([, p]) => !AUX.has(segText(p[p.length - 1])) && !p.some(s => AUX.has(segText(s)))), use = main.length ? main : items;
    const [k, p, a, b] = use[0], leaf = segText(p[p.length - 1]), nm = nameOf(p, a, b), whole = isObj(a) || isObj(b) || (a === undefined && isObj(b));
    let t;
    if (a === undefined && isObj(b) && p.length === 1) t = `${nm || leaf} 추가`;
    else if (b === undefined && isObj(a) && p.length === 1) t = `${nm || leaf} 삭제`;
    else if (whole) { const f = isObj(b) ? b : a, q = ['s', 'r'].filter(x => f && f[x] != null).map(x => `${FIELD[x]} ${price(f[x])}`).join(' · '); t = `${nm ? nm + ' · ' : ''}${ymOf(p)}${q || '내용'}${a === undefined ? ' 적음' : b === undefined ? ' 지움' : ' 고침'}`; }
    else t = `${nm ? nm + ' · ' : ''}${ymOf(p)}${FIELD[leaf] || ''} ${price(a)} → ${price(b)}`;
    const ids = new Set(use.map(x => x[1].map(segText).find(s => /^\d{5}\|/.test(s)) || segText(x[1][0]))).size;
    return { k, t: t.replace(/\s+/g, ' ').trim(), more: ids > 1 ? ids - 1 : 0 };
  }
  /** a = 이전에 저장된 글자, pb = 새로 저장한 값 (지웠으면 undefined) */
  function note(key, a, pb) {
    if (quietN || (typeof Safety !== 'undefined' && Safety.quietNow && Safety.quietNow()) || Date.now() - lastAct > 2000) return;
    let pa; try { pa = a == null ? undefined : JSON.parse(a); } catch (e) { return; }
    const d = []; diff(pa === undefined ? (Array.isArray(pb) ? [] : {}) : pa, pb === undefined ? (Array.isArray(pa) ? [] : {}) : pb, [], d, 0); if (!d.length) return;
    const real = d.filter(([p, x]) => !p.some(s => AUX.has(segText(s))) && !(AUTO.has(segText(p[p.length - 1])) && (x == null || x === '')));
    if (!real.length) return;
    if (!cur) cur = { t: Date.now(), ch: new Map() };
    const o = cur.ch.get(key); if (o) d.forEach(x => { const s = js(x[0]), i = o.findIndex(y => js(y[0]) === s); if (i >= 0) o[i][2] = x[2]; else o.push(x); }); else cur.ch.set(key, d);
    clearTimeout(timer); timer = setTimeout(flush, GAP);
  }
  function flush() {
    const c = cur; cur = null; if (!c) return;
    const ch = [...c.ch].map(([k, d]) => [k, d.filter(x => js(x[1]) !== js(x[2]))]).filter(x => x[1].length); if (!ch.length) return;
    let s; try { s = JSON.stringify(ch); } catch (e) { return; }
    const w = say(ch), e = { id: c.t.toString(36) + Math.random().toString(36).slice(2, 5), t: c.t, k: w.k, w: w.t, more: w.more, n: ch.reduce((a, x) => a + x[1].length, 0) };
    if (s.length > BIG) e.big = 1; else e.ch = ch;
    list = [...all(), e].slice(-MAX); while (list.length > 1 && JSON.stringify(list).length > 1500000) list.shift();
    save(); if (!e.big) pill(e);
  }
  const save = () => { quietN++; try { Store.set(K, all()); } finally { quietN--; } badge(); };
  const quiet = (fn) => { quietN++; try { return fn(); } finally { quietN--; } };

  /** 되돌리기 → { ok: 되돌린 칸, skip: 그 뒤에 또 고쳐서 그대로 둔 칸 } */
  function undo(id) {
    const e = all().find(x => x.id === id); if (!e || !e.ch || e.done) return null;
    if (typeof Vault !== 'undefined' && Vault.isLocked && Vault.isLocked()) { U.toast('잠금 상태입니다. ⚙ 에서 잠금을 풀면 되돌릴 수 있습니다.'); return null; }
    let ok = 0, skip = 0; const vals = {};
    for (const [k, d] of e.ch) {
      const arr = d.some(x => isObj(x[0][0]));
      let v = Store.get(k, null); if (v == null) v = arr ? [] : {};
      for (const [p, a, b] of [...d].reverse()) { if (!p.length) { if (js(v) === js(b)) { v = a; ok++; } else skip++; } else if (put(v, p, a === null ? undefined : a, b === null ? undefined : b) || put(v, p, a, b)) ok++; else skip++; }
      vals[k] = v;
    }
    if (!ok) { U.toast('그 뒤에 같은 칸을 또 고쳐서 되돌리지 않았어요.'); return { ok, skip }; }
    e.done = 1; save(); hide();
    const msg = `↶ 되돌렸어요: ${e.w}${e.more ? ` 외 ${e.more}곳` : ''}${skip ? ` (그 뒤에 또 고친 ${skip}칸은 그대로)` : ''}`;
    quiet(() => {
      if (typeof AutoSync !== 'undefined' && AutoSync.applyVals && AutoSync.applyVals(vals, msg)) return;
      for (const k in vals) Store.set(k, vals[k]);
      U.toast(msg); setTimeout(() => location.reload(), 600);
    });
    return { ok, skip };
  }

  /* ── 화면 ── */
  let el = null, hideT = null, box = null;
  function css() {
    if (document.getElementById('udCss')) return; const c = document.createElement('style'); c.id = 'udCss';
    c.textContent = `#udPill{position:fixed;left:16px;bottom:18px;z-index:8600;display:flex;align-items:center;gap:8px;max-width:min(560px,calc(100vw - 32px));padding:7px 8px 7px 12px;border-radius:12px;background:var(--panel2,var(--btn,#1b222c));color:var(--text,#eee);border:1px solid var(--line,#333);box-shadow:0 8px 22px rgba(0,0,0,.35);font-size:12.5px;opacity:.97}
#udPill span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#udPill button{flex:none;font:inherit;font-weight:700;padding:5px 11px;border-radius:9px;border:1px solid var(--line,#333);background:var(--panel,var(--card,#111));color:inherit;cursor:pointer}#udPill .x{border:0;background:transparent;color:var(--sub,#999);padding:5px 6px;font-weight:400}
body>#mNav~#udPill{bottom:calc(var(--safe-b,0px) + 84px)}
#udBox{position:fixed;inset:0;z-index:9700;display:flex;align-items:center;justify-content:center;padding:14px;background:rgba(0,0,0,.55)}#udBox[hidden]{display:none}#udBox>div{width:min(640px,100%);max-height:86vh;overflow:auto;padding:16px;border-radius:14px;background:var(--panel,var(--card,#151b24));color:var(--text,#eee);border:1px solid var(--line,#333)}
#udBox .row{display:flex;align-items:center;gap:10px;padding:9px 0;border-top:1px solid var(--line,#333);font-size:13.5px}#udBox .row div{flex:1;min-width:0}#udBox .row small{display:block;color:var(--sub,#999);font-size:12px}#udBox .row button{flex:none;font:inherit;padding:6px 12px;border-radius:9px;border:1px solid var(--line,#333);background:transparent;color:inherit;cursor:pointer}#udBox .row.off{opacity:.5}`;
    document.head.appendChild(c);
  }
  const hide = () => { clearTimeout(hideT); if (el) { el.remove(); el = null; } };
  function pill(e) {
    css(); hide(); el = document.createElement('div'); el.id = 'udPill'; el.setAttribute('role', 'status');
    el.innerHTML = `<span title="${U.esc(e.w)}">${U.esc(e.w)}${e.more ? ` 외 ${e.more}곳` : ''}</span><button type="button" data-u>↶ 되돌리기</button><button type="button" class="x" data-x aria-label="닫기">✕</button>`;
    document.body.appendChild(el); el.onclick = (ev) => { if (ev.target.closest('[data-u]')) undo(e.id); else if (ev.target.closest('[data-x]')) hide(); };
    hideT = setTimeout(hide, 7000); el.onmouseenter = () => clearTimeout(hideT); el.onmouseleave = () => { hideT = setTimeout(hide, 2500); };
  }
  const when = (t) => { const d = new Date(t), n = new Date(), hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; return d.toDateString() === n.toDateString() ? `오늘 ${hm}` : `${d.getMonth() + 1}/${d.getDate()} ${hm}`; };
  function draw() {
    const L = [...all()].reverse();
    box.firstChild.innerHTML = `<div style="display:flex;align-items:center;gap:8px"><b style="flex:1;font-size:15px">↶ 고친 것 되돌리기</b><button type="button" data-x style="font:inherit;padding:6px 12px;border-radius:9px;border:1px solid var(--line,#333);background:transparent;color:inherit;cursor:pointer">닫기 ✕</button></div>
      <p style="margin:6px 0 10px;font-size:12.5px;line-height:1.6;color:var(--sub,#999)">이 기기에서 직접 고친 최근 ${MAX}번이에요. 누르면 그때 바뀐 칸만 원래 값으로 돌아가고, 그 뒤에 고친 다른 칸은 그대로예요. 더 오래된 것이나 통째로 되돌리려면 <b>🛟 안전 보관</b>을 쓰세요.</p>` +
      (L.length ? L.map(e => `<div class="row${e.done || e.big ? ' off' : ''}"><div>${U.esc(e.w)}${e.more ? ` <small style="display:inline">외 ${e.more}곳</small>` : ''}<small>${when(e.t)} · ${U.esc(NAMES[e.k] || '')}${e.n > 1 ? ` · ${e.n}칸` : ''}</small></div>${e.done ? '<small>되돌림</small>' : e.big ? '<small>큰 변경 → 안전 보관</small>' : `<button type="button" data-u="${e.id}">되돌리기</button>`}</div>`).join('') : '<p style="padding:14px 0;color:var(--sub,#999)">아직 고친 기록이 없어요.</p>');
  }
  function open() {
    css(); if (!box) { box = document.createElement('div'); box.id = 'udBox'; box.setAttribute('role', 'dialog'); box.innerHTML = '<div></div>'; document.body.appendChild(box);
      box.onclick = (e) => { if (e.target === box || e.target.closest('[data-x]')) { box.hidden = true; return; } const b = e.target.closest('[data-u]'); if (b) { undo(b.dataset.u); draw(); } };
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && box) box.hidden = true; }); }
    draw(); box.hidden = false;
  }
  function badge() { const n = all().filter(e => !e.done && !e.big).length; document.querySelectorAll('[data-undon]').forEach(x => { x.textContent = n ? ` (${n})` : ''; }); }

  /* ── 지켜보기 ── */
  const oSet = Store.set, oRem = Store.remove;
  Store.set = function (key, value) { const w = NAMES[key] && !quietN, a = w ? Store.raw(key) : null, r = oSet.apply(Store, arguments); if (w) { const b = Store.raw(key); if (a !== b) try { note(key, a, value); } catch (e) { console.warn('[undo]', e); } } return r; };
  Store.remove = function (key) { const w = NAMES[key] && !quietN, a = w ? Store.raw(key) : null, r = oRem.apply(Store, arguments); if (w && a != null) try { note(key, a, undefined); } catch (e) { console.warn('[undo]', e); } return r; };
  ['change', 'click', 'keydown', 'paste', 'drop', 'pointerup'].forEach(t => document.addEventListener(t, () => { lastAct = Date.now(); }, true));
  document.addEventListener('keydown', (e) => {                       // Ctrl+Z (입력 칸 밖에서) = 마지막으로 고친 것 되돌리기
    if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.key.toLowerCase() !== 'z') return; const a = document.activeElement; if (a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable)) return;
    const l = [...all()].reverse().find(x => !x.done && !x.big); if (l && Date.now() - l.t < 30 * 60000) { e.preventDefault(); undo(l.id); }
  });
  document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('[data-undo]')) { e.preventDefault(); open(); } });
  setTimeout(badge, 2500);
  return { open, undo, quiet, list: all, _diff: diff, _flush: flush };
})();
