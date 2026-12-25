/* ─────────────────────────────────────────────────────────
   alerts3.js — [알림] 탭 안 [🎯 목표가·주간 요약] 화면 (2026.12.24)
   네 가지를 따로 켜고 끔 (처음엔 모두 꺼짐). 보내는 쪽은 자료 저장소 scripts/alerts3.py (alerts.yml 세 번째 단계)
     🗓 주간 요약 — 정한 요일 아침에 내 단지 새 거래 · 관심 지역 흐름 · 금리 · 다가오는 만기
     🎯 목표가   — 정한 값 이하(이상)로 새 실거래가 신고되면 바로
     🏡 전세 만기 — 보유 단지 장부(js/hold.js)의 만기 6개월 · 두 달 반 · 한 달 전
     🔑 인증키   — 적어 둔 만료일 30일 · 7일 · 1일 전
   저장: Firestore users/{내 계정}/autosync/alerts3 (단지 이름·만기일·목표가·폴더 이름만. 산 가격·보증금은 담지 않음), 결과는 alert3state.pub
   시세트래킹 폴더·장부가 바뀌면 앱을 켤 때 조용히 다시 저장함 (이 기기에서 한 번이라도 저장했을 때만)
   ───────────────────────────────────────────────────────── */
const Alerts3 = (() => {
  const root = document.getElementById('tab-alerts3'); if (!root) return {};
  const $ = (id) => document.getElementById(id), esc = (s) => U.esc(s), HKEY = 'apt.alerts3.hash', MAXW = 200, MAXR = 12;
  const ACT = `https://github.com/${CONFIG.DATA_REPO || 'AscenAscen/apt-data'}/actions/workflows/alerts.yml`, WD = ['월', '화', '수', '목', '금', '토', '일'];
  let doc = null, d = null, pub = null, regs = null, inited = false, busy = false, msg = '', dirty = false;
  const BASE = () => ({ v: 1, weekly: { on: 0, dow: 1, hour: 8 }, target: { on: 0, items: [] }, hold: { on: 0, items: [] }, keys: { on: 0, items: [{ n: '공공데이터포털 활용신청', d: '' }, { n: 'KOSIS 통계', d: '' }] }, watch: [], regs: [], folders: null });
  const parse = (t) => { try { return JSON.parse(t); } catch (e) { return null; } }, copy = (o) => JSON.parse(JSON.stringify(o));
  const why = (e) => ((e && e.code) === 'permission-denied' ? 'Firestore 보안 규칙이 막고 있어요. (users/내 계정/ 아래 문서를 읽고 쓸 수 있게 규칙을 확인하세요.)' : (e && e.code) === 'unavailable' ? '인터넷 연결이 불안정해요. 잠시 뒤 다시 해 주세요.' : (e && e.message) || String(e));
  const hash = (s) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return String(h); };
  async function ref(name) { await FbSync.load(); const u = await FbSync.user(); return u ? firebase.firestore().collection('users').doc(u.uid).collection('autosync').doc(name) : null; }
  async function readAll() { const a = await ref('alerts3'); if (!a) return null; const [x, y] = await Promise.all([a.get(), ref('alert3state').then(r => r.get())]); return { a: x.exists ? parse(x.data().json) : null, p: y.exists ? parse(y.data().pub) : null }; }
  async function write(o) { const a = await ref('alerts3'); if (!a) throw new Error('Google 로그인이 필요해요.'); await a.set({ json: JSON.stringify(o), updatedAt: new Date().toISOString() }); doc = copy(o); Store.set('apt.alerts3.on', 1); Store.set(HKEY, hash(JSON.stringify(o))); }

  const folders = () => (typeof Tracking !== 'undefined' && Tracking.folderList ? Tracking.folderList() : []);
  /** 시세트래킹 폴더 · 보유 장부에서 지금 목록을 다시 만듦 */
  function fresh(o) {
    const n = copy(o), pick = n.folders ? new Set(n.folders) : null, seen = new Set(); n.watch = [];
    for (const it of Tracking.all()) {
      if (!it.code || !it.key || (pick && !(it.folders || [it.folder]).some(f => pick.has(f)))) continue;
      const g = Math.floor(+it.g), id = `${it.code}|${it.key}#${g}`; if (seen.has(id) || n.watch.length >= MAXW) continue; seen.add(id);
      n.watch.push({ id, code: it.code, key: it.key, g, name: Nm.text(id, it.name), sgg: it.sgg || '', dong: it.dong || '' });
    }
    n.hold.items = Hold.list().filter(x => x.end).map(x => ({ id: x.hid, name: Nm.text(x.id, x.name), g: x.g, end: x.end }));
    n.keys.items = (n.keys.items || []).filter(k => k.n || k.d); return n;
  }

  /* ── 화면 ── */
  const sw = (k, on, t) => `<label class="a3sw"><input type="checkbox" data-a3on="${k}" ${on ? 'checked' : ''}> ${t}</label>`;
  function login(text, btn) { root.querySelector('#a3Body').innerHTML = `<section class="panel"><h3>🎯 목표가·주간 요약</h3><p class="hint">${text}</p>${btn ? '<button class="primary" id="a3Login">Google 로그인</button>' : ''}</section>`; const b = $('a3Login'); if (b) b.onclick = async () => { b.disabled = true; try { await FbSync.signIn(); await refresh(); } catch (e) { b.disabled = false; U.toast(why(e)); } }; }
  function view() {
    const fl = folders(), f = fresh(d), rn = (c) => { const r = regs.get(c) || []; return `${(r[1] || '').slice(0, 2)} ${r[2] || c}`; }, log = ((pub && pub.log) || []).slice().reverse().slice(0, 20);
    const onN = ['weekly', 'target', 'hold', 'keys'].filter(k => doc && doc[k] && doc[k].on).length, sd = [...new Set([...regs.values()].map(r => r[1]))], left = (x) => { const n = Hold.days(x); return n == null ? '' : n < 0 ? `<b style="color:var(--danger)">${-n}일 지남</b>` : n <= 30 ? `<b style="color:var(--danger)">${n}일 남음</b>` : `${n}일 남음`; };
    root.querySelector('#a3Body').innerHTML = `
<section class="panel"><h3>🎯 목표가·주간 요약 <span class="a3pill">텔레그램</span></h3>
  <p class="hint">필요한 것만 켜고 맨 아래 [저장]을 누르세요. 새 실거래 알림(보유 단지·트래킹 단지)과 같은 봇으로 와요.</p>
  <div class="a3st"><span class="a3pill ${pub && pub.lastRun ? 'ok' : 'wait'}">${pub && pub.lastRun ? `서버 마지막 확인 ${esc(pub.lastRun)}` : '서버가 아직 확인하지 않았어요'}</span><span class="a3pill">${onN ? `켜진 알림 ${onN}가지` : '켜진 알림 없음'}</span>${pub && pub.wkAt ? `<span class="a3pill">마지막 주간 요약 ${esc(pub.wkAt)}</span>` : ''}${pub && pub.tg === 'fail' ? '<span class="a3pill bad">텔레그램 보내기 실패 — GitHub Actions 기록을 확인하세요</span>' : ''}</div></section>
<section class="panel">${sw('weekly', d.weekly.on, '<b>🗓 주간 요약</b> 받기')}
  <p class="hint">한 주 동안 내 단지에 새로 신고된 거래, 관심 지역 흐름, 금리, 다가오는 전세 만기를 한 번에 모아 보내요.</p>
  <div class="filters"><label>요일 <select data-a3="dow">${WD.map((t, i) => `<option value="${i + 1}" ${+d.weekly.dow === i + 1 ? 'selected' : ''}>${t}요일</option>`).join('')}</select></label><label>시각 <select data-a3="hour">${[7, 8, 9, 12, 18, 20].map(h => `<option value="${h}" ${+d.weekly.hour === h ? 'selected' : ''}>${h < 12 ? '오전' : '오후'} ${h > 12 ? h - 12 : h}시 뒤</option>`).join('')}</select></label></div>
  <div class="a3row"><b>내 단지</b> ${fl.length ? `<label><input type="checkbox" data-a3f="" ${d.folders ? '' : 'checked'}> 모든 폴더</label>${fl.map(x => `<label><input type="checkbox" data-a3f="${esc(x)}" ${d.folders && d.folders.includes(x) ? 'checked' : ''}> ${esc(x)}</label>`).join('')}` : '<span class="hint" style="margin:0">시세트래킹에 담은 단지가 없어요.</span>'} <span class="hint" style="margin:0">${f.watch.length}곳${f.watch.length >= MAXW ? ` (${MAXW}곳까지)` : ''}</span></div>
  <div class="a3row"><b>관심 지역</b> ${d.regs.map(c => `<button type="button" class="mini" data-a3rx="${c}" title="누르면 빠져요">${esc(rn(c))} ✕</button>`).join('') || '<span class="hint" style="margin:0">없음</span>'} <select id="a3Sd">${sd.map(s => `<option>${esc(s)}</option>`).join('')}</select><select id="a3Sg"></select><button type="button" class="mini" data-a3="radd">지역 넣기</button></div></section>
<section class="panel">${sw('target', d.target.on, '<b>🎯 목표가</b> 알림 받기')}
  <p class="hint">정한 값에 닿는 <b>새 실거래</b>가 신고되면 바로 알려 드려요. 호가가 아니라 신고된 거래 기준이에요.</p>
  ${d.target.items.length ? `<div class="tablewrap"><table><thead><tr><th class="l">단지</th><th>전용</th><th>종류</th><th>목표</th><th></th></tr></thead><tbody>${d.target.items.map((x, i) => `<tr><td class="l"><b>${esc(x.name)}</b> <small>${esc(x.sgg)} ${esc(x.dong)}</small></td><td>${x.g}㎡</td><td>${x.k === 'rent' ? '전세' : '매매'}</td><td>${U.price(x.p)} ${x.op === 'ge' ? '이상' : '이하'}</td><td><button type="button" class="mini" data-a3tx="${i}">빼기</button></td></tr>`).join('')}</tbody></table></div>` : ''}
  <div class="filters a3add"><label>단지 <span class="a3find"><input type="search" id="a3Find" placeholder="단지 이름 두 글자 이상"></span></label><label>평형 <select id="a3G" disabled><option>단지 먼저</option></select></label><label>종류 <select id="a3K"><option value="sale">매매</option><option value="rent">전세</option></select></label><label>목표 (억) <input type="text" inputmode="decimal" id="a3P" placeholder="예: 7.5" style="width:90px"></label><label>기준 <select id="a3Op"><option value="le">이하</option><option value="ge">이상</option></select></label><button type="button" data-a3="tadd">목표 넣기</button></div><p class="hint" id="a3Now"></p></section>
<section class="panel">${sw('hold', d.hold.on, '<b>🏡 전세 만기</b> 알림 받기')}
  <p class="hint">만기 6개월 · 두 달 반 · 한 달 전에 한 번씩 보내요. 단지 이름과 만기일만 저장하고 금액은 보내지 않아요.</p>
  <div class="a3row">${f.hold.items.length ? f.hold.items.map(x => `<span class="a3pill">${esc(x.name)} ${x.g}㎡ · ${esc(x.end)} · ${left(x.end)}</span>`).join('') : '<span class="hint" style="margin:0">보유 단지 장부에 만기일이 없어요.</span>'} <button type="button" class="mini" data-a3="hold">보유 장부 열기</button></div></section>
<section class="panel">${sw('keys', d.keys.on, '<b>🔑 인증키 만료</b> 알림 받기')}
  <p class="hint">키가 만료되면 그 자료의 수집이 조용히 멈춰요. 각 사이트에서 만료일을 확인해 적어 두면 30일 · 7일 · 하루 전에 알려 드려요. 공공데이터포털은 <a href="https://www.data.go.kr/iim/api/selectAcountList.do" target="_blank" rel="noopener">마이페이지 › 활용신청 현황</a>에서 볼 수 있어요. (브이월드 키는 이미 따로 알려 드리고 있어요)</p>
  ${d.keys.items.map((x, i) => `<div class="a3row"><input type="text" data-a3k="${i}" data-f="n" value="${esc(x.n)}" placeholder="이름" style="width:210px"><input type="date" data-a3k="${i}" data-f="d" value="${esc(x.d)}"><span class="hint" style="margin:0">${left(x.d)}</span><button type="button" class="mini" data-a3kx="${i}">빼기</button></div>`).join('')}<button type="button" class="mini" data-a3="kadd">＋ 한 줄 더</button></section>
<section class="panel a3save${dirty ? ' st' : ''}"><button type="button" class="primary" data-a3="save">💾 저장</button><span class="${msg.startsWith('!') ? 'a3err' : 'hint'}" style="margin:0">${esc((msg || (dirty ? '고친 내용이 있어요. 저장을 눌러야 적용돼요.' : '')).replace(/^!/, ''))}</span><span class="grow"></span><a class="btn" href="${ACT}" target="_blank" rel="noopener" title="Run workflow 에서 '주간 요약 지금 보내 보기'를 체크하고 실행">주간 요약 지금 보내 보기 (GitHub)</a></section>
<section class="panel"><h3>최근 보낸 알림</h3>${log.length ? `<div class="tablewrap short"><table><thead><tr><th class="l">시각</th><th class="l">내용</th></tr></thead><tbody>${log.map(l => `<tr><td class="l">${esc(l.at)}</td><td class="l">${esc(l.text)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="hint">아직 보낸 알림이 없어요.</p>'}</section>`;
    const l = Store.get('apt.lastRegion', null); if (l && sd.includes(l.sido)) $('a3Sd').value = l.sido; sgg(l && l.code);
    Finder.attach($('a3Find'), pick);
  }
  const sgg = (code) => { $('a3Sg').innerHTML = [...regs.values()].filter(r => r[1] === $('a3Sd').value).map(r => `<option value="${r[0]}">${esc(r[2])}</option>`).join(''); if (code && [...$('a3Sg').options].some(o => o.value === code)) $('a3Sg').value = code; };
  let cx = null, ar = null;
  async function pick(x) { cx = x; ar = null; const g = $('a3G'); g.disabled = true; g.innerHTML = '<option>읽는 중…</option>'; const a = await Finder.areas(x.code, x.key).catch(() => null); if (cx !== x || !$('a3G')) return; ar = a; g.innerHTML = (a && a.html) || '<option value="">평형 없음</option>'; if (a && a.best) g.value = a.best; g.disabled = false; nowText(); }
  function nowText() { const e = $('a3Now'); if (!e || !cx || !ar) return; const t = ar.lastSale(+$('a3G').value); e.textContent = t ? `이 평형의 최근 매매는 ${U.price(t.price)} (${U.date(t.d)} · ${t.floor}층)이에요.` : '이 평형은 최근 매매 거래가 없어요.'; }
  const touch = () => { dirty = true; msg = ''; const y = scrollY; view(); scrollTo(0, y); };
  async function save() {
    if (busy) return; busy = true; msg = '';
    try { d = fresh(d); await write(d); dirty = false; const on = ['weekly', 'target', 'hold', 'keys'].filter(k => d[k].on); msg = on.length ? `저장했어요. ${on.length}가지 알림이 켜져 있어요. 다음 자동 확인(약 2시간마다) 때부터 적용돼요.` : '저장했어요. 켜진 알림이 없어서 아무것도 보내지 않아요.'; } catch (e) { msg = '!' + why(e); }
    busy = false; const y = scrollY; view(); scrollTo(0, y); U.toast(msg.replace(/^!/, ''));
  }
  function wire() {
    root.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return; const a = b.dataset.a3;
      if (a === 'save') return save(); if (a === 'hold') return App.showTab('hold', { exact: true });
      if (a === 'radd') { const c = $('a3Sg').value; if (d.regs.includes(c)) return U.toast('이미 있어요.'); if (d.regs.length >= MAXR) return U.toast(`관심 지역은 ${MAXR}곳까지예요.`); d.regs.push(c); return touch(); }
      if (b.dataset.a3rx) { d.regs = d.regs.filter(c => c !== b.dataset.a3rx); return touch(); } if (b.dataset.a3tx) { d.target.items.splice(+b.dataset.a3tx, 1); return touch(); }
      if (a === 'kadd') { d.keys.items.push({ n: '', d: '' }); return touch(); } if (b.dataset.a3kx) { d.keys.items.splice(+b.dataset.a3kx, 1); return touch(); }
      if (a === 'tadd') {
        const g = +($('a3G').value || 0), p = parseFloat(String($('a3P').value).replace(/[,억\s]/g, '')); if (!cx || !g) return U.toast('단지와 평형을 먼저 골라 주세요.'); if (!(p > 0)) return U.toast('목표 금액을 억 단위 숫자로 적어 주세요. (예: 7.5)');
        const k = $('a3K').value, op = $('a3Op').value, man = Math.round(p * 10000), t = ar && ar.lastSale(g), id = `${cx.code}|${cx.key}#${g}`;
        if (k === 'sale' && t && !Ask.ok(man, { id, f: 's', name: cx.nvName || cx.name, real: t.price })) return;
        d.target.items = d.target.items.filter(x => !(x.id === id && x.k === k && x.op === op)); d.target.items.push({ id, code: cx.code, key: cx.key, g, name: cx.nvName || cx.name, sgg: cx.sgg, dong: cx.dong, k, op, p: man }); d.target.on = 1; cx = ar = null; return touch();
      }
    });
    root.addEventListener('change', (e) => {
      const t = e.target; if (t.id === 'a3Sd') return sgg(); if (t.id === 'a3G') return nowText();
      if (t.dataset.a3on) { d[t.dataset.a3on].on = t.checked ? 1 : 0; return touch(); }
      if (t.dataset.a3 === 'dow' || t.dataset.a3 === 'hour') { d.weekly[t.dataset.a3] = +t.value; return touch(); }
      if (t.dataset.a3f != null) { const f = t.dataset.a3f; if (!f) d.folders = t.checked ? null : folders().slice(0, 1); else { const s = new Set(d.folders || []); t.checked ? s.add(f) : s.delete(f); d.folders = s.size ? [...s] : null; } return touch(); }
      if (t.dataset.a3k != null) { d.keys.items[+t.dataset.a3k][t.dataset.f] = t.value.trim(); if (t.dataset.f === 'd') return touch(); dirty = true; }
    });
  }
  async function refresh() {
    if (typeof FbSync === 'undefined' || !FbSync.configured()) return login('Google 로그인(Firebase) 설정이 아직 없어요. js/fbconfig.js 를 확인하세요.', false);
    root.querySelector('#a3Body').innerHTML = '<p class="hint" style="padding:14px">불러오는 중…</p>'; regs = await Kit.regions(); let r;
    try { r = await readAll(); } catch (e) { return login(esc(why(e)), false); }
    if (!r) return login('알림 설정은 내 Google 계정에 저장돼요. [🏠 보유 단지] 알림과 같은 계정으로 로그인하세요.', true);
    doc = r.a; pub = r.p; const b = BASE(); d = doc ? { ...b, ...copy(doc) } : b; ['weekly', 'target', 'hold', 'keys'].forEach(k => { d[k] = { ...b[k], ...(d[k] || {}) }; }); if (!doc) { const l = Store.get('apt.lastRegion', null); if (l && l.code) d.regs = [l.code]; }
    dirty = false; msg = ''; view();
  }
  /** 이 기기에서 저장한 적이 있으면: 시세트래킹·장부가 바뀐 것을 조용히 반영 */
  async function background() {
    try { if (!Store.get('apt.alerts3.on', 0) || dirty || !FbSync.configured()) return; const r = await readAll(); if (!r || !r.a) return; const o = fresh({ ...BASE(), ...r.a }), h = hash(JSON.stringify(o)); if (h !== hash(JSON.stringify(r.a))) await write(o); } catch (e) { /* 조용히 넘어감 */ }
  }
  function init() { if (inited) return refresh(); inited = true; root.innerHTML = `<style>#tab-alerts3 h3{margin:0 0 8px;font-size:15px}.a3pill{display:inline-block;font-size:12px;padding:2px 9px;border-radius:9px;border:1px solid var(--line);color:var(--sub)}.a3pill.ok{color:#30a46c;border-color:#30a46c}.a3pill.wait{color:#d48806;border-color:#d48806}.a3pill.bad{color:var(--danger);border-color:var(--danger)}.a3st,.a3row{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;margin:8px 0}.a3row label{white-space:nowrap}.a3sw{display:inline-flex;gap:8px;align-items:center;font-size:14.5px;cursor:pointer}.a3find{position:relative;display:inline-block}.a3add{margin-top:10px}.a3save{display:flex;flex-wrap:wrap;gap:12px;align-items:center}.a3save.st{position:sticky;bottom:0;z-index:5;border-color:var(--accent)}.a3err{color:var(--danger)}</style><div id="a3Body"></div>`; wire(); refresh(); }
  new MutationObserver(() => { if (!root.hidden) init(); }).observe(root, { attributes: true, attributeFilter: ['hidden'] }); if (!root.hidden) init();
  setTimeout(background, 16000); let bt = 0; document.addEventListener('atlas:hold', () => { clearTimeout(bt); bt = setTimeout(background, 4000); });
  return { init, refresh, _fresh: fresh, _base: BASE };
})();
