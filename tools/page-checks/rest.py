import sys, json, os
import numpy as np
from PIL import Image
d = sys.argv[1]
L = json.load(open(os.path.join(d, 'list.json')))
bands = [(0, 300), (300, 600), (600, 900), (900, 1200)]
x0, x1 = (int(sys.argv[2]), int(sys.argv[3])) if len(sys.argv) > 3 else (380, 1960)
R = 24
print(d.split('/')[-1], 'rAF', L['prof'], 'presented', L['presented'], 'cols', x0, x1)
allv = []
for e in L['list']:
    m = np.asarray(Image.open(os.path.join(d, 'm-%d.jpg' % e['i'])).convert('L'), dtype=np.float32)
    r = np.asarray(Image.open(os.path.join(d, 'r-%d.jpg' % e['i'])).convert('L').resize((m.shape[1], m.shape[0])), dtype=np.float32)
    base = e['y'] - e['restY']  # rest page may be rounded
    row = []
    for (b0, b1) in bands:
        mm = m[b0 + R:b1 - R, x0:x1]
        if mm.std() < 3: row.append('flat'); continue
        errs = []
        for dy in range(-R, R + 1):
            rr = r[b0 + R + dy:b1 - R + dy, x0:x1]
            errs.append(np.abs(mm - rr).mean())
        k = int(np.argmin(errs)); sub = 0.0
        if 0 < k < len(errs) - 1:
            a, b, c = errs[k - 1], errs[k], errs[k + 1]
            den = a - 2 * b + c
            sub = 0.5 * (a - c) / den if den > 1e-6 else 0
        v = (k - R) + sub + base
        row.append('%+.1f(%.1f/%.1f)' % (v, errs[k], errs[R])); allv.append(abs(v))
    print(' y %7.1f' % e['y'], ' '.join(row))
if allv: print(' |trail| median %.2f worst %.2f px   (shift that best matches rest; in brackets: residual at best / at zero shift)' % (np.median(allv), max(allv)))
