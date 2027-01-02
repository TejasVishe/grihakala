"""Give every local script and stylesheet a new ?v= tag, so browsers load the update at once.

Run before each push:  python bump_version.py
Same tag everywhere, so a module (for example store.js) loads once per page.
"""
import re, time, pathlib

root = pathlib.Path(__file__).parent
v = time.strftime("%Y%m%d%H%M")
pat_html = re.compile(r'((?:src|href)="(?:js|css)/[\w.-]+\.(?:js|css))(?:\?v=\w+)?"')
pat_js = re.compile(r'(from "\./(?:js/)?[\w.-]+\.js)(?:\?v=\w+)?"')

changed = []
for p in list(root.glob("*.html")) + list((root / "js").glob("*.js")):
    s = p.read_text(encoding="utf-8")
    n = pat_js.sub(lambda m: f'{m.group(1)}?v={v}"', s)          # module imports (also inline <script type=module> in pages)
    if p.suffix == ".html": n = pat_html.sub(lambda m: f'{m.group(1)}?v={v}"', n)
    if n != s:
        p.write_text(n, encoding="utf-8"); changed.append(p.name)
print("version", v, "->", ", ".join(changed) or "nothing")
