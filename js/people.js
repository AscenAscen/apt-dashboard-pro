/* ─────────────────────────────────────────────────────────
   people.js — [가이드·설정] 👥 다른 사용자 · 권한  (주인만 보임, 2026.12)
   ① 주인 정하기   : 내 Google 계정 번호 → js/owner.js 만들기 · Firebase 보안 규칙 문장 · apt-data Secrets OWNER_UID
   ② 수집 버튼 사용자: Gmail 을 넣으면 그 사람에게만 🧲 아틀라스 수집 버튼과 수집용 엑셀·결과 올리기가 보임
                      (명단은 Firestore access/{이메일} — 공개 사이트·GitHub 에는 올라가지 않음)
   ③ 수집 버튼 파일 : 공개 사이트의 js/collector.js 대신 Firestore shared/collector 에 보관 (명단에 있는 사람만 받음)
   ───────────────────────────────────────────────────────── */
const People = (() => {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => U.esc(s == null ? '' : String(s));
  let sec = null, list = [], col = null, msg = '';

  function rules(uid) {
    return `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function signedIn() { return request.auth != null; }
    function isOwner() { return signedIn() && request.auth.uid == '${uid}'; }
    function hasEmail() { return signedIn() && request.auth.token.email is string; }

    // ① 각자 자기 기록 (기기 동기화 · 알림 설정 · Google 보관) — 본인만 읽고 씀
    match /users/{uid}/{document=**} {
      allow read, write: if signedIn() && request.auth.uid == uid;
    }

    // ② 수집 버튼 사용자 명단 — 주인만 고치고, 각자 자기 것만 확인
    match /access/{email} {
      allow read: if isOwner() || (hasEmail() && request.auth.token.email.lower() == email);
      allow write: if isOwner();
    }

    // ③ 수집 버튼 파일 — 명단에 있는 사람과 주인만 받고, 주인만 올림
    match /shared/collector {
      allow read: if isOwner() || (hasEmail() && exists(/databases/$(database)/documents/access/$(request.auth.token.email.lower())));
      allow write: if isOwner();
    }
  }
}`;
  }
  const db = () => firebase.firestore();
  async function copy(text, okMsg) {
    try { await navigator.clipboard.writeText(text); U.toast(okMsg || '복사했어요.'); }
    catch (e) { prompt('Ctrl+C 로 복사하세요', text); }
  }
  function download(name, text) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/javascript;charset=utf-8' }));
    a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  /** collector.js 글자 → { ver, date, notes, src } */
  function parseCollector(text) {
    const i = text.indexOf('{'), j = text.lastIndexOf('}');
    if (i < 0 || j < i) throw new Error('collector.js 형식이 아니에요.');
    const c = JSON.parse(text.slice(i, j + 1));
    if (!c || !c.src || !c.ver) throw new Error('수집 버튼 내용(src·ver)이 없어요.');
    return c;
  }

  async function load() {
    list = []; col = null;
    if (!Access.isOwner() || Access.unset()) return;
    try { const q = await db().collection('access').get(); list = q.docs.map(d => Object.assign({ id: d.id }, d.data())).sort((a, b) => a.id.localeCompare(b.id)); }
    catch (e) { msg = e && e.code === 'permission-denied' ? '!명단을 읽지 못했어요 — 아래 ② Firebase 보안 규칙을 아직 안 바꿨다면 먼저 바꿔 주세요.' : '!명단을 읽지 못했어요: ' + (e.message || e); }
    try { const d = await db().collection('shared').doc('collector').get(); col = d.exists ? d.data() : false; } catch (e) { col = null; }
  }

  function step(n, title, body, done) {
    return `<div class="pp-step${done ? ' done' : ''}"><div class="pp-n">${done ? '✓' : n}</div><div class="pp-b"><b>${title}</b>${body}</div></div>`;
  }
  function view(u) {
    const owner = Access.ownerUid(), me = u ? u.uid : '', isMe = owner && me === owner;
    const css = `<style>
#ppSec .pp-step{display:flex;gap:10px;margin:10px 0;align-items:flex-start}
#ppSec .pp-n{flex:0 0 26px;height:26px;border-radius:50%;background:var(--accent);color:var(--on-accent,#fff);display:flex;align-items:center;justify-content:center;font-weight:800;font-size:13px}
#ppSec .pp-step.done .pp-n{background:#30a46c}
#ppSec .pp-b{flex:1;line-height:1.7;font-size:13.5px}
#ppSec .pp-b p{margin:2px 0}
#ppSec code{background:var(--hover,#222);padding:1px 6px;border-radius:5px}
#ppSec .pp-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:6px 0}
#ppSec table{border-collapse:collapse;font-size:13px;margin:6px 0}#ppSec td,#ppSec th{padding:5px 10px;border-bottom:1px solid var(--line);text-align:left}
#ppSec .pp-err{color:var(--danger)}#ppSec .pp-ok{color:#30a46c}
</style>`;
    const who = `<div class="pp-row"><span class="hint" style="margin:0">일반 사용자 = 앞마당·시세트래킹·1등뽑기 등을 <b>각자 자기 기록</b>으로 써요 (서로 안 보임) · 🔔 알림·관리 기능은 <b>주인만</b> · 🧲 수집 버튼은 <b>주인 + 아래 명단</b>만</span></div>`;
    if (!u) {
      return css + `<div class="bar"><strong>👥 다른 사용자 · 권한</strong></div>${who}
        <p class="hint">주인 정하기와 사용자 관리는 Google 로그인한 상태에서 해요.</p><button class="primary" id="ppLogin">Google 로그인</button>
        <div class="${msg.startsWith('!') ? 'pp-err' : 'pp-ok'}">${esc(msg.replace(/^!/, ''))}</div>`;
    }
    const setup = `
      ${step(1, '주인 파일 올리기 (js/owner.js)', `<p>아래 단추로 <code>owner.js</code> 를 받아 GitHub <b>apt-dashboard-pro</b> 저장소의 <b>js 폴더</b>에 올려요. 내 계정 번호가 들어 있어요 (비밀번호가 아니라 공개돼도 괜찮아요).</p>
        <div class="pp-row"><button id="ppOwnerJs" class="primary">⬇ owner.js 받기</button><span class="hint" style="margin:0">내 계정: <b>${esc(u.email || '')}</b> · 번호 <code>${esc(me)}</code></span><button id="ppUid" class="mini">번호 복사</button></div>`, !!owner && isMe)}
      ${step(2, 'Firebase 보안 규칙 바꾸기', `<p>Firebase 콘솔 → <b>Firestore Database</b> → <b>규칙</b> 탭에서 내용을 모두 지우고, 아래 단추로 복사한 규칙을 붙여 넣은 뒤 <b>게시</b>를 눌러요.<br>
        각자 자기 기록만 읽고 쓰게 하고, 수집 버튼 명단·파일을 지켜 줘요.</p>
        <div class="pp-row"><button id="ppRules">📋 보안 규칙 복사</button><a class="btn" href="https://console.firebase.google.com/" target="_blank" rel="noopener">Firebase 콘솔 열기</a></div>`)}
      ${step(3, '알림 서버에 주인 알려 주기', `<p>GitHub <b>apt-data</b> 저장소 → Settings → Secrets and variables → Actions → <b>New repository secret</b><br>
        Name <code>OWNER_UID</code> · Secret 칸에 위 <b>계정 번호</b>를 붙여 넣어요. 그러면 알림은 주인 설정만 보내요.</p>
        <div class="pp-row"><button id="ppUid2" class="mini">계정 번호 복사</button></div>`)}`;
    if (!owner) {
      return css + `<div class="bar"><strong>👥 다른 사용자 · 권한</strong><span class="hint" style="margin-left:8px">아직 주인을 정하지 않았어요 — 지금은 모두에게 모든 기능이 보여요</span></div>${who}${setup}
        <p class="hint">1번을 올리고 사이트를 새로고침(Ctrl+Shift+R)하면 주인이 정해지고, 아래에 수집 버튼 사용자·파일 관리가 나타나요.</p>`;
    }
    if (!isMe) return css + `<div class="bar"><strong>👥 다른 사용자 · 권한</strong></div><p class="hint">주인 계정으로 로그인했을 때만 관리할 수 있어요.</p>`;
    const rows = list.map(x => `<tr><td>${esc(x.id)}</td><td class="hint" style="margin:0">${esc(String(x.at || '').slice(0, 10))}</td><td><button class="mini" data-del="${esc(x.id)}">빼기</button></td></tr>`).join('');
    const colTxt = col === null ? '<span class="hint" style="margin:0">확인 못 함</span>' : col ? `<span class="pp-ok">✅ v${esc(col.ver)} · ${esc(col.date || '')} 보관 중 (올린 때 ${esc(String(col.at || '').slice(0, 16))})</span>` : '<span class="pp-err">아직 안 올렸어요</span>';
    return css + `<div class="bar"><strong>👥 다른 사용자 · 권한</strong><span class="hint" style="margin-left:8px">주인: ${esc(u.email || '')}</span></div>${who}
      <div class="${msg.startsWith('!') ? 'pp-err' : 'pp-ok'}" style="margin:4px 0">${esc(msg.replace(/^!/, ''))}</div>
      <h4 style="margin:12px 0 4px">🧲 수집 버튼 사용자 <span class="hint" style="margin:0">(${list.length}명)</span></h4>
      <p class="hint" style="margin:0">넣은 Gmail 로 Google 로그인한 사람에게만 수집 버튼과 수집용 엑셀·결과 올리기가 보여요. 명단은 Firebase 에만 저장돼요 (공개 안 됨).</p>
      ${list.length ? `<table><tr><th>Gmail</th><th>넣은 날</th><th></th></tr>${rows}</table>` : '<p class="hint">아직 아무도 없어요.</p>'}
      <div class="pp-row"><input id="ppEmail" type="email" placeholder="예: friend@gmail.com" style="min-width:240px"><button id="ppAdd" class="primary">추가</button></div>
      <p class="hint" style="margin:0">⚠️ 빼더라도 그 사람이 이미 즐겨찾기에 저장한 수집 버튼은 계속 작동해요. 믿을 수 있는 분만 넣으세요.</p>
      <h4 style="margin:16px 0 4px">📦 수집 버튼 파일 (Firebase 보관)</h4>
      <div class="pp-row">${colTxt}</div>
      <div class="pp-row"><button id="ppColSite">사이트의 js/collector.js 를 Firebase 로 옮기기</button><button id="ppColPick">collector.js 파일 골라 올리기 (새 버전)</button><input type="file" id="ppColFile" accept=".js,text/javascript" hidden></div>
      <p class="hint" style="margin:0">옮긴 뒤에는 GitHub <b>apt-dashboard-pro</b> 의 <code>js/collector.js</code> 를 지워 주세요 (공개 사이트에서 아무나 받을 수 없게). 새 버전은 "파일 골라 올리기"로 올리면 명단의 사람들에게 자동으로 가요.</p>
      <details style="margin-top:12px"><summary class="hint" style="display:inline">처음 설정 다시 보기 (주인 파일 · 보안 규칙 · OWNER_UID)</summary>${setup}</details>`;
  }

  async function render() {
    if (!sec) return;
    if (typeof FbSync === 'undefined' || !FbSync.configured()) { sec.innerHTML = '<div class="bar"><strong>👥 다른 사용자 · 권한</strong></div><p class="hint">Google 로그인(Firebase) 설정이 없어요. js/fbconfig.js 를 먼저 채워 주세요.</p>'; return; }
    sec.innerHTML = '<div class="bar"><strong>👥 다른 사용자 · 권한</strong></div><p class="hint">불러오는 중…</p>';
    let u = null;
    try { u = await FbSync.user(); } catch (e) { u = null; }
    if (u) await load();
    sec.innerHTML = view(u);
    wire(u);
  }
  function wire(u) {
    const on = (id, fn) => { const el = $(id); if (el) el.onclick = fn; };
    on('ppLogin', async () => { try { await FbSync.signIn(); await Access.check(true); render(); } catch (e) { msg = '!' + (e.message || e); render(); } });
    if (!u) return;
    on('ppUid', () => copy(u.uid, '계정 번호를 복사했어요.'));
    on('ppUid2', () => copy(u.uid, '계정 번호를 복사했어요. apt-data Secrets 의 OWNER_UID 에 붙여 넣으세요.'));
    on('ppOwnerJs', () => { download('owner.js', `/* owner.js — 단지 아틀라스 주인 Google 계정 번호 (${new Date().toISOString().slice(0, 10)} ${u.email || ''})\n   이 파일이 js 폴더에 있으면 이 계정만 주인 기능(알림·관리·사용자 관리)을 봐요. 지우면 다시 모두에게 보여요. */\nwindow.ATLAS_OWNER = '${u.uid}';\n`); U.toast('owner.js 를 받았어요. apt-dashboard-pro 저장소의 js 폴더에 올려 주세요.'); });
    on('ppRules', () => copy(rules(u.uid), '보안 규칙을 복사했어요. Firebase 콘솔 → Firestore → 규칙에 붙여 넣고 게시하세요.'));
    on('ppAdd', async () => {
      const e = String($('ppEmail').value || '').trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return U.toast('Gmail 주소를 확인해 주세요.');
      try { await db().collection('access').doc(e).set({ email: e, at: new Date().toISOString(), by: u.email || '' }); msg = `${e} 을(를) 넣었어요. 그분이 이 Gmail 로 Google 로그인하면 수집 버튼이 보여요.`; }
      catch (er) { msg = '!넣지 못했어요: ' + (er.code === 'permission-denied' ? '보안 규칙(2번)을 먼저 바꿔 주세요.' : (er.message || er)); }
      render();
    });
    sec.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
      const e = b.dataset.del;
      if (!confirm(`${e} 을(를) 수집 버튼 사용자에서 뺄까요?\n(그분 화면에서 수집 기능이 다음 확인 때 사라져요)`)) return;
      try { await db().collection('access').doc(e).delete(); msg = `${e} 을(를) 뺐어요.`; } catch (er) { msg = '!빼지 못했어요: ' + (er.message || er); }
      render();
    });
    const putCol = async (text, from) => {
      try {
        const c = parseCollector(text);
        await db().collection('shared').doc('collector').set({ json: JSON.stringify(c), ver: String(c.ver), date: String(c.date || ''), at: new Date().toISOString().replace('T', ' ').slice(0, 16) });
        window.ATLAS_COLLECTOR = c;
        msg = `수집 버튼 v${c.ver} 을(를) Firebase 에 올렸어요 (${from}). ${from === '사이트 파일' ? '이제 GitHub 의 js/collector.js 를 지워 주세요.' : ''}`;
      } catch (er) { msg = '!올리지 못했어요: ' + (er.code === 'permission-denied' ? '보안 규칙(2번)을 먼저 바꿔 주세요.' : (er.message || er)); }
      render();
    };
    on('ppColSite', async () => {
      try { const r = await fetch('js/collector.js?t=' + Date.now(), { cache: 'no-store' }); if (!r.ok) throw new Error('사이트에 js/collector.js 가 없어요 (이미 지웠다면 "파일 골라 올리기"를 쓰세요).'); putCol(await r.text(), '사이트 파일'); }
      catch (er) { msg = '!' + (er.message || er); render(); }
    });
    on('ppColPick', () => $('ppColFile').click());
    const f = $('ppColFile'); if (f) f.onchange = async (ev) => { const file = ev.target.files[0]; ev.target.value = ''; if (file) putCol(await file.text(), file.name); };
  }

  function mount() {
    const tab = $('tab-guide'); if (!tab || $('ppSec')) return;
    sec = document.createElement('section'); sec.className = 'panel own-only'; sec.id = 'ppSec';
    const after = $('maint-panel');
    if (after && after.nextSibling) tab.insertBefore(sec, after.nextSibling); else tab.prepend(sec);
    new MutationObserver(() => { if (!tab.hidden && Access.isOwner()) render(); }).observe(tab, { attributes: true, attributeFilter: ['hidden'] });
    if (!tab.hidden && Access.isOwner()) render();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else setTimeout(mount, 0);
  return { render, rules, parseCollector };
})();
