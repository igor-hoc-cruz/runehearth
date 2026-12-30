"""Build the version that goes online: python release.py <empty or earlier output folder>.

The scripts go into a folder named after their content, so a returning browser can never mix two versions,
and the page asks for all of them at once instead of discovering them one after the other.
The version before is kept for pages still in a browser's cache.
"""
import hashlib
import re
import shutil
import sys
from pathlib import Path

SITE = "https://igor-hoc-cruz.github.io/runehearth/"
here, out = Path(__file__).parent, Path(sys.argv[1])
scripts = sorted((here / "js").rglob("*.js"))
version = hashlib.sha256(b"".join(f.read_bytes() for f in [*scripts, here / "style.css"])).hexdigest()[:10]

out.mkdir(parents=True, exist_ok=True)
earlier = sorted((d for d in out.glob("v-*") if d.name != f"v-{version}"), key=lambda d: d.stat().st_mtime)
for old in earlier[:-1]:
    shutil.rmtree(old)
target = out / f"v-{version}"
shutil.copytree(here / "js", target / "js", dirs_exist_ok=True)
shutil.copy(here / "style.css", target)
shutil.copy(here / "share.jpg", out)
(out / ".nojekyll").touch()

preload = "\n".join(f'  <link rel="modulepreload" href="v-{version}/{f.relative_to(here).as_posix()}">' for f in scripts)
share = f"""  <meta property="og:title" content="Runehearth">
  <meta property="og:description" content="A life in a small town, with monsters at the edge of the meadow. Play it in your browser.">
  <meta property="og:type" content="website">
  <meta property="og:url" content="{SITE}">
  <meta property="og:image" content="{SITE}share.jpg">
"""
page = (here / "index.html").read_text(encoding="utf-8")
page = re.sub(r'(href|src)="(style\.css|js/main\.js)"', rf'\1="v-{version}/\2"', page)
page = page.replace("</head>", f"{share}{preload}\n</head>")
assert page.count(f"v-{version}/") == len(scripts) + 2, "index.html no longer names its script and style as expected"
(out / "index.html").write_text(page, encoding="utf-8", newline="\n")
print(f"version {version}: {len(scripts)} scripts in {out}")
