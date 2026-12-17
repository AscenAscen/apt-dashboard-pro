/* ─────────────────────────────────────────────────────────
   extlink.js — 🔌 수집 도우미(크롬 확장 '아틀라스 수집 도우미' v1.1+) 연결 (2026.12 E3) · PC 화면만
   · 이 크롬에 도우미가 깔려 있으면 <html data-atlas-helper="버전"> 이 붙고, window.postMessage 로 주고받아요 (확장 쪽은 atlas.js)
   · 아틀라스를 열면 (수집 버튼 권한이 있는 사람만):
       ① 도우미가 모아 둔 결과 → 첫 동기화를 기다린 뒤 한판정리에 확인 창 없이 넣기 (js/onepan.js extApply · 복구 지점 · 🔄 최근 변동)
       ② 한판정리 수집용 목록 → 도우미에 보내기 (예약 수집이 이 목록으로 돎 · 도우미에서 직접 고른 파일은 덮어쓰지 않음)
       ③ 최신 수집 버튼(Firebase) → 도우미에 보내기 (다음 수집부터 그걸로 열어요)
     아틀라스가 열려 있는 동안 수집이 끝나면 도우미가 알려 줘서 바로 ① 을 해요.
   · 설정(이 기기에만): apt.extlink.v1 = { auto, list, col, last:{ at, text } }
   ───────────────────────────────────────────────────────── */
