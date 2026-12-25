#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""올리기 전 점검 — 실제 브라우저(크롬)로 모든 탭을 한 번씩 열어 보고, 화면 코드에서 오류가 나면 배포를 멈춤 (2026.12.24)

  · PC 화면(index.html)의 모든 탭과 휴대폰 화면(m.html)의 모든 화면·창을 차례로 엽니다. 기록이 없는 처음 온 사람 상태와, 단지 몇 곳을 담은 상태 두 번
  · 멈추는 경우: 우리 코드(js/…)에서 잡히지 않은 오류가 났거나, 탭이 아무것도 그리지 못했을 때
  · 멈추지 않는 경우: 카카오맵·Google·네이버처럼 밖에 있는 서비스가 안 열린 것, 자료 저장소가 잠깐 느린 것, 이 점검 도구 자체를 준비하지 못한 것 (경고만 남김)

사용:  python3 tools/smoke.py _site             (배포 때 자동으로 실행)
       python3 tools/smoke.py . --data ../data  (자료를 내 폴더에서 읽어 시험)"""
import http.server, json, os, re, sys, threading, time, urllib.parse

ROOT = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 and not sys.argv[1].startswith('--') else '_site')
LOCAL = os.path.abspath(sys.argv[sys.argv.index('--data') + 1]) if '--data' in sys.argv else None
SUMMARY = os.environ.get('GITHUB_STEP_SUMMARY')
SKIP_HOST = re.compile(r'kakao|daum|google|gstatic|firebase|naver|vworld|jsdelivr|cdnjs|unpkg|workers\.dev')
OUTSIDE = re.compile(r'kakao|firebase|google|Failed to fetch|NetworkError|Load failed|net::|AbortError|시간 초과|불러오지 못|timeout', re.I)      # 바깥 서비스·연결 문제로 보는 글
SEED = r"""() => { const S = [['11710','가락동|913|헬리오시티',84,'서울특별시','송파구',2018],['11710','신천동|17|파크리오',84,'서울특별시','송파구',2008],['41173','호계동|1287|평촌더샵아이파크',84,'경기도','안양시 동안구',2019],['41173','평촌동|899|향촌롯데',84,'경기도','안양시 동안구',1993]];
  Tracking.add(S.map(([code, key, g, sido, sgg, y]) => ({ id: `${code}|${key}#${g}`, code, key, g, sido, sgg, buildYear: y, ...Data.parseKey(key) })), '점검', true);
  const n = new Date(), ym = n.getFullYear() * 100 + n.getMonth() + 1; Tracking.all().forEach((x, i) => Tracking.setQuote(x.id, ym, { s: 150000 + i * 10000, r: 80000 + i * 1000 }));
  Store.set('apt.lastRegion', { sido: '경기도', code: '41173' }); Store.set('apt.rules.v1', { on: 1, n: 2 }); }"""


def serve():
    class H(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *a, **k): super().__init__(*a, directory=ROOT, **k)
        def log_message(self, *a): pass
    http.server.ThreadingHTTPServer.handle_error = lambda *a: None
    s = http.server.ThreadingHTTPServer(('127.0.0.1', 0), H); threading.Thread(target=s.serve_forever, daemon=True).start()
    return 'http://127.0.0.1:%d' % s.server_port


def out(line):
    print(line, flush=True)
    if SUMMARY: open(SUMMARY, 'a', encoding='utf-8').write(line + '\n')


def main():
    try:
        from playwright.sync_api import sync_playwright
    except Exception as e:  # noqa: BLE001
        print('::warning::탭 점검 도구가 없어 이번에는 건너뜁니다 (%s)' % e); return 0
    base, bad, warn, seen, t0 = serve(), [], [], 0, time.time()

    def route(r):
        u = r.request.url; h = urllib.parse.urlparse(u)
        if u.startswith(base): return r.continue_()
        if LOCAL and '/apt-data/data/' in u:
            p = os.path.join(LOCAL, urllib.parse.unquote(h.path.split('/apt-data/data/', 1)[1]))
            return r.fulfill(path=p, headers={'access-control-allow-origin': '*'}) if os.path.isfile(p) else r.fulfill(status=404, body='', headers={'access-control-allow-origin': '*'})
        return r.abort() if SKIP_HOST.search(h.netloc) or LOCAL else r.continue_()

    with sync_playwright() as p:
        b = None
        for kw in ({'channel': 'chrome'}, {'executable_path': '/usr/bin/google-chrome'}, {}):
            try: b = p.chromium.launch(**kw); break
            except Exception as e: err = e  # noqa: BLE001
        if not b: print('::warning::크롬을 열지 못해 탭 점검을 건너뜁니다 (%s)' % str(err).split('\n')[0]); return 0

        def visit(name, mobile, seed):
            nonlocal seen
            c = b.new_context(viewport={'width': 390, 'height': 844} if mobile else {'width': 1440, 'height': 900}, is_mobile=mobile, has_touch=mobile, locale='ko-KR', timezone_id='Asia/Seoul'); c.route('**/*', route)
            pg = c.new_page(); cur = ['처음 화면']
            def onerr(e):
                t, st = str(e), getattr(e, 'stack', '') or ''
                ours = '/js/' in st or '/m.html' in st or '/index.html' in st
                (bad if ours and not OUTSIDE.search(t) else warn).append('%s › %s: %s%s' % (name, cur[0], t.split('\n')[0][:200], (' — ' + re.sub(r'https?://[^/]+/', '', st.split('\n')[1].strip())[:120]) if len(st.split('\n')) > 1 else ''))
            pg.on('pageerror', onerr); pg.on('dialog', lambda d: d.dismiss())
            try: pg.goto(base + ('/m.html' if mobile else '/index.html'), wait_until='domcontentloaded', timeout=60000); pg.wait_for_function("typeof Store !== 'undefined' && typeof Tracking !== 'undefined' && typeof Data !== 'undefined'", timeout=60000)
            except Exception as e: bad.append('%s › 처음 화면이 열리지 않음: %s' % (name, str(e).split('\n')[0][:160])); c.close(); return  # noqa: BLE001
            pg.wait_for_timeout(3000)
            if seed: pg.evaluate(SEED); pg.reload(wait_until='domcontentloaded'); pg.wait_for_function("typeof Tracking !== 'undefined'", timeout=60000); pg.wait_for_timeout(2500)
            if not mobile:
                for t in pg.evaluate("[...document.querySelectorAll('#tabs button[data-tab]')].map(b => [b.dataset.tab, b.textContent.trim().replace(/\\s*\\d+$/, '')])"):
                    cur[0] = t[1] or t[0]; seen += 1
                    try:
                        pg.evaluate("(t) => App.showTab(t, { exact: true })", t[0]); pg.wait_for_timeout(1400)
                        for _ in range(12):                    # 자료가 늦게 오면 24초까지 기다려 봄
                            ok = pg.evaluate("(t) => { const e = document.getElementById('tab-' + t); return !e || e.hidden || e.innerText.trim().length > 5 || !!e.querySelector('canvas, svg, iframe, img') }", t[0])
                            if ok: break
                            pg.wait_for_timeout(2000)
                        if not ok: bad.append('%s › %s: 탭이 비어 있음' % (name, cur[0]))
                    except Exception as e: bad.append('%s › %s: %s' % (name, cur[0], str(e).split('\n')[0][:200]))  # noqa: BLE001
                cur[0] = '단지 한 장 요약'
                if seed: pg.evaluate("() => { const x = Tracking.all()[0]; CxView.open(x.id) }"); pg.wait_for_timeout(2500)
            else:
                for s in pg.evaluate("M.SCREENS.concat(M.pool().filter(p => !p.act)).map(s => s.id).filter((x, i, a) => a.indexOf(x) === i)"):
                    cur[0] = s; seen += 1; pg.evaluate("(s) => M.go(s)", s); pg.wait_for_timeout(1500)
                for s in pg.evaluate("M.pool().filter(p => p.act && p.id !== 'land').map(p => p.id)"):
                    cur[0] = s + ' 창'; seen += 1; pg.evaluate("(s) => M.runAct(s)", s); pg.wait_for_timeout(1500); pg.evaluate("() => history.back()"); pg.wait_for_timeout(400)
            cur[0] = '마지막 화면'; pg.wait_for_timeout(1200); c.close()
        try:
            for a in (('PC(처음 온 사람)', False, False), ('PC', False, True), ('휴대폰', True, True)): visit(*a)
        except Exception as e:  # noqa: BLE001 — 점검 도구 자체의 문제로 배포를 막지 않음
            print('::warning::탭 점검을 끝까지 하지 못했습니다: %s' % str(e).split('\n')[0]); warn.append('점검 도구: ' + str(e).split('\n')[0][:200])
        b.close()
    bad, warn = list(dict.fromkeys(bad)), list(dict.fromkeys(warn))
    out('## 탭 점검: %s — 화면 %d번 열어 봄 (%d초)' % ('❌ 문제 %d개' % len(bad) if bad else '✅ 이상 없음', seen, time.time() - t0))
    for x in bad[:40]: out('- ❌ ' + x)
    if bad: out('\n위 문제 때문에 배포를 멈췄습니다. 사이트는 이전 버전 그대로 열려요. 이 글을 복사해 보내 주시면 고쳐 드릴 수 있어요. 급하면 Actions → Run workflow 에서 "탭 점검 건너뛰기"를 체크하고 배포하세요.')
    for x in warn[:15]: out('- ⚠ (참고) ' + x)
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main())
