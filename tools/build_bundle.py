#!/usr/bin/env python3
"""화면 파일 묶기 — 접속할 때 받는 파일 수를 줄입니다 (js 60여 개 + css 9개 → 각 1개).

GitHub 에 올리면 자동으로 돕니다 (.github/workflows/update.yml) → 묶음 파일을 직접 만들어 올리지 않아도 됩니다.
직접 해 보려면:  저장소 맨 위 폴더에서  python3 tools/build_bundle.py
  · js/config.js · js/data.js · js/owner.js 처럼 묶지 않는 파일에도 ?v=지문 을 붙입니다 → 새 화면과 옛 파일이 섞이지 않게.
  · (주소 뒤에 ?raw=1 을 붙이면 묶음 없이 원본 파일로 열려서 확인할 수 있어요)
  · 원본 파일 목록은 index.html 의 FILES(js) 와 CSS_FILES(css) 가 기준입니다.
"""
import hashlib, os, re, shutil, subprocess, sys, pathlib

root = pathlib.Path(__file__).resolve().parent.parent
html_p = root / 'index.html'
html = html_p.read_text(encoding='utf-8')

def lst(name):
    m = re.search(r'var ' + name + r'\s*=\s*\[(.*?)\];', html, re.S)
    if not m: sys.exit(f'index.html 에서 {name} 목록을 못 찾았습니다')
    return re.findall(r"'([^']+)'", m.group(1))

js_all = [f for f in lst('FILES') if f.startswith('js/')]
css_files = lst('CSS_FILES')

# 처음 열 때 받는 큰 탭 (index.html 의 window.LAZY_JS) → 묶음에서 빼고 js/lazy-탭이름.js 로 따로
m = re.search(r'window\.LAZY_JS\s*=\s*\{(.*?)\};', html, re.S)
lazy = {k: re.findall(r"'([^']+)'", v) for k, v in re.findall(r"(\w+)\s*:\s*\[([^\]]*)\]", m.group(1))} if m else {}
lazy_set = {f for fs in lazy.values() for f in fs}
js_files = [f for f in js_all if f not in lazy_set]

def terser_cmd():
    """코드 압축 도구(terser) 찾기 — 없으면 압축 없이 묶기만 (기능은 같고 파일만 조금 큼)"""
    if '--no-min' in sys.argv: return None
    if os.environ.get('TERSER'): return [os.environ['TERSER']]
    if shutil.which('terser'): return ['terser']
    if shutil.which('npx'):
        r = subprocess.run(['npx', '--no-install', 'terser', '--version'], capture_output=True, text=True)
        if r.returncode == 0: return ['npx', '--no-install', 'terser']
    return None
TERSER = terser_cmd()

def minify(path):
    """빈칸·설명글을 빼고 안쪽 이름만 짧게 (전역 이름은 그대로 → 다른 파일·HTML 에서 부르는 이름이 안 바뀜)"""
    if not TERSER: return
    tmp = str(path) + '.min'
    r = subprocess.run(TERSER + [str(path), '-c', 'keep_fnames=true,keep_classnames=true', '-m', 'keep_fnames=true,keep_classnames=true',
                                 '--ecma', '2020', '-o', tmp], capture_output=True, text=True)
    if r.returncode: print('압축 실패 → 압축 없이 둠:', r.stderr[:300]); return
    os.replace(tmp, path)

def cat(files, sep):
    out = []
    for f in files:
        t = (root / f).read_text(encoding='utf-8')
        out.append(f'/* ===== {f} ===== */\n' + t.rstrip() + sep)
    return '\n'.join(out)

js = cat(js_files, '\n;')
css = cat(css_files, '')
(root / 'js').joinpath('bundle.js').write_text(js, encoding='utf-8')
(root / 'css').joinpath('bundle.css').write_text(css, encoding='utf-8')
# 버전 = 원본 js 전부 + css (transit.js 처럼 따로 받는 파일도 들어감. 자동으로 만든 파일은 뺌)
made = re.compile(r'^(bundle|m-core|lazy-.*)\.js$')
hh = hashlib.sha1()
for p in sorted((root / 'js').glob('*.js')):
    if not made.match(p.name): hh.update(p.name.encode() + b'\0' + p.read_bytes())
hh.update((css + repr(js_files) + repr(lazy)).encode('utf-8'))
h = hh.hexdigest()[:8]
for old in (root / 'js').glob('lazy-*.js'): old.unlink()          # 예전 탭 묶음 정리
outs = [root / 'js' / 'bundle.js']
for name, files in lazy.items():
    src = f"if (window.staleBuild && window.staleBuild('{h}')) throw new Error('새 버전으로 다시 엽니다');\n" + cat(files, '\n;')
    (root / 'js' / f'lazy-{name}.js').write_text(src, encoding='utf-8'); outs.append(root / 'js' / f'lazy-{name}.js')

for o in outs:
    r = subprocess.run(['node', '--check', str(o)], capture_output=True, text=True)
    if r.returncode: sys.exit(f'{o.name} 문법 오류:\n' + r.stderr)
    minify(o)
    r = subprocess.run(['node', '--check', str(o)], capture_output=True, text=True)
    if r.returncode: sys.exit(f'{o.name} 압축 뒤 문법 오류:\n' + r.stderr)

html2 = re.sub(r"(var BUILD\s*=\s*')[^']*(')", r'\g<1>' + h + r'\g<2>', html)
html_p.write_text(html2, encoding='utf-8')
for page in ['index.html', 'm.html', 'satellite.html', '3d.html']:            # <script src="js/data.js"> → js/data.js?v=그 파일 지문
    p = root / page
    if not p.exists(): continue
    s = p.read_text(encoding='utf-8')
    s2 = re.sub(r'(<script src=")(js/[\w.-]+\.js)(?:\?v=[0-9a-f]*)?(")', lambda m: m[1] + m[2] + '?v=' + hashlib.sha1((root / m[2]).read_bytes()).hexdigest()[:8] + m[3] if (root / m[2]).exists() else m[0], s)
    if s2 != s: p.write_text(s2, encoding='utf-8')
size = lambda p: p.stat().st_size // 1024
print(f'묶음 완료: js {len(js_files)}개 → js/bundle.js ({size(outs[0])}KB{", 압축" if TERSER else ", 압축 안 함"}) · 처음 열 때 받는 탭 {len(lazy)}개 '
      f'({", ".join(f"lazy-{n}.js {size(root / "js" / f"lazy-{n}.js")}KB" for n in lazy)}), css {len(css_files)}개 → css/bundle.css ({len(css)//1024}KB), 버전 {h}')
