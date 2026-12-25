/* ─────────────────────────────────────────────────────────
   alerts2.js — [알림] 탭 안 [📈 트래킹 단지] 화면 (메뉴 개편 4단계, 2026.12)
   · 시세트래킹에 담은 단지(고른 폴더만)에 새 실거래가 신고되면 텔레그램으로 알려 줍니다.
   · 정한 방식 (4단계 검토 때 추천안):
       ① 평형: 트래킹에 담은 평형의 거래만     ② 메시지: 한 번에 묶어서 (폴더별로 나눠 보여 줌)
       ③ [🏠 보유 단지] 알림에 이미 있는 단지는 빼기 (같은 거래를 두 번 받지 않게)
       ④ 매매 · 전세 둘 다 (끌 수 있음)          ⑤ 같이 보여 줌: 내가 적은 호가와 비교 + 신고가 표시
       ⑥ 폴더를 골라서 감시                      ⑦ 이 화면은 알림 탭 안 · 텔레그램 봇은 따로(TELEGRAM_BOT_TOKEN2) 둘 수 있고 없으면 기존 봇
   · 저장: Google 로그인 계정의 Firestore  users/{내 계정}/autosync/alerts2  (단지·평형·폴더·최근 호가)
           서버 결과는 users/{내 계정}/autosync/alert2state 의 pub (이 화면이 읽어서 보여 줌)
     호가는 내 계정 문서와 내 텔레그램으로만 갑니다 (외부 공개 없음).
   · 시세트래킹이 바뀌면: 이 화면을 열 때 · 앱을 켜고 조금 뒤에 저절로 목록을 맞춥니다 (바뀐 게 있을 때만 저장).
   · 보내는 쪽: 자료 저장소(apt-data)의 scripts/alerts2.py (alerts.yml 안 두 번째 단계)
   ───────────────────────────────────────────────────────── */
