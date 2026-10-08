# The frames motion.mjs saved, differenced: for each step the mean absolute change from the frame before
# (0..255), and a contact sheet. A pop is one step far above its neighbours; a steady move is a level run.
#   python3 motion.py <dir of frames> [<sheet.jpg> [<columns> [<every nth>]]]
import sys, glob, os
import numpy as np
from PIL import Image

d = sys.argv[1]
files = sorted(glob.glob(os.path.join(d, '[0-9][0-9][0-9]-*.jpg')))
prev = None
vals = []
for f in files:
    a = np.asarray(Image.open(f).convert('RGB'), np.float32)
    if prev is not None and prev.shape == a.shape:
        diff = np.abs(a - prev)
        vals.append((os.path.basename(f), float(diff.mean()), float((diff.max(2) > 40).mean() * 100)))
    prev = a
med = float(np.median([v[1] for v in vals])) if vals else 0
for name, m, big in vals:
    print(f'{name:28s} mean change {m:6.2f}   pixels changed by more than 40: {big:5.2f}%   {"<-- " + format(m / med, ".1f") + " x the median step" if med and m > 2.2 * med else ""}')
if len(sys.argv) > 2:
    cols = int(sys.argv[3]) if len(sys.argv) > 3 else 4
    nth = int(sys.argv[4]) if len(sys.argv) > 4 else 1
    pick = files[::nth]
    w, h = 500, 300
    rows = (len(pick) + cols - 1) // cols
    sheet = Image.new('RGB', (cols * (w + 4), rows * (h + 4)), (255, 0, 255))
    for k, f in enumerate(pick):
        sheet.paste(Image.open(f).convert('RGB').resize((w, h), Image.LANCZOS), ((k % cols) * (w + 4), (k // cols) * (h + 4)))
    sheet.save(sys.argv[2], quality=86)
    print('sheet', sys.argv[2], sheet.size, 'frames', [os.path.basename(f) for f in pick])
