"""What of the print stands above its horizon (the lighthouse and the keeper's house), cut out of the print itself, for
the footer's band cut at the waterline (components/kit/Footer.astro, ?cut=water; Jack, November 10, 2026: "let's try
out a version where we put the cut at the water line ... cut it here all the way across").

The print (engrave.py's formentor-live) draws the cape in paper on transparency. With the band's edge at the horizon,
the page above it is paper, so there the same strokes are printed the other way round: the footer lays this strip over
the print as a CSS mask filled with the band's ink, clipped to what stands above the edge. Cut from the 2x print,
losslessly, at the same pixels, so the two halves meet on the line with no seam: the footer places it by the print's
own numbers and the box printed here.

    pipeline/.venv/bin/python tools/print/tower.py [scene=formentor-live]

Reads site/public/print/<scene>.webp and <scene>.json; writes site/public/print/<scene>-above.png and prints the box
(art CSS px: x from the art's centre, width, height from the art's top) that Footer.astro's --print-above-* hold.
"""
import json
import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
PRINT = ROOT / 'site' / 'public' / 'print'
MARGIN = 8  # art px round the ink, and below the horizon (the footer clips at the horizon itself)

scene = sys.argv[1] if len(sys.argv) > 1 else 'formentor-live'
meta = json.loads((PRINT / f'{scene}.json').read_text())
art = Image.open(PRINT / f'{scene}.webp')
w, h = meta['art_css']
s = art.width / w  # 2: the webp is the 2x print
horizon = h - meta['horizon_from_bottom_css']  # art px from the top
alpha = np.array(art.getchannel('A'))
cols = np.where((alpha[: math.floor(horizon * s), :] > 40).any(axis=0))[0]
x0 = math.floor(cols.min() / s) - MARGIN
x1 = math.ceil((cols.max() + 1) / s) + MARGIN
depth = math.ceil(horizon) + MARGIN
strip = art.crop((x0 * s, 0, x1 * s, depth * s))
out = Image.new('LA', strip.size, 255)
out.putalpha(strip.getchannel('A'))  # only the alpha matters (the mask)
out.save(PRINT / f'{scene}-above.png', optimize=True)
print(json.dumps({'file': f'{scene}-above.png', 'x_from_centre': x0 - w / 2, 'width': x1 - x0, 'height': depth, 'px': strip.size}))
