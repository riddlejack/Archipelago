#!/usr/bin/env python3
"""Sand to sea: the retaining wall's masonry, a tile (November 30, 2026; Jack on the bend at the right of his photograph:
"I think it was solid stone ... It was fairly smooth"). Written to cb/rock2-wall.webp, read by rock2-wall.ts under ?rock2=1.

    pipeline/.venv/bin/python pipeline/island_sand_to_sea_wall_tile.py [--out <file>]

Made here, from nothing outside: limestone rubble of 0.2 to 0.6 m in rough courses, its faces dressed nearly flat and set
almost flush in wide lime mortar, as his three frames of the wall read it (mallorca-20250406-013, -014, -016, used as the
reference only: a low, even warm grey with a fleck of a darker stone here and there, 3 to 5 cm a pixel). TILE_M across,
repeating seamlessly. Red and green: the slope across and up, 127 = none, SLOPE a unit; blue: the tone, 128 = 1.
"""
import argparse
import os

import numpy as np
from PIL import Image
from scipy import ndimage
from scipy.spatial import cKDTree

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TILE_M, N, SLOPE = 5.0, 1024, 1.2
ROWS, COLS = 18, 13          # courses of 0.28 m, stones of 0.38 m on the mean, small ones packed between
MORTAR = (0.012, 0.042)      # metres from a joint's middle: mortar, stone
ap = argparse.ArgumentParser()
ap.add_argument('--out', default=os.path.join(REPO, 'site/public/_islands/sand-to-sea/cb/rock2-wall.webp'))
a = ap.parse_args()
rs = np.random.default_rng(1130)
px = TILE_M / N


def noise(sigma_m, aniso=1.0):
    v = ndimage.gaussian_filter(rs.standard_normal((N, N)), (sigma_m / px, sigma_m * aniso / px), mode='wrap')
    return v / v.std()


def smooth(lo, hi, x):
    t = np.clip((x - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


# the stones: seeds in rough courses, each course's count its own, a few seeds left out (a longer stone)
seeds = []
for r in range(ROWS):
    c = COLS + rs.integers(-2, 3)
    off = rs.random()
    for k in range(c):
        if rs.random() < 0.06:
            continue
        seeds.append(((k + off + (rs.random() - 0.5) * 0.55) / c * TILE_M, (r + 0.5 + (rs.random() - 0.5) * 0.42) / ROWS * TILE_M))
seeds += [(rs.random() * TILE_M, rs.random() * TILE_M) for _ in range(len(seeds) // 4)]
seeds = np.mod(np.array(seeds), TILE_M)
n = len(seeds)
asp = 1.35                    # a cell wider than tall
rep = np.concatenate([seeds + np.array([i, j]) * TILE_M for i in (-1, 0, 1) for j in (-1, 0, 1)])
tree = cKDTree(rep / [asp, 1])
J, I = np.meshgrid(np.arange(N), np.arange(N), indexing='ij')
X = I * px + 0.028 * noise(0.07) + 0.008 * noise(0.02)
Y = J * px + 0.022 * noise(0.07) + 0.008 * noise(0.02)
d, k = tree.query(np.stack([X.ravel() / asp, Y.ravel()], -1), k=2)
edge = ((d[:, 1] - d[:, 0]) * 0.5).reshape(N, N)
cell = (k[:, 0] % n).reshape(N, N)
wide = np.clip(1 + 0.3 * noise(0.25), 0.5, 1.8)      # the mortar wider in places
stone = smooth(MORTAR[0], MORTAR[1], edge / wide)
stone = stone * (1 - 0.85 * smooth(0.55, 1.5, noise(0.13)))      # the mortar smeared over parts of them
grain = noise(0.006)
fine = noise(0.02)
# heights, metres: a stone's face a few millimetres proud, its own lean, worn at its rim; the mortar smeared
lean = rs.standard_normal((n, 2)) * 0.018
dx = (X - seeds[cell, 0] + TILE_M / 2) % TILE_M - TILE_M / 2
dy = (Y - seeds[cell, 1] + TILE_M / 2) % TILE_M - TILE_M / 2
face = 0.009 + (rs.random(n) * 0.008)[cell] + lean[cell, 0] * dx + lean[cell, 1] * dy + 0.0022 * noise(0.05) + 0.0009 * fine
h = stone * face + (1 - stone) * (0.0026 * noise(0.04) + 0.0007 * fine) + 0.00035 * grain
h = ndimage.gaussian_filter(h, 0.8, mode='wrap')
gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * px)
gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / (2 * px)
# tone: each stone its own, one in twenty darker (an iron-stained or lichened one), the mortar a shade paler
t = 0.965 + 0.075 * (rs.random(n) - 0.5) * 2
dark = rs.random(n) < 0.05
t[dark] = 0.72 + 0.12 * rs.random(dark.sum())
tone = stone * (t[cell] + 0.03 * noise(0.05)) + (1 - stone) * (1.0 + 0.03 * noise(0.12))
tone = tone * (1 - 0.06 * np.exp(-((edge / wide - MORTAR[1]) / 0.006) ** 2) * 1.0) + 0.022 * fine + 0.02 * grain
tone = tone / tone.mean()
im = np.stack([127 + 127 * np.clip(gx / SLOPE, -1, 1), 127 + 127 * np.clip(gy / SLOPE, -1, 1), 128 * np.clip(tone, 0, 1.98)], -1)
Image.fromarray(np.round(im).astype(np.uint8)).save(a.out, quality=82, method=6)
print(n, 'stones', os.path.getsize(a.out), 'bytes; slope p99', np.percentile(np.abs(gx), 99).round(2), 'tone p5 p95', np.percentile(tone, [5, 95]).round(2))
