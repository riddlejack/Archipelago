#!/usr/bin/env python3
"""Bake public/night/: the stars one can see, and the Milky Way.

  python viewer/tools/night.py bsc5-short.json mw.json
    bsc5-short.json  Yale Bright Star Catalog, 5th edition, from github.com/brettonw/YaleBrightStarCatalog
    mw.json          outlines of the Milky Way at five brightnesses, from github.com/ofrohn/d3-celestial

stars.bin: 8 bytes a star, brightest first: right ascension and sine of declination (uint16 each), magnitude * 25 + 50,
red, green, blue (uint8 each). milkyway.webp: galactic longitude across from 180 through 0 to -180, latitude down from 60
to -60. The outlines are the sky's; the star clouds and dust lanes inside them are drawn.
"""
import json
import re
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

OUT = Path(__file__).resolve().parent.parent / "public" / "night"
OUT.mkdir(exist_ok=True)


def warm(k):
    """The colour of a glowing body at k kelvin, brightest channel 1 (Tanner Helland's fit)."""
    t = np.clip(k, 1500, 30000) / 100
    r = np.where(t <= 66, 255, 329.7 * np.maximum(t - 60, 1e-3) ** -0.1332)
    g = np.where(t <= 66, 99.47 * np.log(t) - 161.12, 288.12 * np.maximum(t - 60, 1e-3) ** -0.0755)
    b = np.where(t >= 66, 255, np.where(t <= 19, 0, 138.52 * np.log(np.maximum(t - 10, 1e-3)) - 305.04))
    c = np.clip(np.stack([r, g, b], -1), 0, 255) / 255
    return c / c.max(-1, keepdims=True)


S = json.load(open(sys.argv[1]))
num = lambda s: [float(v) for v in re.findall(r"[\d.]+", s)]
ra = np.array([(lambda h, m, s: (h + m / 60 + s / 3600) * 15)(*num(x["RA"])) for x in S])
dec = np.array([(-1 if x["Dec"][0] in "-−" else 1) * (lambda d, m, s: d + m / 60 + s / 3600)(*num(x["Dec"])) for x in S])
mag, kel = np.array([float(x["V"]) for x in S]), np.array([float(x.get("K") or 7000) for x in S])
i = np.argsort(mag)
rec = np.zeros(len(i), dtype=[("ra", "<u2"), ("sd", "<u2"), ("m", "u1"), ("c", "u1", 3)])
rec["ra"] = np.round(ra[i] / 360 * 65536).astype(int) % 65536
rec["sd"] = np.round((np.sin(np.radians(dec[i])) * 0.5 + 0.5) * 65535)
rec["m"] = np.clip(np.round(mag[i] * 25 + 50), 0, 255)
rec["c"] = np.round(warm(kel[i]) * 255)
(OUT / "stars.bin").write_bytes(rec.tobytes())
print(len(i), "stars, brightest", mag[i[0]], "at", ra[i[0]], dec[i[0]])

W, H, TOP = 1536, 512, 60.0
TO = np.array([[-0.0548755604, -0.8734370902, -0.4838350155], [0.4941094279, -0.4448296300, 0.7469822445], [-0.8676661490, -0.1980763734, 0.4559837762]])


def galactic(a, d):
    a, d = np.radians(a), np.radians(d)
    v = np.stack([np.cos(d) * np.cos(a), np.cos(d) * np.sin(a), np.sin(d)], -1) @ TO.T
    return np.degrees(np.arctan2(v[..., 1], v[..., 0])), np.degrees(np.arcsin(np.clip(v[..., 2], -1, 1)))


