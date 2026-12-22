#!/usr/bin/env python3
"""Bake the viewer's detail layers: 24 tileable squares of surface close up.

Five Poly Haven scans (CC0; CREDITS.md says whose) go into nine of them, the rest are drawn here. Each is stored with its
own colour divided out, because in a world the colour is measured from above and only the grain comes from these.

  albedo.webp   rgb = colour relative to the layer's mean (0.5 grey = no change)
  relief.webp   r,g = normal x,y   b = roughness

  python detail.py <folder of scans>     everything
  python detail.py --stones              only the gravel, put into the sheets there are (no scans needed)
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

N = 512
SCANS = Path(sys.argv[1])
OUT = Path(__file__).resolve().parents[2] / "viewer/public/detail"
rng = np.random.default_rng(5)
Y, X = np.mgrid[0:N, 0:N] / N


def noise(period, octaves=4, gain=0.5, seed=0):
    """Tileable value noise, roughly unit variance."""
    r = np.random.default_rng(seed)
    out, a = np.zeros((N, N)), 1.0
    p = period
    for _ in range(octaves):
        if p > N // 2:
            break
        g = r.standard_normal((p, p))
        out += a * ndimage.zoom(np.pad(g, 2, mode="wrap"), N / p, order=3, grid_mode=True, mode="nearest")[2 * N // p: 2 * N // p + N, 2 * N // p: 2 * N // p + N]
        a *= gain
        p *= 2
    return out / out.std()


def cells(n, seed=0, jitter=0.9):
    """Tileable Voronoi: distance to nearest, second minus first, and an id noise per cell."""
    from scipy.spatial import cKDTree
    r = np.random.default_rng(seed)
    gy, gx = np.mgrid[0:n, 0:n]
    p = np.column_stack([(gx.ravel() + 0.5 + jitter * (r.random(n * n) - .5)) / n, (gy.ravel() + 0.5 + jitter * (r.random(n * n) - .5)) / n])
    v = r.random(n * n)
    P = np.vstack([p + [i, j] for i in (-1, 0, 1) for j in (-1, 0, 1)])
    d, i = cKDTree(P).query(np.column_stack([X.ravel(), Y.ravel()]), k=2)
    return (d[:, 0] * n).reshape(N, N), ((d[:, 1] - d[:, 0]) * n).reshape(N, N), v[i[:, 0] % (n * n)].reshape(N, N)


def normal(h, strength):
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2 * strength
    gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / 2 * strength
    k = 1 / np.sqrt(1 + gx**2 + gy**2)
    return -gx * k, gy * k


def layer(tint, h, strength, rough):
    """tint: relative luminance (mean 1) or an rgb of it."""
    t = np.asarray(tint)
    t = np.repeat(t[..., None], 3, -1) if t.ndim == 2 else t
    nx, ny = normal(h, strength)
    return t, nx, ny, np.broadcast_to(rough, (N, N))


def scan(name, contrast=1.0, chroma=0.3):
    d = np.asarray(Image.open(SCANS / name / "diff.webp").convert("RGB").resize((N, N), Image.LANCZOS)) / 255
    lin = d**2.2
    low = np.stack([ndimage.gaussian_filter(lin[..., b], N / 8, mode="wrap") for b in range(3)], -1)
    t = lin / np.maximum(low, 0.01)
    lum = t @ [.3, .6, .1]
    t = (t * chroma + lum[..., None] * (1 - chroma)) ** contrast
    n = np.asarray(Image.open(SCANS / name / "nor.webp").convert("RGB").resize((N, N), Image.LANCZOS)) / 127.5 - 1
    a = np.asarray(Image.open(SCANS / name / "arm.webp").convert("RGB").resize((N, N), Image.LANCZOS)) / 255
    ao = a[..., 0:1]
    return t * (0.35 + 0.65 * ao), n[..., 0], n[..., 1], a[..., 1]


def blocks(rows, cols, gap, bond=0.5, seed=1, jitter=0.0):
    """Coursed units: mask of the unit's face, id noise, and distance to its joint."""
    r = np.random.default_rng(seed)
    row = np.floor(Y * rows).astype(int)
    off = (row % 2) * bond
    u = (X * cols + off) % cols
    col = np.floor(u).astype(int)
    fu, fv = u - col, Y * rows - row
    du = np.minimum(fu, 1 - fu) / cols
    dv = np.minimum(fv, 1 - fv) / rows
    e = np.minimum(du, dv)
    ident = r.random((rows, cols))[row % rows, col % cols]
    return np.clip(e / gap - 0.5, 0, 1), ident, e


