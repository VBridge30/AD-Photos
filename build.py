#!/usr/bin/env python3
"""Generate one page per album from index.html (the template). Run: python3 build.py
Never hand-edit the generated pages; edit index.html / script.js and re-run."""
import re, pathlib
R = pathlib.Path(__file__).parent
BASE = "https://www.vbridge.in/"
ALBUMS = {  # slug: (title, description)
 "monochrome": ("Monochrome, Light and Shadow", "Colour removed, so light, shape and shadow can speak."),
 "unforced": ("The Art of Not Forcing Frames", "No grid, no thirds, no centring. The frame follows the moment, not the rules."),
 "macro": ("Macro", "A closer look at petals, dewdrops and the small worlds in between."),
 "story": ("Story", "Quiet moments that suggest more than they show."),
 "architecture": ("Street and Architecture", "Buildings and the people who pass them: stone, iron, glass, fog and everyday journeys."),
 "abstract": ("Abstract", "Where the subject dissolves into line, colour and feeling."),
 "landscape": ("Landscape", "Mist, water, snow and the long light of the day."),
 "skyshow": ("Sky Show", "Jets, smoke trails and tricolour over the airfield."),
 "ukdrift": ("UK Drift", "Statues, stately halls, tall ships and glass towers across England."),
}
COVER = {"ukdrift": "og/ukdrift.jpg"}  # per-album share image (1200x630); others use the site image
tpl = (R / "index.html").read_text()
def sub(h, pat, new):
    out, n = re.subn(pat, lambda m: new, h, count=1); assert n == 1, pat; return out
for slug, (t, d) in ALBUMS.items():
    h = tpl
    h = sub(h, r"<title>.*?</title>", f"<title>{t} · Aashish Deshpande</title>")
    h = sub(h, r'<meta name="description" content=".*?">', f'<meta name="description" content="{d}">')
    h = sub(h, r'<meta property="og:title" content=".*?">', f'<meta property="og:title" content="{t} · Aashish Deshpande">')
    h = sub(h, r'<meta property="og:description" content=".*?">', f'<meta property="og:description" content="{d}">')
    h = sub(h, r'<meta property="og:url" content=".*?">', f'<meta property="og:url" content="{BASE}{slug}.html">')
    h = sub(h, r'<link rel="canonical" href=".*?">', f'<link rel="canonical" href="{BASE}{slug}.html">')
    if slug in COVER:
        h = sub(h, r'<meta property="og:image" content=".*?">', f'<meta property="og:image" content="{BASE}{COVER[slug]}">')
        h = sub(h, r'<meta property="og:image:width" content=".*?">', '<meta property="og:image:width" content="1200">')
        h = sub(h, r'<meta property="og:image:height" content=".*?">', '<meta property="og:image:height" content="630">')
    (R / f"{slug}.html").write_text(h)
urls = [BASE] + [BASE + s + ".html" for s in ALBUMS]
(R / "sitemap.xml").write_text('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + "".join(f"<url><loc>{u}</loc></url>\n" for u in urls) + "</urlset>\n")
print("built", len(ALBUMS), "pages")

