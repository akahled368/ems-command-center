#!/usr/bin/env python3
"""Inline the app into one HTML file for local review (no server needed). Stdlib only.

Usage: python3 tools/build_preview.py OUTPUT.html
The output contains app code only, never owner data. It is not installable as a PWA.
"""
import re
import sys
from pathlib import Path

WEB = Path(__file__).resolve().parent.parent / "web"


def build():
    page = (WEB / "index.html").read_text(encoding="utf-8")
    page = page.replace("default-src 'self';",
                        "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline';")
    page = re.sub(r'\s*<link rel="(manifest|icon|apple-touch-icon)"[^>]*>', "", page)
    css = (WEB / "css/app.css").read_text(encoding="utf-8")
    page = page.replace('<link rel="stylesheet" href="css/app.css">', "<style>\n" + css + "</style>")
    for src in re.findall(r'<script src="([^"]+)"></script>', page):
        js = (WEB / src).read_text(encoding="utf-8")
        if "</script" in js.lower():
            raise SystemExit("cannot inline %s: contains </script" % src)
        page = page.replace('<script src="%s"></script>' % src, "<script>\n" + js + "</script>")
    return page


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    Path(sys.argv[1]).write_text(build(), encoding="utf-8")
    print("wrote", sys.argv[1])
