"""crop.py X0 Y0 W H SCALE OUT [STEP]: crop the 3200 px photograph with a labelled pixel grid (3200 coordinates)"""
import sys, os
from PIL import Image, ImageDraw
HERE = os.path.dirname(os.path.abspath(__file__))
x0, y0, w, h = map(int, sys.argv[1:5]); s = float(sys.argv[5]); out = sys.argv[6]
step = int(sys.argv[7]) if len(sys.argv) > 7 else 50
im = Image.open(os.path.join(HERE, "photo3200.png")).convert("RGB").crop((x0, y0, x0 + w, y0 + h))
im = im.resize((int(w * s), int(h * s)), Image.LANCZOS)
d = ImageDraw.Draw(im)
for gx in range((x0 // step + 1) * step, x0 + w, step):
    X = (gx - x0) * s; d.line([X, 0, X, im.height], fill=(255, 0, 0) if gx % (step * 2) == 0 else (255, 160, 0), width=1)
    d.text((X + 2, 2), str(gx), fill=(255, 255, 0))
for gy in range((y0 // step + 1) * step, y0 + h, step):
    Y = (gy - y0) * s; d.line([0, Y, im.width, Y], fill=(255, 0, 0) if gy % (step * 2) == 0 else (255, 160, 0), width=1)
    d.text((2, Y + 2), str(gy), fill=(255, 255, 0))
im.save(os.path.join(HERE, out))
