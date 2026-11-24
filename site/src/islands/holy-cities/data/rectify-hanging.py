# Rectify the red hanging off Jack's DSC_6834 (rome-first-20250413-001, 4096 rendition) into a flat texture.
# Usage: pipeline/.venv/bin/python -I rectify-hanging.py <the 4096 rendition> hanging-dsc6834.webp
import sys, numpy as np
from PIL import Image
src, out = sys.argv[1], sys.argv[2]
W, H = 288, 414  # 3.9 by 5.6 m
# corners read at 5x on the 4096 rendition: top-left, top-right, bottom-right, bottom-left
quad = [(845, 641), (1130, 668), (1120, 1066), (850, 1050)]
dst = [(0, 0), (W, 0), (W, H), (0, H)]
# coefficients mapping output (x, y) to input (u, v): u = (a x + b y + c)/(g x + h y + 1)
A, B = [], []
for (x, y), (u, v) in zip(dst, quad):
    A.append([x, y, 1, 0, 0, 0, -u * x, -u * y]); B.append(u)
    A.append([0, 0, 0, x, y, 1, -v * x, -v * y]); B.append(v)
coef = np.linalg.solve(np.array(A, float), np.array(B, float))
im = Image.open(src).convert('RGB')
r = im.transform((W, H), Image.PERSPECTIVE, tuple(coef), resample=Image.BICUBIC)
r.save(out, quality=92, method=6)
a = np.asarray(r).astype(float)
print('field mean', a[int(H*0.3):int(H*0.4), int(W*0.25):int(W*0.4)].reshape(-1,3).mean(0).round(1), 'border mean', a[int(H*0.45):int(H*0.55), 5:25].reshape(-1,3).mean(0).round(1))