const Alerts2 = (() => {
  const root = document.getElementById('tab-alerts2');
  if (!root) return {};
  const $ = (id) => document.getElementById(id);
  const esc = (s) => U.esc(s);
  const ACTIONS_URL = `https://github.com/${CONFIG.DATA_REPO || 'AscenAscen/apt-data'}/actions/workflows/alerts.yml`;
  const MAX_ITEMS = 500;
  const HKEY = 'apt.alerts2.hash';                 // 마지막으로 저장한 목록 모양 (이 기기) — 바뀐 게 없으면 다시 저장하지 않음

  let doc = null, pub = null, held = new Set(), inited = false, busy = false, msg = '', hasDoc = false;

  const parse = (t) => { try { return JSON.parse(t); } catch (e) { return null; } };
  const why = (e) => {
    const c = e && e.code;
    if (c === 'permission-denied') return 'Firestore 보안 규칙이 막고 있습니다. (users/내 계정/ 아래 문서를 읽고 쓸 수 있게 규칙을 확인하세요.)';
    if (c === 'unavailable') return '인터넷 연결이 불안정합니다. 잠시 뒤 다시 시도하세요.';
    return (e && e.message) || String(e);
  };
  const hash = (s) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return String(h); };
  const eok = (m) => (m == null ? '-' : U.price(m));

  /* ── Firestore ── */
  async function dref(name) {
    await FbSync.load();
    const u = await FbSync.user();
    if (!u) return null;
    return firebase.firestore().collection('users').doc(u.uid).collection('autosync').doc(name);
  }
  async function readAll() {
    const a = await dref('alerts2'); if (!a) return null;
    const [da, ds, dh] = await Promise.all([a.get(), dref('alert2state').then(r => r.get()), dref('alerts').then(r => r.get())]);
    const h = dh.exists ? parse(dh.data().json) : null;
    return { a: da.exists ? parse(da.data().json) : null, p: ds.exists ? parse(ds.data().pub) : null, held: new Set(((h && h.items) || []).filter(i => i.code && i.key).map(i => `${i.code}|${i.key}`)) };
  }
  async function write(d) {
    const a = await dref('alerts2'); if (!a) throw new Error('Google 로그인이 필요합니다.');
    await a.set({ json: JSON.stringify(d), updatedAt: new Date().toISOString() });
    doc = d; hasDoc = true;
  }

  /* ── 시세트래킹 → 보낼 목록 ── */
  const trk = () => (typeof Tracking !== 'undefined' && Tracking.all ? Tracking.all() : []);
  const folderList = () => (typeof Tracking !== 'undefined' && Tracking.folderList ? Tracking.folderList() : []);
  /** 가장 최근에 적은 매매·전세 호가 (만원) + 그 달 */
  function lastAsk(it) {
    const ms = Object.keys(it.quotes || {}).map(Number).sort((a, b) => b - a), out = {};
    for (const m of ms) {
      const q = it.quotes[m] || {};
      if (out.s == null && q.s != null && q.s !== '') { out.s = +q.s; out.sm = m; }
      if (out.r == null && q.r != null && q.r !== '') { out.r = +q.r; out.rm = m; }
      if (out.s != null && out.r != null) break;
    }
    return out;
  }
  /** 고른 폴더의 단지 → [{id, code, key, g, name, sgg, dong, f(폴더), ask}] · 보유 단지와 겹치는 것은 따로 셈 */
  function build(d) {
    const pick = new Set(d.folders || []), seen = new Set(), items = [];
    let overlap = 0;
    for (const it of trk()) {
      if (!it.code || !it.key) continue;
      const f = (it.folders || [it.folder]).find(x => pick.has(x)); if (!f) continue;
      const g = it.g == null || it.g === '' ? null : Math.floor(+it.g);
      const id = `${it.code}|${it.key}#${g == null ? '' : g}`;
      if (seen.has(id)) continue; seen.add(id);
      if (held.has(`${it.code}|${it.key}`)) { overlap++; continue; }
      if (items.length >= MAX_ITEMS) break;
      items.push({ id, code: it.code, key: it.key, g, name: Nm.text(id, it.name) || '', sgg: it.sgg || '', dong: it.dong || '', f, ask: lastAsk(it) });
    }
    return { items, overlap };
  }
  const fresh = (d) => { const b = build(d); return { v: 1, on: d.on ? 1 : 0, kinds: { sale: d.kinds?.sale ? 1 : 0, rent: d.kinds?.rent ? 1 : 0 }, folders: d.folders || [], items: b.items, overlap: b.overlap }; };
  const shape = (d) => hash(JSON.stringify([d.on, d.kinds, d.folders, d.items]));

  /** 시세트래킹이 바뀌었으면 목록을 다시 저장 (조용히). 반환: 저장했으면 true */
  async function syncIfChanged(quiet) {
    if (!doc) return false;
    const nd = fresh(doc), h = shape(nd);
    if (h === shape(doc) && Store.get(HKEY, '') === h) return false;
    await write(nd); Store.set(HKEY, h);
    if (!quiet) msg = '시세트래킹 변경을 알림 목록에 반영했어요.';
    return true;
  }

  /* ── 화면 ── */
  function frame() {
    root.innerHTML = `
<style>
  #tab-alerts2 h3 { margin: 0 0 8px; font-size: 15px; }
  #tab-alerts2 .a2-st { display: flex; flex-wrap: wrap; gap: 6px 14px; align-items: center; margin: 6px 0 2px; }
  #tab-alerts2 .a2-pill { display: inline-block; font-size: 12px; padding: 1px 8px; border-radius: 9px; border: 1px solid var(--line); color: var(--sub); }
  #tab-alerts2 .a2-pill.ok { color: #30a46c; border-color: #30a46c; }
  #tab-alerts2 .a2-pill.wait { color: #f2c94c; border-color: #f2c94c; }
  #tab-alerts2 .a2-pill.bad { color: var(--danger); border-color: var(--danger); }
  #tab-alerts2 .a2-folders { display: flex; flex-wrap: wrap; gap: 6px 14px; margin: 6px 0; }
  #tab-alerts2 .a2-folders label { white-space: nowrap; }
  #tab-alerts2 .a2-err { color: var(--danger); margin: 6px 0; }
  #tab-alerts2 .a2-ok { color: #30a46c; margin: 6px 0; }
  #tab-alerts2 .a2-rules { margin: 6px 0 0; padding-left: 18px; color: var(--sub); font-size: 12.5px; line-height: 1.8; }
  #tab-alerts2 td.l, #tab-alerts2 th.l { text-align: left; }
</style>
<div id="a2Body"></div>`;
    root.onclick = onClick;
    root.onchange = onChange;
  }
  function loginView(text, btn) {
    $('a2Body').innerHTML = `<section class="panel"><h3>📈 트래킹 단지 알림</h3><p class="hint">${text}</p>${btn ? '<button class="primary" id="a2Login">Google 로그인</button>' : ''}<div id="a2Msg" class="a2-err"></div></section>`;
    const b = $('a2Login');
    if (b) b.onclick = async () => { b.disabled = true; try { await FbSync.signIn(); await refresh(); } catch (e) { b.disabled = false; $('a2Msg').textContent = why(e); } };
  }

  function view() {
    const d = doc || { on: 0, kinds: { sale: 1, rent: 1 }, folders: [], items: [] };
    const fl = folderList(), cnt = (f) => trk().filter(it => (it.folders || [it.folder]).includes(f)).length;
    const preview = fresh({ ...d, folders: d.folders });
    const byF = new Map(); preview.items.forEach(it => { if (!byF.has(it.f)) byF.set(it.f, []); byF.get(it.f).push(it); });
    const info = !pub || !pub.lastRun ? { cls: 'wait', text: '서버가 아직 한 번도 확인하지 않았어요' } : { cls: 'ok', text: `서버 마지막 확인 ${pub.lastRun}` };
    const bot = pub && pub.bot ? (pub.bot === '2' ? '별도 봇(TOKEN2)으로 보내는 중' : '기존 봇으로 보내는 중') : '';
    const log = ((pub && pub.log) || []).slice().reverse().slice(0, 30);
    const saved = hasDoc;
    $('a2Body').innerHTML = `
<section class="panel">
  <h3>📈 트래킹 단지 알림 <span class="a2-pill">텔레그램</span></h3>
  <p class="hint">시세트래킹에 담은 단지에 <b>새 실거래가 신고되면</b> 한 번에 묶어서 텔레그램으로 알려 줘요. 자동 수집이 끝날 때마다(약 2시간) 확인해요.</p>
  <ul class="a2-rules">
    <li>트래킹에 담은 <b>평형의 거래만</b> 알려 줘요.</li>
    <li>거래마다 <b>내가 적은 최근 호가와 비교</b>하고, 그 평형의 이전 최고가보다 비싸면 <b>🔴 신고가</b>로 표시해요.</li>
    <li>[🏠 보유 단지] 알림에 이미 등록한 단지는 같은 거래를 두 번 받지 않게 <b>빼요</b>.</li>
    <li>텔레그램 봇: GitHub Secrets 에 <code>TELEGRAM_BOT_TOKEN2</code> 가 있으면 그 봇으로, 없으면 기존 봇으로 보내요.</li>
  </ul>
  <div class="a2-st">
    <span class="a2-pill ${info.cls}">${esc(info.text)}</span>
    ${bot ? `<span class="a2-pill">${esc(bot)}</span>` : ''}
    ${pub && pub.tg && pub.tg !== 'ok' ? '<span class="a2-pill bad">텔레그램 보내기 실패 — Actions 로그 확인</span>' : ''}
    <label><input type="checkbox" id="a2On" ${d.on ? 'checked' : ''}> 알림 켜기</label>
    <a class="btn" href="${ACTIONS_URL}" target="_blank" rel="noopener">▶ 지금 바로 확인 (GitHub Actions 열기)</a>
  </div>
  <div id="a2Msg" class="${msg.startsWith('!') ? 'a2-err' : 'a2-ok'}">${esc(msg.replace(/^!/, ''))}</div>
</section>
<section class="panel">
  <h3>감시할 폴더</h3>
  ${fl.length ? `<div class="a2-folders">${fl.map(f => `<label><input type="checkbox" data-f="${esc(f)}" ${(d.folders || []).includes(f) ? 'checked' : ''}> ${esc(f)} <small class="hint">${cnt(f)}</small></label>`).join('')}</div>` : '<p class="empty">시세트래킹에 폴더가 없어요.</p>'}
  <div class="a2-folders"><b>거래 종류</b>
    <label><input type="checkbox" id="a2Sale" ${d.kinds?.sale ? 'checked' : ''}> 매매</label>
    <label><input type="checkbox" id="a2Rent" ${d.kinds?.rent ? 'checked' : ''}> 전세</label></div>
  <p class="hint">고른 폴더의 단지 <b>${preview.items.length}곳</b>을 감시해요${preview.overlap ? ` (보유 단지 알림과 겹치는 ${preview.overlap}곳은 뺐어요)` : ''}. 시세트래킹에 단지를 담거나 호가를 고치면 이 화면을 열 때·앱을 켤 때 저절로 반영돼요.</p>
  <button class="primary" id="a2Save">${saved ? '💾 설정 저장' : '💾 이 설정으로 알림 시작'}</button>
</section>
<section class="panel">
  <details><summary><b>감시 중인 단지 보기</b> <span class="hint" style="margin:0">(${preview.items.length}곳 · 펼치기)</span></summary>
  ${preview.items.length ? `<div class="tablewrap short"><table><thead><tr><th class="l">폴더</th><th class="l">단지</th><th>평형</th><th>최근 매매 호가</th><th>최근 전세 호가</th></tr></thead><tbody>${
    [...byF.entries()].map(([f, list]) => list.map(it => `<tr><td class="l">${esc(f)}</td><td class="l">${esc(it.name)} <small class="hint">${esc(it.sgg)} ${esc(it.dong)}</small></td><td>${it.g == null ? '전체' : it.g + '㎡'}</td><td>${eok(it.ask.s)}</td><td>${eok(it.ask.r)}</td></tr>`).join('')).join('')}</tbody></table></div>` : '<p class="hint">고른 폴더에 단지가 없어요.</p>'}
  </details>
</section>
<section class="panel">
  <h3>최근 보낸 알림</h3>
  ${log.length ? `<div class="tablewrap short"><table><thead><tr><th class="l">시각</th><th class="l">내용</th></tr></thead><tbody>${log.map(l => `<tr><td class="l">${esc(l.at)}</td><td class="l">${esc(l.text)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="hint">아직 보낸 알림이 없어요.</p>'}
</section>`;
  }

  /* ── 동작 ── */
  let draft = null;                                     // 저장 전 고친 설정 (폴더·종류·켜기)
  const cur = () => (draft || (draft = JSON.parse(JSON.stringify(doc || { v: 1, on: 1, kinds: { sale: 1, rent: 1 }, folders: folderList().slice(), items: [] }))));
  async function save() {
    if (busy) return; busy = true;
    const d = cur();
    if (!d.kinds.sale && !d.kinds.rent) { msg = '!매매·전세 중 하나는 켜 두세요.'; busy = false; return show(); }
    if (!d.folders.length) { msg = '!감시할 폴더를 하나 이상 고르세요.'; busy = false; return show(); }
    try { const nd = fresh(d); await write(nd); Store.set(HKEY, shape(nd)); draft = null; msg = `저장했어요. 단지 ${nd.items.length}곳 — 다음 확인 때 "등록 확인" 메시지가 오고, 그다음 새 거래부터 알려 줘요.`; }
    catch (e) { msg = '!' + why(e); }
    busy = false; show();
  }
  function show() { const keep = doc; doc = draft || doc; view(); doc = keep; }
  function onClick(e) { if (e.target.closest('#a2Save')) save(); }
  function onChange(e) {
    const t = e.target, d = cur();
    if (t.dataset.f != null) { const f = t.dataset.f; d.folders = t.checked ? [...new Set([...d.folders, f])] : d.folders.filter(x => x !== f); msg = '저장을 눌러야 적용돼요.'; return show(); }
    if (t.id === 'a2Sale') { d.kinds.sale = t.checked ? 1 : 0; msg = '저장을 눌러야 적용돼요.'; return show(); }
    if (t.id === 'a2Rent') { d.kinds.rent = t.checked ? 1 : 0; msg = '저장을 눌러야 적용돼요.'; return show(); }
    if (t.id === 'a2On') { d.on = t.checked ? 1 : 0; if (doc) return save(); msg = '저장을 눌러야 적용돼요.'; return show(); }
  }

  async function refresh() {
    if (typeof FbSync === 'undefined' || !FbSync.configured()) return loginView('Google 로그인(Firebase) 설정이 아직 없어요. js/fbconfig.js 를 확인하세요.', false);
    $('a2Body').innerHTML = '<p class="hint" style="padding:14px">불러오는 중…</p>';
    let r;
    try { r = await readAll(); } catch (e) { return loginView(`<span class="a2-err">${esc(why(e))}</span>`, false); }
    if (!r) return loginView('알림 설정은 내 Google 계정에 저장돼요. [🏠 보유 단지] 알림과 같은 계정으로 로그인하세요.', true);
    doc = r.a; pub = r.p; held = r.held; draft = null; msg = ''; hasDoc = !!doc;
    if (doc) { Store.set('apt.alerts2.on', 1); try { await syncIfChanged(false); } catch (e) { msg = '!' + why(e); } }
    else { cur(); msg = '아직 시작하지 않았어요. 감시할 폴더를 고르고(처음엔 모두 골라 둠) [이 설정으로 알림 시작]을 누르세요.'; }
    show();
  }

  /** 앱을 켜고 조금 뒤: 이 기기에서 알림2 를 쓴 적이 있고 로그인돼 있으면 시세트래킹 변경을 조용히 반영 */
  async function background() {
    try {
      if (!Store.get('apt.alerts2.on', 0) || typeof FbSync === 'undefined' || !FbSync.configured()) return;
      const r = await readAll(); if (!r || !r.a) return;
      doc = r.a; pub = r.p; held = r.held;
      await syncIfChanged(true);
    } catch (e) { /* 조용히 넘어감 */ }
  }

  function init() { if (inited) { refresh(); return; } inited = true; frame(); refresh(); }
  new MutationObserver(() => { if (!root.hidden) init(); }).observe(root, { attributes: true, attributeFilter: ['hidden'] });
  if (!root.hidden) init();
  setTimeout(background, 12000);
  return { init, refresh, _build: build, _fresh: fresh, _lastAsk: lastAsk };
})();
