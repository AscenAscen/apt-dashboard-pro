/* ─────────────────────────────────────────────────────────
   m-locate.js — 휴대폰 지도 "내 위치" 실시간 표시 (2026.12.21 · 2단계)
   · ⊙ 버튼: 처음 누르면 바로 [따라가기](초록) → 지도를 손으로 끌면 [표시만](흰색) → 다시 누르면 따라가기
             길게 누르면 [끔](회색). 지도 화면·임장 모드의 ⊙ 가 모두 같은 상태를 씀
   · 위치는 휴대폰이 바뀔 때마다 알려 줌(watchPosition) → 표시가 부드럽게 미끄러지듯 움직임
     - 오차가 큰 위치(실내 등)는 무시 · 순간이동처럼 튀는 위치도 무시 · 20초 넘게 새 위치가 없으면 흐리게
   · 모양: 도형 8종(점·물결·화살표·부채꼴·핀·링·조준선·별) + 직접 그린 캐릭터 6종 + 이모지 고르기
     색 5가지 · 크기 3단계 · 정확도 원 · 바라보는 방향(나침반) · 임장 중 화면 켜 두기 · 절전 모드(정밀도 낮춤)
   · 처음 한 번 위치 권한 안내 → 브라우저의 허용 창. 차단했을 때·GPS 가 꺼져 있을 때 따로 안내
   · 화면이 꺼지거나 다른 앱으로 가면 휴대폰이 위치 받기를 멈춤(웹페이지의 한계) → 돌아오면 이어서 받음
   저장: apt.m.loc.v1 (표시 설정 — 구글 동기화로 다른 기기와 같이 씀) · 위치 자체는 저장하지 않음
   ───────────────────────────────────────────────────────── */
