/* ─────────────────────────────────────────────────────────
   welcome.js — 처음 온 사람 안내 (2026.12.24, PC·휴대폰 공용)
   · 적어 둔 기록이 하나도 없고 로그인도 안 한 사람에게만, 처음 한 번 작은 창으로 "첫 세 단계"를 보여 줌
   · [예시 단지로 둘러보기] : 시세트래킹에 '예시' 폴더를 만들어 단지 4곳을 담음 → 다 보면 [예시 지우기] 한 번으로 정리
   · 주인·로그인한 사람·기록이 있는 사람에게는 나오지 않음 (가이드 탭 맨 아래 [처음 안내 다시 보기]로 다시 볼 수 있음)
   ───────────────────────────────────────────────────────── */
const Welcome = (() => {
  const K = 'atlas.welcome.v1', EX = '예시', MB = !!window.MBUILD;
  const SAMPLE = [
    { code: '11710', key: '가락동|913|헬리오시티', g: 84, sido: '서울특별시', sgg: '송파구', buildYear: 2018 },
    { code: '11710', key: '신천동|17|파크리오', g: 84, sido: '서울특별시', sgg: '송파구', buildYear: 2008 },
    { code: '41173', key: '호계동|1287|평촌더샵아이파크', g: 84, sido: '경기도', sgg: '안양시 동안구', buildYear: 2019 },
    { code: '41173', key: '평촌동|899|향촌롯데', g: 84, sido: '경기도', sgg: '안양시 동안구', buildYear: 1993 }];
  const seen = () => { try { return localStorage.getItem(K) === '1'; } catch (e) { return true; } }, done = () => { try { localStorage.setItem(K, '1'); } catch (e) { /* 무시 */ } };
  const isEx = (x) => (x.folders || [x.folder]).filter(Boolean).every(f => f === EX);
  /** 직접 적은 기록이 하나도 없는지 (저절로 들어가는 기본 랜드마크는 빼고) */
  const empty = () => { const n = (k) => Object.keys(Store.get(k, null) || {}).length; return !Tracking.all().length && !n('apt.yard.v1') && !n('apt.hold.v1') && !n('apt.yardmap.v1') && !n('apt.smap.v1'); };
  let box = null;
  function css() {
    if (document.getElementById('wcCss')) return; const e = document.createElement('style'); e.id = 'wcCss';
    e.textContent = `#wcBox{position:fixed;left:50%;bottom:${MB ? 'calc(96px + env(safe-area-inset-bottom))' : '26px'};transform:translateX(-50%);z-index:8800;width:min(560px,calc(100vw - 24px));padding:16px 18px;border-radius:16px;background:var(--panel,var(--card,#151b24));color:var(--text,#eee);border:1px solid var(--accent,var(--acc,#4f9cff));box-shadow:0 14px 40px rgba(0,0,0,.5);font-size:14px;line-height:1.55}
#wcBox h3{margin:0 0 8px;font-size:16px;display:flex;align-items:center;gap:8px}#wcBox h3 button{margin-left:auto}#wcBox ol{margin:0 0 12px;padding:0;list-style:none;display:grid;gap:8px}#wcBox li{display:grid;grid-template-columns:24px 1fr auto;gap:8px;align-items:center}#wcBox li i{font-style:normal;width:22px;height:22px;border-radius:50%;display:grid;place-items:center;background:var(--accent,var(--acc,#4f9cff));color:var(--on-accent,var(--acc-ink,#fff));font-size:12px;font-weight:700}#wcBox li small{display:block;color:var(--sub,#9aa6b4);font-size:12.5px}
#wcBox button,#wcBar button{font:inherit;font-size:13px;padding:7px 12px;border-radius:10px;border:1px solid var(--line,#333);background:transparent;color:inherit;cursor:pointer;white-space:nowrap}#wcBox .go{background:var(--accent,var(--acc,#4f9cff));color:var(--on-accent,var(--acc-ink,#fff));border-color:transparent;font-weight:700;width:100%;padding:10px}#wcBox p{margin:8px 0 0;font-size:12px;color:var(--sub,#9aa6b4)}
#wcBar{position:fixed;left:50%;bottom:${MB ? 'calc(92px + env(safe-area-inset-bottom))' : '20px'};transform:translateX(-50%);z-index:8700;display:flex;gap:10px;align-items:center;padding:8px 14px;border-radius:999px;background:var(--panel,var(--card,#151b24));color:var(--text,#eee);border:1px solid var(--line,#333);box-shadow:0 8px 24px rgba(0,0,0,.4);font-size:13px;white-space:nowrap}`;
    document.head.appendChild(e);
  }
  const act = {
    find: () => { if (MB) M.openSearch(); else { App.showTab('start'); setTimeout(() => { const i = document.getElementById('stQ'); if (i) i.focus(); }, 300); } },
    cond: () => { if (MB) M.runAct('find'); else App.showTab('find', { exact: true }); },
    trk: () => { if (MB) { Store.set('apt.m.rec', Object.assign({}, Store.get('apt.m.rec', null) || {}, { tab: 'trk' })); M.go('record'); } else App.showTab('tracking'); },
  };
  function close() { if (box) box.remove(); box = null; done(); }
  function show() {
    css(); if (box) return; box = document.createElement('div'); box.id = 'wcBox'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', '처음 안내');
    box.innerHTML = `<h3>처음 오셨네요 👋 이렇게 시작해 보세요<button type="button" data-w="x" aria-label="닫기">닫기</button></h3><ol>
      <li><i>1</i><span>단지 찾기<small>이름으로 찾아 실거래·전고점·전세가율을 봐요</small></span><button type="button" data-w="find">열기</button></li>
      <li><i>2</i><span>조건으로 찾기<small>투자금·전세가율·세대수로 전국 단지를 걸러요</small></span><button type="button" data-w="cond">열기</button></li>
      <li><i>3</i><span>시세트래킹에 담기<small>관심 단지를 담아 두면 달마다 시세를 한 표에 모아 볼 수 있어요</small></span><button type="button" data-w="trk">열기</button></li></ol>
      <button type="button" class="go" data-w="ex">예시 단지로 둘러보기</button><p>예시 4곳을 '예시' 폴더에 담아 보여 드려요. 언제든 한 번에 지울 수 있어요. 적은 기록은 이 브라우저에만 저장돼요.</p>`;
    box.onclick = (e) => { const b = e.target.closest('[data-w]'); if (!b) return; const w = b.dataset.w; close(); if (w === 'ex') return example(); if (act[w]) act[w](); };
    document.body.appendChild(box);
  }
  function example() {
    Tracking.add(SAMPLE.map(s => ({ ...s, id: `${s.code}|${s.key}#${s.g}`, ...Data.parseKey(s.key) })), EX, true); act.trk(); setTimeout(bar, 400);
    U.toast('예시 단지 4곳을 담았어요. 이름을 누르면 단지 한 장 요약이 열려요.');
  }
  /** 예시를 보는 동안 아래에 [예시 지우기] */
  function bar() {
    css(); const ex = Tracking.all().filter(isEx); let b = document.getElementById('wcBar'); if (!ex.length) { if (b) b.remove(); return; } if (b) return;
    b = document.createElement('div'); b.id = 'wcBar'; b.innerHTML = '<span>예시 단지를 보고 있어요</span><button type="button">예시 지우기</button>'; document.body.appendChild(b);
    b.querySelector('button').onclick = () => { Tracking.all().filter(isEx).map(x => x.id).forEach(id => Tracking.removeFrom(id, EX)); if (Tracking.dropFolder) Tracking.dropFolder(EX); b.remove(); U.toast('예시 단지를 지웠어요.'); if (MB) { if (M.cur() === 'record') M.show('record', true); } else if (Tracking.open) Tracking.open(); };
  }
  function init() { try { if (Tracking.all().some(isEx)) return bar(); if (seen() || !empty()) return; const on = typeof AutoSync !== 'undefined' && AutoSync.state && AutoSync.state().on; if (on || document.documentElement.classList.contains('is-owner')) return; show(); } catch (e) { console.warn(e); } }
  setTimeout(init, 3500);
  document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('[data-welcome]')) show(); });
  return { show, example, isEx, EX };
})();
