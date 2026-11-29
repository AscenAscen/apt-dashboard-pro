/* ─────────────────────────────────────────────────────────
   schoolkit.js — 중학교 학업성취도·특목고 진학률 (공용)
   · 자료: data/mid_school.json (2016년 · 아실 공개 자료). 열: 시도, 군구, 학교명, 성취도%, 특목고%, 응시자수
   · 쓰는 곳: 임장지도(핀 옆 글자) · 단지 비교 / 입지 분석 (js/locinfo.js) · 비교 평가 (js/eval.js)
   · 학교 찾기: 시도 + 군구(주소 앞부분) + 학교명이 모두 맞는 1곳만 인정. 애매하거나 없으면 "자료없음"
     (2016년 이후 생긴 학교는 자료가 없어서 자료없음으로 나옵니다 — 추후 data/mid_school.json 에 보충)
   · 글자 모양:  text(p) = 대왕중학교(97.6%,1.8%)   short(p) = 대왕중(97.6%,1.8%)
   · 자료는 처음 필요할 때 한 번만 받고, 다 받으면 onLoad 로 등록해 둔 함수를 불러 화면을 다시 그리게 합니다.
   ───────────────────────────────────────────────────────── */
const SchoolKit = (() => {
  let MID = null, ST = 0;                                  // ST: 0 아직 · 1 받는 중 · 2 완료 · 3 실패
  const cbs = [];

  const NOTE = '중학교(학업성취도, 특목고 진학률): 2016년 기준(아실) · 특목고 = 과학고·외고·국제고 · 2016년 이후 신설교는 자료없음';

  function load() {
    if (ST) return;
    ST = 1;
    fetch(`${CONFIG.DATA_URL}/mid_school.json`, { cache: 'no-cache' })
      .then(r => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
      .then((d) => {
        MID = new Map();
        (d.s || []).forEach(o => { if (!MID.has(o[2])) MID.set(o[2], []); MID.get(o[2]).push(o); });
        ST = 2;
      })
      .catch(() => { ST = 3; })
      .then(() => { cbs.slice().forEach(f => { try { f(); } catch (e) { console.error(e); } }); });
  }
  /** 자료를 다 받았을 때 부를 함수 등록 (같은 함수는 한 번만) */
  const onLoad = (fn) => { if (typeof fn === 'function' && !cbs.includes(fn)) cbs.push(fn); };
  const state = () => ST;
  const ready = () => ST === 2;

  const sidoKey = (t) => { t = String(t || ''); const m = t.match(/^(충청|전라|경상)(남|북)/); return m ? m[1][0] + m[2] : t.slice(0, 2); };

  /** p = { name: 학교 이름, addr: 카카오 주소 }  →  자료 한 줄 [시도, 군구, 이름, 성취도, 특목고, 응시자] 또는 null */
  function find(p) {
    if (!MID || !p) return null;
    const list = MID.get(String(p.name || '').trim()) || [];
    if (!list.length) return null;
    const tk = String(p.addr || '').trim().split(/\s+/), sk = sidoKey(tk[0]), rest = tk.slice(1).join(' ');
    const gun = (o) => o[1] === o[0] || rest === o[1] || rest.startsWith(o[1] + ' ');
    const e1 = list.filter(o => o[0] === sk && gun(o));
    if (e1.length === 1) return e1[0];
    if (e1.length > 1) return null;
    const e2 = list.filter(o => o[1] !== o[0] && gun(o));          // 시도 이름이 달라져도 군구·이름이 하나로 맞으면 인정
    return e2.length === 1 ? e2[0] : null;
  }

  const pc = (v) => (v === 0 ? '0%' : `${(+v).toFixed(1)}%`);
  const shortName = (n) => String(n || '').replace(/중학교$/, '중');

  /** 값 글자:  (97.6%,1.8%) · 자료없음 · 불러오는 중 …  (이름은 붙이지 않음) */
  function vals(p) {
    if (ST === 3) return '(자료를 불러오지 못함)';
    if (ST !== 2) { load(); return '(불러오는 중…)'; }
    const o = find(p);
    return o ? `(${pc(o[3])},${pc(o[4])})` : '(자료없음)';
  }
  /** 표용:  대왕중학교(97.6%,1.8%)  — 학교를 못 찾았으면 "2km 안에서 찾지 못함" */
  function text(p) {
    if (!p) return '2km 안에서 찾지 못함';
    if (ST !== 2 && ST !== 3) { load(); return '불러오는 중…'; }
    return `${p.name}${vals(p)}`;
  }
  /** 임장지도용:  대왕중(97.6%,1.8%) */
  const short = (p) => `${shortName(p.name)}${vals(p)}`;

  /** 색 구간: 'hi' 90%↑ · 'md' 80~90% · 'lo' 80%↓ · 'no' 자료없음(또는 아직 못 받음) */
  function band(p) {
    const o = ST === 2 ? find(p) : null;
    if (!o) return 'no';
    return o[3] >= 90 ? 'hi' : o[3] >= 80 ? 'md' : 'lo';
  }
  /** 말풍선 아래 줄 */
  function detail(p) {
    if (ST !== 2) return ST === 3 ? '자료를 불러오지 못함' : '불러오는 중…';
    const o = find(p);
    return o ? `학업성취도 ${pc(o[3])} · 특목고 진학률 ${pc(o[4])} (2016년 기준)` : '자료없음 (2016년 이후 신설교 등)';
  }

  return { load, onLoad, state, ready, find, text, short, band, detail, vals, shortName, NOTE };
})();
