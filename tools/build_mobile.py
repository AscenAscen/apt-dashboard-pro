#!/usr/bin/env python3
"""휴대폰 새 화면(m.html) 파일 묶기 — 2026.12

GitHub 에 올리면 자동으로 돕니다. 직접 해 보려면:  python3 tools/build_mobile.py
  · m.html 의 M_CORE 목록(기록·동기화 공통 파일)을 순서대로 이어 붙여 js/m-core.js 하나로 만듭니다 (terser 가 있으면 압축).
  · M_APP(js/m-shell.js 등) 과 css/m.css 는 그대로 두고, 이 파일들 내용으로 만든 지문을 m.html 의 MBUILD 에 적습니다.
    → 파일을 고쳐 올리면 주소(?v=지문)가 바뀌어 휴대폰이 새 파일을 받습니다.
  · js/tracking.js 처럼 M_CORE 에 든 파일을 고쳐 올리면 GitHub 가 js/m-core.js 와 MBUILD 를 새로 만듭니다.
    (PC 묶음은 tools/build_bundle.py 가 따로 만듭니다)
"""
import hashlib, os, re, shutil, subprocess, sys, pathlib

root = pathlib.Path(__file__).resolve().parent.parent
html_p = root / 'm.html'
html = html_p.read_text(encoding='utf-8')

def lst(name):
    m = re.search(r'var ' + name + r'\s*=\s*\[(.*?)\];', html, re.S)
    if not m: sys.exit(f'm.html 에서 {name} 목록을 못 찾았습니다')
    return re.findall(r"'([^']+)'", m.group(1))

core, app = lst('M_CORE'), lst('M_APP')

def terser():
    if '--no-min' in sys.argv: return None
    if os.environ.get('TERSER'): return [os.environ['TERSER']]
    if shutil.which('terser'): return ['terser']
    return None
T = terser()

h = hashlib.sha256()
parts = []
for f in core:
    src = (root / f).read_text(encoding='utf-8')
    h.update(f.encode() + b'\0' + src.encode())
    parts.append(f'/* ===== {f} ===== */\n{src}\n;')
for f in app + ['css/m.css']:
    h.update(f.encode() + b'\0' + (root / f).read_bytes())
joined = '\n'.join(parts)
out = root / 'js' / 'm-core.js'
if T:
    tmp = root / 'js' / '.m-core.tmp.js'
    tmp.write_text(joined, encoding='utf-8')
    r = subprocess.run(T + [str(tmp), '-c', '-m', '--comments', 'false', '-o', str(out)], capture_output=True, text=True)
    tmp.unlink()
    if r.returncode != 0: sys.exit('압축 실패: ' + r.stderr[:500])
else:
    out.write_text(joined, encoding='utf-8')
ver = h.hexdigest()[:8]
html = re.sub(r"var MBUILD = '[^']*';", f"var MBUILD = '{ver}';", html)
html_p.write_text(html, encoding='utf-8')
print(f'js/m-core.js {out.stat().st_size // 1024}KB ({len(core)}개 파일{" · 압축" if T else ""}) · MBUILD={ver}')
