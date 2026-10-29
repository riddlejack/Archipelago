"""Wyoming's island (the bend) as the sound hears it: a 4 m field over the cut of what is near each point, for the
spatial mix (site/src/sound/scenes/wyoming.ts). Jack, October 29, 2026: each vantage should have its own sound: far out, by the river, among the brush, on the water.

Reads the bend's own sheets (site/public/_islands/wyoming/bend: wet.png, sage.png, willow.png, trees.bin, surface0.bin,
bed.bin) and writes site/public/_sound/wyoming-bend-field.bin: 176 x 176 samples on the cut (east -2130..-1430, north
1080..1780, every 4 m; row j is east, column i is north, as the sheets), five uint8 channels interleaved:
  0  distance to the river's water, m / 2 (to 510 m)
  1  sage share within 10 m (the sage mask's mean over a 20 m square), x 255
  2  tree canopy share within 15 m (trees.bin's crowns, conifer, deciduous and willow, and the willow mask), x 255
  3  the water's surface where the point is wet, (m + 50) x 10, else 0
  4  the ground (bed.bin, the modelled river bed under the water), (m + 50) x 5
Run: python3 tools/sound/wyoming_field.py (numpy and Pillow)."""
import json
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
BEND = ROOT / 'site' / 'public' / '_islands' / 'wyoming' / 'bend'
OUT = ROOT / 'site' / 'public' / '_sound' / 'wyoming-bend-field.bin'

CUT = {'west': -2130.0, 'south': 1080.0, 'size': 700.0}
CELL = 4.0
N = int(CUT['size'] / CELL) + 1  # 176


def sheet(name):
    meta = json.loads((BEND / f'{name}.json').read_text())
    raw = np.fromfile(BEND / meta['bin'] if 'bin' in meta else BEND / f'{name}.bin', dtype='<u2')
    a = raw.reshape(meta['height'], meta['width']).astype(np.float64) * meta['step_m'] + meta['min_m']
    return a, meta['rect_en_m'], meta['cell_m'][0]


def mask(name):
    return np.asarray(Image.open(BEND / f'{name}.png'), dtype=np.float64) / 255.0


def box_mean(a, r):
    """Mean over a (2r+1)-cell square, edges clamped (cumulative sums)."""
    p = np.pad(a, r + 1, mode='edge')
    c = p.cumsum(0).cumsum(1)
    n = 2 * r + 1
    s = c[n:, n:] - c[:-n, n:] - c[n:, :-n] + c[:-n, :-n]
    return s[: a.shape[0], : a.shape[1]] / (n * n)


def sample(a, rect, cell, east, north):
    """Bilinear at (east, north) arrays from a sheet laid row = east, column = north."""
    fj = np.clip((east - rect['west']) / cell, 0, a.shape[0] - 1.001)
    fi = np.clip((north - rect['south']) / cell, 0, a.shape[1] - 1.001)
    j, i = np.floor(fj).astype(int), np.floor(fi).astype(int)
    tj, ti = fj - j, fi - i
    return (a[j, i] * (1 - tj) * (1 - ti) + a[j + 1, i] * tj * (1 - ti) + a[j, i + 1] * (1 - tj) * ti + a[j + 1, i + 1] * tj * ti)


east = CUT['west'] + CELL * np.arange(N)
north = CUT['south'] + CELL * np.arange(N)
E, Nn = np.meshgrid(east, north, indexing='ij')
GROUND_RECT = {'west': -2150.0, 'south': 1060.0}

# the water: wet.png (the lidar's water edge), its points every 2 m, and each field point's distance to the nearest
wet = mask('wet')
w2 = wet[::4, ::4] > 0.5
we = GROUND_RECT['west'] + 2.0 * np.nonzero(w2)[0]
wn = GROUND_RECT['south'] + 2.0 * np.nonzero(w2)[1]
pts = np.stack([E.ravel(), Nn.ravel()], 1)
dist = np.empty(len(pts))
for k in range(0, len(pts), 2048):
    q = pts[k : k + 2048]
    d2 = (q[:, :1] - we[None, :]) ** 2 + (q[:, 1:] - wn[None, :]) ** 2
    dist[k : k + 2048] = np.sqrt(d2.min(1))
inwet = sample(wet, GROUND_RECT, 0.5, E, Nn).ravel() > 0.5
dist[inwet] = 0
dist = dist.reshape(N, N)

# the sage within 10 m
sage = box_mean(mask('sage'), 20)
sage_f = sample(sage, GROUND_RECT, 0.5, E, Nn)

# the canopy: every crown of trees.bin but the shrubs, as a disc on a 1 m raster, with the willow mask, within 15 m
t = np.fromfile(BEND / 'trees.bin', dtype='<f4').reshape(-1, 13)
can = np.zeros((741, 741))
yy, xx = np.mgrid[-8:9, -8:9]
for e, n, h, r, cls in t[:, [0, 1, 3, 4, 6]]:
    if cls > 2.5 or h < 2:
        continue
    j0, i0 = int(round(e - GROUND_RECT['west'])), int(round(n - GROUND_RECT['south']))
    disc = (xx ** 2 + yy ** 2) <= (r * 1.35 + 0.3) ** 2
    js, is_ = j0 + yy[disc], i0 + xx[disc]
    ok = (js >= 0) & (js < 741) & (is_ >= 0) & (is_ < 741)
    can[js[ok], is_[ok]] = 1
can = np.maximum(can, mask('willow')[::2, ::2][:741, :741] > 0.5)
trees_f = sample(box_mean(can, 15), GROUND_RECT, 1.0, E, Nn)

# the water's surface where wet, and the ground
surf, srect, scell = sheet('surface0')
bed, brect, bcell = sheet('bed')
ground_f = sample(bed, brect, bcell, E, Nn)
level_f = sample(surf, srect, scell, E, Nn)
in_domain = (E >= srect['west']) & (E <= srect['east']) & (Nn >= srect['south']) & (Nn <= srect['north'])
wet_f = in_domain & (level_f - ground_f > 0.05) & (dist < 6)

out = np.zeros((N, N, 5), dtype=np.uint8)
out[..., 0] = np.clip(np.round(dist / 2), 0, 255)
out[..., 1] = np.clip(np.round(sage_f * 255), 0, 255)
out[..., 2] = np.clip(np.round(trees_f * 255), 0, 255)
out[..., 3] = np.where(wet_f, np.clip(np.round((level_f + 50) * 10), 1, 255), 0)
out[..., 4] = np.clip(np.round((ground_f + 50) * 5), 0, 255)
OUT.parent.mkdir(parents=True, exist_ok=True)
out.tofile(OUT)
print(f'{OUT.relative_to(ROOT)}: {N} x {N} x 5, {OUT.stat().st_size} bytes; river distance max {dist.max():.0f} m, '
      f'mean {dist.mean():.0f}; sage mean {sage_f.mean():.2f}; canopy mean {trees_f.mean():.2f}; wet {wet_f.mean():.3f}')