glow = np.zeros((H, W), np.float32)
for f, much, soft in zip(json.load(open(sys.argv[2]))["features"], (0.13, 0.2, 0.25, 0.24, 0.2), (15, 9, 5, 4, 4)):
    inside = np.zeros((H + 1, W), bool)
    for poly in f["geometry"]["coordinates"]:
        for ring in poly:
            l, b = galactic(*np.array(ring, float).T)
            x, y = (0.5 - l / 360) * W, (0.5 - b / (2 * TOP)) * H
            for x0, y0, x1, y1 in zip(x, y, np.roll(x, -1), np.roll(y, -1)):
                x1 = x0 + (x1 - x0 + W / 2) % W - W / 2
                lo, hi = sorted((x0, x1))
                for c in range(int(np.ceil(lo - 0.5)), int(np.ceil(hi - 0.5))):
                    r = y0 + (y1 - y0) * (c + 0.5 - x0) / (x1 - x0)
                    inside[int(np.clip(round(r), 0, H)):, c % W] ^= True  # everything under a line changes sides
    glow += much * ndimage.gaussian_filter(inside[:H].astype(np.float32), (soft, soft), mode=("nearest", "wrap"))

glow = glow * 0.85 + ndimage.gaussian_filter(glow, (22, 40), mode=("nearest", "wrap")) * 0.35
rng = np.random.default_rng(4)


def cloud(first, octaves, gain, squash=1):
    out, a = np.zeros((H, W)), 1.0
    for o in range(octaves):
        n = first * 2**o
        m = max(2, int(n * H / W * squash))
        g = np.pad(rng.standard_normal((m, n)), ((3, 3), (3, 3)), mode="wrap")
        z = ndimage.zoom(g, (H / m, W / n), order=3, grid_mode=True, mode="nearest")
        a0, b0 = round(3 * H / m), round(3 * W / n)
        out += a * z[a0:a0 + H, b0:b0 + W]
        a *= gain
    return out / out.std()


y, x = np.mgrid[0:H, 0:W].astype(float)
b, l = 60 - (y + 0.5) / H * 120, 180 - (x + 0.5) / W * 360
wx, wy = cloud(10, 4, 0.55) * 9, cloud(10, 4, 0.55, 2) * 7
bend = lambda a: ndimage.map_coordinates(a, [np.clip(y + wy, 0, H - 1), (x + wx) % W], order=1)
fil = bend(1 - np.abs(cloud(14, 6, 0.62, 2)) * 1.3)  # dust hangs in threads
lane = np.exp(-(((b - 1.5 - 2.2 * bend(cloud(6, 3, 0.5))) / 4.8) ** 2)) * (0.5 + 0.65 * np.exp(-((l / 75) ** 2)))
dust = np.clip(lane * (0.55 + 0.75 * np.clip(fil, 0, 1)) + 0.45 * np.clip(fil - 0.35, 0, 1) * np.exp(-((b / 14) ** 2)), 0, 1)
clots = np.exp(0.22 * bend(cloud(24, 6, 0.8)))
core = 0.55 * np.exp(-((l / 17) ** 2) - ((b / 8.5) ** 2))
out = np.clip((glow + core * glow.clip(0, 0.6)) * clots * (1 - 0.86 * dust), 0, None)
out = ndimage.gaussian_filter(out, 0.7, mode=("nearest", "wrap"))
for l0, b0, wide, much in ((280.5 - 360, -32.9, 2.6, 0.30), (302.8 - 360, -44.3, 1.3, 0.2), (121.2, -21.6, 0.5, 0.16)):  # two small galaxies of the south, and Andromeda
    dl = ((l - l0 + 180) % 360 - 180) * np.cos(np.radians(b0))
    out += much * np.exp(-((dl / wide) ** 2) - ((b - b0) / (wide * 0.7)) ** 2) * clots
out *= np.clip((60 - np.abs(b)) / 12, 0, 1)
Image.fromarray((np.clip(out / np.percentile(out, 99.97), 0, 1) ** 0.6 * 255).astype(np.uint8)).save(OUT / "milkyway.webp", quality=82, method=6)
for f in OUT.iterdir():
    print(f.name, f.stat().st_size)
