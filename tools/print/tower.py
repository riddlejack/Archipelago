"""The top of the print's lighthouse, cut out of the print itself, for the part of the tower that stands above the
footer's band (components/kit/Footer.astro, "the tower above the band"; Jack, November 10, 2026: "I like the idea of
the island standing taller than the footer").

The print (engrave.py's formentor-live) draws the lighthouse in paper on transparency. Above the band the page is
paper, so there the same strokes are printed the other way round: the footer lays this strip over the print as a CSS
mask filled with the band's ink, clipped to what stands above the band's edge. Cut from the 2x print, losslessly, at
the same pixels, so the two halves meet with no seam: the footer places it by the print's own numbers.

    pipeline/.venv/bin/python tools/print/tower.py [scene=formentor-live]

Reads site/public/print/<scene>.webp and <scene>.json; writes site/public/print/<scene>-tower.png and prints the box
(art CSS px: x from the art's centre, y from its top) that Footer.astro's --print-tower-* hold.
"""
import json
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
PRINT = ROOT / 'site' / 'public' / 'print'
HALF_W = 28  # art px each side of the lamp: the tower, its gallery and lantern are 26 wide at the gallery
DEPTH = 84  # art px from the art's top: past the band's edge (Footer.astro --print-cut, 72) by a margin

scene = sys.argv[1] if len(sys.argv) > 1 else 'formentor-live'
meta = json.loads((PRINT / f'{scene}.json').read_text())
art = Image.open(PRINT / f'{scene}.webp')
w, h = meta['art_css']
s = art.width / w  # 2: the webp is the 2x print
lamp_x = meta['lamp_from_bottom_centre_css'][0]
x0 = w / 2 + lamp_x - HALF_W
box = (round(x0 * s), 0, round((x0 + 2 * HALF_W) * s), round(DEPTH * s))
strip = art.crop(box)
# only the alpha matters (the mask); keep it whole and white
alpha = strip.getchannel('A')
out = Image.new('LA', strip.size, 255)
out.putalpha(alpha)
out.save(PRINT / f'{scene}-tower.png', optimize=True)
print(json.dumps({'file': f'{scene}-tower.png', 'x_from_centre': x0 - w / 2, 'width': 2 * HALF_W, 'height': DEPTH, 'px': strip.size}))
