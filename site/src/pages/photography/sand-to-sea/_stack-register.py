"""The lighthouse stack's four frames registered to the edited composite (the composite is a tighter crop of them).
Run from the repo root with the pipeline's venv (OpenCV: pipeline/requirements-register.txt):
  pipeline/.venv/bin/python site/src/pages/photography/sand-to-sea/_stack-register.py
Reads the largest renditions in site/public/photos/, writes _stack-registration.json beside this file.
Method (as pipeline/register.py): SIFT features, Lowe's ratio test (0.75), a RANSAC similarity (scale, turn, shift;
3 px). The composite's frame in each source frame is given as the box _Stack.astro lays the frame out with: the
frame's width, height, left and top as shares of the composite's box, and the turn in degrees (about the box's
top left). Headlights, stars and water differ between the frames and are outliers: the fit follows the rock."""
import json
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

HERE = Path(__file__).parent
PHOTOS = HERE.parents[3] / 'public' / 'photos'
FINAL = 'mallorca-20250406-013'
FRAMES = ['mallorca-20250406-012', 'mallorca-20250406-014', 'mallorca-20250406-015', 'mallorca-20250406-016']


def load(pid):
    f = sorted((PHOTOS / pid).glob('*.webp'), key=lambda p: int(p.stem))[-1]
    return np.asarray(Image.open(f).convert('L')), f.name


fin, fname = load(FINAL)
H, W = fin.shape
sift = cv2.SIFT_create(8000)
kf, df = sift.detectAndCompute(fin, None)
out = {'$comment': 'Written by _stack-register.py; do not edit by hand.', 'final': FINAL, 'rendition': fname,
       'method': 'SIFT, ratio test 0.75, RANSAC similarity (3 px)', 'frames': {}}
for pid in FRAMES:
    im, name = load(pid)
    h, w = im.shape
    k, d = sift.detectAndCompute(im, None)
    good = [m for m, n in cv2.BFMatcher().knnMatch(d, df, k=2) if m.distance < 0.75 * n.distance]
    src = np.float32([k[m.queryIdx].pt for m in good])
    dst = np.float32([kf[m.trainIdx].pt for m in good])
    M, inl = cv2.estimateAffinePartial2D(src, dst, method=cv2.RANSAC, ransacReprojThreshold=3)
    inl = inl.ravel().astype(bool)
    err = np.sqrt(np.mean(np.sum((src[inl] @ M[:, :2].T + M[:, 2] - dst[inl]) ** 2, axis=1)))
    s = float(np.hypot(M[0, 0], M[1, 0]))
    turn = float(np.degrees(np.arctan2(M[1, 0], M[0, 0])))
    out['frames'][pid] = {
        'width': round(s * w / W, 6), 'height': round(s * h / H, 6), 'left': round(float(M[0, 2]) / W, 6), 'top': round(float(M[1, 2]) / H, 6),
        'turn_deg': round(turn, 4), 'scale': round(s, 6), 'inliers': int(inl.sum()), 'matches': len(good), 'rms_px': round(float(err), 3),
    }
    print(pid, out['frames'][pid])
(HERE / '_stack-registration.json').write_text(json.dumps(out, indent=1) + '\n')
