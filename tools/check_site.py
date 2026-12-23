#!/usr/bin/env python3
"""올리기 전 자동 검사 — GitHub 에 파일을 올릴 때마다 .github/workflows/update.yml 이 돌립니다.

  python3 tools/check_site.py          원본 검사 (묶기 전)
  python3 tools/check_site.py _site    실제로 사이트에 나갈 폴더 검사 (모은 뒤)

문제가 하나라도 있으면 배포를 멈춥니다 → 사이트는 이전 버전 그대로 열립니다.
"""
import json, os, pathlib, re, subprocess, sys

final = len(sys.argv) > 1
root = pathlib.Path(sys.argv[1] if final else pathlib.Path(__file__).resolve().parent.parent).resolve()
bad = []
def err(m): bad.append(m)
read = lambda p: p.read_text(encoding='utf-8', errors='replace')

PAGES = ['index.html', 'm.html', '3d.html', 'satellite.html']
MADE = re.compile(r'^(bundle|m-core|lazy-[\w-]+)\.js$')          # 자동으로 만들어지는 파일
OPTIONAL = {'js/collector.js'}                                 # 없어도 되는 파일 (수집 버튼 본체는 Firebase 에 있음)
need = {}                                                         # 파일 → 그 파일을 쓰는 곳
def want(f, who):
    if f not in OPTIONAL: need.setdefault(f, who)

for f in PAGES + ['manifest.json', 'manifest-m.json', 'sw.js', 'css/m.css']: want(f, '사이트 기본 파일')

def names(html, var):
    m = re.search(r'var ' + var + r'\s*=\s*\[(.*?)\];', html, re.S)
    return re.findall(r"'([^']+)'", m.group(1)) if m else None

REF = re.compile(r"""["'`]((?:js|css|lib|icons|fonts)/[\w./-]+\.(?:js|css|png|svg|ico|woff2?))(?=["'`?])""")
def strip(s): return re.sub(r'/\*.*?\*/', '', re.sub(r'<!--.*?-->', '', s, flags=re.S), flags=re.S)
def code_only(s): return '\n'.join(l for l in strip(s).split('\n') if not l.lstrip().startswith('//'))

for page in PAGES:
    p = root / page
    if not p.exists(): continue
    s = read(p)
    if '</html>' not in s[-400:].lower(): err(f'{page} 끝부분이 잘렸어요 (다시 올려 주세요)')
    for f in REF.findall(code_only(s)): want(f, page)
    for v in {'index.html': ['FILES', 'CSS_FILES'], 'm.html': ['M_CORE', 'M_APP']}.get(page, []):
        if names(s, v) is None: err(f'{page} 에서 {v} 목록을 못 찾았어요')
    if page == 'index.html':
        m = re.search(r'window\.LAZY_JS\s*=\s*\{(.*?)\};', s, re.S)
        for k in (re.findall(r'(\w+)\s*:\s*\[', m.group(1)) if m else []): want(f'js/lazy-{k}.js', '탭 파일')
for p in sorted((root / 'js').glob('*.js')) if (root / 'js').is_dir() else []:
    if MADE.match(p.name): continue
    for f in REF.findall(code_only(read(p))): want(f, 'js/' + p.name)
for mf in ['manifest.json', 'manifest-m.json']:
    p = root / mf
    if not p.exists(): continue
    try: j = json.loads(read(p))
    except ValueError as e: err(f'{mf} 내용이 깨졌어요: {e}'); continue
    for i in j.get('icons', []): want(i['src'], mf)
    want(j.get('start_url', './').split('?')[0].lstrip('./') or 'index.html', mf)

for f, who in sorted(need.items()):
    p = root / f
    if not final and MADE.match(p.name) or not final and f == 'css/bundle.css': continue       # 조금 뒤 자동으로 만듦
    if not p.exists(): err(f'{f} 파일이 없어요 ({who} 에서 씀)')
    elif p.stat().st_size == 0: err(f'{f} 파일이 비어 있어요')

SECRET = re.compile(r'github_pat_\w{30,}|\bghp_\w{30,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|\b\d{8,10}:AA[\w-]{32,}')
for p in sorted(root.rglob('*')):
    if '.git' in p.relative_to(root).parts or not p.is_file() or p.suffix not in ('.js', '.css', '.html', '.json', '.py', '.yml', '.md', '.txt'): continue
    rel, s = p.relative_to(root).as_posix(), read(p)
    if re.search(r'^(<{7} |>{7} )', s, re.M): err(f'{rel} 에 합치다 만 표시(<<<<<<<)가 남아 있어요')
    if SECRET.search(s): err(f'{rel} 에 비밀 열쇠(토큰)로 보이는 글자가 있어요. 지우고, 그 열쇠는 새로 발급받으세요')
    if p.suffix == '.js' and not rel.startswith('lib/'):
        r = subprocess.run(['node', '--check', str(p)], capture_output=True, text=True)
        if r.returncode: err(f'{rel} 문법 오류: ' + ' / '.join(x.strip() for x in r.stderr.split('\n')[:5] if x.strip())[:300].replace(str(root), ''))

title = '사이트에 나갈 파일 검사' if final else '원본 파일 검사'
out = os.environ.get('GITHUB_STEP_SUMMARY')
if bad:
    lines = [f'## ❌ {title}: 문제 {len(bad)}개 — 배포를 멈췄어요', '', '사이트는 **이전 버전 그대로** 열립니다. 아래를 고쳐 다시 올리면 됩니다.', ''] + ['- ' + b for b in bad]
    for b in bad: print('::error::' + b.replace('\n', ' '))
else:
    lines = [f'✅ {title}: 이상 없음 (파일 {len(need)}개 확인)']
print('\n'.join(lines))
if out:
    with open(out, 'a', encoding='utf-8') as f: f.write('\n'.join(lines) + '\n\n')
sys.exit(1 if bad else 0)
