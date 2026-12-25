/* ─────────────────────────────────────────────────────────
   worker_daily_limit.js — 교통 중계 서버(kakao-route)가 하루 조회 수를 직접 세게 하는 코드 (2026.12)
   · 지금은 화면(js/transit.js)만 900건에서 멈춥니다. 이 코드를 넣으면 서버도 950건에서 멈춥니다.
   · 이 파일은 사이트에 나가지 않습니다. Cloudflare 의 kakao-route 코드에 붙여 넣어 씁니다.

   넣는 법 (Cloudflare 화면의 영어 이름 그대로)
   1. D1 SQL database › Create Database → 이름은 usage → Create
   2. Workers & Pages › kakao-route › Bindings › Add binding › D1 database › Add binding
        → Variable name 은 DB, 데이터베이스는 usage 를 고르고 Add binding
   3. kakao-route 의 Edit code ( </> 모양 ) → 아래 함수 전체를 맨 위에 붙여 넣기
   4. export default { async fetch(request, env …) {  바로 다음 줄에 이 한 줄 넣기
        const stop = await dailyLimit(request, env); if (stop) return stop;
   5. Deploy 단추가 보이면 누르기. Save 만 보이면 Save 뒤에 Deployments › Version History › Deploy version › Deploy

   · 2번을 빼먹거나 데이터베이스가 잠깐 안 되면 세지 않고 지금처럼 동작합니다.
   · 내 사이트에서 온 조회만 셉니다. 다른 사이트의 요청은 원래 코드가 막습니다(403).
   ───────────────────────────────────────────────────────── */
const DAILY_CAP = 950;                                   // 카카오 무료 1,000건 안쪽
const MY_SITE = 'https://ascenascen.github.io';

async function dailyLimit(request, env) {
  const origin = request.headers.get('Origin') || '';
  if (request.method !== 'GET' || origin !== MY_SITE || !env || !env.DB) return null;
  const day = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);        // 한국 날짜
  try {
    await env.DB.prepare('CREATE TABLE IF NOT EXISTS usage (day TEXT PRIMARY KEY, n INTEGER NOT NULL)').run();
    const r = await env.DB.prepare('INSERT INTO usage (day, n) VALUES (?1, 1) ON CONFLICT(day) DO UPDATE SET n = n + 1 RETURNING n').bind(day).first();
    if (r.n === 1) await env.DB.prepare('DELETE FROM usage WHERE day < ?1').bind(day).run();      // 지난 날짜는 지움
    if (r.n <= DAILY_CAP) return null;
  } catch (e) { console.log('하루 조회 수를 세지 못했습니다', e.message); return null; }
  return new Response(JSON.stringify({ code: -10, msg: '하루 조회 수를 넘었습니다' }), {      // 화면이 "한도 도달"로 알아듣는 모양
    status: 400, headers: { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': origin, 'cache-control': 'no-store', vary: 'Origin' } });
}
