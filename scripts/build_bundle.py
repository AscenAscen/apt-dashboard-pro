#!/usr/bin/env python3
"""화면 파일 묶기 — 접속할 때 받는 파일 수를 줄입니다 (js 60여 개 + css 9개 → 각 1개).

사용법:  저장소 맨 위 폴더에서  python3 scripts/build_bundle.py
  · js/*.js, css/*.css 를 고쳤으면 이걸 한 번 돌려서 나온 js/bundle.js, css/bundle.css, index.html 도 같이 올리세요.
  · 안 돌리면 묶음 파일이 예전 내용이라 고친 게 안 보입니다. (주소 뒤에 ?raw=1 을 붙이면 묶음 없이 원본 파일로 열려서 확인할 수 있어요)
  · 원본 파일 목록은 index.html 의 FILES(js) 와 CSS_FILES(css) 가 기준입니다.
"""
import hashlib, re, subprocess, sys, pathlib

root = pathlib.Path(__file__).resolve().parent.parent
html_p = root / 'index.html'
html = html_p.read_text(encoding='utf-8')

def lst(name):
    m = re.search(r'var ' + name + r'\s*=\s*\[(.*?)\];', html, re.S)
    if not m: sys.exit(f'index.html 에서 {name} 목록을 못 찾았습니다')
    return re.findall(r"'([^']+)'", m.group(1))

js_files = [f for f in lst('FILES') if f.startswith('js/')]
css_files = lst('CSS_FILES')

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

r = subprocess.run(['node', '--check', str(root / 'js' / 'bundle.js')], capture_output=True, text=True)
if r.returncode: sys.exit('bundle.js 문법 오류:\n' + r.stderr)

h = hashlib.sha1((js + css).encode('utf-8')).hexdigest()[:8]
html2 = re.sub(r"(var BUILD\s*=\s*')[^']*(')", r'\g<1>' + h + r'\g<2>', html)
html2 = re.sub(r'(css/bundle\.css\?v=)[0-9a-f]*', r'\g<1>' + h, html2)
html_p.write_text(html2, encoding='utf-8')
print(f'묶음 완료: js {len(js_files)}개 → js/bundle.js ({len(js)//1024}KB), css {len(css_files)}개 → css/bundle.css ({len(css)//1024}KB), 버전 {h}')