def stones(seed=8):
    """River gravel: rounded stones of every size lying over one another in sand. The tile is 1.6 m, so 3 mm a pixel."""
    r = np.random.default_rng(seed)
    sand = noise(128, 2, .8, 40)
    h = 1.2 * noise(4, 3, .5, 41) + .35 * sand
    tone = np.array([1.06, 1.0, .88]) * (.86 + .10 * sand + .05 * noise(16, 3, .6, 42))[..., None]
    hues = np.array([[1, 1, .97], [.97, 1, 1.01], [1.12, 1, .82], [1.2, .96, .78], [1.04, 1, .92]])
    # (how many, least and most half-length in pixels): cobbles first, then what lies between and on them
    for n, lo, hi, lift in ((16, 17, 25, 0), (230, 8, 16, 1), (900, 4.5, 9, 1), (2600, 2, 4.5, .6)):
        for _ in range(n):
            a = lo * (hi / lo) ** (r.random() ** 1.5)
            b, t, cx, cy, sq = a * r.uniform(.58, .95), r.random() * np.pi, r.random() * N, r.random() * N, r.uniform(1.9, 2.7)
            k = int(a * 1.25) + 2
            y, x = np.mgrid[int(cy) - k:int(cy) + k + 1, int(cx) - k:int(cx) + k + 1]
            dx, dy = x - cx, y - cy
            u, v = (dx * np.cos(t) + dy * np.sin(t)) / a, (dy * np.cos(t) - dx * np.sin(t)) / b
            w = np.arctan2(v, u)
            rho = (np.abs(u) ** sq + np.abs(v) ** sq) ** (1 / sq) * (1 + .06 * np.sin(2 * w + r.random() * 6) + .05 * np.sin(3 * w + r.random() * 6))
            at = np.ix_(y[:, 0] % N, x[0] % N)
            dome = b * .62 * np.clip(1 - rho ** 2.6, 0, 1) ** .5 * (rho < 1)
            # it lies on what is there, sunk by a third or more
            top = np.median(h[at][rho < 1]) * lift * .55 + dome - b * r.uniform(.10, .34) + .06 * (u * r.normal() + v * r.normal()) * b
            on = (rho < 1) & (top > h[at])
            val = np.clip(r.normal(.98, .22), .5, 1.6)
            c = hues[r.choice(5, p=[.38, .24, .2, .06, .12])] * val
            band = 1 + .07 * np.sin((u * np.cos(w[0, 0]) + v) * r.uniform(3, 9) + r.random() * 6) * (r.random() < .35)
            q = tone[at]
            q[on] = (c * (band * (1 + .05 * sand[at]) * (.72 + .28 * np.sqrt(np.clip(1 - rho ** 4, 0, 1))))[..., None])[on]
            tone[at] = q
            h[at] = np.where(on, top, h[at])
    hole = sum(ndimage.gaussian_filter(h, s, mode="wrap") - h for s in (2.5, 6)) / 2  # little light gets down between them
    t = tone * np.clip(1.06 - .17 * np.clip(hole, 0, 5), .3, 1.1)[..., None]
    nx, ny = normal(h, 1.0)
    return t, nx, ny, np.clip(.80 + .04 * sand, 0, 1)