(() => {
  const { esc, I } = M;
  const toast = (t) => U.toast(t);
  const SK = 'apt.m.loc.v1';
  const DEF = { shape: 'dot', color: 'blue', size: 'm', acc: 1, dir: 0, awake: 0, save: 0, emoji: '🚶' };
  const COLORS = { blue: ['파랑', '#3D8BFF'], green: ['초록', '#2FBF7A'], red: ['빨강', '#FF5A5A'], yellow: ['노랑', '#F5B942'], purple: ['보라', '#9B7BFF'] };
  const SIZES = { s: ['작게', 0.8], m: ['보통', 1], l: ['크게', 1.3] };
  const SHAPES = [['dot', '파란 점'], ['pulse', '물결'], ['arrow', '화살표'], ['cone', '부채꼴'], ['pin', '핀'], ['ring', '링'], ['cross', '조준선'], ['star', '별']];
  const CHARS = [['walker', '걷는 사람'], ['dog', '강아지'], ['cat', '고양이'], ['penguin', '펭귄'], ['robot', '로봇'], ['mascot', '아틀라스'], ['emoji', '이모지']];
  const EMOJIS = ['🚶', '🏃', '🧍', '🐶', '🐱', '🐻', '🐰', '🦊', '🐧', '🏠', '⭐', '📍', '🚲', '🛴', '👟', '😀'];
  const IS_CHAR = (s) => CHARS.some(c => c[0] === s);

  let o = null, mode = 'off', watchId = null, map = null, ov = null, circle = null, el = null;
  let last = null, good = null, disp = null, anim = null, staleT = null, heading = null, gpsHeading = null, wake = null, resume = false, holdT = null, longAt = 0, dragFn = null, toldDrag = false;
  const load = () => { o = Object.assign({}, DEF, Store.get(SK, null) || {}); };
  const save = () => Store.set(SK, o);
  load();
  const col = () => (COLORS[o.color] || COLORS.blue)[1];
  const LL = (p) => new kakao.maps.LatLng(p.lat, p.lng);

  /* ── 모양 그리기 (SVG · 직접 그린 그림만) ── */
  function shapeSvg(shape, c, emoji) {
    const S = (body, vb = '0 0 40 40') => `<svg viewBox="${vb}" width="100%" height="100%" aria-hidden="true">${body}</svg>`;
    switch (shape) {
      case 'dot': return `<i class="lc-dot" style="background:${c}"></i>`;
      case 'pulse': return `<i class="lc-pulse" style="background:${c}"></i><i class="lc-dot" style="background:${c}"></i>`;
      case 'arrow': return `<span class="lc-rot">${S(`<path d="M20 3 L34 35 L20 27 L6 35 Z" fill="${c}" stroke="#fff" stroke-width="3" stroke-linejoin="round"/>`)}</span>`;
      case 'cone': return `<span class="lc-rot lc-cone">${S(`<path d="M20 20 L8 0 A24 24 0 0 1 32 0 Z" fill="${c}" opacity=".35"/>`, '0 -4 40 44')}</span><i class="lc-dot" style="background:${c}"></i>`;
      case 'pin': return `<span class="lc-pin">${S(`<path d="M20 38 C20 38 6 24 6 15 A14 14 0 0 1 34 15 C34 24 20 38 20 38 Z" fill="${c}" stroke="#fff" stroke-width="2.5"/><circle cx="20" cy="15" r="5" fill="#fff"/>`)}</span>`;
      case 'ring': return S(`<circle cx="20" cy="20" r="12" fill="none" stroke="#fff" stroke-width="8"/><circle cx="20" cy="20" r="12" fill="none" stroke="${c}" stroke-width="5"/>`);
      case 'cross': return S(`<g stroke="#fff" stroke-width="6" stroke-linecap="round"><path d="M20 4v10M20 26v10M4 20h10M26 20h10"/></g><g stroke="${c}" stroke-width="3" stroke-linecap="round"><path d="M20 4v10M20 26v10M4 20h10M26 20h10"/></g><circle cx="20" cy="20" r="4" fill="${c}" stroke="#fff" stroke-width="2"/>`);
      case 'star': return S(`<path d="M20 3 L25 15 L38 15.5 L28 24 L31.5 37 L20 29.5 L8.5 37 L12 24 L2 15.5 L15 15 Z" fill="${c}" stroke="#fff" stroke-width="2.5" stroke-linejoin="round"/>`);
      case 'walker': return `<span class="lc-chr">${S(`<ellipse cx="20" cy="37" rx="9" ry="2.5" fill="${c}" opacity=".5"/><circle cx="21" cy="7" r="5" fill="#FFD9B3" stroke="#3a2a1a" stroke-width="1.5"/><path d="M21 12 L19 24" stroke="${c}" stroke-width="6" stroke-linecap="round"/><path d="M19 23 L13 34 M19 23 L25 33" stroke="#334" stroke-width="4" stroke-linecap="round"/><path d="M20 15 L13 20 M20 15 L27 19" stroke="${c}" stroke-width="3.5" stroke-linecap="round"/>`)}</span>`;
      case 'dog': return `<span class="lc-chr">${S(`<ellipse cx="20" cy="37" rx="11" ry="2.5" fill="${c}" opacity=".5"/><ellipse cx="20" cy="27" rx="10" ry="8" fill="#D9A066" stroke="#5a3b1c" stroke-width="1.5"/><circle cx="20" cy="15" r="10" fill="#E8B57A" stroke="#5a3b1c" stroke-width="1.5"/><ellipse cx="11" cy="14" rx="3.5" ry="7" fill="#8B5A2B" transform="rotate(15 11 14)"/><ellipse cx="29" cy="14" rx="3.5" ry="7" fill="#8B5A2B" transform="rotate(-15 29 14)"/><circle cx="16.5" cy="14" r="1.6" fill="#222"/><circle cx="23.5" cy="14" r="1.6" fill="#222"/><ellipse cx="20" cy="19" rx="2.6" ry="2" fill="#222"/><path d="M14 31 h12" stroke="${c}" stroke-width="3" stroke-linecap="round"/>`)}</span>`;
      case 'cat': return `<span class="lc-chr">${S(`<ellipse cx="20" cy="37" rx="11" ry="2.5" fill="${c}" opacity=".5"/><ellipse cx="20" cy="28" rx="9" ry="8" fill="#9AA4B1" stroke="#3b4250" stroke-width="1.5"/><path d="M10 9 L13 3 L17 8 M30 9 L27 3 L23 8" fill="#9AA4B1" stroke="#3b4250" stroke-width="1.5" stroke-linejoin="round"/><circle cx="20" cy="15" r="10" fill="#AEB8C5" stroke="#3b4250" stroke-width="1.5"/><ellipse cx="16" cy="14" rx="1.5" ry="2.2" fill="#1d2a1d"/><ellipse cx="24" cy="14" rx="1.5" ry="2.2" fill="#1d2a1d"/><path d="M18.5 18.5 L20 20 L21.5 18.5" fill="none" stroke="#c55" stroke-width="1.5"/><path d="M9 17 h5 M26 17 h5" stroke="#3b4250" stroke-width="1"/><path d="M12 31 q8 4 16 0" stroke="${c}" stroke-width="3" fill="none" stroke-linecap="round"/>`)}</span>`;
      case 'penguin': return `<span class="lc-chr">${S(`<ellipse cx="20" cy="37" rx="10" ry="2.5" fill="${c}" opacity=".5"/><ellipse cx="20" cy="22" rx="11" ry="14" fill="#2b2f3a"/><ellipse cx="20" cy="25" rx="7" ry="10" fill="#fff"/><circle cx="16.5" cy="15" r="1.7" fill="#fff"/><circle cx="23.5" cy="15" r="1.7" fill="#fff"/><circle cx="16.5" cy="15" r=".9" fill="#111"/><circle cx="23.5" cy="15" r=".9" fill="#111"/><path d="M17.5 18.5 L20 21 L22.5 18.5 Z" fill="#F5B942"/><path d="M14 35 h4 M22 35 h4" stroke="#F5B942" stroke-width="3" stroke-linecap="round"/><path d="M12 26 q8 3 16 0" stroke="${c}" stroke-width="3" fill="none" stroke-linecap="round"/>`)}</span>`;
      case 'robot': return `<span class="lc-chr">${S(`<ellipse cx="20" cy="37" rx="10" ry="2.5" fill="${c}" opacity=".5"/><path d="M20 3v4" stroke="#8a96a8" stroke-width="2"/><circle cx="20" cy="3" r="2" fill="${c}"/><rect x="9" y="7" width="22" height="15" rx="5" fill="#C9D3E0" stroke="#4b5563" stroke-width="1.5"/><circle cx="15.5" cy="14.5" r="2.5" fill="${c}"/><circle cx="24.5" cy="14.5" r="2.5" fill="${c}"/><rect x="12" y="23" width="16" height="11" rx="3" fill="#AEB9C8" stroke="#4b5563" stroke-width="1.5"/><rect x="16" y="26" width="8" height="4" rx="1" fill="${c}"/>`)}</span>`;
      case 'mascot': return `<span class="lc-chr">${S(`<ellipse cx="20" cy="37" rx="9" ry="2.5" fill="${c}" opacity=".5"/><path d="M20 36 C20 36 7 23 7 14 A13 13 0 0 1 33 14 C33 23 20 36 20 36 Z" fill="#F5B942" stroke="#7a5a12" stroke-width="1.5"/><path d="M12 17 v-4 h3 v-3 h3 v5 h3 v-7 h3 v6 h3 v3" fill="none" stroke="#7a5a12" stroke-width="1.4" stroke-linejoin="round"/><circle cx="16" cy="21" r="1.5" fill="#3a2a06"/><circle cx="24" cy="21" r="1.5" fill="#3a2a06"/><path d="M17.5 24.5 q2.5 2 5 0" stroke="#3a2a06" stroke-width="1.4" fill="none" stroke-linecap="round"/><circle cx="13.5" cy="23.5" r="1.6" fill="${c}" opacity=".7"/><circle cx="26.5" cy="23.5" r="1.6" fill="${c}" opacity=".7"/>`)}</span>`;
      case 'emoji': return `<span class="lc-chr lc-emo" style="--lc:${c}">${esc(emoji || '🚶')}</span>`;
      default: return `<i class="lc-dot" style="background:${c}"></i>`;
    }
  }
  const scale = () => (SIZES[o.size] || SIZES.m)[1];
  function markerHtml() {
    const c = col(), fan = o.dir && !['arrow', 'cone'].includes(o.shape) ? `<span class="lc-rot lc-fan"><svg viewBox="0 -4 40 44" width="100%" height="100%" aria-hidden="true"><path d="M20 20 L10 2 A20 20 0 0 1 30 2 Z" fill="${c}" opacity=".3"/></svg></span>` : '';
    return `${fan}<span class="lc-body">${shapeSvg(o.shape, c, o.emoji)}</span>`;
  }
  function makeEl() {
    el = document.createElement('div');
    el.className = `lc lc-s-${o.shape}${IS_CHAR(o.shape) ? ' lc-ch' : ''}`;
    el.style.setProperty('--lcs', scale());
    el.innerHTML = markerHtml();
    paintHeading();
  }

  /* ── 지도 위 표시 ── */
  function ensureOverlay() {
    if (!map || !disp) return;
    if (!el) makeEl();
    if (!ov) { ov = new kakao.maps.CustomOverlay({ position: LL(disp), content: el, yAnchor: 0.5, xAnchor: 0.5, zIndex: 15 }); ov.setMap(map); }
    if (o.acc && !circle && kakao.maps.Circle) {
      circle = new kakao.maps.Circle({ center: LL(disp), radius: Math.max(5, (last && last.acc) || 20), strokeWeight: 1, strokeColor: col(), strokeOpacity: 0.5, fillColor: col(), fillOpacity: 0.12 });
      circle.setMap(map);
    }
  }
  function removeOverlay() {
    if (ov) ov.setMap(null); if (circle) circle.setMap(null);
    ov = circle = null; el = null;
  }
  function restyle() { if (!map) return; removeOverlay(); ensureOverlay(); place(disp); }
  function place(p) {
    if (!p) return;
    if (ov) ov.setPosition(LL(p));
    if (circle) { circle.setPosition(LL(p)); if (last) circle.setRadius(Math.max(5, Math.min(last.acc || 20, 2000))); }
  }
  /* 부드럽게 옮기기 (0.7초) */
  function glide(to) {
    if (!disp) { disp = { lat: to.lat, lng: to.lng }; ensureOverlay(); place(disp); return; }
    const from = { lat: disp.lat, lng: disp.lng }, t0 = performance.now(), D = o.save ? 400 : 700;
    if (anim) cancelAnimationFrame(anim);
    const step = (t) => {
      const f = Math.min(1, (t - t0) / D), e = 1 - Math.pow(1 - f, 3);
      disp = { lat: from.lat + (to.lat - from.lat) * e, lng: from.lng + (to.lng - from.lng) * e };
      place(disp);
      if (f < 1) anim = requestAnimationFrame(step); else anim = null;
    };
    anim = requestAnimationFrame(step);
  }

  /* ── 위치 받기 ── */
  const kmOf = (a, b) => KMap.km(a, b);
  function onFix(p) {
    const c = p.coords, now = Date.now();
    const fix = { lat: c.latitude, lng: c.longitude, acc: c.accuracy || 9999, t: now, speed: c.speed, heading: c.heading };
    const maxAcc = o.save ? 150 : 60;
    if (good && fix.acc > maxAcc && now - good.t < 15000 && good.acc < fix.acc) return;           // 오차가 큰 위치는 무시 (조금 전 좋은 위치가 있을 때)
    if (good) { const dt = Math.max(1, (now - good.t) / 1000), v = kmOf(good, fix) * 1000 / dt; if (v > 60 && fix.acc > 30) return; }   // 초속 60m 넘게 튀면 무시
    const moved = last ? kmOf(last, fix) * 1000 : 0;
    last = fix; if (fix.acc <= maxAcc || !good) good = fix;
    M.lastPos = { lat: fix.lat, lng: fix.lng, acc: fix.acc, t: now };
    if (fix.heading != null && !isNaN(fix.heading) && (fix.speed || 0) > 0.8) { gpsHeading = fix.heading; if (heading == null) paintHeading(); }
    if (el) { el.classList.remove('stale'); el.classList.toggle('walk', moved > 1.5 || (fix.speed || 0) > 0.6); clearTimeout(el._wt); el._wt = setTimeout(() => el && el.classList.remove('walk'), 4000); }
    const first = !disp;
    glide(fix);
    if (mode === 'follow' && map) {
      if (first) { if (map.getLevel() > 4) map.setLevel(4); map.setCenter(LL(fix)); }
      else map.panTo(LL(fix));
    }
    paintButtons();
  }
  function onErr(e) {
    if (!e) return;
    if (e.code === 1) { stop(); permSheet('denied'); }
    else if (e.code === 2) { if (!last) { stop(); permSheet('gpsoff'); } }
    else if (e.code === 3 && !last) toast('위치를 찾는 데 오래 걸려요. 하늘이 보이는 곳에서 잠시 기다려 주세요.');
  }
  function watchStart() {
    if (watchId != null) return;
    const opt = o.save ? { enableHighAccuracy: false, maximumAge: 30000, timeout: 60000 } : { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 };
    watchId = navigator.geolocation.watchPosition(onFix, onErr, opt);
    clearInterval(staleT); staleT = setInterval(() => { if (el && last && Date.now() - last.t > 20000) el.classList.add('stale'); }, 5000);
    if (o.dir) compassOn();
    if (o.awake) wakeOn();
  }
  function watchStop() {
    if (watchId != null) { try { navigator.geolocation.clearWatch(watchId); } catch (e) { /* 무시 */ } }
    watchId = null; clearInterval(staleT); compassOff(); wakeOff();
  }
  function restart() { if (watchId != null) { watchStop(); watchStart(); } }

  /* ── 나침반 (바라보는 방향) ── */
  function onOri(e) {
    let h = null;
    if (e.webkitCompassHeading != null) h = e.webkitCompassHeading;                     // 아이폰
    else if (e.absolute && e.alpha != null) h = 360 - e.alpha;                          // 안드로이드 (북쪽 기준)
    if (h == null || isNaN(h)) return;
    const so = (screen.orientation && screen.orientation.angle) || window.orientation || 0;
    heading = (h + so + 360) % 360; paintHeading();
  }
  let oriOn = false;
  function compassOn() {
    if (oriOn) return;
    const go = () => { oriOn = true; window.addEventListener('deviceorientationabsolute', onOri, true); window.addEventListener('deviceorientation', onOri, true); };
    if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {   // 아이폰: 버튼을 누른 순간에만 물어볼 수 있음
      DeviceOrientationEvent.requestPermission().then(s => { if (s === 'granted') go(); else toast('나침반 권한이 없어 방향은 걸을 때만 표시돼요.'); }).catch(() => {});
    } else go();
  }
  function compassOff() { if (!oriOn) return; oriOn = false; window.removeEventListener('deviceorientationabsolute', onOri, true); window.removeEventListener('deviceorientation', onOri, true); heading = null; }
  function paintHeading() {
    if (!el) return;
    const h = o.dir ? (heading != null ? heading : gpsHeading) : null;
    el.querySelectorAll('.lc-rot').forEach(r => { r.style.transform = `rotate(${h == null ? 0 : h}deg)`; r.style.opacity = h == null && r.classList.contains('lc-fan') ? 0 : ''; });
    if (o.shape === 'cone') { const c = el.querySelector('.lc-cone'); if (c) c.style.opacity = h == null ? 0 : ''; }
  }

  /* ── 화면 켜 두기 (Wake Lock) ── */
  async function wakeOn() {
    if (!('wakeLock' in navigator) || wake) return;
    try { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); }
    catch (e) { /* 배터리 절약 모드 등에서 거절될 수 있음 */ }
  }
  function wakeOff() { if (wake) { try { wake.release(); } catch (e) { /* 무시 */ } } wake = null; }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && watchId != null) { if (o.awake) wakeOn(); if (el && last && Date.now() - last.t > 20000) el.classList.add('stale'); }
  });

  /* ── 버튼 상태 · 누르기 ── */
  function paintButtons() {
    document.querySelectorAll('[data-me]').forEach(b => { b.dataset.loc = mode; b.setAttribute('aria-label', mode === 'follow' ? '내 위치 따라가는 중 (길게 누르면 끄기)' : mode === 'show' ? '내 위치 표시 중 (누르면 따라가기)' : '내 위치'); });
  }
  function setMode(m) {
    mode = m;
    if (m === 'off') { watchStop(); removeOverlay(); disp = null; last = null; good = null; }
    paintButtons();
  }
  async function permState() {
    try { if (navigator.permissions && navigator.permissions.query) return (await navigator.permissions.query({ name: 'geolocation' })).state; } catch (e) { /* 무시 */ }
    return Store.get('apt.m.locAsked', 0) ? 'granted' : 'prompt';
  }
  async function start() {
    if (!navigator.geolocation) return toast('이 브라우저는 위치 찾기를 지원하지 않아요.');
    const s = await permState();
    if (s === 'denied') return permSheet('denied');
    if (s === 'prompt') return permSheet('ask');
    go();
  }
  function go() {
    setMode('follow');
    watchStart();
    if (last && map) { map.setCenter(LL(last)); }
    else toast('📍 내 위치를 찾는 중…');
  }
  /** ⊙ 누름: 끔 → 따라가기 / 표시만 → 따라가기 / 따라가기 → 내 위치로 다시 가운데 */
  function press() {
    if (Date.now() - longAt < 800) return;                     // 길게 누른 뒤 따라오는 눌림은 무시
    if (mode === 'off') return start();
    setMode('follow');
    if (watchId == null) watchStart();
    if (last && map) map.panTo(LL(last));
    if (o.dir) compassOn();                                     // 아이폰 나침반 권한은 누를 때만 물을 수 있음
  }
  function longPress() {
    longAt = Date.now();
    if (mode === 'off') return;
    setMode('off');
    if (navigator.vibrate) try { navigator.vibrate(30); } catch (e) { /* 무시 */ }
    toast('내 위치 표시를 껐어요.');
  }
  /* 길게 누르기 (지도 화면 어디서든 [data-me] 버튼) */
  document.addEventListener('pointerdown', (e) => {
    const b = e.target.closest && e.target.closest('[data-me]'); if (!b) return;
    clearTimeout(holdT); holdT = setTimeout(longPress, 600);
  }, true);
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(t => document.addEventListener(t, () => clearTimeout(holdT), true));
  document.addEventListener('contextmenu', (e) => { if (e.target.closest && e.target.closest('[data-me]')) e.preventDefault(); }, true);

  /* ── 지도에 붙이기 · 떼기 (m-map.js 가 부름) ── */
  function attach(m) {
    map = m;
    if (dragFn) { try { kakao.maps.event.removeListener(map, 'dragstart', dragFn); } catch (e) { /* 무시 */ } }
    dragFn = () => {
      if (mode !== 'follow') return;
      mode = 'show'; paintButtons();
      if (!toldDrag) { toldDrag = true; toast('지도를 움직여서 따라가기를 멈췄어요. ⊙ 를 누르면 다시 따라가요.'); }
    };
    kakao.maps.event.addListener(map, 'dragstart', dragFn);
    if (resume) { resume = false; setMode('follow'); watchStart(); }
    if (disp) ensureOverlay();
    paintButtons();
  }
  function detach() {
    if (map && dragFn) { try { kakao.maps.event.removeListener(map, 'dragstart', dragFn); } catch (e) { /* 무시 */ } }
    dragFn = null;
    resume = mode !== 'off';                                    // 지도 화면으로 돌아오면 이어서
    watchStop(); removeOverlay(); disp = null; if (anim) cancelAnimationFrame(anim); anim = null;
    mode = 'off'; map = null;
  }

  /* ── 위치 권한 안내 ── */
  function permSheet(kind) {
    const ua = navigator.userAgent, ios = /iPhone|iPad/i.test(ua), sam = /SamsungBrowser/i.test(ua);
    const html = kind === 'ask'
      ? `<div class="cx-head"><div class="cx-name">📍 내 위치를 지도에 표시할게요</div><button class="m-icon" data-x aria-label="닫기">${I.close}</button></div>
        <p class="m-note" style="font-size:14px;color:var(--text2)">내 위치를 지도에 표시하려면 <b>위치 권한</b>이 필요해요.<br>아래 버튼을 누르면 브라우저가 물어봐요. 그때 <b>"허용"</b>(또는 "사이트 방문 중에만 허용")을 눌러 주세요.</p>
        <ul class="lc-ul"><li>위치는 이 화면에 표시하는 데만 쓰고, 어디에도 저장하거나 보내지 않아요.</li><li>한 번 허용하면 다음부터는 묻지 않고 바로 시작해요.</li></ul>
        <button class="m-btn pri block" data-allow>허용하러 가기</button>`
      : kind === 'denied'
        ? `<div class="cx-head"><div class="cx-name">위치 권한이 막혀 있어요</div><button class="m-icon" data-x aria-label="닫기">${I.close}</button></div>
          <p class="m-note" style="font-size:14px;color:var(--text2)">예전에 "차단"을 눌렀거나 휴대폰 설정에서 막혀 있어요. 아래 순서대로 다시 허용해 주세요.</p>
          ${ios ? `<ol class="lc-ul"><li>아이폰 <b>설정</b> 앱 → <b>개인정보 보호 및 보안</b> → <b>위치 서비스</b>가 켜져 있는지 확인</li><li>같은 화면에서 <b>Safari 웹 사이트</b>(또는 크롬) → <b>"앱을 사용하는 동안"</b></li><li>Safari 주소창 왼쪽 <b>가가</b> → <b>웹 사이트 설정</b> → <b>위치: 허용</b></li><li>이 화면으로 돌아와 ⊙ 를 다시 누르기</li></ol>`
            : sam ? `<ol class="lc-ul"><li>삼성 인터넷 아래 <b>≡ 메뉴</b> → <b>설정</b> → <b>사이트 및 다운로드</b> → <b>사이트 권한</b> → <b>위치</b></li><li>이 사이트(github.io)를 눌러 <b>허용</b></li><li>돌아와서 ⊙ 를 다시 누르기</li></ol>`
              : `<ol class="lc-ul"><li>주소창 왼쪽의 <b>자물쇠(또는 ⚙) 아이콘</b>을 누르기</li><li><b>권한</b>(또는 사이트 설정) → <b>위치</b> → <b>허용</b></li><li>앱으로 설치해서 쓰는 중이면: 오른쪽 위 <b>⋮</b> → <b>앱 정보/사이트 설정</b> → 위치 허용</li><li>돌아와서 ⊙ 를 다시 누르기</li></ol>`}
          <button class="m-btn block" data-retry>다시 시도</button>`
        : `<div class="cx-head"><div class="cx-name">휴대폰 위치(GPS)가 꺼져 있는 것 같아요</div><button class="m-icon" data-x aria-label="닫기">${I.close}</button></div>
          <ol class="lc-ul"><li>화면 맨 위를 아래로 쓸어내려 <b>빠른 설정</b>을 열기</li><li><b>위치</b>(📍) 버튼을 눌러 켜기</li><li>돌아와서 [다시 시도]</li></ol>
          <p class="m-note">실내·지하에서는 위치를 못 찾을 때도 있어요. 창가나 밖에서 다시 해 보세요.</p>
          <button class="m-btn pri block" data-retry>다시 시도</button>`;
    const body = M.sheet(`<div class="m-stack">${html}</div>`);
    body.addEventListener('click', (e) => {
      if (e.target.closest('[data-allow]')) { Store.set('apt.m.locAsked', 1); M.close(); setTimeout(go, 50); }
      if (e.target.closest('[data-retry]')) { M.close(); setTimeout(go, 50); }
    });
  }

  /* ── 내 위치 표시 설정 창 ── */
  function openSettings() {
    const body = M.sheet('<div id="lcSet"></div>');
    const draw = () => {
      const tile = (k, n) => `<button class="lc-tile${o.shape === k ? ' on' : ''}" data-shape="${k}"><span class="lc-prev" style="--lcs:.9">${shapeSvg(k, col(), o.emoji)}</span><small>${n}</small></button>`;
      body.querySelector('#lcSet').innerHTML = `<div class="cx-head"><div><div class="cx-name">내 위치 표시</div><div class="m-sub">지도 ⊙ · 임장 모드 공통 · 구글 동기화로 다른 기기와 같이 써요</div></div><button class="m-icon" data-x aria-label="닫기">${I.close}</button></div>
        <p class="m-label" style="margin-top:12px">모양</p><div class="lc-grid">${SHAPES.map(([k, n]) => tile(k, n)).join('')}</div>
        <p class="m-label" style="margin-top:12px">캐릭터 <span class="m-sub">걸을 때 통통 튀어요</span></p><div class="lc-grid">${CHARS.map(([k, n]) => tile(k, n)).join('')}</div>
        ${o.shape === 'emoji' ? `<div class="lc-emojis">${EMOJIS.map(x => `<button class="${o.emoji === x ? 'on' : ''}" data-emo="${x}">${x}</button>`).join('')}</div>` : ''}
        <p class="m-label" style="margin-top:12px">색</p><div class="m-chips">${Object.entries(COLORS).map(([k, [n, c]]) => `<button class="m-chip${o.color === k ? ' on' : ''}" data-col="${k}"><i class="lc-sw" style="background:${c}"></i>${n}</button>`).join('')}</div>
        <p class="m-label" style="margin-top:12px">크기</p><div class="seg">${Object.entries(SIZES).map(([k, [n]]) => `<button class="${o.size === k ? 'on' : ''}" data-size="${k}">${n}</button>`).join('')}</div>
        <div class="ij-opt"><span>정확도 원<small>위치 오차 범위를 옅은 원으로 (실내에선 커져요)</small></span><button class="m-chip${o.acc ? ' on' : ''}" data-tg="acc">${o.acc ? '켜짐' : '꺼짐'}</button></div>
        <div class="ij-opt"><span>바라보는 방향<small>휴대폰 나침반으로 부채꼴·화살표가 돌아가요</small></span><button class="m-chip${o.dir ? ' on' : ''}" data-tg="dir">${o.dir ? '켜짐' : '꺼짐'}</button></div>
        <div class="ij-opt"><span>임장 중 화면 켜 두기<small>내 위치를 켜 둔 동안 화면이 저절로 꺼지지 않아요 (배터리 더 씀)</small></span><button class="m-chip${o.awake ? ' on' : ''}" data-tg="awake">${o.awake ? '켜짐' : '꺼짐'}</button></div>
        <div class="ij-opt"><span>절전 모드<small>위치 정밀도를 낮추고 덜 자주 받아 배터리를 아껴요 (오차가 커져요)</small></span><button class="m-chip${o.save ? ' on' : ''}" data-tg="save">${o.save ? '켜짐' : '꺼짐'}</button></div>
        <p class="m-note" style="margin-top:12px">· 화면을 끄거나 다른 앱으로 가면 휴대폰이 위치 받기를 멈춰요. 돌아오면 이어서 받아요.<br>· 걸은 길을 기록하려면 트랭글·램블러 같은 기록 앱으로 걷고, 임장 모드 ⋯ 도구 › GPX 불러오기로 올리면 돼요.</p>`;
    };
    draw();
    body.addEventListener('click', (e) => {
      const t = e.target; let b;
      if ((b = t.closest('[data-shape]'))) o.shape = b.dataset.shape;
      else if ((b = t.closest('[data-emo]'))) o.emoji = b.dataset.emo;
      else if ((b = t.closest('[data-col]'))) o.color = b.dataset.col;
      else if ((b = t.closest('[data-size]'))) o.size = b.dataset.size;
      else if ((b = t.closest('[data-tg]'))) {
        const k = b.dataset.tg; o[k] = o[k] ? 0 : 1;
        if (k === 'dir') { if (o.dir && watchId != null) compassOn(); if (!o.dir) compassOff(); }
        if (k === 'awake') { if (o.awake && watchId != null) wakeOn(); if (!o.awake) wakeOff(); }
        if (k === 'save') restart();
        if (k === 'awake' && o.awake && !('wakeLock' in navigator)) toast('이 브라우저는 화면 켜 두기를 지원하지 않아요. (안드로이드 크롬·삼성 인터넷 최신판에서 돼요)');
      } else return;
      save(); draw(); restyle();
    });
  }

  M.Loc = {
    attach, detach, press, start, openSettings, mode: () => mode, paint: paintButtons,
    unfollow: () => { if (mode === 'follow') { mode = 'show'; paintButtons(); } },   // 검색으로 다른 단지에 갈 때 (따라가기만 멈춤)
    last: () => (last ? { lat: last.lat, lng: last.lng, acc: last.acc, t: last.t } : null),
    reload: () => { load(); restyle(); },                                     // 구글 동기화로 설정이 바뀌었을 때 (autosync.js 가 부름)
    shapeSvg,
  };
})();
