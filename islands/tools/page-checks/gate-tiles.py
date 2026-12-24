# Tiles frames saved by gate.mjs, chosen by scroll position (pipeline/.venv/bin/python; needs Pillow).
# python sel.py <dir> <tag> <out.jpg> <y0> <y1> <stepPx> [crop|full] [cols] [scale]  : frames of a step chosen by scrollY spacing
import sys, glob, os, re
from PIL import Image, ImageDraw, ImageFont
d, tag, out = sys.argv[1:4]; y0, y1, step = map(float, sys.argv[4:7])
crop = sys.argv[7] if len(sys.argv) > 7 else 'full'; cols = int(sys.argv[8]) if len(sys.argv) > 8 else 2
scale = float(sys.argv[9]) if len(sys.argv) > 9 else (0.25 if crop == 'full' else 1)
fs = sorted(f for f in glob.glob(os.path.join(d, '*.jpg')) if tag in os.path.basename(f))
Y = lambda f: int(re.search(r'-y(-?\d+)', f).group(1))
pick, last = [], None
for f in fs:
    y = Y(f)
    if not (min(y0, y1) <= y <= max(y0, y1)): continue
    if last is None or abs(y - last) >= step: pick.append(f); last = y
font = ImageFont.truetype('/System/Library/Fonts/Helvetica.ttc', 24)
tiles = []
for f in pick:
    im = Image.open(f)
    if crop != 'full': im = im.crop(tuple(int(v) for v in crop.split(',')))
    if scale != 1: im = im.resize((round(im.width * scale), round(im.height * scale)), Image.LANCZOS)
    ImageDraw.Draw(im).text((6, 4), f'{os.path.basename(f)[:4]} y{Y(f)}', fill=(255, 70, 70), font=font); tiles.append(im)
w, h = tiles[0].size; rows = (len(tiles) + cols - 1) // cols
sheet = Image.new('RGB', (cols * w + (cols - 1) * 4, rows * h + (rows - 1) * 4), (255, 0, 255))
for i, t in enumerate(tiles): sheet.paste(t, ((i % cols) * (w + 4), (i // cols) * (h + 4)))
sheet.save(out, quality=88); print(out, sheet.size, len(tiles))
