/* ─────────────────────────────────────────────────────────
   errlog.js — 오류 기록과 [🐞 문제 알리기] (2026.12.24)
   · 화면에서 난 오류를 이 기기에만 최근 40개까지 적어 둡니다 (어디로도 보내지 않음)
   · [🐞 문제 알리기]: 어느 화면·버전·브라우저인지와 최근 오류를 글로 모아 줌 → 복사해서 Claude 대화에 붙여 넣으면 원인을 바로 찾을 수 있음
   · 단지 이름·호가·비밀 열쇠·이메일은 담지 않습니다 (주소·긴 열쇠 모양 글자는 가림)
   · 가장 먼저 읽혀야 그 뒤의 오류를 모두 잡을 수 있어서 index.html · m.html 맨 앞에서 따로 읽습니다
   여는 법: ErrLog.open()
   ───────────────────────────────────────────────────────── */
const ErrLog = (() => {
  const K = 'atlas.err.v1', MAX = 40;
  let list = []; try { list = JSON.parse(localStorage.getItem(K) || '[]'); if (!Array.isArray(list)) list = []; } catch (e) { list = []; }
  const p2 = (n) => String(n).padStart(2, '0');
  const stamp = (t) => { const d = new Date(t); return `${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`; };
  /** 비밀 열쇠·이메일처럼 보이는 글자 가리기 */
  const clean = (s) => String(s == null ? '' : s).replace(/AIza[\w-]{20,}|gh[pousr]_\w{20,}|github_pat_\w{20,}|\d{8,10}:AA[\w-]{25,}|ya29\.[\w.-]{20,}|eyJ[\w-]{15,}\.[\w.-]{15,}/g, '(가림)').replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '(이메일)').replace(/([?&](?:key|token|appkey|serviceKey|auth)=)[^&\s"')]+/gi, '$1(가림)').replace(/https?:\/\/[^\s"')]*\/(js|css|lib|data)\//g, '$1/');
  const where = () => { try { const t = document.querySelector('main.tab:not([hidden])'); return t ? t.id.replace('tab-', '') : (location.hash || '').replace('#', '').slice(0, 20); } catch (e) { return ''; } };
  let timer = null;
  function save() { clearTimeout(timer); timer = setTimeout(() => { try { localStorage.setItem(K, JSON.stringify(list.slice(-MAX))); } catch (e) { /* 저장 공간이 없으면 건너뜀 */ } mark(); }, 300); }
  function add(k, m, s) {
    m = clean(m).slice(0, 300); if (!m || /ResizeObserver loop|Script error\.?$/.test(m)) return;
    const w = where(), l = list[list.length - 1];
    if (l && l.m === m && l.w === w) { l.n = (l.n || 1) + 1; l.t = Date.now(); return save(); }
    list.push({ t: Date.now(), k, m, s: clean(s).split('\n').filter(Boolean).slice(0, 4).map(x => x.trim()).join(' ← ').slice(0, 420), w });
    if (list.length > MAX) list = list.slice(-MAX); save();
  }
  addEventListener('error', (e) => {
    const t = e.target;
    if (t && t !== window && (t.src || t.href)) { const u = String(t.src || t.href); if (/\/(js|css|lib)\//.test(u)) add('파일', '파일을 읽지 못함: ' + u.split('?')[0]); return; }
    add('오류', e.message || (e.error && e.error.message), (e.error && e.error.stack) || `${e.filename || ''}:${e.lineno || 0}:${e.colno || 0}`);
  }, true);
  addEventListener('unhandledrejection', (e) => { const r = e.reason; add('오류', (r && (r.message || r.code)) || String(r), r && r.stack); });
  const oe = console.error;
  console.error = function (...a) { try { const er = a.find(x => x instanceof Error); add('기록', a.map(x => (x instanceof Error ? x.message : typeof x === 'string' ? x : '')).filter(Boolean).join(' ') || String(a[0]), er && er.stack); } catch (e) { /* 무시 */ } return oe.apply(console, a); };

  function ua() {
    const u = navigator.userAgent, os = /Windows/.test(u) ? 'Windows' : /Android ([\d.]+)/.test(u) ? 'Android ' + RegExp.$1 : /iPhone|iPad/.test(u) ? 'iOS' : /Mac OS X/.test(u) ? 'Mac' : /Linux/.test(u) ? 'Linux' : '';
    const b = /Edg\/([\d]+)/.exec(u) || /SamsungBrowser\/([\d]+)/.exec(u) || /Whale\/([\d]+)/.exec(u) || /Chrome\/([\d]+)/.exec(u) || /Version\/([\d]+).*Safari/.exec(u) || /Firefox\/([\d]+)/.exec(u);
    const n = /Edg\//.test(u) ? 'Edge' : /SamsungBrowser/.test(u) ? '삼성 인터넷' : /Whale/.test(u) ? '웨일' : /Chrome/.test(u) ? 'Chrome' : /Firefox/.test(u) ? 'Firefox' : /Safari/.test(u) ? 'Safari' : '브라우저';
    return `${n} ${b ? b[1] : ''} · ${os}`;
  }
  /** 몇 개나 적어 두었는지 (개수만) */
  function counts() {
    if (typeof Store === 'undefined') return '';
    const c = (k) => { const v = Store.get(k, null); return v == null ? 0 : Array.isArray(v) ? v.length : typeof v === 'object' ? Object.keys(v).length : 1; };
    const o = [['시세트래킹', 'apt.tracking.v1'], ['한판정리', 'apt.onepan.v1'], ['1등뽑기', 'apt.yard.v1'], ['랜드마크', 'apt.land.v1'], ['보유', 'apt.hold.v1']].map(([n, k]) => [n, c(k)]).filter(x => x[1]);
    let u = ''; try { const s = Store.usage(); u = ` · 저장 용량 ${(s.bytes / 1048576).toFixed(1)}MB${s.big ? '' : ' (작은 저장소)'}`; } catch (e) { /* 무시 */ }
    return (o.map(([n, v]) => `${n} ${v.toLocaleString()}`).join(' · ') || '없음') + u;
  }
  async function text() {
    const d = new Date(), m = /m\.html/.test(location.pathname), out = [];
    let st = null; try { st = await Data.status(); } catch (e) { /* 무시 */ }
    const role = document.documentElement.classList.contains('is-owner') ? '주인' : document.documentElement.classList.contains('can-col') ? '수집 허용' : '손님';
    let sy = ''; try { sy = document.getElementById('btnAutoSync') ? document.getElementById('btnAutoSync').title || '' : ''; } catch (e) { /* 무시 */ }
    out.push(`[단지 아틀라스 문제 알리기] ${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`, '무엇이 이상했나요: (여기에 적어 주세요 — 무엇을 눌렀고, 어떻게 보였는지)', '────────');
    out.push(`화면: ${m ? '휴대폰' : 'PC'} · 탭: ${where() || '-'} · 버전 ${window.BUILD || (typeof MBUILD !== 'undefined' ? MBUILD : '-')} · 창 ${innerWidth}×${innerHeight} (배율 ${+(window.devicePixelRatio || 1).toFixed(2)})`);
    out.push(`브라우저: ${ua()} · 인터넷 ${navigator.onLine ? '연결됨' : '끊김'}`);
    out.push(`자료 기준: ${(st && st.updatedAt) || '확인 못 함'}${typeof Basis !== 'undefined' ? ' · ' + Basis.text() : ''}`);
    out.push(`사용자: ${role}${sy ? ' · ' + clean(sy).slice(0, 120) : ''}`, `기록 수: ${counts()}`);
    const L = list.slice(-15).reverse();
    out.push(`최근 오류 ${list.length}개${L.length < list.length ? ` (최근 ${L.length}개만)` : ''}${L.length ? '' : ' — 기록된 오류가 없어요'}`);
    L.forEach((x, i) => { out.push(`${i + 1}) ${stamp(x.t)} [${x.w || '-'}] ${x.k}: ${x.m}${x.n > 1 ? ` ×${x.n}` : ''}`); if (x.s) out.push('   ' + x.s); });
    return out.join('\n');
  }
  let box = null;
  async function open() {
    const v = (a, b, c) => `var(--${a},var(--${b},${c}))`;
    if (!box) {
      box = document.createElement('div'); box.id = 'errBox'; box.setAttribute('role', 'dialog'); box.style.cssText = 'position:fixed;inset:0;z-index:9800;display:flex;align-items:center;justify-content:center;padding:14px;background:rgba(0,0,0,.55)';
      box.innerHTML = `<div style="width:min(720px,100%);max-height:90vh;overflow:auto;padding:16px;border-radius:14px;background:${v('panel', 'card', '#151b24')};color:${v('text', 'text', '#eee')};border:1px solid ${v('line', 'line', '#333')}">
        <div style="display:flex;align-items:center;gap:8px"><b style="font-size:15px;flex:1">🐞 문제 알리기</b><button type="button" data-x>닫기 ✕</button></div>
        <p style="margin:8px 0;font-size:13px;line-height:1.6;color:${v('sub', 'sub', '#999')}">아래 글을 복사해서 Claude 대화에 붙여 넣으면 원인을 빨리 찾을 수 있어요. <b>무엇이 이상했나요</b> 칸에 무엇을 눌렀는지 적고, 화면 캡처도 함께 주시면 더 좋아요. 단지 이름·호가·비밀 열쇠는 들어 있지 않아요.</p>
        <textarea spellcheck="false" style="width:100%;height:min(320px,46vh);font:12px/1.55 ui-monospace,Consolas,monospace;padding:10px;border-radius:10px;border:1px solid ${v('line', 'line', '#333')};background:${v('panel2', 'input', '#0d1410')};color:inherit;resize:vertical"></textarea>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><button type="button" data-c class="primary m-btn acc">📋 모두 복사</button><button type="button" data-d class="m-btn">기록 지우기</button><span data-m style="align-self:center;font-size:12.5px;color:${v('sub', 'sub', '#999')}"></span></div></div>`;
      document.body.appendChild(box);
      box.onclick = async (e) => {
        if (e.target === box || e.target.closest('[data-x]')) { box.hidden = true; box.style.display = 'none'; return; }
        const ta = box.querySelector('textarea'), msg = box.querySelector('[data-m]');
        if (e.target.closest('[data-c]')) { let ok = false; try { await navigator.clipboard.writeText(ta.value); ok = true; } catch (er) { ta.focus(); ta.select(); try { ok = document.execCommand('copy'); } catch (e2) { ok = false; } } msg.textContent = ok ? '복사했어요. Claude 대화에 붙여 넣으세요.' : '복사가 안 되면 글을 길게 눌러(또는 Ctrl+A, Ctrl+C) 복사해 주세요.'; }
        if (e.target.closest('[data-d]')) { list = []; save(); ta.value = await text(); msg.textContent = '오류 기록을 지웠어요.'; }
      };
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && box && !box.hidden) { box.hidden = true; box.style.display = 'none'; } });
    }
    box.hidden = false; box.style.display = 'flex'; box.querySelector('[data-m]').textContent = ''; box.querySelector('textarea').value = '모으는 중…'; box.querySelector('textarea').value = await text();
  }
  /** 단추에 최근 하루 오류 수 표시 (data-errn 이 있는 곳) */
  function mark() { const n = list.filter(x => Date.now() - x.t < 864e5 && x.k !== '기록').length; document.querySelectorAll('[data-errn]').forEach(el => { el.textContent = n ? ` (오류 ${n})` : ''; }); }
  document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('[data-errlog]')) { e.preventDefault(); open(); } });
  document.addEventListener('DOMContentLoaded', () => setTimeout(mark, 3000));
  return { add, open, text, mark, list: () => list.slice() };
})();