def put(A, R, q, one):
    t, nx, ny, ro = one
    r, c = q // 6, q % 6
    t = t / t.mean((0, 1), keepdims=True)
    s = np.s_[r * N:(r + 1) * N, c * N:(c + 1) * N]
    A[s] = np.clip(np.sqrt(np.clip(t, 0, 4) / 4) * 255, 0, 255)
    R[s] = np.clip(np.stack([nx * .5 + .5, ny * .5 + .5, np.broadcast_to(ro, (N, N))], -1) * 255, 0, 255)


def save(A, R):
    OUT.mkdir(parents=True, exist_ok=True)
    Image.fromarray(A).save(OUT / "albedo.webp", quality=84, method=6)
    Image.fromarray(R).save(OUT / "relief.webp", quality=86, method=6)
    print([(f.name, f.stat().st_size) for f in OUT.iterdir()])


if sys.argv[1] == "--stones":
    A, R = (np.array(Image.open(OUT / f"{n}.webp").convert("RGB")) for n in ("albedo", "relief"))
    put(A, R, 7, stones())
    save(A, R)
    sys.exit()

L = []
soil, leaves, grass = scan("brown_mud_leaves_01"), scan("brown_mud_leaves_01", 1.25), scan("leafy_grass", 1.1)
L.append(soil)  # 0 soil
L.append(grass)  # 1 grass
L.append(leaves)  # 2 forest floor
f = noise(128, 2, .7, 1); s = cells(90, 2)  # 3 asphalt: stones in tar, worn
L.append(layer(1 + .16 * (s[2] - .5) * (s[0] < .45) + .05 * noise(8, 4, .5, 3) + .05 * f, .5 * (0.5 - s[0]) + .15 * f, 1.6, .86 + .05 * f.clip(-1, 1)))
m, i, e = blocks(4, 4, .004, 0, 4)  # 4 paving: slabs
f = noise(64, 3, .6, 5)
L.append(layer((1 + .10 * (i - .5) + .05 * f + .05 * noise(4, 4, .5, 6)) * (.55 + .45 * m), 1.2 * m + .08 * f, 1.4, .8))
L.append(scan("sand_03"))  # 5 sand
L.append(scan("cliff_side", 1.1))  # 6 rock
L.append(stones())  # 7 gravel
rows = np.sin(X * 2 * np.pi * 10)  # 8 field: drilled rows
f = noise(64, 3, .6, 9)
L.append(layer(1 + .22 * rows + .16 * f, 1.5 * rows + .6 * f, 1.2, .95))
L.append(scan("snow_02"))  # 9 snow
g = scan("leafy_grass", 1.4); d = scan("brown_mud_leaves_01")  # 10 scrub: dry grass over soil
k = np.clip(noise(6, 4, .6, 10) * .5 + .5, 0, 1)[..., None]
L.append((g[0] * k + d[0] * (1 - k), g[1] * k[..., 0] + d[1] * (1 - k[..., 0]), g[2] * k[..., 0] + d[2] * (1 - k[..., 0]), g[3]))
L.append(scan("sand_03"))  # 11 bed
d1, e1, v1 = cells(14, 12, .35)  # 12 cobble
h = np.clip(e1 * 3.2, 0, 1) ** .6
L.append(layer((.7 + .5 * v1) * (.35 + .65 * h) * (1 + .05 * noise(64, 2, .5, 13)), h * 5, 1.6, .7))
f = noise(128, 2, .7, 14)  # 13 mown grass
L.append(layer(1 + .16 * f + .06 * noise(16, 3, .5, 15), f, 1.0, .9))
L.append(layer(1 + .06 * noise(3, 6, .6, 16) + .05 * noise(128, 2, .7, 17), .25 * noise(128, 2, .7, 17), 1.0, .9))  # 14 roof felt
p = np.floor(X * 8); fx = X * 8 - p  # 15 deck boards
gap = np.clip(np.minimum(fx, 1 - fx) * 24 - .4, 0, 1)
grain = ndimage.gaussian_filter1d(np.random.default_rng(18).standard_normal((N, N)), 24, axis=0, mode="wrap"); grain /= grain.std()
L.append(layer((1 + .12 * grain + .16 * (np.random.default_rng(19).random(8)[p.astype(int)] - .5)) * (.3 + .7 * gap), 2 * gap + .1 * grain, 1.4, .75))
# --- buildings. 1 tile = 2 m unless the viewer says otherwise
m, i, e = blocks(26, 8, .0028, .5, 20)  # 16 brick
f = noise(128, 2, .7, 21)
t = np.stack([1 + .30 * (i - .5), 1 + .34 * (i - .5), 1 + .34 * (i - .5)], -1) * (1 + .05 * f[..., None])
mort = np.array([1.35, 1.6, 1.75])
L.append(layer(t * m[..., None] + mort * (1 - m[..., None]) * .9, 1.6 * m + .12 * f, 1.3, .88))
fy = Y * 12 - np.floor(Y * 12)  # 17 clapboard
L.append(layer(1 - .28 * np.clip(1 - (1 - fy) * 9, 0, 1) - .03 * noise(4, 5, .6, 22), 2.6 * fy, 1.0, .7))
f = noise(96, 3, .7, 23)  # 18 stucco
L.append(layer(1 + .05 * f + .05 * noise(3, 5, .6, 24), .45 * f, 1.3, .93))
m, i, e = blocks(6, 4, .005, .5, 25)  # 19 ashlar stone
f = noise(48, 4, .6, 26)
L.append(layer((1 + .16 * (i - .5) + .06 * f) * (.6 + .4 * m), 2.2 * m + .3 * f, 1.3, .86))
u = X * 8 - np.floor(X * 8); vrow = Y * 6; vr = vrow - np.floor(vrow)  # 20 barrel tile
wave = np.sqrt(np.clip(1 - ((u - .5) * 2.05) ** 2, 0, 1))
ident = np.random.default_rng(27).random((6, 8))[np.floor(vrow).astype(int) % 6, np.floor(X * 8).astype(int) % 8]
L.append(layer((.55 + .5 * wave) * (1 + .35 * (ident - .5)) * (1 - .35 * np.clip(1 - vr * 7, 0, 1)), 7 * wave + 2 * vr, 1.0, .82))
rr = np.floor(Y * 14).astype(int); off = np.random.default_rng(28).random(14)[rr % 14]  # 21 shingle, slate
uu = (X * 12 + off) % 12; cc = np.floor(uu).astype(int); vr = Y * 14 - rr
ident = np.random.default_rng(29).random((14, 12))[rr % 14, cc]
gapx = np.clip(np.minimum(uu - cc, 1 - (uu - cc)) * 14, 0, 1)
L.append(layer((1 + .4 * (ident - .5)) * (.55 + .45 * gapx) * (1 - .4 * np.clip(1 - vr * 6, 0, 1)) * (1 + .05 * noise(128, 2, .7, 30)), 1.6 * gapx + 2.2 * vr, 1.0, .85))
u = X * 5 - np.floor(X * 5)  # 22 standing seam metal
seam = np.exp(-((u - .5) / .03) ** 2)
L.append(layer(1 - .12 * seam + .03 * noise(3, 5, .6, 31), 5 * seam, 1.0, .42))
L.append(layer(1 + .05 * noise(4, 5, .6, 32) + .04 * noise(64, 3, .7, 33) - .10 * (np.abs(Y * 4 - np.round(Y * 4)) < .006), .25 * noise(96, 3, .7, 33), 1.0, .85))  # 23 concrete

A = np.zeros((4 * N, 6 * N, 3), np.uint8)
R = np.zeros((4 * N, 6 * N, 3), np.uint8)
for q, one in enumerate(L):
    put(A, R, q, one)
save(A, R)