const ExtLink = (() => {
  const KEY = 'apt.extlink.v1', DEF = { auto: true, list: true, col: true, last: null };
  const pend = new Map();
  let seq = 0, inf = null, booted = false, pulling = null, again = false, t0 = Date.now();
  const on = () => !!document.documentElement.getAttribute('data-atlas-helper');
  const opts = () => Object.assign({}, DEF, Store.get(KEY, {}) || {});
  const setOpts = (o) => Store.set(KEY, Object.assign(opts(), o));
  const allowed = () => typeof Access === 'undefined' || Access.canCollect();
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const badge = () => { try { if (typeof OnePan !== 'undefined' && OnePan.extBadge) OnePan.extBadge(); } catch (e) { /* 무시 */ } };

  /** 도우미에 요청 → 답 (없으면 null) */
  function call(type, data, ms) {
    if (!on()) return Promise.resolve(null);
    const id = 'x' + (++seq) + '_' + Date.now();
    return new Promise((res) => {
      const t = setTimeout(() => { pend.delete(id); res(null); }, ms || 20000);
      pend.set(id, (r) => { clearTimeout(t); res(r); });
      window.postMessage({ __atlasPage: Object.assign({}, data || {}, { id, type }) }, location.origin);
    });
  }
  window.addEventListener('message', (e) => {
    if (e.source !== window || e.origin !== location.origin || !e.data || !e.data.__atlasHelper) return;
    const m = e.data.__atlasHelper;
    if (m.id && pend.has(m.id)) { const f = pend.get(m.id); pend.delete(m.id); f(m.r); return; }
    if (m.push === 'newResults') { if (booted) pull(false); else boot(); }
    else if (m.push === 'hello' && !booted) boot();
  });

  async function hello() { inf = await call('hello'); badge(); return inf; }

  /** 첫 자동 동기화가 끝날 때까지 (연결 안 했으면 바로) — 다른 기기 값과 섞이기 전에 넣지 않게 · 최대 40초 */
  async function synced() {
    const end = Date.now() + 40000;
    while (Date.now() < end) {
      const s = typeof AutoSync !== 'undefined' && AutoSync.state ? AutoSync.state() : null;
      if (!s || !s.on) return;
      if (s.last >= t0 && !s.busy) return;
      if (s.err && !s.busy && Date.now() - t0 > 15000) return;        // 동기화가 안 되면 기다리지 않고 넣음 (나중에 동기화가 합쳐 줌)
      await sleep(700);
    }
  }
  /** 한판정리 계산 코드 받기 (탭을 처음 열 때 받는 파일) */
  async function needOnePan() {
    if (typeof OnePan !== 'undefined' && OnePan.extApply) return true;
    try { const w = typeof App !== 'undefined' && App.lazyJs ? App.lazyJs('onepan') : null; if (w) await w; } catch (e) { console.warn('[extlink] 한판정리 파일', e); }
    for (let i = 0; i < 50 && !(typeof OnePan !== 'undefined' && OnePan.extApply); i++) await sleep(100);
    return typeof OnePan !== 'undefined' && !!OnePan.extApply;
  }
  const toFile = (x) => {
    const bin = atob(x.b64), u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return new File([u], x.name, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', lastModified: x.at || Date.now() });
  };
  const stamp = () => { const d = new Date(), p = (n) => String(n).padStart(2, '0'); return `${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`; };

  /** ① 도우미가 모은 결과 → 한판정리에 넣기. force = 자동 넣기를 꺼 뒀어도 (🔌 창의 버튼) */
  function pull(force) {
    if (pulling) { again = true; return pulling; }
    pulling = (async () => {
      if (!on() || !allowed() || (!force && !opts().auto)) return;
      await synced();
      const r = await call('results', null, 60000);
      const files = (r && r.files) || [];
      if (!files.length) return;
      const names = files.map(f => f.name);
      try {
        if (!(await needOnePan())) throw new Error('한판정리 파일을 받지 못했어요');
        const res = await OnePan.extApply(files.map(toFile));
        await call('ack', { names, sum: res.text, note: document.visibilityState !== 'visible' });
        setOpts({ last: { at: stamp(), text: res.text } });
        U.toast(`🔌 수집 도우미 결과를 한판정리에 넣었어요: ${res.text}${res.applied ? ' — 🔄 최근 변동에서 볼 수 있어요' : ''}`);
      } catch (e) {
        console.error('[extlink] 자동 반영', e);
        await call('release', { names });
        U.toast('🔌 수집 결과를 넣지 못했어요: ' + (e.message || e) + ' (다음에 열 때 다시 해요)');
      }
    })().catch(e => console.error('[extlink]', e)).finally(async () => {
      pulling = null; await hello();
      if (again) { again = false; pull(force); }
    });
    return pulling;
  }

  /** ② 수집용 목록 보내기. auto = 열 때 자동(직접 고른 파일·같은 목록이면 그대로 둠) · groups/mode = ① 수집용 엑셀 받기 창에서 고른 것 */
  async function sendList(auto, groups, mode) {
    if (!on()) return { ok: false, msg: '수집 도우미가 없어요.' };
    if (!(await needOnePan())) return { ok: false, msg: '한판정리 파일을 받지 못했어요.' };
    const x = await OnePan.extFiles(groups, mode);
    if (!x.files.length) return { ok: false, msg: '보낼 카드가 없어요. 한판정리에 단지를 먼저 넣어 주세요.' };
    const r = await call('setFiles', { files: x.files, sig: x.sig, cards: x.cards, auto: !!auto }, 60000);
    hello();
    if (!r) return { ok: false, msg: '수집 도우미가 답하지 않아요. 크롬 확장이 켜져 있는지 봐 주세요.' };
    if (!r.ok) return { ok: false, msg: r.msg === 'manual' ? '도우미에 직접 고른 파일이 있어서 그대로 뒀어요.' : `보내지 못했어요: ${r.msg}` };
    return { ok: true, same: !!r.same, msg: r.same ? '도우미 목록이 이미 최신이에요.' : `수집 도우미에 수집용 목록을 보냈어요: 파일 ${x.files.length}개 · ${x.cards}장. 다음 수집부터 이 목록으로 모아요.` };
  }

  /** ③ 최신 수집 버튼 보내기 (Firebase 에서 받은 것과 도우미 것이 다를 때만) */
  async function sendCollector() {
    if (!on() || !opts().col || typeof Guide === 'undefined' || !Guide.collector) return;
    let c = null; try { c = await Guide.collector(); } catch (e) { return; }
    if (!c || !c.src || !c.ver) return;
    const have = (inf && inf.col) || {};
    if (have.ver === String(c.ver)) return;
    await call('setCollector', { col: { ver: c.ver, date: c.date || '', src: c.src } }, 30000);
  }

  async function boot() {
    if (booted || !on()) return;
    booted = true;
    await hello();
    if (!inf) { booted = false; return; }
    if (!allowed()) return;
    await pull(false);
    if (opts().list) { await synced(); try { await sendList(true); } catch (e) { console.warn('[extlink] 목록 보내기', e); } }
    try { await sendCollector(); } catch (e) { console.warn('[extlink] 수집 버튼 보내기', e); }
    hello();
  }
  function init() {
    t0 = Date.now();
    setTimeout(() => { if (on()) boot(); }, 2500);                   // 화면이 다 뜨고 나서
    if (typeof Access !== 'undefined' && Access.onChange) Access.onChange(() => { if (on() && booted && allowed()) { pull(false); sendCollector(); } });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else setTimeout(init, 0);

  return { on, opts, setOpts, info: () => inf, hello, pull, sendList,
    lastApply: () => opts().last,
    ack: async (names, sum) => { await call('ack', { names, sum }); return hello(); },
    recent: async () => { const r = await call('recent'); return (r && r.list) || []; },
    file: async (name) => { const r = await call('getFile', { name }, 60000); return r && r.ok ? toFile({ name, b64: r.b64, at: Date.now() }) : null; } };
})();
